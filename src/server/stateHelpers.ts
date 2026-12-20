import {
  orderCalculationService,
  deriveTableStatuses,
  evaluateStoreSchedule,
  normalizePromoCombos,
  validateReservationConflicts,
} from '@sabay/shared';
import { MenuItem } from '../types';
import { getTaiwanDateString } from '../utils/dateUtils';
import type { LocalServerState } from './seedData';

export const sortByOrderIndex = (a: any, b: any) => (a.orderIndex ?? 9999) - (b.orderIndex ?? 9999);

export function calculatePromoDiscountForState(state: LocalServerState, items: any[]): number {
  const combos = normalizePromoCombos({
    livePromoCombos: state.livePromoCombos,
    livePromoCombo: state.livePromoCombo,
  });
  return orderCalculationService.calculatePromoComboDiscount(items, combos, state.liveMenu);
}

export function validateReservationBookingForState(
  state: LocalServerState,
  date: string,
  time: string,
  guestCount: number,
  tableNumber: string,
  isStaffOverride: boolean,
  currentResId?: string
): { error?: string } {
  const result = validateReservationConflicts(
    {
      id: currentResId,
      date,
      time,
      guestCount,
      tableNumber,
      isStaffOverride,
      allowMonopoly: false,
    },
    state.liveReservations,
    state.liveTables,
    { enforceDateAndAdvanceRules: true }
  );
  if (!result.isValid) {
    return { error: result.error };
  }
  return {};
}

export function syncTableStatusesWithTodayReservationsForState(state: LocalServerState): void {
  const todayStr = getTaiwanDateString();
  if (!state.liveTables || state.liveTables.length === 0) return;

  const nowMs = Date.now();
  const { tables: updatedTables, reservations: updatedReservations } = deriveTableStatuses(
    state.liveTables,
    state.liveOrders,
    state.liveReservations,
    nowMs,
    todayStr
  );

  updatedTables.forEach((updatedTb) => {
    const origTb = state.liveTables.find((t) => t.id === updatedTb.id);
    if (origTb) {
      const statusChangedToAvailable = origTb.status !== 'available' && updatedTb.status === 'available';
      Object.assign(origTb, updatedTb);

      const key = origTb.id.toString().trim();
      if (statusChangedToAvailable && state.tableCheckoutTimeouts.has(key)) {
        clearTimeout(state.tableCheckoutTimeouts.get(key)!);
        state.tableCheckoutTimeouts.delete(key);
      }
    }
  });

  updatedReservations.forEach((updatedRes) => {
    const origRes = state.liveReservations.find((r) => r.id === updatedRes.id);
    if (origRes && origRes.status !== updatedRes.status) {
      if (updatedRes.status === 'upcoming' && origRes.status === 'confirmed') {
        console.log(
          `[Sync Auto-Check] Automatically marked confirmed reservation ${origRes.id} (${origRes.customerName}) as upcoming.`
        );
      }
      Object.assign(origRes, updatedRes);
    }
  });
}

export function cleanupUnlistedReservationDataForState(state: LocalServerState): void {
  if (!Array.isArray(state.liveOrders) || !Array.isArray(state.liveReservations)) return;
  const validReservationIds = new Set(state.liveReservations.map((r) => r.id));
  const validReservationNos = new Set(
    state.liveReservations.map((r) => (r as any).reservationNo).filter(Boolean)
  );

  const initialCount = state.liveOrders.length;
  state.liveOrders = state.liveOrders.filter((order) => {
    if (!order.reservationNo && !order.reservationDate) {
      return true;
    }
    if (order.reservationNo) {
      const exists =
        validReservationIds.has(order.reservationNo) || validReservationNos.has(order.reservationNo);
      if (!exists) return false;
    }
    if (order.reservationDate) {
      const exists = state.liveReservations.some(
        (r) =>
          r.date === order.reservationDate &&
          String(r.tableNumber).trim() === String(order.tableNumber).trim()
      );
      if (!exists) return false;
    }
    return true;
  });

  if (state.liveOrders.length !== initialCount) {
    console.log(
      `[Reservation Cleanup] Purged ${initialCount - state.liveOrders.length} unlisted temporary reservation orders.`
    );
  }
}

export function isStoreOpenForState(
  state: LocalServerState,
  timestamp?: number,
  isReservation: boolean = false
): boolean {
  return evaluateStoreSchedule(
    {
      liveOperatingHours: state.liveOperatingHours,
      liveRestDays: state.liveRestDays,
      liveServicePaused: state.liveServicePaused,
    },
    timestamp ?? Date.now(),
    { isReservation }
  ).isOpen;
}

export function sanitizeMenu(menu: MenuItem[]): void {
  menu.forEach((item: any) => {
    if (!item.name) {
      item.name = { zh: '' };
    } else if (typeof item.name === 'string') {
      item.name = { zh: item.name };
    }
    if (!item.description) {
      item.description = { zh: '' };
    } else if (typeof item.description === 'string') {
      item.description = { zh: item.description };
    }
  });
}

export function checkAndRestoreSoldOutMenuItemsForState(
  state: LocalServerState,
  onChanged: () => void
): boolean {
  const todayStr = getTaiwanDateString();
  let changed = false;

  state.liveMenu.forEach((item) => {
    if (item.soldOutType === 'daily') {
      if (item.soldOutDate && item.soldOutDate < todayStr) {
        const dishName = typeof item.name === 'object' ? item.name.zh || item.name.en || item.id : item.name;
        console.log(
          `[Sabay Menu Auto-Restore] 🍲 餐點 [${item.id} - ${dishName}] 設為當日結清 (${item.soldOutDate})，已過台灣午夜，自動恢復為「可販售」！`
        );
        item.available = true;
        item.soldOutType = 'none';
        item.soldOutDate = undefined;
        item.soldOutAt = null;
        changed = true;
      }
    } else if (item.soldOutType === 'none' && item.available === false) {
      item.available = true;
      item.soldOutAt = null;
      changed = true;
    }
  });

  if (changed) {
    onChanged();
  }
  return changed;
}
