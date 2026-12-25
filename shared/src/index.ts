import type { Order } from './types';
import { parseTableIds } from './utils/tableAllocation';
import { isOrderAlreadyPaid } from './utils/orderStateMachine';
import { TAIPEI_UTC_OFFSET_MS, parseTimeToMinutes } from './utils/storeSchedule';

export interface OrderPricingInput {
  items?: any[];
  subtotal?: number;
  serviceCharge?: number;
  discount?: number;
  total?: number;
  isPaid?: boolean;
  status?: string;
  paymentMethod?: string;
}

const orderCalculationService = {
  computeOrderItemUnitPrice: (it: any, menuItemsList: any[] = []): number => {
    if (!it) return 0;
    const baseP = Number(it.price) || 0;
    let addOnsTotal = 0;
    if (it.customization?.selectedAddOns && Array.isArray(it.customization.selectedAddOns)) {
      addOnsTotal = it.customization.selectedAddOns.reduce((s: number, a: any) => s + Math.max(0, Number(a.price) || 0), 0);
    }
    const soupBaseAdd = it.customization?.soupBase === 'coconut-milk' ? 50 : 0;
    const spicyAdd = it.customization?.spiciness === 3 ? 10 : 0;

    const dish = menuItemsList.find((m: any) => m.id === it.menuItemId);
    const dishBasePrice = dish ? dish.price : (it.originalPrice || 0);

    if (dishBasePrice > 0) {
      if (baseP <= dishBasePrice) {
        return dishBasePrice + soupBaseAdd + spicyAdd + addOnsTotal;
      }
      const expectedWithAddons = dishBasePrice + soupBaseAdd + spicyAdd + addOnsTotal;
      if (baseP < expectedWithAddons) {
        return expectedWithAddons;
      }
      return baseP;
    }

    if (dish && typeof dish.price === 'number' && dish.price <= 0) {
      const expectedWithAddons = dish.price + soupBaseAdd + spicyAdd + addOnsTotal;
      return baseP < expectedWithAddons ? expectedWithAddons : baseP;
    }

    if (addOnsTotal > 0 || soupBaseAdd > 0 || spicyAdd > 0) {
      if (it.originalPrice && baseP <= it.originalPrice) {
        return it.originalPrice + soupBaseAdd + spicyAdd + addOnsTotal;
      }
      return baseP + soupBaseAdd + spicyAdd + addOnsTotal;
    }

    return baseP;
  },

  computeOrderItemsSubtotal: (items: any[], menuItemsList: any[] = []): number => {
    if (!items || !Array.isArray(items)) return 0;
    return items.reduce((sum: number, it: any) => {
      return sum + orderCalculationService.computeOrderItemUnitPrice(it, menuItemsList) * (Number(it.qty) || 1);
    }, 0);
  },

  calculateOrderPricing: (
    order: OrderPricingInput | any | null | undefined,
    menuItemsList: any[] = []
  ): { subtotal: number; serviceCharge: number; discount: number; total: number } => {
    if (!order) return { subtotal: 0, serviceCharge: 0, discount: 0, total: 0 };
    const itemsSub = orderCalculationService.computeOrderItemsSubtotal(order.items || [], menuItemsList);
    
    const isPaid = order.isPaid === true || order.status === 'paid' || order.status === 'completed';
    const subtotal = (isPaid && order.subtotal !== undefined && order.subtotal !== null && order.subtotal > 0)
      ? Math.max(order.subtotal, itemsSub)
      : (itemsSub > 0 ? itemsSub : (order.subtotal || 0));

    const pm = order.paymentMethod;
    const defaultSvc = orderCalculationService.getServiceCharge(subtotal, pm);
    const serviceCharge = (typeof order.serviceCharge === 'number' && order.serviceCharge > 0) ? order.serviceCharge : defaultSvc;
    const discount = order.discount || 0;
    
    let total = Math.max(0, subtotal + serviceCharge - discount);
    if (isPaid && typeof order.total === 'number' && !isNaN(order.total) && order.total > 0) {
      const isCreditOrTwqr = pm === 'credit' || pm === 'twqr';
      if (isCreditOrTwqr && (order.serviceCharge === 0 || order.serviceCharge === undefined) && order.total === subtotal) {
        total = order.total + defaultSvc;
      } else {
        total = order.total;
      }
    }
    return { subtotal, serviceCharge, discount, total };
  },

  getServiceCharge: (subtotal: number, paymentMethod?: string): number => {
    const isCreditOrTwqr = paymentMethod === 'credit' || paymentMethod === 'twqr';
    return isCreditOrTwqr ? Math.round(subtotal * 0.1) : 0;
  },

  calculatePromoComboBreakdown: (
    items: any[],
    combos: any[] = [],
    menuItemsList: any[] = []
  ): { combo: any, eligibleCount: number, groups: number, discount: number }[] => {
    if (!Array.isArray(combos) || combos.length === 0 || !Array.isArray(items) || items.length === 0) {
      return [];
    }
    return combos.map((combo: any) => {
      if (!combo || !combo.enabled || !combo.requiredQty || combo.requiredQty <= 0) {
        return { combo, eligibleCount: 0, groups: 0, discount: 0 };
      }
      const eligibleCount = items.reduce((count: number, item: any) => {
        const mItem = menuItemsList.find((m: any) => m.id === item.menuItemId);
        const cat = (item as any).category || mItem?.category;
        const isBeverageOrTopup =
          (item.menuItemId && item.menuItemId.startsWith('item-topup-')) ||
          (item.id && typeof item.id === 'string' && item.id.startsWith('topup-')) ||
          cat === 'beverages' ||
          cat === 'drinks';

        const isEligible =
          combo.eligibleItemIds && combo.eligibleItemIds.length > 0
            ? combo.eligibleItemIds.includes(item.menuItemId || '')
            : !isBeverageOrTopup;

        if (isEligible) {
          return count + (Number(item.qty) || 1);
        }
        return count;
      }, 0);
      let discount = 0;
      let groups = 0;
      if (eligibleCount >= combo.requiredQty) {
        groups = Math.floor(eligibleCount / combo.requiredQty);
        discount = groups * (Number(combo.discountAmount) || 0);
      }
      return { combo, eligibleCount, groups, discount };
    });
  },

  calculatePromoComboDiscount: (
    items: any[],
    combos: any[] = [],
    menuItemsList: any[] = []
  ): number => {
    const breakdowns = orderCalculationService.calculatePromoComboBreakdown(items, combos, menuItemsList);
    return breakdowns.reduce((sum, b) => sum + b.discount, 0);
  }
};
export { orderCalculationService };

export type StaffRole = 'admin' | 'cashier' | 'kitchen' | 'staff';

export const STAFF_ROLES: readonly StaffRole[] = ['admin', 'cashier', 'kitchen', 'staff'] as const;

export function isValidStaffRole(value: unknown): value is StaffRole {
  return typeof value === 'string' && (STAFF_ROLES as readonly string[]).includes(value);
}

export function getDefaultPathForStaffRole(role: StaffRole): {
  path: string;
  tab: 'kitchen' | 'admin' | 'cashier';
  subTab?: 'stats' | 'cashier';
} {
  switch (role) {
    case 'kitchen':
      return { path: '/kitchen', tab: 'kitchen' };
    case 'cashier':
      return { path: '/cashier', tab: 'cashier', subTab: 'cashier' };
    case 'staff':
      return { path: '/kitchen', tab: 'kitchen' };
    case 'admin':
    default:
      return { path: '/admin?tab=stats', tab: 'admin', subTab: 'stats' };
  }
}

export function canStaffRoleAccessTab(
  role: StaffRole | undefined | null,
  tab: 'customer' | 'kitchen' | 'admin' | 'cashier'
): boolean {
  if (tab === 'customer') return true;
  const resolved: StaffRole = isValidStaffRole(role) ? role : 'admin';
  if (resolved === 'admin') return true;
  if (resolved === 'cashier') return tab === 'cashier' || tab === 'kitchen';
  if (resolved === 'kitchen') return tab === 'kitchen';
  if (resolved === 'staff') return tab === 'kitchen';
  return false;
}

export function checkItemCompleteConcurrency(
  expectedVersion: number | undefined | null,
  currentVersion: number,
  lastUpdatedByRole: string | undefined | null,
  modifierRole: string | undefined | null,
  itemLastUpdatedByRole?: string | undefined | null
): { hasConflict: boolean; errorMessage?: string } {
  if (typeof expectedVersion === 'number' && expectedVersion < currentVersion) {
    // When item-level provenance is provided, only reject if THIS specific item was last updated by kitchen
    // (allows concurrent updates to DIFFERENT items on the same order across stations without false 409s).
    const effectiveUpdaterRole =
      itemLastUpdatedByRole !== undefined ? itemLastUpdatedByRole : lastUpdatedByRole;
    if (effectiveUpdaterRole === 'kitchen' && modifierRole === 'staff') {
      return { hasConflict: true, errorMessage: '該餐點狀態已被廚房主畫面更新，已自動為您同步最新狀態！' };
    }
  }
  return { hasConflict: false };
}

export function checkRefundLogsGate(
  orderStatus: string | undefined | null,
  isPaid: boolean | undefined | null,
  refundLogs: any[] | undefined | null
): { isLocked: boolean; errorMessage?: string } {
  const isPaidOrCancelled = orderStatus === 'paid' || orderStatus === 'cancelled' || isPaid === true;
  if (isPaidOrCancelled) {
    if (!Array.isArray(refundLogs) || refundLogs.length === 0) {
      return { isLocked: true, errorMessage: '訂單已結帳或已取消，未附帶退換核銷紀錄不可修改餐點內容！' };
    }
  }
  return { isLocked: false };
}

export const PRINTER_CONSTANTS = {
  DEFAULT_IP: '192.168.123.100',
  DEFAULT_PORT: 9100,
  CONNECTION_TIMEOUT_MS: 3000
};

/**
 * 📦 computeDishDeductions — 唯一的餐點庫存扣除計算 (Single Source of Truth)
 * Used by BOTH confirmOrderTransaction (Cloud) and local server to prevent logic drift.
 * Untracked dishes are skipped; negative balances are allowed; <= 0 locks as permanent SOLD_OUT.
 */
export function computeDishDeductions(
  dishDocs: Array<{ exists: boolean; id: string; ref: any; data: () => any }>,
  qtyMap: Record<string, number>
): Array<{ ref: any; updates: Record<string, any> }> {
  const result: Array<{ ref: any; updates: Record<string, any> }> = [];
  for (const doc of dishDocs) {
    if (!doc.exists) continue;
    const dish = doc.data() as any;
    if (!dish?.trackInventory) continue; // Unchecked Dish Isolation

    const currentStock = typeof dish.inventoryCount === 'number' ? dish.inventoryCount : 0;
    const updatedStock = currentStock - (qtyMap[doc.id] || 0); // Negative balances allowed
    const updates: Record<string, any> = { inventoryCount: updatedStock };
    if (updatedStock <= 0) {
      updates.available = false;
      updates.soldOutType = 'permanent';
      updates.soldOutAt = new Date().toISOString();
      updates.stockStatus = 'SOLD_OUT';
    }
    result.push({ ref: doc.ref, updates });
  }
  return result;
}


export function deriveTableStatuses(
  tables: any[],
  orders: any[],
  reservations: any[],
  nowMs: number,
  todayStr: string
): { tables: any[]; reservations: any[] } {
  const newTables = tables.map(tb => ({ ...tb }));
  const newReservations = reservations.map(r => ({ ...r }));

  newReservations.forEach(res => {
    if (res && res.status === 'confirmed' && res.date && res.time) {
      const [year, month, day] = String(res.date).split('-').map(Number);
      const resMins = parseTimeToMinutes(res.time);
      if (!isNaN(year) && !isNaN(month) && !isNaN(day) && resMins !== null) {
        const hour = Math.floor(resMins / 60);
        const minute = resMins % 60;
        const resDateTimeMs = Date.UTC(year, month - 1, day, hour, minute) - TAIPEI_UTC_OFFSET_MS;
        const diffMinutes = (resDateTimeMs - nowMs) / (1000 * 60);
        if (diffMinutes > -120 && diffMinutes <= 60) {
          res.status = 'upcoming';
        }
      }
    }
  });

  const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

  newTables.forEach(tb => {
    const tblId = String(tb.id ?? '').trim();

    // Find active orders for this table (not cancelled, not soft-deleted; supports multi-table "4, 8")
    const activeOrders = orders.filter(o =>
      o &&
      !o.isDeleted &&
      o.status !== 'cancelled' &&
      parseTableIds(o.tableNumber).includes(tblId)
    );

    // Unpaid active orders MUST include KDS-completed ('completed') orders that have NOT been paid yet
    const unpaidActiveOrders = activeOrders.filter(o => !isOrderAlreadyPaid(o));

    if (unpaidActiveOrders.length > 0) {
      if (tb.status !== 'pending_checkout') {
        tb.status = 'in_use';
        tb.preservedFor = '';
        tb.preservedSource = undefined;
        tb.cleaningStartedAt = null;
      }
      return;
    }

    // Protect newly seated reservations ('seated' with 0 orders yet) from flipping to 'cleaning'
    // while still allowing checked-out tables (a paid order occurred after seating, or >4h elapsed) to enter 'cleaning'.
    if (tb.status === 'in_use') {
      const todaySeatedRes = newReservations.find(r =>
        r &&
        r.status === 'seated' &&
        String(r.date || '').trim() === todayStr &&
        parseTableIds(r.tableNumber).includes(tblId)
      );

      if (todaySeatedRes) {
        let seatedAnchorMs = todaySeatedRes.seatedAt ? Date.parse(todaySeatedRes.seatedAt) : NaN;
        if (!Number.isFinite(seatedAnchorMs)) {
          const [y, m, d] = String(todaySeatedRes.date || '').split('-').map(Number);
          const mins = parseTimeToMinutes(todaySeatedRes.time);
          if (!isNaN(y) && !isNaN(m) && !isNaN(d) && mins !== null) {
            seatedAnchorMs = Date.UTC(y, m - 1, d, Math.floor(mins / 60), mins % 60) - TAIPEI_UTC_OFFSET_MS;
          } else {
            seatedAnchorMs = todaySeatedRes.createdAt ? Date.parse(todaySeatedRes.createdAt) : nowMs;
          }
        }

        const withinSeatedWindow =
          !Number.isFinite(seatedAnchorMs) || (nowMs - seatedAnchorMs < FOUR_HOURS_MS);

        const hasPostSeatingPaidOrder = activeOrders.some(o => {
          if (!isOrderAlreadyPaid(o)) return false;
          const paidMs = o.paidAt ? Date.parse(o.paidAt) : NaN;
          const createdMs = o.createdAt ? Date.parse(o.createdAt) : NaN;
          const eventMs = Math.max(
            Number.isFinite(paidMs) ? paidMs : 0,
            Number.isFinite(createdMs) ? createdMs : 0
          );
          return Number.isFinite(seatedAnchorMs) ? eventMs >= seatedAnchorMs : eventMs > 0;
        });

        if (withinSeatedWindow && !hasPostSeatingPaidOrder) {
          tb.preservedFor = '';
          tb.preservedSource = undefined;
          tb.cleaningStartedAt = null;
          return;
        }
      }
    }

    // If table was in_use or pending_checkout and has no unpaid active orders (and no active un-checked-out seated hold)
    if (tb.status === 'in_use' || tb.status === 'pending_checkout') {
      tb.status = 'cleaning';
      if (!tb.cleaningStartedAt) {
        tb.cleaningStartedAt = new Date(nowMs).toISOString();
      }
      return;
    }

    // 15-min cleaning buffer check: auto-switch to available if no new orders received
    if (tb.status === 'cleaning') {
      let cleaningStartMs = tb.cleaningStartedAt ? new Date(tb.cleaningStartedAt).getTime() : 0;

      // If cleaningStartedAt is missing, check latest paid order timestamp as fallback
      if (!cleaningStartMs || isNaN(cleaningStartMs)) {
        const latestOrder = [...activeOrders].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )[0];
        if (latestOrder && latestOrder.createdAt) {
          cleaningStartMs = new Date(latestOrder.createdAt).getTime();
        } else {
          cleaningStartMs = nowMs;
          tb.cleaningStartedAt = new Date(cleaningStartMs).toISOString();
        }
      }

      // If 15 minutes (15 * 60 * 1000 ms) have passed without new unpaid orders
      if (nowMs - cleaningStartMs >= 15 * 60 * 1000) {
        tb.status = 'available';
        tb.cleaningStartedAt = null;
      } else {
        // Still within the 15-minute cleaning buffer
        return;
      }
    }

    // Find pending, confirmed, or upcoming reservation for THIS TABLE for TODAY (supports multi-table "4, 8")
    const todayPendingRes = newReservations.find(r =>
      r &&
      parseTableIds(r.tableNumber).includes(tblId) &&
      (r.status === 'pending' || r.status === 'upcoming' || r.status === 'confirmed') &&
      String(r.date || '').trim() === todayStr
    );

    if (todayPendingRes) {
      tb.status = 'preserved';
      tb.preservedFor = `${todayPendingRes.customerName} (${todayPendingRes.time})`;
      tb.preservedSource = 'reservation';
    } else {
      // Only auto-clear reservation-driven holds; preserve staff manual floor-plan holds
      if (tb.status === 'preserved' && tb.preservedSource !== 'manual') {
        tb.status = 'available';
        tb.preservedFor = '';
        tb.preservedSource = undefined;
      }
    }
  });

  return { tables: newTables, reservations: newReservations };
}

/**
 * Canonical SSOT predicate for whether an order belongs in KDS "[未完成 (備餐中)]".
 * Preserves pay-first/serve-later orders (paid + incomplete items) while ensuring
 * completed, cancelled, or paid+all-items-done orders exit the active prep queue.
 */
export function isActiveKdsOrder(
  order: Partial<Order> | null | undefined,
  deletedIds?: { has(id: string): boolean }
): boolean {
  if (!order || order.isDeleted) return false;
  if (deletedIds && order.id && deletedIds.has(order.id)) return false;

  if (
    order.status === 'cancelled' ||
    order.status === 'completed' ||
    order.kdsStatus === 'cancelled' ||
    order.kdsStatus === 'completed' ||
    order.kdsCompleted === true ||
    Boolean(order.completedAt)
  ) {
    return false;
  }

  const items = Array.isArray(order.items) ? order.items : [];
  const allItemsCompleted = items.length > 0 && items.every((it) => Boolean(it?.isCompleted));
  const isPaidOrder = Boolean(
    order.isPaid ||
      order.status === 'paid' ||
      order.paymentStatus === 'paid' ||
      order.paidAt
  );

  if (allItemsCompleted && isPaidOrder) {
    return false;
  }

  return (
    order.status === 'pending' ||
    order.status === 'confirmed' ||
    order.status === 'pending_kitchen_verification' ||
    order.status === 'preparing' ||
    order.status === 'delivering' ||
    order.status === 'paid'
  );
}

const VIRTUAL_CATEGORY_IDS = new Set(['cat-svadcb']);
const VIRTUAL_CATEGORY_KEYWORDS = ['小費及折扣', 'tips & discounts', 'tips and discounts'];
const VIRTUAL_ITEM_KEYWORDS = ['客家幣', '好友折扣', '開瓶費', 'corkage', '小費', 'discount'];

function extractTextVariants(val: unknown): string[] {
  if (!val) return [];
  if (typeof val === 'string') return [val];
  if (typeof val === 'object') {
    return Object.values(val as Record<string, unknown>).filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    );
  }
  return [];
}

/**
 * Returns true if a menu category is purely for POS accounting/discounts/tips
 * rather than physical kitchen inventory.
 */
export function isVirtualAccountingCategory(category: { id?: string; name?: unknown } | null | undefined): boolean {
  if (!category) return false;
  if (category.id && VIRTUAL_CATEGORY_IDS.has(category.id)) return true;
  const names = extractTextVariants(category.name).map((n) => n.toLowerCase());
  return names.some((n) => VIRTUAL_CATEGORY_KEYWORDS.some((kw) => n.includes(kw)));
}

/**
 * Returns true if a menu item is a virtual accounting/discount/fee entry that
 * should not appear in KDS sold-out kitchen inventory controls.
 */
export function isVirtualAccountingMenuItem(
  item: { category?: string; name?: unknown; price?: number } | null | undefined,
  categories?: Array<{ id?: string; name?: unknown }>
): boolean {
  if (!item) return false;
  if (item.category && VIRTUAL_CATEGORY_IDS.has(item.category)) return true;
  if (typeof item.price === 'number' && item.price < 0) return true;
  if (categories && item.category) {
    const matchedCat = categories.find((c) => c.id === item.category);
    if (matchedCat && isVirtualAccountingCategory(matchedCat)) return true;
  }
  const names = extractTextVariants(item.name).map((n) => n.toLowerCase());
  return names.some((n) => {
    const trimmed = n.trim();
    if (trimmed === 'tip' || trimmed === 'tips') return true;
    return VIRTUAL_ITEM_KEYWORDS.some((kw) => trimmed.includes(kw));
  });
}

/**
 * Detects whether a printer/cash-drawer print log entry actually represents a failed
 * or timed-out hardware transmission rather than a healthy transmission.
 */
export function isPrintLogFailure(
  log: { content?: string; status?: string; success?: boolean; error?: string } | null | undefined
): boolean {
  if (!log) return false;
  if (log.success === false || log.status === 'error' || log.status === 'failed') {
    return true;
  }
  const haystack = `${log.content || ''} ${log.error || ''}`.toLowerCase();
  return (
    haystack.includes('timeout') ||
    haystack.includes('逾時') ||
    haystack.includes('斷線') ||
    haystack.includes('離線') ||
    haystack.includes('失敗') ||
    haystack.includes('unreachable') ||
    haystack.includes('econnrefused') ||
    haystack.includes('offline') ||
    haystack.includes('failed') ||
    haystack.includes('error')
  );
}

export type * from './types';
export { POINTS_CONFIG, calculateEarnedPoints, isVipMember } from './types';

export type {
  Table,
  CategoryI18nPreset,
  CategoryPresetEntry,
  ResolveCategoryNamesOptions,
  OrderStateSnapshot,
  CheckoutUpdateOptions,
  TaipeiTimeComponents,
  StoreScheduleSlotInput,
  StoreScheduleSettingsInput,
  StoreScheduleEvaluation,
  NormalizedScheduleSlot,
  TakeoutPickupOptionsConfig,
  TakeoutPickupTimeOption,
  TakeoutPickupDayOption,
  TakeoutPickupOptionsResult,
  ValidateTakeoutPickupTimeOptions,
  TakeoutPickupValidationReason,
  ValidateTakeoutPickupTimeResult,
  PublicOrderSource,
  MenuItemAvailabilityResult,
  PriceReconciliationResult,
  ReservationConflictInput,
  ReservationConflictOptions,
  ReservationConflictValidationResult,
  KdsLeaseEvaluationResult,
} from './utils';

export {
  getTableCapacity,
  findOptimalTableCombination,
  validateReservationCapacityAndHoarding,
  parseTableIds,
  isTakeoutTable,
  formatTableDisplayLabel,
  isValidTableFormat,
  getMappedTableId,
  CATEGORY_I18N_PRESETS,
  normalizeCategoryId,
  generateRandomCategoryId,
  resolveCategoryId,
  getCategoryPreset,
  resolveCategoryMultilingualNames,
  VALID_ORDER_STATUSES,
  isOrderAlreadyPaid,
  isKdsOrderCompleted,
  isOrderStatusTransitionRejected,
  computeOrderStatusUpdates,
  computeOrderCheckoutUpdates,
  computeOrderItemCompletionUpdates,
  TAIPEI_UTC_OFFSET_MS,
  getTaipeiTimeComponents,
  parseClockMinutes,
  parseTimeToMinutes,
  normalizePromoCombos,
  evaluateStoreSchedule,
  isStoreOpenFromSchedule,
  formatOperatingHourSlotLabel,
  getAvailableTakeoutPickupOptions,
  validateTakeoutPickupTime,
  PUBLIC_ORDER_SOURCES,
  isMenuItemAvailable,
  computeIngredientDeductions,
  buildPriceReconciliation,
  maskPreservedForPublic,
  validateReservationConflicts,
  KDS_LEASE_DURATION_MS,
  KDS_HEARTBEAT_INTERVAL_MS,
  isKdsLeaseActiveByOther,
  evaluateKdsLease,
} from './utils';
