import { Firestore, FieldValue } from 'firebase-admin/firestore';
import {
  orderCalculationService,
  checkItemCompleteConcurrency,
  checkRefundLogsGate,
  computeDishDeductions,
  isOrderStatusTransitionRejected,
  computeOrderStatusUpdates,
  computeOrderItemCompletionUpdates,
  normalizePromoCombos,
  type OrderStatus,
} from '@sabay/shared';
import { invalidatePublicBootstrapCache } from '../bootstrap';
import { markStoreStatusSummaryDirty } from '../../helpers';
import { resolveOrderDocInTransaction } from './orders.repository';
import { readDocsInTransaction } from './orders.submit.service';

/**
 * 📦 confirmOrderTransaction — 原子扣除餐點庫存事務 (Atomic Dish Inventory Deduction)
 * 嚴格遵循 Firestore 事務「所有讀取先於寫入」規範，支援負數庫存並在 ≤ 0 時自動切換為結清/售罄。
 */
export async function confirmOrderTransaction(
  db: Firestore,
  orderId: string,
  items?: Array<{ dishId: string; quantity: number }>
) {
  const orderRef = db.collection('orders').doc(orderId);
  let soldOutTriggered = false;
  await db.runTransaction(async (transaction) => {
    soldOutTriggered = false;
    const orderDoc = await transaction.get(orderRef);
    if (!orderDoc.exists) throw new Error(`Order ${orderId} not found`);
    const orderData = orderDoc.data();

    const itemsList: Array<{ dishId: string; quantity: number }> =
      items && items.length > 0
        ? items
        : (orderData?.items || []).map((it: any) => ({
            dishId: it.menuItemId || it.id,
            quantity: Number(it.qty) || 1,
          }));

    const qtyMap: Record<string, number> = {};
    itemsList.forEach((it) => {
      if (it.dishId) {
        qtyMap[it.dishId] = (qtyMap[it.dishId] || 0) + (Number(it.quantity) || 1);
      }
    });

    const uniqueDishIds = Object.keys(qtyMap);
    const dishRefs = uniqueDishIds.map((id) => db.collection('menu').doc(id));
    const dishDocs = dishRefs.length > 0 ? await Promise.all(dishRefs.map((ref) => transaction.get(ref))) : [];

    for (const { ref, updates } of computeDishDeductions(dishDocs as any, qtyMap)) {
      transaction.update(ref, updates);
      if (updates.available === false) soldOutTriggered = true;
    }

    transaction.update(orderRef, {
      status: 'confirmed',
      confirmedAt: FieldValue.serverTimestamp(),
      inventoryDeducted: true,
    });
  });

  if (soldOutTriggered) {
    invalidatePublicBootstrapCache();
    await markStoreStatusSummaryDirty(db);
  }
}

export async function updateOrderStatusTransaction(
  db: Firestore,
  id: string,
  status: OrderStatus
): Promise<{ id: string; status: OrderStatus }> {
  let inventoryTouched = false;
  let soldOutTriggered = false;
  let resolvedId = id;

  await db.runTransaction(async (t) => {
    inventoryTouched = false;
    soldOutTriggered = false;
    const { orderRef, doc } = await resolveOrderDocInTransaction(t, db, id);
    if (!doc.exists) throw new Error('Order not found');
    resolvedId = doc.id;
    const data = doc.data();

    if (isOrderStatusTransitionRejected(data as any, status)) {
      console.warn(
        `[Backend] Rejected status update to ${status} for order ${resolvedId} because it's already ${data?.status}`
      );
      throw new Error(`TRANSITION_REJECTED:訂單已結帳或已取消 (${data?.status})，不可變更為 ${status}`);
    }

    const shouldDeductInventory =
      status === 'confirmed' && data?.status !== 'confirmed' && !data?.inventoryDeducted;
    let dishDocs: FirebaseFirestore.DocumentSnapshot[] = [];
    const itemQuantities: Record<string, number> = {};

    if (shouldDeductInventory && Array.isArray(data?.items) && data.items.length > 0) {
      data.items.forEach((it: any) => {
        const dishId = it.menuItemId || it.id;
        if (dishId) {
          itemQuantities[dishId] = (itemQuantities[dishId] || 0) + (Number(it.qty) || 1);
        }
      });
      const uniqueDishIds = Object.keys(itemQuantities);
      if (uniqueDishIds.length > 0) {
        const dishRefs = uniqueDishIds.map((dId) => db.collection('menu').doc(dId));
        dishDocs = await Promise.all(dishRefs.map((ref) => t.get(ref)));
      }
    }

    for (const { ref, updates } of computeDishDeductions(dishDocs as any, itemQuantities)) {
      t.update(ref, updates);
      inventoryTouched = true;
      if (updates.available === false) soldOutTriggered = true;
    }

    const nowIso = new Date().toISOString();
    const orderUpdates: Record<string, any> = computeOrderStatusUpdates(data as any, status, nowIso);
    if (shouldDeductInventory) {
      orderUpdates.inventoryDeducted = true;
      orderUpdates.confirmedAt = FieldValue.serverTimestamp();
    }
    t.update(orderRef, orderUpdates);
  });

  if (inventoryTouched) {
    invalidatePublicBootstrapCache();
    if (soldOutTriggered) {
      await markStoreStatusSummaryDirty(db);
    }
  }

  return { id: resolvedId, status };
}

export async function updateOrderItemsTransaction(
  db: Firestore,
  id: string,
  input: { items: any[]; refundLogs?: any[]; expectedVersion?: number },
  sysData?: any
): Promise<Record<string, any>> {
  const { items, refundLogs, expectedVersion } = input;
  const orderRef = db.collection('orders').doc(id);
  let updatePayload: Record<string, any> = {};

  await db.runTransaction(async (t) => {
    const orderSnap = await t.get(orderRef);
    if (!orderSnap.exists) {
      throw new Error('Order not found');
    }
    const orderData = orderSnap.data() || {};
    const currentVersion = orderData.version || 0;
    if (typeof expectedVersion === 'number' && expectedVersion < currentVersion) {
      throw new Error('CONCURRENCY_CONFLICT:訂單已被他人更新，請重新載入後再試！');
    }

    const gateCheck = checkRefundLogsGate(orderData.status, orderData.isPaid, refundLogs);
    if (gateCheck.isLocked) {
      throw new Error('ORDER_LOCKED:' + gateCheck.errorMessage);
    }

    // Fetch referenced menu docs inside transaction (strictly before writes) for authoritative SSOT pricing
    const menuItemsList: any[] = [];
    const menuItemIds = [...new Set<string>((items || []).map((i: any) => i?.menuItemId).filter(Boolean))];
    if (menuItemIds.length > 0) {
      const menuRefs = menuItemIds.map((mId) => db.collection('menu').doc(mId));
      const menuSnaps = await readDocsInTransaction(t, menuRefs);
      for (const snap of menuSnaps) {
        if (snap.exists) {
          menuItemsList.push({ id: snap.id, ...snap.data() });
        }
      }
    }

    const verifiedItems = (items || []).map((it: any) => {
      const unitPrice = orderCalculationService.computeOrderItemUnitPrice(it, menuItemsList);
      return {
        ...it,
        price: unitPrice,
      };
    });

    const combos = sysData ? normalizePromoCombos(sysData) : null;

    const resolvedDiscount =
      combos !== null
        ? orderCalculationService.calculatePromoComboDiscount(verifiedItems, combos, menuItemsList)
        : (orderData.discount || 0);

    const pricing = orderCalculationService.calculateOrderPricing(
      {
        items: verifiedItems,
        paymentMethod: orderData.paymentMethod,
        discount: resolvedDiscount,
        isPaid: false,
      },
      menuItemsList
    );

    let newStatus = orderData.status;
    if (['pending', 'confirmed', 'preparing'].includes(orderData.status)) {
      newStatus = 'pending_kitchen_verification';
    }

    updatePayload = {
      items: verifiedItems,
      subtotal: pricing.subtotal,
      serviceCharge: pricing.serviceCharge,
      discount: pricing.discount,
      total: pricing.total,
      status: newStatus,
      updatedAt: new Date().toISOString(),
      version: currentVersion + 1,
    };
    if (refundLogs) {
      updatePayload.refundLogs = refundLogs;
    }
    t.update(orderRef, updatePayload);
  });

  return { id, ...updatePayload };
}

export async function completeOrderTransaction(
  db: Firestore,
  id: string
): Promise<Record<string, any>> {
  let resolvedPayload: Record<string, any> = { id, status: 'completed' };

  await db.runTransaction(async (t) => {
    const { orderRef, doc } = await resolveOrderDocInTransaction(t, db, id);
    if (!doc.exists) throw new Error('Order not found');
    const resolvedId = doc.id;
    const data = doc.data();
    if (data?.status === 'cancelled') {
      throw new Error(`TRANSITION_REJECTED:訂單已取消 (${data?.status})，不可變更為 completed`);
    }
    const nowIso = new Date().toISOString();
    const updatePayload = computeOrderStatusUpdates(data as any, 'completed', nowIso);
    t.update(orderRef, updatePayload);
    resolvedPayload = { id: resolvedId, ...updatePayload };
  });

  return resolvedPayload;
}

export async function toggleOrderItemCompleteTransaction(
  db: Firestore,
  id: string,
  itemId: string,
  input: {
    isCompleted?: boolean;
    isPrepared?: boolean;
    expectedVersion?: number;
    modifier?: any;
  }
): Promise<Record<string, any>> {
  const { isCompleted, isPrepared, expectedVersion, modifier } = input;

  return db.runTransaction(async (t) => {
    const { orderRef: docRef, doc: docSnap } = await resolveOrderDocInTransaction(t, db, id);
    if (!docSnap.exists) {
      throw new Error('Order not found');
    }

    const order = docSnap.data() as any;
    const currentVersion = order.version || 0;
    const targetItem = Array.isArray(order.items)
      ? order.items.find((it: any) => it?.id === itemId)
      : undefined;

    const conflictCheck = checkItemCompleteConcurrency(
      expectedVersion,
      currentVersion,
      order.lastUpdatedBy?.role,
      modifier?.role,
      targetItem?.lastUpdatedByRole ?? null
    );
    if (conflictCheck.hasConflict) {
      const err: any = new Error('CONCURRENCY_CONFLICT');
      err.statusCode = 409;
      err.currentOrder = { id: docSnap.id, ...order };
      throw err;
    }

    const nowIso = new Date().toISOString();
    const completion = computeOrderItemCompletionUpdates(
      order,
      itemId,
      isCompleted,
      isPrepared,
      nowIso,
      modifier
    );
    if (!completion) {
      throw new Error('Item not found');
    }

    t.update(docRef, completion.updates);
    return { id: docSnap.id, ...order, ...completion.updates };
  });
}
