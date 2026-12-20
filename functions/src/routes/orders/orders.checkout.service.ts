import { Firestore, DocumentReference } from 'firebase-admin/firestore';
import {
  computeOrderCheckoutUpdates,
  isTakeoutTable,
  parseTableIds,
  getTaipeiTimeComponents,
  type OrderStatus,
} from '@sabay/shared';
import { invalidateTablesOnlyCache } from '../bootstrap';
import { invalidateReservationsCache } from '../tables';
import { readDocsInTransaction } from './orders.submit.service';

/**
 * 💳 checkoutOrderTransaction — 單筆訂單原子結帳與桌態釋放
 * 嚴格保證所有 `t.get()` 讀取（含同桌未付款訂單查詢 `unpaidQuery`）皆在任何 `t.update()`/`t.set()` 之前完成。
 */
export async function checkoutOrderTransaction(
  db: Firestore,
  id: string,
  sanitizedCheckout: {
    paymentMethod?: string;
    cashTendered?: number;
    changeAmount?: number;
    checkoutRecord?: any;
  }
): Promise<{ resolvedStatus: OrderStatus }> {
  const { paymentMethod, cashTendered, changeAmount, checkoutRecord } = sanitizedCheckout;
  let resolvedStatus: OrderStatus = 'paid';
  let tableReleased = false;
  let reservationsMutated = false;

  await db.runTransaction(async (t) => {
    tableReleased = false;
    reservationsMutated = false;
    // 1. ALL READS FIRST (Firestore Transaction Invariant)
    const orderRef = db.collection('orders').doc(id);
    const orderDoc = await t.get(orderRef);
    if (!orderDoc.exists) throw new Error('Order not found');

    const orderData = orderDoc.data();
    const nowIso = new Date().toISOString();
    const todayStr = getTaipeiTimeComponents().dateStr;
    const { resolvedStatus: nextStatus, updates: orderUpdates } = computeOrderCheckoutUpdates(
      orderData as any,
      { paymentMethod, cashTendered, changeAmount, isPaid: true },
      nowIso
    );
    resolvedStatus = nextStatus;

    if (orderData?.isPaid || orderData?.status === 'paid' || orderData?.paymentStatus === 'paid') {
      return; // Idempotent: already paid
    }

    let tableRef: DocumentReference | null = null;
    let shouldReleaseTable = false;
    let releasedTblId = '';
    const reservationsToComplete = new Map<string, DocumentReference>();

    if (
      orderData?.tableNumber &&
      !isTakeoutTable(String(orderData.tableNumber))
    ) {
      const tblId = String(orderData.tableNumber).trim();
      if (tblId) {
        tableRef = db.collection('tables').doc(tblId);
        const tableSnap = await t.get(tableRef);
        if (tableSnap.exists) {
          const unpaidQuery = db
            .collection('orders')
            .where('tableNumber', '==', tblId)
            .where('isPaid', '==', false);
          const unpaidSnap = await t.get(unpaidQuery);
          const otherUnpaid = unpaidSnap.docs.filter(
            (d) => d.id !== id && d.data()?.status !== 'cancelled' && !d.data()?.isDeleted
          );
          shouldReleaseTable = otherUnpaid.length === 0;
          if (shouldReleaseTable) {
            releasedTblId = tblId;
          }
        }
      }
    }

    // Check today's seated reservations covering the released table (supports multi-table "4, 8")
    if (shouldReleaseTable && releasedTblId) {
      const todayResSnap = await t.get(
        db.collection('reservations').where('date', '==', todayStr)
      );
      const matchingSeated = todayResSnap.docs.filter((d) => {
        const rd = d.data();
        if (!rd) return false;
        const matchesTable = parseTableIds(rd.tableNumber).includes(releasedTblId);
        const matchesResNo = Boolean(
          orderData?.reservationNo &&
          (d.id === orderData.reservationNo || rd.reservationNo === orderData.reservationNo)
        );
        return rd.status === 'seated' && (matchesTable || matchesResNo);
      });

      for (const resDoc of matchingSeated) {
        const resTables = parseTableIds(resDoc.data()?.tableNumber);
        const otherResTables = resTables.filter((tid) => tid !== releasedTblId);
        let allResTablesSettled = true;
        for (const siblingTbl of otherResTables) {
          const siblingSnap = await t.get(
            db.collection('orders').where('tableNumber', '==', siblingTbl).where('isPaid', '==', false)
          );
          const siblingUnpaid = siblingSnap.docs.filter(
            (d) => d.id !== id && d.data()?.status !== 'cancelled' && !d.data()?.isDeleted
          );
          if (siblingUnpaid.length > 0) {
            allResTablesSettled = false;
            break;
          }
        }
        if (allResTablesSettled) {
          reservationsToComplete.set(resDoc.id, db.collection('reservations').doc(resDoc.id));
        }
      }
    }

    // 2. ALL WRITES AFTER READS
    t.update(orderRef, orderUpdates);

    if (tableRef && shouldReleaseTable) {
      t.update(tableRef, {
        status: 'cleaning',
        preservedFor: '',
        preservedSource: null,
        cleaningStartedAt: nowIso,
      });
      tableReleased = true;
    }

    for (const resRef of reservationsToComplete.values()) {
      t.update(resRef, { status: 'completed', completedAt: nowIso });
      reservationsMutated = true;
    }

    if (checkoutRecord && typeof checkoutRecord === 'object') {
      const txId = `TX-${id}`;
      const checkoutRef = db.collection('checkouts').doc(txId);
      t.set(checkoutRef, {
        ...checkoutRecord,
        id: txId,
        orderId: id,
        checkoutTime: checkoutRecord.checkoutTime || nowIso,
      });
    }
  });

  if (tableReleased || reservationsMutated) {
    invalidateTablesOnlyCache();
  }
  if (reservationsMutated) {
    invalidateReservationsCache();
  }

  return { resolvedStatus };
}

export async function bulkCheckoutTransaction(
  db: Firestore,
  orderIds: string[],
  tableNumbers: any[] | undefined,
  sanitizedCheckout: {
    paymentMethod?: string;
    cashTendered?: number;
    changeAmount?: number;
    checkoutRecord?: any;
  }
): Promise<{ resolvedOrderStatuses: Record<string, string> }> {
  const { paymentMethod, cashTendered, changeAmount, checkoutRecord } = sanitizedCheckout;
  const resolvedOrderStatuses: Record<string, string> = {};
  let tablesMutated = false;
  let reservationsMutated = false;

  await db.runTransaction(async (transaction) => {
    tablesMutated = false;
    reservationsMutated = false;
    const todayStr = getTaipeiTimeComponents().dateStr;
    const tableSet = new Set<string>();
    if (Array.isArray(tableNumbers)) {
      tableNumbers.forEach((t) => {
        if (t && !isTakeoutTable(String(t))) {
          parseTableIds(String(t)).forEach((tid) => tableSet.add(tid));
        }
      });
    }

    // 1. ALL READS FIRST
    const orderRefs = orderIds.map((id) => db.collection('orders').doc(id));
    const orderDocs = await readDocsInTransaction(transaction, orderRefs);

    const reservationsToComplete = new Map<string, DocumentReference>();
    const tablesToClear: DocumentReference[] = [];
    const clearedTableIds = new Set<string>();
    const matchedResNos = new Set<string>();

    for (const orderDoc of orderDocs) {
      if (!orderDoc.exists) continue;
      const orderData = orderDoc.data();
      if (orderData?.tableNumber && !isTakeoutTable(String(orderData.tableNumber))) {
        parseTableIds(String(orderData.tableNumber)).forEach((tid) => tableSet.add(tid));
      }
      if (orderData?.reservationNo) {
        matchedResNos.add(String(orderData.reservationNo).trim());
      }
    }

    for (const tblId of tableSet) {
      if (!tblId) continue;
      const unpaidSnap = await transaction.get(
        db.collection('orders').where('tableNumber', '==', tblId).where('isPaid', '==', false)
      );
      const otherUnpaid = unpaidSnap.docs.filter(
        (doc) => !orderIds.includes(doc.id) && doc.data()?.status !== 'cancelled' && !doc.data()?.isDeleted
      );
      if (otherUnpaid.length === 0) {
        const tblRef = db.collection('tables').doc(tblId);
        const tblSnap = await transaction.get(tblRef);
        if (tblSnap.exists) {
          tablesToClear.push(tblRef);
          clearedTableIds.add(tblId);
        }
      }
    }

    if (clearedTableIds.size > 0 || matchedResNos.size > 0) {
      const todayResSnap = await transaction.get(
        db.collection('reservations').where('date', '==', todayStr)
      );
      const candidateResDocs = todayResSnap.docs.filter((d) => {
        const rd = d.data();
        if (!rd) return false;
        const isActiveStatus = ['seated', 'pending', 'confirmed', 'upcoming'].includes(String(rd.status || ''));
        if (!isActiveStatus) return false;
        const matchesResNo =
          matchedResNos.has(d.id) || (rd.reservationNo && matchedResNos.has(String(rd.reservationNo).trim()));
        const matchesClearedTable =
          rd.status === 'seated' &&
          parseTableIds(rd.tableNumber).some((tid) => clearedTableIds.has(tid));
        return matchesResNo || matchesClearedTable;
      });

      for (const resDoc of candidateResDocs) {
        const resTables = parseTableIds(resDoc.data()?.tableNumber);
        const uncheckedSiblings = resTables.filter((tid) => !clearedTableIds.has(tid));
        let allResTablesSettled = true;
        for (const siblingTbl of uncheckedSiblings) {
          const siblingSnap = await transaction.get(
            db.collection('orders').where('tableNumber', '==', siblingTbl).where('isPaid', '==', false)
          );
          const siblingUnpaid = siblingSnap.docs.filter(
            (d) => !orderIds.includes(d.id) && d.data()?.status !== 'cancelled' && !d.data()?.isDeleted
          );
          if (siblingUnpaid.length > 0) {
            allResTablesSettled = false;
            break;
          }
        }
        if (allResTablesSettled) {
          reservationsToComplete.set(resDoc.id, db.collection('reservations').doc(resDoc.id));
        }
      }
    }

    for (const resNo of matchedResNos) {
      const resQuery = await transaction.get(
        db.collection('reservations').where('reservationNo', '==', resNo)
      );
      if (!resQuery.empty) {
        for (const doc of resQuery.docs) {
          if (!reservationsToComplete.has(doc.id)) {
            reservationsToComplete.set(doc.id, db.collection('reservations').doc(doc.id));
          }
        }
      } else {
        const resRef = db.collection('reservations').doc(resNo);
        const resDoc = await transaction.get(resRef);
        if (resDoc.exists && !reservationsToComplete.has(resDoc.id)) {
          reservationsToComplete.set(resDoc.id, resRef);
        }
      }
    }

    // 2. ALL WRITES AFTER READS
    const nowIso = new Date().toISOString();
    for (const orderDoc of orderDocs) {
      if (!orderDoc.exists) continue;
      const id = orderDoc.id;
      const orderData = orderDoc.data();
      const { resolvedStatus, updates } = computeOrderCheckoutUpdates(
        orderData as any,
        { paymentMethod, cashTendered, changeAmount, isPaid: true },
        nowIso
      );
      resolvedOrderStatuses[id] = resolvedStatus;

      if (orderData?.isPaid || orderData?.status === 'paid' || orderData?.paymentStatus === 'paid') {
        continue;
      }

      transaction.update(orderDoc.ref, updates);
    }

    for (const resRef of reservationsToComplete.values()) {
      transaction.update(resRef, { status: 'completed', completedAt: nowIso });
      reservationsMutated = true;
    }

    for (const tableRef of tablesToClear) {
      transaction.update(tableRef, {
        status: 'cleaning',
        preservedFor: '',
        preservedSource: null,
        mergedWith: '',
        cleaningStartedAt: nowIso,
      });
      tablesMutated = true;
    }

    if (checkoutRecord && typeof checkoutRecord === 'object') {
      const sortedIds = [...orderIds].sort();
      const stableId = sortedIds.length > 0 ? sortedIds[0] : Date.now();
      const txId = `TX-bulk-${stableId}`;
      const checkoutRef = db.collection('checkouts').doc(txId);
      transaction.set(checkoutRef, {
        ...checkoutRecord,
        id: txId,
        checkoutTime: checkoutRecord.checkoutTime || nowIso,
      });
    }
  });

  if (tablesMutated || reservationsMutated) {
    invalidateTablesOnlyCache();
  }
  if (reservationsMutated) {
    invalidateReservationsCache();
  }

  return { resolvedOrderStatuses };
}
