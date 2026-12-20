import { Firestore, DocumentReference } from 'firebase-admin/firestore';
import {
  orderCalculationService,
  isMenuItemAvailable,
  computeIngredientDeductions,
  buildPriceReconciliation,
  isTakeoutTable,
  normalizePromoCombos,
  getTaipeiTimeComponents,
} from '@sabay/shared';
import { invalidateTablesOnlyCache } from '../bootstrap';

export async function readDocsInTransaction(
  t: FirebaseFirestore.Transaction,
  refs: DocumentReference[]
): Promise<FirebaseFirestore.DocumentSnapshot[]> {
  if (refs.length === 0) return [];
  if (typeof (t as any).getAll === 'function') {
    return (t as any).getAll(...refs);
  }
  return Promise.all(refs.map((ref) => t.get(ref)));
}

export async function submitOrderTransaction(
  db: Firestore,
  orderData: Record<string, any>,
  sysData: any,
  clientSubmittedTotal?: number
): Promise<{ isExisting: boolean; data: any; priceReconciliation?: any }> {
  const clientOrderId = orderData.clientOrderId ? String(orderData.clientOrderId).trim() : null;
  const orderId = `ORD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  const isTakeoutOrder = Boolean(orderData.takeoutInfo || isTakeoutTable(String(orderData.tableNumber || '')));

  let tableMutated = false;

  const result = await db.runTransaction(async (t) => {
    tableMutated = false;
    let idempotencyRef: DocumentReference | null = null;
    if (clientOrderId) {
      idempotencyRef = db.collection('_idempotency_keys').doc(clientOrderId);
      const idemSnap = await t.get(idempotencyRef);
      if (idemSnap.exists) {
        const existingOrderId = idemSnap.data()?.orderId;
        if (existingOrderId) {
          const existingOrderDoc = await t.get(db.collection('orders').doc(existingOrderId));
          if (existingOrderDoc.exists) {
            return {
              isExisting: true,
              data: { id: existingOrderDoc.id, ...existingOrderDoc.data() },
            };
          }
        }
      }
    }

    let tableSnap = null;
    let tableRef = null;
    if (orderData.tableNumber && !isTakeoutOrder) {
      const tblId = String(orderData.tableNumber).trim();
      tableRef = db.collection('tables').doc(tblId);
      tableSnap = await t.get(tableRef);
    }

    const menuItemsList: any[] = [];
    if (orderData.items && orderData.items.length > 0) {
      const menuItemIds = [
        ...new Set<string>(orderData.items.map((i: any) => i.menuItemId).filter(Boolean)),
      ];
      const menuRefs = menuItemIds.map((id) => db.collection('menu').doc(id));
      const menuSnaps = await readDocsInTransaction(t, menuRefs);

      const todayStr = getTaipeiTimeComponents().dateStr;

      const soldOutItems: string[] = [];
      for (const snap of menuSnaps) {
        if (!snap.exists) continue;
        const data = snap.data() || {};
        const dish = { id: snap.id, ...data };
        menuItemsList.push(dish);

        if (!isMenuItemAvailable(dish, todayStr).available) {
          soldOutItems.push(data.name?.zh || data.name?.en || snap.id);
        }
      }

      if (soldOutItems.length > 0) {
        throw new Error(`SOLDOUT:抱歉，以下餐點已售罄：${soldOutItems.join(', ')}。請重新整理頁面後再試一次。`);
      }
    }

    const verifiedItems = (orderData.items || []).map((item: any) => {
      const unitPrice = orderCalculationService.computeOrderItemUnitPrice(item, menuItemsList);
      return {
        ...item,
        price: unitPrice,
      };
    });

    const combos = normalizePromoCombos(sysData);
    const verifiedPromoDiscount = orderCalculationService.calculatePromoComboDiscount(
      verifiedItems,
      combos,
      menuItemsList
    );

    const verifiedPricing = orderCalculationService.calculateOrderPricing(
      {
        items: verifiedItems,
        paymentMethod: orderData.paymentMethod,
        discount: verifiedPromoDiscount,
        isPaid: false,
      },
      menuItemsList
    );

    const ingredientDeductionsMap = computeIngredientDeductions(verifiedItems, menuItemsList);
    const deductionKeys = Array.from(ingredientDeductionsMap.keys());
    const ingSnaps =
      deductionKeys.length > 0
        ? await readDocsInTransaction(
            t,
            deductionKeys.map((id) => db.collection('ingredients').doc(id))
          )
        : [];

    // Writes strictly after ALL reads
    const orderToSave = {
      ...orderData,
      id: orderId,
      clientOrderId: clientOrderId || orderId,
      items: verifiedItems,
      subtotal: verifiedPricing.subtotal,
      discount: verifiedPricing.discount,
      serviceCharge: verifiedPricing.serviceCharge,
      total: verifiedPricing.total,
      status: orderData.source === 'pos' ? 'pending_kitchen_verification' : 'pending',
      kdsStatus: 'pending',
      kdsCompleted: false,
      paymentStatus: 'unpaid',
      isPaid: false,
      isDeleted: false,
      createdAt: new Date().toISOString(),
    };

    if (idempotencyRef) {
      t.set(idempotencyRef, {
        orderId,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });
    }

    const targetOrderRef = db.collection('orders').doc(orderId);
    if (typeof (t as any).create === 'function') {
      t.create(targetOrderRef, orderToSave);
    } else {
      t.set(targetOrderRef, orderToSave);
    }

    if (tableRef && tableSnap && tableSnap.exists) {
      t.update(tableRef, { status: 'in_use', cleaningStartedAt: null });
      tableMutated = true;
    }

    if (deductionKeys.length > 0) {
      ingSnaps.forEach((ingSnap) => {
        if (!ingSnap.exists) return;
        const id = ingSnap.id;
        const data = ingSnap.data();
        const deduction = ingredientDeductionsMap.get(id) || 0;
        if (deduction > 0) {
          const newStock = Math.round(((data?.stock || 0) - deduction) * 100) / 100;
          t.update(ingSnap.ref, { stock: newStock });

          const logRef = db.collection('inventoryLogs').doc();
          t.set(logRef, {
            id: logRef.id,
            timestamp: new Date().toISOString(),
            ingredientId: id,
            ingredientName: data?.name || id,
            type: 'outgoing',
            quantityChanged: -deduction,
            remainingStock: newStock,
            note: `Sold via Order #${orderId}`,
          });
        }
      });
    }

    const effectiveClientTotal =
      clientSubmittedTotal !== undefined ? clientSubmittedTotal : orderData.total;
    const reconciliation = buildPriceReconciliation(effectiveClientTotal, verifiedPricing.total);
    const priceReconciliation = reconciliation.hasMismatch
      ? {
          clientTotal: reconciliation.clientTotal,
          serverTotal: reconciliation.serverTotal,
          reason: reconciliation.reason,
        }
      : undefined;

    return { isExisting: false, data: orderToSave, priceReconciliation };
  });

  if (tableMutated) {
    invalidateTablesOnlyCache();
  }

  return result;
}
