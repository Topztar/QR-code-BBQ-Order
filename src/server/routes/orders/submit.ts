import express from 'express';
import { Order, OrderItem } from '../../../types';
import {
  orderCalculationService,
  validateTakeoutPickupTime,
  isMenuItemAvailable,
  computeIngredientDeductions,
  buildPriceReconciliation,
  PUBLIC_ORDER_SOURCES,
  type PublicOrderSource,
} from '@sabay/shared';
import { validateOrderPayload } from '../../../../functions/src/validators';
import { isLocalStaffRequest } from '../staff';
import { getMappedTableId, isTakeoutTable } from '../../../utils/tableUtils';
import type { OrderRouteContext } from './types';

const localIdempotencyKeys = new Map<string, { orderId: string; expiresAt: number }>();
const PUBLIC_ORDER_SOURCE_SET = new Set<string>(PUBLIC_ORDER_SOURCES);
const ACTIVE_RES_STATUSES = new Set(['pending', 'confirmed', 'upcoming', 'seated']);

export function registerOrderSubmitRoutes(app: express.Express, ctx: OrderRouteContext) {
  const {
    getLiveOrders,
    getLiveTables,
    getLiveMenu,
    getLiveCategories,
    getLiveReservations,
    isStoreOpen,
    getTaiwanDateString,
    calculatePromoDiscount,
    saveStateToDisk,
    orderRateLimiter,
    getLiveIngredients,
    getInventoryLogs,
    getLiveOperatingHours,
    getLiveRestDays,
    getLiveServicePaused,
  } = ctx;

  const noopMiddleware: express.RequestHandler = (_req, _res, next) => next();
  const rateLimiter = orderRateLimiter || noopMiddleware;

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
      notificationSent,
    } = safePayload;
    const sanitizedItems = safePayload.items;

    // Enforce staff auth for privileged POS order source (parity with Cloud Functions)
    const isStaffReq = isLocalStaffRequest(req);
    let source = rawSource || 'direct';
    if (!isStaffReq) {
      if (source === 'pos') {
        return res.status(403).json({ error: '未授權存取：POS 訂單來源僅限已授權員工使用' });
      }
      if (!PUBLIC_ORDER_SOURCE_SET.has(source as PublicOrderSource)) {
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
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        });
        console.log(`[Idempotency check] Duplicate order detected for clientOrderId ${clientOrderId} (fallback). Returning existing order #${existingInOrders.id}`);
        return res.status(201).json(existingInOrders);
      }
    }

    let mappedTableNumber = String(tableNumber || '1').trim();
    if (liveTables && liveTables.length > 0) {
      mappedTableNumber = getMappedTableId(mappedTableNumber, liveTables);
    }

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

    // Validate that each ordered item's MenuItem is available via @sabay/shared SSOT
    const todayStr = getTaiwanDateString();
    const unavailableItems: string[] = [];
    const liveCategories = getLiveCategories ? getLiveCategories() : [];
    const hiddenCategoryIds = new Set(
      liveCategories.filter((c) => c.showOnCustomerPage === false).map((c) => c.id)
    );
    for (const orderItem of sanitizedItems) {
      const dish = liveMenu.find(m => m.id === orderItem.menuItemId);
      if (!dish) {
        unavailableItems.push(orderItem.name?.zh || '未知菜品');
      } else if (!isStaffReq && (!Number.isFinite(Number(dish.price)) || Number(dish.price) < 0 || (dish.category && hiddenCategoryIds.has(dish.category)))) {
        return res.status(403).json({
          error: '未授權存取：後台限定分類或負金額折扣品項僅限店內授權員工使用。',
        });
      } else if (!isMenuItemAvailable(dish, todayStr).available) {
        const dishName = typeof dish.name === 'object' ? (dish.name.zh || dish.name.en || dish.id) : dish.name;
        unavailableItems.push(dishName);
      }
    }

    if (unavailableItems.length > 0) {
      return res.status(400).json({
        error: '抱歉，以下餐點目前已售罄/暫不供應，請重新調整您的點餐內容：' + unavailableItems.join(', '),
        itemUnavailable: true,
      });
    }

    const processedItems = (sanitizedItems as OrderItem[]).map((item, index) => {
      const finalItemPrice = orderCalculationService.computeOrderItemUnitPrice(item, liveMenu);

      return {
        ...item,
        id: `oi-${Date.now()}-${index}`,
        price: finalItemPrice,
      };
    });

    const promoDiscount = calculatePromoDiscount(processedItems);
    const verifiedPricing = orderCalculationService.calculateOrderPricing(
      {
        items: processedItems,
        paymentMethod,
        discount: promoDiscount,
        isPaid: false,
      },
      liveMenu
    );
    const serviceCharge = verifiedPricing.serviceCharge;
    const total = verifiedPricing.total;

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
      subtotal: verifiedPricing.subtotal,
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
      notificationSent: !!notificationSent,
    };

    liveOrders.push(newOrder);

    // Ingredient deductions via @sabay/shared SSOT
    if (getLiveIngredients && getInventoryLogs) {
      const liveIngredients = getLiveIngredients();
      const inventoryLogs = getInventoryLogs();
      const ingredientDeductionsMap = computeIngredientDeductions(processedItems, liveMenu);

      ingredientDeductionsMap.forEach((deduction, ingredientId) => {
        const ingredient = liveIngredients.find(ig => ig.id === ingredientId);
        if (ingredient && deduction > 0) {
          ingredient.stock = Math.round((ingredient.stock - deduction) * 100) / 100;
          inventoryLogs.push({
            id: `ir-out-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            ingredientId,
            ingredientName: ingredient.name.zh || ingredient.name,
            type: 'outgoing',
            quantityChanged: -deduction,
            remainingStock: ingredient.stock,
            note: `Sold via Order #${newOrder.id}`,
          });
        }
      });
    }

    if (clientOrderId) {
      localIdempotencyKeys.set(clientOrderId, {
        orderId: newOrder.id,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      });
    }

    const clientSubmittedTotal =
      typeof req.body?.total === 'number' && Number.isFinite(req.body.total)
        ? req.body.total
        : safePayload.total;
    const reconciliation = buildPriceReconciliation(clientSubmittedTotal, verifiedPricing.total);
    const priceReconciliation = reconciliation.hasMismatch
      ? {
          clientTotal: reconciliation.clientTotal,
          serverTotal: reconciliation.serverTotal,
          reason: reconciliation.reason,
        }
      : undefined;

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
}
