import express from 'express';
import {
  orderCalculationService,
  checkRefundLogsGate,
  computeDishDeductions,
  VALID_ORDER_STATUSES,
  isOrderStatusTransitionRejected,
  computeOrderStatusUpdates,
} from '@sabay/shared';
import { validateRatingPayload } from '../../../../functions/src/validators';
import { getMappedTableId } from '../../../utils/tableUtils';
import type { OrderRouteContext } from '../orders';

export function registerOrderMutationsRoutes(app: express.Express, ctx: OrderRouteContext) {
  const {
    getLiveOrders,
    setLiveOrders,
    getLiveTables,
    getLiveMenu,
    getLivePrinterIp,
    getPrintLogs,
    calculatePromoDiscount,
    saveStateToDisk,
    ratingRateLimiter,
    getLiveStaffPin,
  } = ctx;

  const noopMiddleware: express.RequestHandler = (_req, _res, next) => next();
  const ratingLimiter = ratingRateLimiter || noopMiddleware;

  // 4. Rate Completed Order
  app.put('/api/orders/:id/rate', ratingLimiter, (req, res) => {
    const { id } = req.params;
    const validation = validateRatingPayload(req.body);
    if (!validation.isValid || !validation.sanitizedData) {
      return res.status(400).json({ error: validation.error || 'Rating must be a number between 1 and 5' });
    }

    const liveOrders = getLiveOrders();
    const order = liveOrders.find(o => o.id === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.rating !== undefined && order.rating !== null) {
      return res.status(409).json({ error: '此訂單已完成評價，無法重複修改' });
    }
    if (order.createdAt) {
      const createdMs = Date.parse(order.createdAt);
      if (Number.isFinite(createdMs) && Date.now() - createdMs > 24 * 60 * 60 * 1000) {
        return res.status(403).json({ error: '超過評價期限（訂單建立後 24 小時內），無法送出評價' });
      }
    }

    order.rating = validation.sanitizedData.rating;
    order.feedback = validation.sanitizedData.feedback;

    saveStateToDisk();
    res.json({ success: true, order });
  });

  // 5. Update Order Status
  app.put('/api/orders/:id/status', (req, res) => {
    const { id } = req.params;
    const { status } = req.body;

    const liveOrders = getLiveOrders();
    const liveTables = getLiveTables();
    const printLogs = getPrintLogs();
    const livePrinterIp = getLivePrinterIp();

    if (!status || !VALID_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ error: `無效的訂單狀態值: ${status}` });
    }

    const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (isOrderStatusTransitionRejected(order, status)) {
      return res.status(409).json({ error: `訂單已結帳或已取消 (${order.status})，不可變更為 ${status}` });
    }

    if (status === 'preparing' && (order.status === 'pending' || order.status === 'pending_kitchen_verification' || order.status === 'confirmed')) {
      const kitchenDetails = order.items.map(it => {
        const spec = [
          it.customization?.spiciness === 0 ? '不辣' : (it.customization?.spiciness === 1 ? '小辣' : (it.customization?.spiciness === 2 ? '中辣' : '泰辣(+10)')),
          it.customization?.noodleType === 'rice-noodle' ? '河粉' : (it.customization?.noodleType === 'vermicelli' ? '米線' : ''),
          it.customization?.soupBase === 'coconut-milk' ? '加椰奶(+50)' : '',
          it.customization?.notes ? `備註: ${it.customization.notes}` : '',
        ].filter(Boolean).join('/');
        const pName = it.name ? (typeof it.name === 'object' ? (it.name.zh || it.name.en || '未命名商品') : it.name) : '未命名商品';
        return `[ ] ${pName} x ${it.qty}份\n    【 ${spec} 】`;
      }).join('\n');

      const kitchenTicket = `
========================================
       沙貝燒烤 (廚房工作單)
       桌號: ${order.tableNumber} 桌
========================================
單號: ${order.id}
出單位址: ${livePrinterIp} (TCP/3000)
時間: ${new Date(order.createdAt).toLocaleTimeString()}
----------------------------------------
餐點菜單項目:
${kitchenDetails}
----------------------------------------
*請依序出餐後更新平板進度
========================================
      `;

      const customerDetails = order.items.map(it => {
        const pName = it.name ? (typeof it.name === 'object' ? (it.name.zh || it.name.en || '未命名商品') : it.name) : '未命名商品';
        return `  ${pName} x${it.qty}  $${it.price * it.qty}`;
      }).join('\n');

      const customerTicket = `
========================================
       沙貝燒烤 (顧客點餐菜單明細單)
       桌號: ${order.tableNumber} 桌
========================================
單號: ${order.id}
出單位址: ${livePrinterIp} (TCP/3000)
付費方式: ${order.paymentMethod.toUpperCase()} (貴賓會員: ${order.isMember ? '是' : '否'})
時間: ${new Date(order.createdAt).toLocaleTimeString()}
----------------------------------------
餐點明細:
${customerDetails}
----------------------------------------
小計: $${order.subtotal}
服務費(10%): $${order.serviceCharge}
親享總計: $${order.total}
========================================
*感謝您的光臨，請至櫃檯完成買單。
      `;

      printLogs.push({
        id: `pr-${Date.now()}-k`,
        timestamp: new Date().toLocaleTimeString(),
        content: kitchenTicket.trim(),
        orderId: order.id,
        type: 'kitchen',
      });

      printLogs.push({
        id: `pr-${Date.now()}-c`,
        timestamp: new Date().toLocaleTimeString(),
        content: customerTicket.trim(),
        orderId: order.id,
        type: 'customer',
      });
    }

    if (status === 'confirmed' && order.status !== 'confirmed' && !(order as any).inventoryDeducted) {
      const liveMenu = getLiveMenu();
      const qtyMap: Record<string, number> = {};
      (order.items || []).forEach(it => {
        if (it?.menuItemId) {
          qtyMap[it.menuItemId] = (qtyMap[it.menuItemId] || 0) + (Number(it.qty) || 1);
        }
      });
      const dishDocs = Object.keys(qtyMap).map(dishId => {
        const menuItem = liveMenu.find(m => m.id === dishId);
        return {
          exists: Boolean(menuItem),
          id: dishId,
          ref: menuItem,
          data: () => menuItem,
        };
      });
      for (const { ref, updates } of computeDishDeductions(dishDocs, qtyMap)) {
        if (ref) Object.assign(ref, updates);
      }
      (order as any).inventoryDeducted = true;
    }

    const nowIso = new Date().toISOString();
    Object.assign(order, computeOrderStatusUpdates(order, status, nowIso));

    if (status === 'preparing' && order.tableNumber) {
      const tblId = String(order.tableNumber).trim();
      const tb = liveTables.find(t => t.id.toString().trim() === tblId);
      if (tb) {
        tb.status = 'in_use';
      }
    }

    saveStateToDisk();
    res.json(order);
  });

  // 6. Clear All Orders
  app.delete('/api/orders', (_req, res) => {
    setLiveOrders([]);
    saveStateToDisk();
    res.json({ success: true, message: 'All orders cleared successfully' });
  });

  // 7. Delete Order by ID
  app.delete('/api/orders/:id', (req, res) => {
    const { id } = req.params;
    const liveOrders = getLiveOrders();
    const index = liveOrders.findIndex(o => o.id === id);
    if (index === -1) {
      return res.status(404).json({ error: 'Order not found' });
    }
    const deletedOrder = liveOrders.splice(index, 1)[0] as any;
    const reason = req.body?.reason || 'Cashier manual deletion';
    const operatorId = (req as any).staffUser?.uid || req.body?.operatorId || 'cashier_terminal';

    deletedOrder.status = 'cancelled';
    deletedOrder.isDeleted = true;
    deletedOrder.deletedAt = new Date().toISOString();
    deletedOrder.deletionReason = reason;
    deletedOrder.cancelledBy = operatorId;

    saveStateToDisk();
    res.json({
      success: true,
      message: `Successfully deleted order #${deletedOrder.id}`,
      orderId: id,
      order: deletedOrder,
    });
  });

  // 7.5 Bulk Delete Orders
  app.post('/api/orders/bulk-delete', (req, res) => {
    const { thresholdDate } = req.body;
    if (!thresholdDate || typeof thresholdDate !== 'string') {
      return res.status(400).json({ error: '無效的截止日期格式 (thresholdDate is required)' });
    }

    const liveOrders = getLiveOrders();
    const initialLength = liveOrders.length;
    const newOrders = liveOrders.filter(o => o.createdAt >= thresholdDate);
    setLiveOrders(newOrders);
    saveStateToDisk();

    res.json({
      success: true,
      deletedCount: initialLength - newOrders.length,
    });
  });

  // 7.6 Admin Batch Delete Orders
  const localBatchDeleteKeys = new Map<string, number>();
  app.post('/api/admin/orders/batch-delete', (req, res) => {
    const targetDate = typeof req.body?.targetDate === 'string' ? req.body.targetDate.trim() : '';
    const idempotencyKey = typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey.trim() : '';
    const rawPin = req.headers?.['x-staff-pin'] || req.headers?.['X-Staff-PIN'];
    const staffPin = typeof rawPin === 'string' ? rawPin.trim() : '';

    if (!targetDate) {
      return res.status(400).json({ error: 'Missing targetDate' });
    }
    if (!idempotencyKey) {
      return res.status(400).json({ error: 'Missing idempotency key' });
    }
    if (getLiveStaffPin) {
      const expectedPin = getLiveStaffPin();
      if (!staffPin) {
        return res.status(401).json({ error: 'Missing staff PIN' });
      }
      if (staffPin !== expectedPin) {
        return res.status(401).json({ error: 'Invalid staff PIN' });
      }
    }
    if (localBatchDeleteKeys.has(idempotencyKey)) {
      return res.json({ success: true, deletedCount: localBatchDeleteKeys.get(idempotencyKey) || 0, cached: true });
    }

    const liveOrders = getLiveOrders();
    const initialLength = liveOrders.length;
    const retainedOrders = liveOrders.filter(o => (o.createdAt || '') >= targetDate);
    const deletedCount = initialLength - retainedOrders.length;
    setLiveOrders(retainedOrders);
    localBatchDeleteKeys.set(idempotencyKey, deletedCount);
    saveStateToDisk();

    return res.json({ success: true, deletedCount });
  });

  // 8. Update Table Number
  app.put('/api/orders/:id/table-number', (req, res) => {
    const { id } = req.params;
    const { tableNumber } = req.body;

    if (tableNumber === undefined || tableNumber === null) {
      return res.status(400).json({ error: 'Table number is required / 桌號值不可為空' });
    }

    const liveOrders = getLiveOrders();
    const liveTables = getLiveTables();
    const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found / 找不到此訂單' });
    }

    let mappedTableNumber = String(tableNumber).trim();
    if (liveTables && liveTables.length > 0) {
      mappedTableNumber = getMappedTableId(mappedTableNumber, liveTables);
    }
    order.tableNumber = mappedTableNumber;
    saveStateToDisk();
    res.json({ success: true, order });
  });

  // 9. Update Quick Notes
  app.put('/api/orders/:id/quick-notes', (req, res) => {
    const { id } = req.params;
    const { quickNotes } = req.body;

    const liveOrders = getLiveOrders();
    const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found / 找不到此訂單' });
    }

    order.quickNotes = quickNotes !== undefined ? String(quickNotes).trim() : '';
    saveStateToDisk();
    res.json({ success: true, order });
  });

  // 10. Flag Order
  app.put('/api/orders/:id/flag', (req, res) => {
    const { id } = req.params;
    const { isFlagged, flagReason } = req.body;

    const liveOrders = getLiveOrders();
    const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found / 找不到此訂單' });
    }

    order.isFlagged = isFlagged !== undefined ? !!isFlagged : false;
    order.flagReason = flagReason !== undefined ? String(flagReason).trim() : '';
    saveStateToDisk();
    res.json({ success: true, order });
  });

  // 15. Modify Order Items (Hardened with Paid/Cancelled Lockout)
  app.put('/api/orders/:id/items', (req, res) => {
    const { id } = req.params;
    const { items, refundLogs, expectedVersion } = req.body;

    const liveOrders = getLiveOrders();
    const liveMenu = getLiveMenu();
    const order = liveOrders.find(o => o.id === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const currentVersion = order.version || 0;
    if (typeof expectedVersion === 'number' && expectedVersion < currentVersion) {
      return res.status(409).json({ error: '訂單已被其他裝置更新，請重新載入後再修改餐點。', currentOrder: order });
    }

    const gateCheck = checkRefundLogsGate(order.status, order.isPaid, refundLogs);
    if (gateCheck.isLocked) {
      return res.status(409).json({ error: gateCheck.errorMessage });
    }
    const isPaidOrCancelled = order.status === 'paid' || order.status === 'cancelled' || order.isPaid;
    if (isPaidOrCancelled) {
      for (const log of refundLogs) {
        if (!log.id || !log.timestamp || typeof log.totalDiff !== 'number' || !log.type) {
          return res.status(400).json({ error: '退換核銷紀錄格式錯誤 (Refund Log Schema Invalid)。' });
        }
      }
    }

    order.items = items;
    if (refundLogs) {
      order.refundLogs = refundLogs;
    }

    const verifiedItems = order.items.map((it: any) => {
      const origP = (it as any).originalPrice !== undefined ? Number((it as any).originalPrice) : null;
      const basePrice = origP !== null ? origP : (Number(it.price) || 0);

      const unitPrice = orderCalculationService.computeOrderItemUnitPrice(it, liveMenu);
      return {
        ...it,
        price: unitPrice,
        originalPrice: basePrice,
      };
    });
    order.items = verifiedItems;

    const promoDiscount = calculatePromoDiscount(verifiedItems);
    const verifiedPricing = orderCalculationService.calculateOrderPricing({
      items: verifiedItems,
      paymentMethod: order.paymentMethod,
      discount: promoDiscount,
      isPaid: false,
    } as any, liveMenu);

    order.subtotal = verifiedPricing.subtotal;
    (order as any).discount = verifiedPricing.discount;
    order.serviceCharge = verifiedPricing.serviceCharge;
    order.total = verifiedPricing.total;

    if (['pending', 'confirmed', 'preparing'].includes(order.status)) {
      order.status = 'pending_kitchen_verification';
    }

    order.version = currentVersion + 1;
    (order as any).updatedAt = new Date().toISOString();

    saveStateToDisk();
    res.json(order);
  });
}
