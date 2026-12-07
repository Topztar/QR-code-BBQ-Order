import express from 'express';
import { doc, setDoc } from 'firebase/firestore';
import { Order, OrderItem, MenuItem, TableConfig, Reservation } from '../../types';
import {
  orderCalculationService,
  checkItemCompleteConcurrency,
  checkRefundLogsGate,
  computeDishDeductions,
  VALID_ORDER_STATUSES,
  isOrderStatusTransitionRejected,
  computeOrderStatusUpdates,
  computeOrderCheckoutUpdates,
  computeOrderItemCompletionUpdates,
  parseTableIds,
  validateTakeoutPickupTime,
} from '@sabay/shared';
import { validateOrderPayload, validateCheckoutPayload, validateRatingPayload } from '../../../functions/src/validators';
import { isLocalStaffRequest } from './staff';

export interface OrderRouteContext {
  getLiveOrders: () => Order[];
  setLiveOrders: (orders: Order[]) => void;
  getLiveTables: () => TableConfig[];
  getLiveMenu: () => MenuItem[];
  getLiveReservations: () => Reservation[];
  getLivePrinterIp: () => string;
  getLivePrinterSettings: () => any;
  getPrintLogs: () => any[];
  getFirestoreDb: () => any;
  isStoreOpen: () => boolean;
  getTaiwanDateString: () => string;
  calculatePromoDiscount: (items: any[]) => number;
  triggerCashDrawerOpen: (settings: any) => Promise<{ success: boolean; log: string }>;
  saveStateToDisk: () => void;
  orderRateLimiter?: express.RequestHandler;
  ratingRateLimiter?: express.RequestHandler;
  historyRateLimiter?: express.RequestHandler;
  getLiveIngredients?: () => any[];
  getInventoryLogs?: () => any[];
  getLiveStaffPin?: () => string;
  getLiveOperatingHours?: () => any[];
  getLiveRestDays?: () => string[];
  getLiveServicePaused?: () => boolean;
}

import { getMappedTableId, isTakeoutTable } from '../../utils/tableUtils';

const localIdempotencyKeys = new Map<string, { orderId: string, expiresAt: number }>();
let lastCashDrawerOpenTime = 0; // G-12: Cash drawer debounce flag

export function registerOrdersRoutes(app: express.Express, ctx: OrderRouteContext) {
  const {
    getLiveOrders,
    setLiveOrders,
    getLiveTables,
    getLiveMenu,
    getLiveReservations,
    getLivePrinterIp,
    getLivePrinterSettings,
    getPrintLogs,
    getFirestoreDb,
    isStoreOpen,
    getTaiwanDateString,
    calculatePromoDiscount,
    triggerCashDrawerOpen,
    saveStateToDisk,
    orderRateLimiter,
    ratingRateLimiter,
    historyRateLimiter,
    getLiveIngredients,
    getInventoryLogs,
    getLiveStaffPin,
    getLiveOperatingHours,
    getLiveRestDays,
    getLiveServicePaused,
  } = ctx;

  const noopMiddleware: express.RequestHandler = (_req, _res, next) => next();
  const rateLimiter = orderRateLimiter || noopMiddleware;
  const ratingLimiter = ratingRateLimiter || noopMiddleware;
  const historyLimiter = historyRateLimiter || noopMiddleware;

  // 1. History Check
  app.get('/api/orders/history-check', historyLimiter, (req, res) => {
    try {
      const { tableNumber, memberName } = req.query;
      const tableStr = tableNumber ? String(tableNumber).trim() : '';
      const memberStr = memberName ? String(memberName).trim() : '';
      const liveOrders = getLiveOrders();

      const hasUnpaidBillOnTable = tableStr
        ? Array.isArray(liveOrders) && liveOrders.some(o => o && o.tableNumber === tableStr && !o.isPaid)
        : false;

      const hasPastOrders = memberStr
        ? (Array.isArray(liveOrders) && liveOrders.some(o => o && o.customerName === memberStr)) ||
        memberStr === '沙貝泰烤老饕' ||
        memberStr === 'VIP Member'
        : false;

      res.json({
        hasUnpaidBillOnTable,
        hasPastOrders
      });
    } catch (error) {
      console.error('[Sabay Server] Error in /api/orders/history-check:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        hasUnpaidBillOnTable: false,
        hasPastOrders: false
      });
    }
  });

  // 2. Get All Orders
  app.get('/api/orders', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    const includeDeleted = req.query?.includeDeleted === 'true';
    const liveOrders = getLiveOrders();
    res.json(includeDeleted ? liveOrders : liveOrders.filter((o: any) => !o?.isDeleted));
  });

  // 2.5 Export Historical Completed Orders (Local Dev Parity with Cloud Functions)
  app.get('/api/orders/export', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 90);
    const thresholdIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const exported = getLiveOrders()
      .filter(
        (o) =>
          o &&
          !o.isDeleted &&
          (o.status === 'completed' || o.status === 'paid') &&
          (o.createdAt || '') >= thresholdIso
      )
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    res.json({ orders: exported, count: exported.length, days });
  });

  // 3. Place New Order
  app.post('/api/orders', rateLimiter, (req, res) => {
    const valResult = validateOrderPayload(req.body);
    if (!valResult.isValid) {
      return res.status(400).json({ error: valResult.error });
    }
    const safePayload = valResult.sanitizedData || req.body;

    const {
      tableNumber,
      customerName,
      customerPhone,
      customerAvatar,
      paymentMethod,
      isMember,
      guestCount,
      clientOrderId,
      reservationNo,
      reservationDate,
      reservationTime,
      pickupTime,
      pickupDate,
      takeoutInfo,
      source: rawSource,
      utm_medium,
      notificationSent
    } = safePayload;
    // Replace items with sanitized ones to ensure qty/quantity are parsed
    const sanitizedItems = safePayload.items;

    // Enforce staff auth for privileged POS order source (parity with Cloud Functions)
    const PUBLIC_ORDER_SOURCES = new Set(['direct', 'google_business', 'qr', 'online_order']);
    const isStaffReq = isLocalStaffRequest(req);
    let source = rawSource || 'direct';
    if (!isStaffReq) {
      if (source === 'pos') {
        return res.status(403).json({ error: '未授權存取：POS 訂單來源僅限已授權員工使用' });
      }
      if (!PUBLIC_ORDER_SOURCES.has(source)) {
        source = 'direct';
      }
    }

    const liveOrders = getLiveOrders();
    const liveTables = getLiveTables();
    const liveMenu = getLiveMenu();
    const liveReservations = getLiveReservations();

    // Clean up expired idempotency keys
    const now = Date.now();
    for (const [key, val] of localIdempotencyKeys.entries()) {
      if (now > val.expiresAt) {
        localIdempotencyKeys.delete(key);
      }
    }

    if (clientOrderId) {
      if (localIdempotencyKeys.has(clientOrderId)) {
        const entry = localIdempotencyKeys.get(clientOrderId)!;
        const existing = liveOrders.find(o => o.id === entry.orderId);
        if (existing) {
          console.log(`[Idempotency check] Duplicate order detected for clientOrderId ${clientOrderId}. Returning existing order #${existing.id}`);
          return res.status(201).json(existing);
        }
      }
      
      const existingInOrders = liveOrders.find(o => o.clientOrderId === clientOrderId);
      if (existingInOrders) {
        localIdempotencyKeys.set(clientOrderId, {
          orderId: existingInOrders.id,
          expiresAt: Date.now() + 24 * 60 * 60 * 1000
        });
        console.log(`[Idempotency check] Duplicate order detected for clientOrderId ${clientOrderId} (fallback). Returning existing order #${existingInOrders.id}`);
        return res.status(201).json(existingInOrders);
      }
    }

    let mappedTableNumber = String(tableNumber || '1').trim();
    if (liveTables && liveTables.length > 0) {
      mappedTableNumber = getMappedTableId(mappedTableNumber, liveTables);
    }

    // Strictly verify reservationNo against liveReservations before granting closed-hours / pause exemptions
    const ACTIVE_RES_STATUSES = new Set(['pending', 'confirmed', 'upcoming', 'seated']);
    const isTakeoutOrder = !!(takeoutInfo || isTakeoutTable(mappedTableNumber));
    const isVerifiedReservationOrder = Boolean(
      reservationNo &&
      liveReservations.some(
        (r) =>
          (r.id === reservationNo || (r as any).reservationNo === reservationNo) &&
          ACTIVE_RES_STATUSES.has(String(r.status || ''))
      )
    );

    if (getLiveServicePaused?.() && !isVerifiedReservationOrder) {
      return res.status(503).json({ error: 'PAUSED:廚房目前暫停接單中，請稍候再試或洽現場服務人員。' });
    }

    // Enforce SSOT operating-hours pickup time validation whenever a scheduled pickup time is supplied
    let resolvedPickupTime = takeoutInfo?.pickupTime || pickupTime || undefined;
    let resolvedPickupDate = takeoutInfo?.pickupDate || pickupDate || undefined;
    if (resolvedPickupTime) {
      const pickupValidation = validateTakeoutPickupTime(
        {
          operatingHours: getLiveOperatingHours ? getLiveOperatingHours() : undefined,
          restDays: getLiveRestDays ? getLiveRestDays() : undefined,
          servicePaused: getLiveServicePaused ? getLiveServicePaused() : false,
        },
        resolvedPickupTime,
        { pickupDate: resolvedPickupDate }
      );
      if (!pickupValidation.isValid) {
        return res.status(400).json({
          error: pickupValidation.error || '預計取餐時間不在營業時段內，請重新選擇有效取餐時段',
        });
      }
      if (pickupValidation.resolvedDate && !resolvedPickupDate) {
        resolvedPickupDate = pickupValidation.resolvedDate;
      }
    }

    if (!isVerifiedReservationOrder && !isTakeoutOrder && !isStoreOpen()) {
      return res.status(403).json({ error: '目前非廚房接單供餐時間（廚房接單時段依排程設定，門市實體營業時間請參閱公告），系統暫不開放下單點餐！' });
    }

    // validateOrderPayload already ensures items is non-empty array

    // Validate that each ordered item's MenuItem is available (not sold out)
    const todayStr = getTaiwanDateString();
    const unavailableItems: string[] = [];
    for (const orderItem of sanitizedItems) {
      const dish = liveMenu.find(m => m.id === orderItem.menuItemId);
      if (!dish) {
        unavailableItems.push(orderItem.name?.zh || '未知菜品');
      } else {
        let isAvailable = dish.available ?? true;
        if (dish.soldOutType === 'permanent') {
          isAvailable = false;
        } else if (dish.soldOutType === 'daily') {
          if (dish.soldOutDate === todayStr) {
            isAvailable = false;
          } else {
            isAvailable = true;
          }
        } else if (dish.available === false) {
          isAvailable = false;
        }

        if (dish.trackInventory && typeof dish.inventoryCount === 'number' && dish.inventoryCount <= 0) {
          isAvailable = false;
        }

        if (!isAvailable) {
          const dishName = typeof dish.name === 'object' ? (dish.name.zh || dish.name.en || dish.id) : dish.name;
          unavailableItems.push(dishName);
        }
      }
    }

    if (unavailableItems.length > 0) {
      return res.status(400).json({
        error: '抱歉，以下餐點目前已售罄/暫不供應，請重新調整您的點餐內容：' + unavailableItems.join(', '),
        itemUnavailable: true
      });
    }

    // Calculation parameters
    let subtotal = 0;
    const processedItems = (sanitizedItems as OrderItem[]).map((item, index) => {
      const finalItemPrice = orderCalculationService.computeOrderItemUnitPrice(item, liveMenu);
      const itemCost = finalItemPrice * item.qty;
      subtotal += itemCost;

      return {
        ...item,
        id: `oi-${Date.now()}-${index}`,
        price: finalItemPrice
      };
    });

    const promoDiscount = calculatePromoDiscount(processedItems);
    const verifiedPricing = orderCalculationService.calculateOrderPricing(
      {
        items: processedItems,
        paymentMethod,
        discount: promoDiscount,
        isPaid: false
      },
      liveMenu
    );
    const serviceCharge = verifiedPricing.serviceCharge;
    const total = verifiedPricing.total;

    // Sequentially secure order ID auto-increment to prevent ID conflicts under concurrent multi-user workloads
    let nextSeq = liveOrders.length + 1;
    let proposedId = `LM-${1000 + nextSeq}`;
    while (liveOrders.some(o => o.id === proposedId)) {
      nextSeq++;
      proposedId = `LM-${1000 + nextSeq}`;
    }

    const finalTakeoutInfo = takeoutInfo
      ? {
          ...takeoutInfo,
          ...(resolvedPickupTime ? { pickupTime: resolvedPickupTime } : {}),
          ...(resolvedPickupDate ? { pickupDate: resolvedPickupDate } : {}),
        }
      : undefined;

    const newOrder: Order = {
      id: proposedId,
      tableNumber: mappedTableNumber,
      items: processedItems,
      subtotal,
      discount: promoDiscount,
      serviceCharge,
      total,
      status: source === 'pos' ? 'pending_kitchen_verification' : 'pending',
      kdsStatus: 'pending',
      kdsCompleted: false,
      paymentStatus: 'unpaid',
      isPaid: false,
      isDeleted: false,
      createdAt: new Date().toISOString(),
      customerName: customerName || finalTakeoutInfo?.customerName || '現場貴賓',
      customerPhone: customerPhone || finalTakeoutInfo?.phone || undefined,
      customerAvatar: customerAvatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&h=120&q=80',
      paymentMethod: paymentMethod || 'cash',
      isMember: !!isMember,
      guestCount: guestCount || 2,
      clientOrderId: clientOrderId || undefined,
      reservationNo: reservationNo || undefined,
      reservationDate: reservationDate || undefined,
      reservationTime: reservationTime || undefined,
      pickupTime: resolvedPickupTime,
      pickupDate: resolvedPickupDate,
      takeoutInfo: finalTakeoutInfo,
      source: source || 'direct',
      utm_medium: utm_medium || undefined,
      notificationSent: !!notificationSent
    };

    liveOrders.push(newOrder);

    // Ingredient deductions for local server
    if (getLiveIngredients && getInventoryLogs) {
      const liveIngredients = getLiveIngredients();
      const inventoryLogs = getInventoryLogs();
      const ingredientDeductions: Record<string, number> = {};
      
      processedItems.forEach(item => {
         const menuItem = liveMenu.find(m => m.id === item.menuItemId);
         if (menuItem?.recipe && Array.isArray(menuItem.recipe)) {
           menuItem.recipe.forEach((r: any) => {
             const qty = (item.qty || 1) * (Number(r.amount) || 0);
             if (qty > 0 && r.ingredientId) {
               ingredientDeductions[r.ingredientId] = (ingredientDeductions[r.ingredientId] || 0) + qty;
             }
           });
         }
      });
      
      Object.keys(ingredientDeductions).forEach(ingredientId => {
        const deduction = ingredientDeductions[ingredientId];
        const ingredient = liveIngredients.find(ig => ig.id === ingredientId);
        if (ingredient && deduction > 0) {
          ingredient.stock = Math.round((ingredient.stock - deduction) * 100) / 100;
          inventoryLogs.push({
            id: `ir-out-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            timestamp: new Date().toISOString(),
            ingredientId,
            ingredientName: ingredient.name.zh || ingredient.name,
            type: 'outgoing',
            quantityChanged: -deduction,
            remainingStock: ingredient.stock,
            note: `Sold via Order #${newOrder.id}`
          });
        }
      });
    }

    if (clientOrderId) {
      localIdempotencyKeys.set(clientOrderId, {
        orderId: newOrder.id,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000
      });
    }

    // Interlock table status: when order is successfully placed, transition table status to in_use
    const clientSubmittedTotal =
      typeof req.body?.total === 'number' && Number.isFinite(req.body.total)
        ? req.body.total
        : safePayload.total;
    let priceReconciliation = undefined;
    if (clientSubmittedTotal !== undefined && Math.abs(clientSubmittedTotal - verifiedPricing.total) > 0.01) {
      priceReconciliation = {
        clientTotal: clientSubmittedTotal,
        serverTotal: verifiedPricing.total,
        reason: 'Menu prices or discounts have been updated. The client will adopt server totals.'
      };
    }

    if (!isTakeoutOrder && mappedTableNumber) {
      const tb = liveTables.find(t => t.id.toString().trim() === mappedTableNumber);
      if (tb) {
        tb.status = 'in_use';
        tb.cleaningStartedAt = null;
      }
    }

    saveStateToDisk();
    res.status(201).json({ ...newOrder, priceReconciliation });
  });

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

    // 🛡️ 狀態值白名單驗證，防止任意字串注入
    if (!status || !VALID_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ error: `無效的訂單狀態值: ${status}` });
    }

    const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // Only block reviving cancelled orders or rolling paid orders backward to unconfirmed intake states.
    if (isOrderStatusTransitionRejected(order, status)) {
      return res.status(409).json({ error: `訂單已結帳或已取消 (${order.status})，不可變更為 ${status}` });
    }

    // Trigger printing when confirmed by backend/staff (transitions from pending or confirmed to preparing)
    if (status === 'preparing' && (order.status === 'pending' || order.status === 'pending_kitchen_verification' || order.status === 'confirmed')) {
      const kitchenDetails = order.items.map(it => {
        const spec = [
          it.customization?.spiciness === 0 ? '不辣' : (it.customization?.spiciness === 1 ? '小辣' : (it.customization?.spiciness === 2 ? '中辣' : '泰辣(+10)')),
          it.customization?.noodleType === 'rice-noodle' ? '河粉' : (it.customization?.noodleType === 'vermicelli' ? '米線' : ''),
          it.customization?.soupBase === 'coconut-milk' ? '加椰奶(+50)' : '',
          it.customization?.notes ? `備註: ${it.customization.notes}` : ''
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
        type: 'kitchen'
      });

      printLogs.push({
        id: `pr-${Date.now()}-c`,
        timestamp: new Date().toLocaleTimeString(),
        content: customerTicket.trim(),
        orderId: order.id,
        type: 'customer'
      });
    }

    // Inventory deduction for confirmed orders (via SSOT computeDishDeductions)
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

    // Interlock status: if order starts cooking (preparing), automatically set table status to in_use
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

  // 7. Delete Order by ID (Stamps soft-delete audit fields and removes from active in-memory list)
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
    
    // Filter out the orders created before the thresholdDate
    const newOrders = liveOrders.filter(o => o.createdAt >= thresholdDate);
    setLiveOrders(newOrders);
    
    saveStateToDisk();

    res.json({ 
      success: true, 
      deletedCount: initialLength - newOrders.length 
    });
  });

  // 7.6 Admin Batch Delete Orders (Local Dev Parity with Cloud Functions /api/admin/orders/batch-delete)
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

  // 11. Checkout Single Order
  app.put('/api/orders/:id/checkout', async (req, res) => {
    const { id } = req.params;
    const { paymentMethod, isPaid } = req.body;
    
    const validation = validateCheckoutPayload(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }
    // NOTE: checkoutRecord is intentionally not persisted locally in the mock server.
    // This is a dev-only environment. (Ledger parity: dev-only fallback)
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

    // Idempotency check: if already paid, return early to prevent duplicate processing/surcharges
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

    // Update table status and reservations automatically based on whether the order is checked out and paid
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

          // Only mark multi-table reservation completed once ALL its tables have 0 remaining unpaid orders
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

    // Interlock cash drawer trigger: when transition to paid and cash drawer is enabled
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
            type: 'customer'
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
    const { orderIds, tableNumbers, paymentMethod, cashTendered, changeAmount, checkoutRecord } = req.body;
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ error: 'orderIds 必須為非空陣列' });
    }

    const validation = validateCheckoutPayload(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }
    // NOTE: checkoutRecord is intentionally not persisted locally in the mock server.
    // This is a dev-only environment. (Ledger parity: dev-only fallback)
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

      // 0. Pre-validation for Atomicity (All-or-Nothing)
      const ordersToCheckout = [];
      for (const id of orderIds) {
        const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
        if (!order) {
          return res.status(404).json({ error: `找不到訂單 ${id}，請重新整理後重試。` });
        }
        ordersToCheckout.push(order);
      }

      // 1. Process all target orders in memory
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

      // 2. Smart Table Status Release: Check remaining unpaid orders per table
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

      // 2.1 Transition matching seated / linked reservations to 'completed' (preserves history; multi-table safe)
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

      // 3. Persist State to Disk before external actions
      saveStateToDisk();

      // 4. Optional Cash Drawer Trigger on Cash Payment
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
              type: 'customer'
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
        checkoutId: checkoutRecord?.id,
        drawerLog
      });
    } catch (error: any) {
      console.error('[bulk-checkout error]', error);
      res.status(500).json({ error: '批次結帳處理失敗', details: error?.message || error });
    }
  });

  // 13. Kitchen Complete
  app.put('/api/orders/:id/complete', (req, res) => {
    const { id } = req.params;
    const liveOrders = getLiveOrders();
    const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.status === 'cancelled') {
      return res.status(409).json({ error: `訂單已取消 (${order.status})，不可變更為 completed` });
    }

    const nowIso = new Date().toISOString();
    Object.assign(order, computeOrderStatusUpdates(order, 'completed', nowIso));
    saveStateToDisk();
    res.json(order);
  });

  // 14. Toggle single order item completed state
  app.put('/api/orders/:id/items/:itemId/complete', (req, res) => {
    const { id, itemId } = req.params;
    const { isCompleted, isPrepared, expectedVersion, modifier } = req.body;

    const liveOrders = getLiveOrders();
    const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const currentVersion = order.version || 0;

    // 🛡️ Concurrency Check: If client specified expectedVersion and role is staff, reject if outdated
    const conflictCheck = checkItemCompleteConcurrency(expectedVersion, currentVersion, order.lastUpdatedBy?.role, modifier?.role);
    if (conflictCheck.hasConflict) {
      return res.status(409).json({
        error: conflictCheck.errorMessage,
        currentOrder: order
      });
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
      return res.status(404).json({ error: 'Item not found' });
    }

    Object.assign(order, completion.updates);

    saveStateToDisk();
    res.json(order);
  });

  // --- KDS Mutex Lock Session in Local Mode ---
  let localKdsSession: {
    activeKitchenDeviceId: string | null;
    lastHeartbeat: string | null;
    claimedAt: string | null;
    leaseExpiresAt: string | null;
  } = {
    activeKitchenDeviceId: null,
    lastHeartbeat: null,
    claimedAt: null,
    leaseExpiresAt: null
  };

  app.post('/api/kds/claim-kitchen', (req, res) => {
    const { deviceId, force } = req.body;
    if (!deviceId) return res.status(400).json({ error: 'deviceId is required' });

    const now = Date.now();
    const LEASE_DURATION_MS = 75 * 1000;
    const nowIso = new Date(now).toISOString();
    const expiresAtIso = new Date(now + LEASE_DURATION_MS).toISOString();

    if (localKdsSession.activeKitchenDeviceId && localKdsSession.activeKitchenDeviceId !== deviceId) {
      const lastHeartbeatTime = localKdsSession.lastHeartbeat ? new Date(localKdsSession.lastHeartbeat).getTime() : 0;
      const isExpired = (now - lastHeartbeatTime) > LEASE_DURATION_MS;

      if (!isExpired && !force) {
        return res.status(409).json({
          error: '目前已有其他平板登入為【廚房】角色',
          activeKitchenDeviceId: localKdsSession.activeKitchenDeviceId,
          lastHeartbeat: localKdsSession.lastHeartbeat
        });
      }
    }

    localKdsSession = {
      activeKitchenDeviceId: deviceId,
      lastHeartbeat: nowIso,
      claimedAt: localKdsSession.activeKitchenDeviceId === deviceId ? (localKdsSession.claimedAt || nowIso) : nowIso,
      leaseExpiresAt: expiresAtIso
    };

    res.json({ success: true, session: localKdsSession });
  });

  app.post('/api/kds/heartbeat', (req, res) => {
    const { deviceId } = req.body;
    if (!deviceId) return res.status(400).json({ error: 'deviceId is required' });

    const now = Date.now();
    const LEASE_DURATION_MS = 75 * 1000;
    const nowIso = new Date(now).toISOString();
    const expiresAtIso = new Date(now + LEASE_DURATION_MS).toISOString();

    // If the device sending heartbeat is not the currently active kitchen device, it has been preempted
    if (localKdsSession.activeKitchenDeviceId !== deviceId) {
      return res.status(403).json({ error: '您的廚房角色已被其他裝置取代', code: 'PREEMPTED' });
    }

    localKdsSession.lastHeartbeat = nowIso;
    localKdsSession.leaseExpiresAt = expiresAtIso;

    res.json({ success: true, session: localKdsSession });
  });

  app.post('/api/kds/release-kitchen', (req, res) => {
    const { deviceId } = req.body;
    if (!deviceId) return res.status(400).json({ error: 'deviceId is required' });

    if (localKdsSession.activeKitchenDeviceId === deviceId) {
      localKdsSession.activeKitchenDeviceId = null;
      localKdsSession.leaseExpiresAt = null;
    }

    res.json({ success: true, message: '廚房角色已成功釋放' });
  });

  // 15. Modify Order Items (🛡️ Hardened with Paid/Cancelled Lockout)
  app.put('/api/orders/:id/items', (req, res) => {
    const { id } = req.params;
    const { items, refundLogs, expectedVersion } = req.body;

    const liveOrders = getLiveOrders();
    const liveMenu = getLiveMenu();
    const order = liveOrders.find(o => o.id === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // 🛡️ Concurrency Check (G-16): Ensure client has latest version before mutating items
    const currentVersion = order.version || 0;
    if (typeof expectedVersion === 'number' && expectedVersion < currentVersion) {
      return res.status(409).json({ error: '訂單已被其他裝置更新，請重新載入後再修改餐點。', currentOrder: order });
    }

    // 🛡️ Security Guard: Reject modifications if order is already paid or cancelled unless valid refundLogs audit is provided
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

    // Recompute authoritative pricing via SSOT
    const verifiedItems = order.items.map((it: any) => {
      const origP = (it as any).originalPrice !== undefined ? Number((it as any).originalPrice) : null;
      let basePrice = origP !== null ? origP : (Number(it.price) || 0);

      const unitPrice = orderCalculationService.computeOrderItemUnitPrice(it, liveMenu);
      return {
        ...it,
        price: unitPrice,
        originalPrice: basePrice
      };
    });
    order.items = verifiedItems;

    const promoDiscount = calculatePromoDiscount(verifiedItems);
    const verifiedPricing = orderCalculationService.calculateOrderPricing({
      items: verifiedItems,
      paymentMethod: order.paymentMethod,
      discount: promoDiscount,
      isPaid: false
    } as any, liveMenu);

    order.subtotal = verifiedPricing.subtotal;
    (order as any).discount = verifiedPricing.discount;
    order.serviceCharge = verifiedPricing.serviceCharge;
    order.total = verifiedPricing.total;

    // Phase 3: Force kitchen verification when staff modifies items
    if (['pending', 'confirmed', 'preparing'].includes(order.status)) {
      order.status = 'pending_kitchen_verification';
    }

    order.version = currentVersion + 1;
    (order as any).updatedAt = new Date().toISOString();

    saveStateToDisk();
    res.json(order);
  });
}
