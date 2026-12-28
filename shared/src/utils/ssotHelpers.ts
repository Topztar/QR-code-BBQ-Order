import type { KdsSession } from '../types';
import { parseTableIds, getTableCapacity, validateReservationCapacityAndHoarding } from './tableAllocation';
import { getTaipeiTimeComponents, parseTimeToMinutes } from './storeSchedule';

export const PUBLIC_ORDER_SOURCES = ['direct', 'google_business', 'qr', 'online_order'] as const;
export type PublicOrderSource = (typeof PUBLIC_ORDER_SOURCES)[number];

export interface MenuItemAvailabilityResult {
  available: boolean;
  reason?: string;
}

/**
 * SSOT evaluator for whether a menu item is currently available for ordering.
 * Unifies:
 * - Inventory tracking (`trackInventory && Number(inventoryCount ?? 0) <= 0`)
 * - Permanent sold-out (`soldOutType === 'permanent'`)
 * - Daily sold-out (`soldOutType === 'daily' && soldOutDate >= todayDateStr`)
 * - Explicit availability (`soldOutType === 'none'`, legacy `available === false` / `isSoldOut === true`)
 */
export function isMenuItemAvailable(dish: any, todayDateStr: string): MenuItemAvailabilityResult {
  if (!dish || typeof dish !== 'object') {
    return { available: false, reason: 'not_found' };
  }

  if (dish.trackInventory && Number(dish.inventoryCount ?? 0) <= 0) {
    return { available: false, reason: 'out_of_stock' };
  }

  if (dish.soldOutType === 'permanent') {
    return { available: false, reason: 'permanent_sold_out' };
  }

  if (dish.soldOutType === 'daily') {
    let soldOutDate = typeof dish.soldOutDate === 'string' ? dish.soldOutDate.trim() : '';
    if (!soldOutDate && dish.soldOutAt) {
      const soldAtMs = new Date(dish.soldOutAt).getTime();
      if (Number.isFinite(soldAtMs)) {
        soldOutDate = getTaipeiTimeComponents(soldAtMs).dateStr;
      }
    }
    if (soldOutDate && todayDateStr && soldOutDate >= todayDateStr) {
      return { available: false, reason: 'daily_sold_out' };
    }
    return { available: true };
  }

  if (dish.soldOutType === 'none') {
    return { available: true };
  }

  if (dish.available === false || dish.isAvailable === false || dish.isSoldOut === true) {
    return { available: false, reason: 'unavailable' };
  }

  return { available: true };
}

/**
 * Aggregates ingredient recipe deductions (`qty * recipeItem.amount`) per `ingredientId`
 * across an array of ordered items, compatible with Map, Record, or MenuItem[] lookups.
 */
export function computeIngredientDeductions(
  items: any[],
  menuById: Map<string, any> | Record<string, any> | any[]
): Map<string, number> {
  const deductions = new Map<string, number>();
  if (!Array.isArray(items) || items.length === 0 || !menuById) {
    return deductions;
  }

  const lookupDish = (menuItemId: string): any => {
    if (!menuItemId) return undefined;
    if (menuById instanceof Map) {
      return menuById.get(menuItemId);
    }
    if (Array.isArray(menuById)) {
      return menuById.find((m) => m && m.id === menuItemId);
    }
    return (menuById as Record<string, any>)[menuItemId];
  };

  for (const item of items) {
    if (!item) continue;
    const menuItemId = item.menuItemId || item.id;
    const menuItem = lookupDish(String(menuItemId || ''));
    if (!menuItem || !Array.isArray(menuItem.recipe)) continue;

    const itemQty = Number(item.qty ?? item.quantity) || 1;
    if (itemQty <= 0) continue;

    for (const recipeItem of menuItem.recipe) {
      if (!recipeItem || !recipeItem.ingredientId) continue;
      const amount = Number(recipeItem.amount) || 0;
      const deductionQty = itemQty * amount;
      if (deductionQty > 0) {
        const ingId = String(recipeItem.ingredientId);
        deductions.set(ingId, (deductions.get(ingId) || 0) + deductionQty);
      }
    }
  }

  return deductions;
}

export interface PriceReconciliationResult {
  hasMismatch: boolean;
  clientSubmittedTotal?: number;
  serverCalculatedTotal: number;
  diff?: number;
  clientTotal?: number;
  serverTotal: number;
  reason?: string;
}

/**
 * Compares client-submitted order total against authoritative server-calculated total (> 0.01 tolerance).
 * Includes both normalized fields (`hasMismatch`, `clientSubmittedTotal`, `serverCalculatedTotal`, `diff`)
 * and wire-compatible fields (`clientTotal`, `serverTotal`, `reason`).
 */
export function buildPriceReconciliation(
  clientTotal: unknown,
  serverTotal: number
): PriceReconciliationResult {
  const parsedClient =
    typeof clientTotal === 'number'
      ? clientTotal
      : typeof clientTotal === 'string' && clientTotal.trim() !== ''
        ? Number(clientTotal)
        : NaN;

  if (!Number.isFinite(parsedClient)) {
    return {
      hasMismatch: false,
      serverCalculatedTotal: serverTotal,
      serverTotal,
    };
  }

  const diff = Math.round((parsedClient - serverTotal) * 100) / 100;
  const hasMismatch = Math.abs(parsedClient - serverTotal) > 0.01;

  if (!hasMismatch) {
    return {
      hasMismatch: false,
      clientSubmittedTotal: parsedClient,
      serverCalculatedTotal: serverTotal,
      diff: 0,
      clientTotal: parsedClient,
      serverTotal,
    };
  }

  return {
    hasMismatch: true,
    clientSubmittedTotal: parsedClient,
    serverCalculatedTotal: serverTotal,
    diff,
    clientTotal: parsedClient,
    serverTotal,
    reason: 'Menu prices or discounts have been updated. The client will adopt server totals.',
  };
}

/**
 * Masks customer name PII from table `preservedFor` on unauthenticated/public responses
 * while keeping the reservation time informative (e.g. "林大明 (18:00)" -> "已預約 (18:00)").
 */
export function maskPreservedForPublic(preservedFor?: string | null): string {
  if (typeof preservedFor !== 'string') return '';
  const trimmed = preservedFor.trim();
  if (!trimmed) return '';
  const timeMatch = trimmed.match(/\((\d{1,2}:\d{2})\)/);
  return timeMatch ? `已預約 (${timeMatch[1]})` : '已預約';
}

export interface ReservationConflictInput {
  id?: string;
  date: string;
  time: string;
  guestCount: number;
  tableNumber: string;
  isStaffOverride?: boolean;
  allowMonopoly?: boolean;
}

export interface ReservationConflictOptions {
  nowMs?: number;
  maxTotalCapacity?: number;
  enforceDateAndAdvanceRules?: boolean;
  maxMonthsAhead?: number;
  advanceMinutes?: number;
}

export interface ReservationConflictValidationResult {
  isValid: boolean;
  statusCode?: 400 | 409;
  error?: string;
}

const INACTIVE_RESERVATION_STATUSES = new Set([
  'cancelled',
  'rejected',
  'completed',
  'checked_out',
]);

/**
 * SSOT Reservation Conflict, Capacity, Anti-Monopoly & Anti-Hoarding Validator.
 * Unifies Cloud Functions, local Express server, and frontend reservation conflict rules:
 * - Optional 3-month max horizon & same-day 4-hour advance check (when `opts.enforceDateAndAdvanceRules` is true)
 * - 3-hour (180-min) overlapping window capacity check (`409` on Cloud / `400` if `maxTotalCapacity` exceeded)
 * - Ghost-table existence check -> `400`
 * - Selected table capacity check -> `400`
 * - Optional anti-monopoly check (skipped when `input.allowMonopoly === true`) -> `400`
 * - `validateReservationCapacityAndHoarding` check -> `400`
 * - Per-table 3-hour (180-min) overlap conflict check -> `409`
 */
export function validateReservationConflicts(
  input: ReservationConflictInput,
  existingReservations: any[],
  allTables: any[],
  opts?: ReservationConflictOptions
): ReservationConflictValidationResult {
  const targetDate = String(input?.date || '').trim();
  const targetTime = String(input?.time || '').trim();
  const newGuestCount = parseInt(String(input?.guestCount), 10) || 1;
  const isStaffOverride = Boolean(input?.isStaffOverride);

  if (opts?.enforceDateAndAdvanceRules) {
    const nowMs = typeof opts.nowMs === 'number' && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
    const twNow = getTaipeiTimeComponents(nowMs);
    const monthsAhead = typeof opts.maxMonthsAhead === 'number' ? opts.maxMonthsAhead : 3;
    const maxDateUtc = new Date(Date.UTC(twNow.year, twNow.month - 1, twNow.date));
    maxDateUtc.setUTCMonth(maxDateUtc.getUTCMonth() + monthsAhead);
    const maxDateStr = `${maxDateUtc.getUTCFullYear()}-${String(maxDateUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(maxDateUtc.getUTCDate()).padStart(2, '0')}`;

    if (targetDate && targetDate > maxDateStr && !isStaffOverride) {
      return {
        isValid: false,
        statusCode: 400,
        error: `預約日期最多只能提前 ${monthsAhead} 個月 (最晚至 ${maxDateStr})！`,
      };
    }

    const advanceMins = typeof opts.advanceMinutes === 'number' ? opts.advanceMinutes : 240;
    if (targetDate && targetDate === twNow.dateStr && !isStaffOverride) {
      const tMins = parseTimeToMinutes(targetTime) ?? 0;
      if (tMins < twNow.totalMinutes + advanceMins) {
        return {
          isValid: false,
          statusCode: 400,
          error: '預約時間必須為現在時間 4 小時之後，避免與現場顧客發生桌席衝突！',
        };
      }
    }
  }

  const targetMins = parseTimeToMinutes(targetTime) ?? 0;
  const currentId = input?.id ? String(input.id).trim() : '';

  const overlapping = (Array.isArray(existingReservations) ? existingReservations : []).filter((r) => {
    if (!r) return false;
    if (currentId && (String(r.id || '').trim() === currentId || String(r.reservationNo || '').trim() === currentId)) {
      return false;
    }
    if (INACTIVE_RESERVATION_STATUSES.has(String(r.status || ''))) {
      return false;
    }
    if (r.date !== undefined && String(r.date).trim() !== targetDate) {
      return false;
    }
    const rMins = parseTimeToMinutes(r.time) ?? 0;
    return Math.abs(rMins - targetMins) < 180;
  });

  const tablesList = Array.isArray(allTables) ? allTables : [];
  const validAllTables = tablesList.filter((t) => t && t.maxCapacity !== 0);

  // 1. Total Store 3-Hour Window Seat Capacity Check
  const unavailableTableIds = new Set<string>();
  let bookedGuestsInWindow = 0;
  for (const r of overlapping) {
    bookedGuestsInWindow += parseInt(String(r.guestCount), 10) || 0;
    parseTableIds(r.tableNumber).forEach((tId) => unavailableTableIds.add(tId));
  }

  if (typeof opts?.maxTotalCapacity === 'number' && opts.maxTotalCapacity > 0) {
    const remainingCap = opts.maxTotalCapacity - bookedGuestsInWindow;
    if (remainingCap <= 0) {
      return {
        isValid: false,
        statusCode: 400,
        error: '該時段已額滿！全店客席在前後3小時內皆已有預約。',
      };
    }
    if (newGuestCount > remainingCap) {
      return {
        isValid: false,
        statusCode: 400,
        error: `用餐人數 (${newGuestCount}人) 超過該時段（含3小時用餐時段）可容納之剩餘客席上限 (${remainingCap}人)！`,
      };
    }
  }

  const availableTables = validAllTables.filter((t) => !unavailableTableIds.has(String(t.id).trim()));
  const availableWindowCapacity = availableTables.reduce((sum, t) => sum + getTableCapacity(t), 0);

  if (validAllTables.length > 0 && (availableTables.length === 0 || availableWindowCapacity <= 0)) {
    return {
      isValid: false,
      statusCode: 400,
      error: '該時段已額滿！全店客席在前後3小時內皆已有預約。',
    };
  }

  if (validAllTables.length > 0 && newGuestCount > availableWindowCapacity && availableWindowCapacity > 0) {
    return {
      isValid: false,
      statusCode: 400,
      error: `用餐人數 (${newGuestCount}人) 超過該時段（含3小時用餐時段）可容納之剩餘客席上限 (${availableWindowCapacity}人)！`,
    };
  }

  // 2. Selected Tables Existence, Capacity, Anti-Monopoly & Anti-Hoarding Check
  const requestedTables = parseTableIds(input?.tableNumber);
  if (validAllTables.length > 0 && requestedTables.length === 0) {
    return {
      isValid: false,
      statusCode: 400,
      error: '請指定有效的預約桌號！',
    };
  }

  const requestedTableObjs = validAllTables.filter((t) => requestedTables.includes(String(t.id).trim()));
  if (validAllTables.length > 0 && requestedTableObjs.length !== requestedTables.length) {
    const validIdSet = new Set(requestedTableObjs.map((t) => String(t.id).trim()));
    const unknownIds = requestedTables.filter((id) => !validIdSet.has(id));
    return {
      isValid: false,
      statusCode: 400,
      error: `指定的預約桌號不存在：【${unknownIds.join(', ')}】！`,
    };
  }

  const selectedTablesCapacity = requestedTableObjs.reduce((sum, t) => sum + getTableCapacity(t), 0);
  if (validAllTables.length > 0 && selectedTablesCapacity < newGuestCount) {
    return {
      isValid: false,
      statusCode: 400,
      error: `指定桌號加總人數上限 (${selectedTablesCapacity}人) 不足：不可低於用餐人數 (${newGuestCount}人)！`,
    };
  }

  // 2.1 Optional Anti-Monopoly Check
  if (!input?.allowMonopoly && requestedTables.length > 1 && requestedTableObjs.length > 1) {
    for (const tbl of requestedTableObjs) {
      if (selectedTablesCapacity - getTableCapacity(tbl) >= newGuestCount) {
        return {
          isValid: false,
          statusCode: 400,
          error: `過度佔用桌席：用餐人數 (${newGuestCount}人) 無需佔用多張桌位，請精簡指定桌號以釋放客席！`,
        };
      }
    }
  }

  // 2.2 Anti-Hoarding Check
  if (validAllTables.length > 0 && requestedTables.length > 0) {
    const hoardingValidation = validateReservationCapacityAndHoarding(
      requestedTableObjs,
      newGuestCount,
      availableTables,
      requestedTables
    );
    if (!hoardingValidation.isValid) {
      return {
        isValid: false,
        statusCode: 400,
        error: hoardingValidation.error || '過度佔用桌席容量',
      };
    }
  }

  // 3. Per-Table 3-Hour Overlap Conflict Check -> 409
  for (const r of overlapping) {
    const rTables = parseTableIds(r.tableNumber);
    const conflictingTable = requestedTables.find((t) => rTables.includes(t));
    if (conflictingTable) {
      return {
        isValid: false,
        statusCode: 409,
        error: `預約時段衝突：【${conflictingTable} 桌】在 ${targetDate} ${targetTime} 前後 3 小時內已有預約 (${r.time} ${r.customerName})`,
      };
    }
  }

  return { isValid: true };
}

export const KDS_LEASE_DURATION_MS = 450_000;
export const KDS_HEARTBEAT_INTERVAL_MS = 180_000;

export interface KdsLeaseEvaluationResult {
  allowed: boolean;
  isOccupiedByOther: boolean;
  isExpired: boolean;
  activeKitchenDeviceId: string | null;
  lastHeartbeat: string | null;
  nextSession: KdsSession;
}

/**
 * Pure check for whether a KDS kitchen-role lease is actively held by another device/tab
 * and has NOT expired. Used by both frontend onSnapshot preemption guards and tests.
 */
export function isKdsLeaseActiveByOther(
  session: KdsSession | null | undefined,
  selfDeviceId: string,
  nowMs: number = Date.now(),
  leaseDurationMs: number = KDS_LEASE_DURATION_MS
): boolean {
  if (!session || typeof session.activeKitchenDeviceId !== 'string' || !session.activeKitchenDeviceId) {
    return false;
  }
  if (session.activeKitchenDeviceId === selfDeviceId) {
    return false;
  }

  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  if (typeof session.leaseExpiresAt === 'string' && session.leaseExpiresAt) {
    const expiresMs = new Date(session.leaseExpiresAt).getTime();
    if (Number.isFinite(expiresMs)) {
      return expiresMs > safeNow;
    }
  }

  const lastHeartbeatMs =
    typeof session.lastHeartbeat === 'string' && session.lastHeartbeat
      ? new Date(session.lastHeartbeat).getTime()
      : 0;
  if (!Number.isFinite(lastHeartbeatMs) || lastHeartbeatMs <= 0) {
    return false;
  }
  return safeNow - lastHeartbeatMs <= leaseDurationMs;
}

/**
 * Pure evaluator for KDS kitchen-role mutex lease claims & renewals (`default 150_000` ms).
 */
export function evaluateKdsLease(
  currentDoc: any,
  deviceId: string,
  nowMs: number,
  force: boolean = false,
  leaseDurationMs: number = KDS_LEASE_DURATION_MS
): KdsLeaseEvaluationResult {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const nowIso = new Date(safeNow).toISOString();
  const expiresAtIso = new Date(safeNow + leaseDurationMs).toISOString();

  const currentActiveId: string | null =
    currentDoc && typeof currentDoc.activeKitchenDeviceId === 'string' && currentDoc.activeKitchenDeviceId
      ? currentDoc.activeKitchenDeviceId
      : null;
  const currentLastHeartbeat: string | null =
    currentDoc && typeof currentDoc.lastHeartbeat === 'string' ? currentDoc.lastHeartbeat : null;

  const lastHeartbeatMs = currentLastHeartbeat ? new Date(currentLastHeartbeat).getTime() : 0;
  const safeHeartbeatMs = Number.isFinite(lastHeartbeatMs) ? lastHeartbeatMs : 0;
  const isExpired = !currentActiveId || safeNow - safeHeartbeatMs > leaseDurationMs;
  const isOccupiedByOther = Boolean(currentActiveId && currentActiveId !== deviceId);

  if (isOccupiedByOther && !isExpired && !force) {
    return {
      allowed: false,
      isOccupiedByOther: true,
      isExpired: false,
      activeKitchenDeviceId: currentActiveId,
      lastHeartbeat: currentLastHeartbeat,
      nextSession: {
        activeKitchenDeviceId: currentActiveId,
        lastHeartbeat: currentLastHeartbeat,
        claimedAt: currentDoc?.claimedAt || null,
        leaseExpiresAt: currentDoc?.leaseExpiresAt || null,
      },
    };
  }

  const claimedAt =
    currentActiveId === deviceId && typeof currentDoc?.claimedAt === 'string' && currentDoc.claimedAt
      ? currentDoc.claimedAt
      : nowIso;

  return {
    allowed: true,
    isOccupiedByOther,
    isExpired,
    activeKitchenDeviceId: currentActiveId,
    lastHeartbeat: currentLastHeartbeat,
    nextSession: {
      activeKitchenDeviceId: deviceId,
      lastHeartbeat: nowIso,
      claimedAt,
      leaseExpiresAt: expiresAtIso,
    },
  };
}
