import express from 'express';
import { doc, setDoc } from 'firebase/firestore';
import {
  orderCalculationService,
  computeOrderCheckoutUpdates,
  parseTableIds,
} from '@sabay/shared';
import { validateCheckoutPayload } from '../../../../functions/src/validators';
import { isTakeoutTable } from '../../../utils/tableUtils';
import type { OrderRouteContext } from './types';

let lastCashDrawerOpenTime = 0; // G-12: Cash drawer debounce flag

export function registerOrderCheckoutRoutes(app: express.Express, ctx: OrderRouteContext) {
  const {
    getLiveOrders,
    getLiveTables,
    getLiveMenu,
    getLiveReservations,
    getLivePrinterSettings,
    getPrintLogs,
    getFirestoreDb,
    getTaiwanDateString,
    triggerCashDrawerOpen,
    saveStateToDisk,
  } = ctx;

  // 11. Checkout Single Order
  app.put('/api/orders/:id/checkout', async (req, res) => {
    const { id } = req.params;
    const { paymentMethod, isPaid } = req.body;

    const validation = validateCheckoutPayload(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const liveOrders = getLiveOrders();
    const liveTables = getLiveTables();
    const liveReservations = getLiveReservations();
    const livePrinterSettings = getLivePrinterSettings();
    const printLogs = getPrintLogs();
    const firestoreDb = getFirestoreDb();

    const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.isPaid) {
      console.log(`[Idempotency Check] Order #${id} is already checked out/paid. Returning order without modifications.`);
      return res.json(order);
    }

    if (paymentMethod !== undefined) {
      order.paymentMethod = paymentMethod;
    }

    const pricing = orderCalculationService.calculateOrderPricing(order as any, getLiveMenu());
    order.subtotal = pricing.subtotal;
    order.serviceCharge = pricing.serviceCharge;
    (order as any).discount = pricing.discount;
    order.total = pricing.total;

    const nowIso = new Date().toISOString();
    const markPaid = isPaid !== undefined ? !!isPaid : true;
    const { updates: checkoutUpdates } = computeOrderCheckoutUpdates(
      order,
      { paymentMethod: order.paymentMethod, isPaid: markPaid },
      nowIso
    );
    Object.assign(order, checkoutUpdates);

    if (order.tableNumber) {
      const tblId = String(order.tableNumber).trim();
      const tb = liveTables.find(t => t.id.toString().trim() === tblId);
      let tableSettled = false;
      if (tb) {
        if (order.isPaid) {
          if (!isTakeoutTable(tblId) && tblId !== '') {
            const unpaidSiblings = liveOrders.filter(o =>
              parseTableIds(o.tableNumber).includes(tblId) && !o.isPaid && o.status !== 'cancelled' && !o.isDeleted && o.id !== id
            );
            if (unpaidSiblings.length === 0) {
              tb.status = 'cleaning';
              tb.preservedFor = '';
              tb.preservedSource = undefined;
              tb.cleaningStartedAt = new Date().toISOString();
              tableSettled = true;
            }
          } else {
            tb.status = 'available';
            tb.preservedFor = '';
            tb.preservedSource = undefined;
            tb.cleaningStartedAt = null;
          }
        } else {
          tb.status = 'pending_checkout';
        }
      }
      if (order.isPaid && tableSettled) {
        const todayStr = getTaiwanDateString();
        for (const r of liveReservations) {
          const isMatchedResNo = Boolean(order.reservationNo && (r.id === order.reservationNo || (r as any).reservationNo === order.reservationNo));
          const resTables = parseTableIds(r.tableNumber);
          const isMatchedSeated = r.status === 'seated' && r.date === todayStr && resTables.includes(tblId);
          if (!isMatchedResNo && !isMatchedSeated) continue;

          const hasUnpaidOnAnyTable = resTables.some(rTbl =>
            liveOrders.some(o =>
              parseTableIds(o.tableNumber).includes(rTbl) && !o.isPaid && o.status !== 'cancelled' && !o.isDeleted && o.id !== id
            )
          );
          if (!hasUnpaidOnAnyTable) {
            r.status = 'completed';
            if (firestoreDb) {
              setDoc(doc(firestoreDb, 'reservations', r.id), r).catch(err => console.error('[Firebase] Failed to complete checkout reservation:', err));
            }
          }
        }
      }
    }

    saveStateToDisk();

    let drawerLog = '';
    const nowMs = Date.now();
    const isDrawerDebounced = nowMs - lastCashDrawerOpenTime < 3000;

    if (order.isPaid && livePrinterSettings?.bill?.cashDrawerEnabled) {
      if (order.paymentMethod !== 'cash') {
        console.log(`[Cash Drawer] Skipped opening drawer for order #${order.id} (Payment method: ${order.paymentMethod})`);
      } else if (!isDrawerDebounced) {
        lastCashDrawerOpenTime = nowMs;
        try {
          const drawerRes = await triggerCashDrawerOpen(livePrinterSettings.bill);
          drawerLog = drawerRes.log;
          printLogs.push({
            id: `pr-${Date.now()}-drawer-checkout`,
            timestamp: new Date().toLocaleTimeString(),
            content: `========================================\n         SABAY BBQ 結帳自動開啟收銀抽屜\n========================================\n觸發來源: 訂單 [${order.id}] 結帳完成\n實體埠口: ${livePrinterSettings.bill.usbPort || 'USB002'}\n執行日誌:\n${drawerLog}\n========================================`,
            orderId: order.id,
            type: 'customer',
          });
        } catch (drawerErr) {
          console.error('[Cash Drawer Error]', drawerErr);
        }
      }
    }

    res.json({ ...order, drawerLog });
  });

  // 12. Bulk Checkout (多單合併原子結帳)
  app.post('/api/orders/bulk-checkout', async (req, res) => {
    const { orderIds, tableNumbers, paymentMethod, cashTendered, changeAmount } = req.body;
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ error: 'orderIds 必須為非空陣列' });
    }

    const validation = validateCheckoutPayload(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }
    const sanitizedCheckoutRecord = validation.sanitizedData?.checkoutRecord;

    const liveOrders = getLiveOrders();
    const liveTables = getLiveTables();
    const liveReservations = getLiveReservations();
    const livePrinterSettings = getLivePrinterSettings();
    const printLogs = getPrintLogs();
    const firestoreDb = getFirestoreDb();

    try {
      const resolvedOrderStatuses: Record<string, string> = {};
      const tableSet = new Set<string>();

      if (Array.isArray(tableNumbers)) {
        tableNumbers.forEach(t => {
          if (t && !isTakeoutTable(String(t))) {
            tableSet.add(String(t).trim());
          }
        });
      }

      const ordersToCheckout = [];
      for (const id of orderIds) {
        const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
        if (!order) {
          return res.status(404).json({ error: `找不到訂單 ${id}，請重新整理後重試。` });
        }
        ordersToCheckout.push(order);
      }

      const bulkNowIso = new Date().toISOString();
      for (const order of ordersToCheckout) {
        const id = order.id;
        const { resolvedStatus, updates: checkoutUpdates } = computeOrderCheckoutUpdates(
          order,
          { paymentMethod, cashTendered, changeAmount, isPaid: true },
          bulkNowIso
        );
        resolvedOrderStatuses[id] = resolvedStatus;
        Object.assign(order, checkoutUpdates);

        const pricing = orderCalculationService.calculateOrderPricing(order as any, getLiveMenu());
        order.subtotal = pricing.subtotal;
        order.serviceCharge = pricing.serviceCharge;
        (order as any).discount = pricing.discount;
        order.total = pricing.total;

        if (order.tableNumber && !isTakeoutTable(String(order.tableNumber))) {
          parseTableIds(String(order.tableNumber)).forEach((tid) => tableSet.add(tid));
        }
      }

      const clearedTableIds = new Set<string>();
      for (const tblId of tableSet) {
        const tb = liveTables.find(t => t.id.toString().trim() === tblId);
        if (tb) {
          const hasOtherUnpaid = liveOrders.some(o =>
            parseTableIds(o.tableNumber).includes(tblId) &&
            !o.isPaid &&
            o.status !== 'cancelled' &&
            !o.isDeleted &&
            !orderIds.includes(o.id)
          );

          if (!hasOtherUnpaid) {
            tb.status = 'cleaning';
            tb.preservedFor = '';
            tb.preservedSource = undefined;
            tb.mergedWith = '';
            tb.cleaningStartedAt = new Date().toISOString();
            clearedTableIds.add(tblId);
          }
        }
      }

      const todayStr = getTaiwanDateString();
      const linkedResNos = new Set(
        orderIds
          .map((oid) => liveOrders.find((o) => o.id === oid)?.reservationNo)
          .filter((n): n is string => Boolean(n))
      );
      for (const r of liveReservations) {
        const resTables = parseTableIds(r.tableNumber);
        const matchesResNo = linkedResNos.has(r.id) || (r.reservationNo ? linkedResNos.has(r.reservationNo) : false);
        const matchesClearedSeated =
          r.status === 'seated' &&
          r.date === todayStr &&
          resTables.some((tid) => clearedTableIds.has(tid));
        if (!matchesResNo && !matchesClearedSeated) continue;

        const hasUnpaidOnAnyTable = resTables.some((rTbl) =>
          liveOrders.some(
            (o) =>
              parseTableIds(o.tableNumber).includes(rTbl) &&
              !o.isPaid &&
              o.status !== 'cancelled' &&
              !o.isDeleted &&
              !orderIds.includes(o.id)
          )
        );
        if (!hasUnpaidOnAnyTable) {
          r.status = 'completed';
          if (firestoreDb) {
            setDoc(doc(firestoreDb, 'reservations', r.id), r).catch((err) =>
              console.error('[Firebase] Failed to complete bulk checkout reservation:', err)
            );
          }
        }
      }

      saveStateToDisk();

      let drawerLog = '';
      const nowMs = Date.now();
      const isDrawerDebounced = nowMs - lastCashDrawerOpenTime < 3000;
      const actualPaymentMethod = paymentMethod || 'cash';

      if (livePrinterSettings?.bill?.cashDrawerEnabled) {
        if (actualPaymentMethod !== 'cash') {
          console.log(`[Cash Drawer] Skipped opening drawer for bulk checkout [${orderIds.join(', ')}] (Payment method: ${actualPaymentMethod})`);
        } else if (!isDrawerDebounced) {
          lastCashDrawerOpenTime = nowMs;
          try {
            const drawerRes = await triggerCashDrawerOpen(livePrinterSettings.bill);
            drawerLog = drawerRes.log;
            printLogs.push({
              id: `pr-${Date.now()}-drawer-bulk`,
              timestamp: new Date().toLocaleTimeString(),
              content: `========================================\n         SABAY BBQ 批次結帳自動開啟收銀抽屜\n========================================\n觸發來源: 批次訂單 [${orderIds.join(', ')}]\n實體埠口: ${livePrinterSettings.bill.usbPort || 'USB002'}\n執行日誌:\n${drawerLog}\n========================================`,
              orderId: orderIds.join(','),
              type: 'customer',
            });
          } catch (drawerErr) {
            console.error('[Bulk Cash Drawer Error]', drawerErr);
          }
        }
      }

      res.json({
        success: true,
        processedCount: orderIds.length,
        orderIds,
        resolvedOrderStatuses,
        checkoutId: sanitizedCheckoutRecord?.id,
        drawerLog,
      });
    } catch (error: any) {
      const errorId = `err_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
      console.error(`[bulk-checkout error] [${errorId}]`, error);
      res.status(500).json({ error: '批次結帳處理失敗', errorId });
    }
  });
}
