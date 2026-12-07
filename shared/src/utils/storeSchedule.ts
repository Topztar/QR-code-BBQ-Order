import type { OperatingHourSlot, PromoCombo } from '../types';

export const TAIPEI_UTC_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export interface TaipeiTimeComponents {
  year: number;
  month: number; // 1-12
  date: number; // 1-31
  dayOfWeek: number; // 0 (Sun) - 6 (Sat)
  prevDayOfWeek: number; // 0-6
  hours: number; // 0-23
  minutes: number; // 0-59
  seconds: number; // 0-59
  totalMinutes: number; // 0-1439
  dateStr: string; // YYYY-MM-DD in Asia/Taipei
  prevDateStr: string; // Yesterday YYYY-MM-DD in Asia/Taipei
  dayStartUtcMs: number; // UTC ms corresponding to 00:00:00.000 Asia/Taipei of this date
}

export interface StoreScheduleSlotInput extends Partial<OperatingHourSlot> {
  reservationOnly?: boolean;
}

export interface StoreScheduleSettingsInput {
  liveOperatingHours?: StoreScheduleSlotInput[] | null;
  operatingHours?: StoreScheduleSlotInput[] | null;
  slots?: StoreScheduleSlotInput[] | null;
  sessions?: StoreScheduleSlotInput[] | null;
  liveRestDays?: string[] | null;
  restDays?: string[] | null;
  liveServicePaused?: boolean | null;
  servicePaused?: boolean | { servicePaused?: boolean } | null;
  /** Legacy boolean flags; only consulted when no schedule array is configured */
  manualClosed?: boolean | null;
  isOpen?: boolean | null;
}

export interface StoreScheduleEvaluation {
  isOpen: boolean;
  isRestDay: boolean;
  isServicePaused: boolean;
  isReservableOnlyNow: boolean;
  serverNowMs: number;
  nextTransitionAtMs: number | null;
  activeSlotName: string | null;
}

export interface NormalizedScheduleSlot {
  id: string;
  name: string;
  start: string;
  end: string;
  startMinutes: number;
  endMinutes: number;
  isOvernight: boolean;
  isAllDay: boolean;
  days: number[];
  isActive: boolean;
  isReservableOnly: boolean;
}

/**
 * Pure, deterministic Asia/Taipei (UTC+8, no DST) calendar decomposition from epoch ms.
 * Immune to container TZ (UTC vs local) and WebKit Date string parsing quirks.
 */
export function getTaipeiTimeComponents(nowMs: number = Date.now()): TaipeiTimeComponents {
  const safeMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const tw = new Date(safeMs + TAIPEI_UTC_OFFSET_MS);
  const year = tw.getUTCFullYear();
  const month = tw.getUTCMonth() + 1;
  const date = tw.getUTCDate();
  const dayOfWeek = tw.getUTCDay();
  const hours = tw.getUTCHours();
  const minutes = tw.getUTCMinutes();
  const seconds = tw.getUTCSeconds();

  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
  const dayStartUtcMs = Date.UTC(year, month - 1, date) - TAIPEI_UTC_OFFSET_MS;

  const prevTw = new Date(dayStartUtcMs - DAY_MS + TAIPEI_UTC_OFFSET_MS);
  const prevYear = prevTw.getUTCFullYear();
  const prevMonth = prevTw.getUTCMonth() + 1;
  const prevDate = prevTw.getUTCDate();
  const prevDateStr = `${prevYear}-${String(prevMonth).padStart(2, '0')}-${String(prevDate).padStart(2, '0')}`;

  return {
    year,
    month,
    date,
    dayOfWeek,
    prevDayOfWeek: (dayOfWeek + 6) % 7,
    hours,
    minutes,
    seconds,
    totalMinutes: hours * 60 + minutes,
    dateStr,
    prevDateStr,
    dayStartUtcMs,
  };
}

export function parseClockMinutes(timeStr: string | undefined | null, fallbackMinutes: number): number {
  if (typeof timeStr !== 'string') return fallbackMinutes;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if (!match) return fallbackMinutes;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 24 || m < 0 || m > 59) {
    return fallbackMinutes;
  }
  if (h === 24 && m > 0) return fallbackMinutes;
  return h * 60 + m;
}

/**
 * Parses a clock string ("H:MM" or "HH:MM") into minutes since midnight [0, 1440].
 * Returns null if input is missing or malformed.
 */
export function parseTimeToMinutes(timeStr?: string | null): number | null {
  const parsed = parseClockMinutes(timeStr, -1);
  return parsed < 0 ? null : parsed;
}

/**
 * Normalizes promo combo configuration from any supported schema
 * (PromoCombo[], `{ combos }`, single legacy PromoCombo object, or system settings doc)
 * into a canonical PromoCombo[] array.
 */
export function normalizePromoCombos(raw: unknown): PromoCombo[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.filter((c): c is PromoCombo => Boolean(c && typeof c === 'object'));
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.livePromoCombos) && obj.livePromoCombos.length > 0) {
      return obj.livePromoCombos.filter((c): c is PromoCombo => Boolean(c && typeof c === 'object'));
    }
    if (obj.livePromoCombo) {
      return normalizePromoCombos(obj.livePromoCombo);
    }
    if (Array.isArray(obj.combos)) {
      return obj.combos.filter((c): c is PromoCombo => Boolean(c && typeof c === 'object'));
    }
    if (typeof obj.requiredQty === 'number' || typeof obj.discountAmount === 'number') {
      return [obj as unknown as PromoCombo];
    }
  }
  return [];
}

function normalizeSlot(slot: StoreScheduleSlotInput, idx: number): NormalizedScheduleSlot {
  const start = typeof slot.start === 'string' && slot.start.trim() ? slot.start.trim() : '00:00';
  const end = typeof slot.end === 'string' && slot.end.trim() ? slot.end.trim() : '23:59';
  const startMinutes = parseClockMinutes(start, 0);
  const rawEndMinutes = parseClockMinutes(end, 23 * 60 + 59);

  // Treat 00:00 - 23:59 / 00:00 - 24:00 as a full 24h day [0, 1440) so emulator/all-day slots do not blink closed at 23:59
  const isAllDay = startMinutes === 0 && (rawEndMinutes === 23 * 60 + 59 || rawEndMinutes === 24 * 60);
  const endMinutes = isAllDay ? 24 * 60 : rawEndMinutes;
  const isOvernight = !isAllDay && endMinutes < startMinutes;

  const days =
    Array.isArray(slot.days) && slot.days.length > 0
      ? slot.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : [0, 1, 2, 3, 4, 5, 6];

  return {
    id: slot.id || `slot-${idx}`,
    name: typeof slot.name === 'string' ? slot.name : '',
    start,
    end,
    startMinutes,
    endMinutes,
    isOvernight,
    isAllDay,
    days,
    isActive: slot.isActive !== false,
    isReservableOnly: Boolean(slot.isReservableOnly ?? slot.reservationOnly),
  };
}

interface NormalizedSettings {
  hasConfiguredSlotsArray: boolean;
  slots: NormalizedScheduleSlot[];
  activeSlots: NormalizedScheduleSlot[];
  restDaySet: Set<string>;
  isServicePaused: boolean;
  legacyExplicitClosed: boolean;
}

function normalizeSettings(input: StoreScheduleSettingsInput | null | undefined): NormalizedSettings {
  if (!input || typeof input !== 'object') {
    return {
      hasConfiguredSlotsArray: false,
      slots: [],
      activeSlots: [],
      restDaySet: new Set(),
      isServicePaused: false,
      legacyExplicitClosed: false,
    };
  }

  const rawSlotsCandidate =
    input.liveOperatingHours ?? input.operatingHours ?? input.slots ?? input.sessions;
  const rawSlots = Array.isArray(rawSlotsCandidate) ? rawSlotsCandidate.filter(Boolean) : [];
  const hasConfiguredSlotsArray = rawSlots.length > 0;
  const slots = rawSlots.map((s, idx) => normalizeSlot(s, idx));
  const activeSlots = slots.filter((s) => s.isActive);

  const rawRestDays = input.liveRestDays ?? input.restDays;
  const restDaySet = new Set<string>(
    Array.isArray(rawRestDays)
      ? rawRestDays.map((d) => String(d).trim()).filter(Boolean)
      : []
  );

  const servicePausedField =
    input.liveServicePaused !== undefined && input.liveServicePaused !== null
      ? Boolean(input.liveServicePaused)
      : typeof input.servicePaused === 'object' && input.servicePaused !== null
        ? Boolean(input.servicePaused.servicePaused)
        : Boolean(input.servicePaused);

  // Legacy boolean flags are ONLY honored when no active schedule slots exist.
  // Prevents stale legacy `isOpen: false` or `manualClosed: true` from silently locking an active schedule.
  const legacyExplicitClosed =
    !hasConfiguredSlotsArray && (input.manualClosed === true || input.isOpen === false);

  return {
    hasConfiguredSlotsArray,
    slots,
    activeSlots,
    restDaySet,
    isServicePaused: servicePausedField,
    legacyExplicitClosed,
  };
}

interface InstantEvaluation {
  isOpen: boolean;
  isRestDay: boolean;
  isServicePaused: boolean;
  isReservableOnlyNow: boolean;
  activeSlotName: string | null;
}

function slotMatchesAt(
  slot: NormalizedScheduleSlot,
  tw: TaipeiTimeComponents,
  restDaySet: Set<string>
): boolean {
  if (slot.isAllDay) {
    return slot.days.includes(tw.dayOfWeek);
  }

  if (!slot.isOvernight) {
    // Half-open interval [startMinutes, endMinutes): e.g., 17:30 open, 23:30 closed
    return (
      slot.days.includes(tw.dayOfWeek) &&
      tw.totalMinutes >= slot.startMinutes &&
      tw.totalMinutes < slot.endMinutes
    );
  }

  // Overnight interval (e.g., 17:00 - 00:30):
  // Segment 1: today [startMinutes, 24:00) on slot's configured weekday
  if (slot.days.includes(tw.dayOfWeek) && tw.totalMinutes >= slot.startMinutes) {
    return true;
  }

  // Segment 2: post-midnight spill [00:00, endMinutes) belonging to yesterday's shift
  if (
    slot.days.includes(tw.prevDayOfWeek) &&
    !restDaySet.has(tw.prevDateStr) &&
    tw.totalMinutes < slot.endMinutes
  ) {
    return true;
  }

  return false;
}

function evaluateInstant(
  normalized: NormalizedSettings,
  nowMs: number,
  isReservation: boolean
): InstantEvaluation {
  const tw = getTaipeiTimeComponents(nowMs);
  const isRestDay = normalized.restDaySet.has(tw.dateStr);

  if (normalized.isServicePaused) {
    return {
      isOpen: false,
      isRestDay,
      isServicePaused: true,
      isReservableOnlyNow: false,
      activeSlotName: null,
    };
  }

  if (isRestDay) {
    return {
      isOpen: false,
      isRestDay: true,
      isServicePaused: false,
      isReservableOnlyNow: false,
      activeSlotName: null,
    };
  }

  if (!normalized.hasConfiguredSlotsArray) {
    return {
      isOpen: !normalized.legacyExplicitClosed,
      isRestDay: false,
      isServicePaused: false,
      isReservableOnlyNow: false,
      activeSlotName: null,
    };
  }

  if (normalized.activeSlots.length === 0) {
    return {
      isOpen: false,
      isRestDay: false,
      isServicePaused: false,
      isReservableOnlyNow: false,
      activeSlotName: null,
    };
  }

  let matchedGeneralSlot: NormalizedScheduleSlot | null = null;
  let matchedReservableSlot: NormalizedScheduleSlot | null = null;

  for (const slot of normalized.activeSlots) {
    if (!slotMatchesAt(slot, tw, normalized.restDaySet)) continue;
    if (slot.isReservableOnly) {
      if (!matchedReservableSlot) matchedReservableSlot = slot;
    } else {
      if (!matchedGeneralSlot) matchedGeneralSlot = slot;
    }
  }

  const isOpen = isReservation
    ? Boolean(matchedGeneralSlot || matchedReservableSlot)
    : Boolean(matchedGeneralSlot);

  const isReservableOnlyNow = !matchedGeneralSlot && Boolean(matchedReservableSlot);
  const activeSlotName = matchedGeneralSlot?.name || (isReservation ? matchedReservableSlot?.name || null : null);

  return {
    isOpen,
    isRestDay: false,
    isServicePaused: false,
    isReservableOnlyNow,
    activeSlotName,
  };
}

function computeNextTransitionAtMs(
  normalized: NormalizedSettings,
  nowMs: number,
  current: InstantEvaluation,
  isReservation: boolean
): number | null {
  if (normalized.isServicePaused) {
    return null;
  }

  const tw = getTaipeiTimeComponents(nowMs);
  const candidateSet = new Set<number>();

  // Scan from dayOffset -1 (yesterday's overnight spill end) through +7 (full weekly cycle + 1 day)
  for (let dayOffset = -1; dayOffset <= 7; dayOffset++) {
    const dayStartMs = tw.dayStartUtcMs + dayOffset * DAY_MS;
    const dayTw = getTaipeiTimeComponents(dayStartMs + 1000);

    // Midnight boundaries matter when restDays toggle or overnight slots cross midnight
    if (dayStartMs > nowMs) {
      candidateSet.add(dayStartMs);
    }

    for (const slot of normalized.activeSlots) {
      if (!slot.days.includes(dayTw.dayOfWeek)) continue;

      const startMs = dayStartMs + slot.startMinutes * MINUTE_MS;
      const endMs = slot.isOvernight
        ? dayStartMs + (24 * 60 + slot.endMinutes) * MINUTE_MS
        : dayStartMs + slot.endMinutes * MINUTE_MS;

      if (startMs > nowMs) candidateSet.add(startMs);
      if (endMs > nowMs) candidateSet.add(endMs);
    }
  }

  const sortedCandidates = Array.from(candidateSet).sort((a, b) => a - b);

  for (const boundaryMs of sortedCandidates) {
    const nextEval = evaluateInstant(normalized, boundaryMs, isReservation);
    if (
      nextEval.isOpen !== current.isOpen ||
      nextEval.isRestDay !== current.isRestDay ||
      nextEval.isReservableOnlyNow !== current.isReservableOnlyNow
    ) {
      return boundaryMs;
    }
  }

  return null;
}

/**
 * Single Source of Truth (SSOT) store schedule evaluator.
 * Evaluates Taiwan (Asia/Taipei, UTC+8) kitchen order acceptance windows, rest days,
 * overnight windows, reservation-only slots, and exact next transition timestamp.
 */
export function evaluateStoreSchedule(
  settings: StoreScheduleSettingsInput | null | undefined,
  nowTimestampMs: number = Date.now(),
  options?: { isReservation?: boolean }
): StoreScheduleEvaluation {
  const safeNowMs = Number.isFinite(nowTimestampMs) ? nowTimestampMs : Date.now();
  const isReservation = Boolean(options?.isReservation);
  const normalized = normalizeSettings(settings);
  const instant = evaluateInstant(normalized, safeNowMs, isReservation);
  const nextTransitionAtMs = computeNextTransitionAtMs(normalized, safeNowMs, instant, isReservation);

  return {
    isOpen: instant.isOpen,
    isRestDay: instant.isRestDay,
    isServicePaused: instant.isServicePaused,
    isReservableOnlyNow: instant.isReservableOnlyNow,
    serverNowMs: safeNowMs,
    nextTransitionAtMs,
    activeSlotName: instant.activeSlotName,
  };
}

/**
 * Boolean convenience wrapper matching legacy isStoreOpenFromData / isStoreOpen callers.
 */
export function isStoreOpenFromSchedule(
  settings: StoreScheduleSettingsInput | null | undefined,
  nowTimestampMs?: number,
  isReservation: boolean = false
): boolean {
  return evaluateStoreSchedule(settings, nowTimestampMs ?? Date.now(), { isReservation }).isOpen;
}

/**
 * Formats an operating hour slot label without duplicating "[預約專用]" / "[Reservation Only]"
 * when the slot name already contains that designation.
 */
export function formatOperatingHourSlotLabel(
  slot: Pick<OperatingHourSlot, 'name' | 'start' | 'end' | 'isReservableOnly'> | StoreScheduleSlotInput
): string {
  const rawName = typeof slot?.name === 'string' ? slot.name.trim() : '';
  const isReservable = Boolean(slot?.isReservableOnly ?? (slot as StoreScheduleSlotInput)?.reservationOnly);
  const alreadyTagged =
    rawName.includes('預約專用') || /reservation\s*only/i.test(rawName);

  const label = isReservable
    ? alreadyTagged
      ? rawName
      : rawName
        ? `${rawName} [預約專用]`
        : '預約專用'
    : rawName || '營業時段';

  const start = typeof slot?.start === 'string' ? slot.start.trim() : '';
  const end = typeof slot?.end === 'string' ? slot.end.trim() : '';
  return `${label} (${start} - ${end})`;
}

const STRICT_24H_TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const STRICT_ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface TakeoutPickupOptionsConfig {
  prepBufferMinutes?: number;
  stepMinutes?: number;
  maxLookaheadDays?: number;
}

export interface TakeoutPickupTimeOption {
  time: string;
  timestampMs: number;
  isOvernightSpillover: boolean;
}

export interface TakeoutPickupDayOption {
  date: string;
  dayOfWeek: number;
  isToday: boolean;
  isTomorrow: boolean;
  dayOffset: number;
  slots: TakeoutPickupTimeOption[];
  times: string[];
}

export interface TakeoutPickupOptionsResult {
  nowMs: number;
  todayDateStr: string;
  isServicePaused: boolean;
  isStoreOpenNow: boolean;
  isTodayRestDay: boolean;
  days: TakeoutPickupDayOption[];
  defaultDate: string | null;
  defaultTime: string | null;
}

export interface ValidateTakeoutPickupTimeOptions {
  pickupDate?: string | null;
  nowMs?: number;
  prepBufferMinutes?: number;
  graceMinutes?: number;
  maxLookaheadDays?: number;
}

export type TakeoutPickupValidationReason =
  | 'invalid_format'
  | 'invalid_date'
  | 'service_paused'
  | 'rest_day'
  | 'too_soon'
  | 'out_of_range'
  | 'outside_hours';

export interface ValidateTakeoutPickupTimeResult {
  isValid: boolean;
  error?: string;
  reason?: TakeoutPickupValidationReason;
  resolvedDate?: string;
  resolvedTime?: string;
  pickupTimestampMs?: number;
}

interface DayOpenInterval {
  startMin: number;
  endMin: number;
  isOvernightSpillover: boolean;
}

function formatClockMinutes(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function parseTaipeiDateStartUtcMs(dateStr: string): number | null {
  const match = dateStr.trim().match(STRICT_ISO_DATE_REGEX);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const utcCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    utcCheck.getUTCFullYear() !== year ||
    utcCheck.getUTCMonth() + 1 !== month ||
    utcCheck.getUTCDate() !== day
  ) {
    return null;
  }
  return Date.UTC(year, month - 1, day) - TAIPEI_UTC_OFFSET_MS;
}

/**
 * Computes half-open [startMin, endMin) general (non-reservable-only) operating intervals
 * for a specific Asia/Taipei calendar date, respecting explicit restDays and overnight spillover.
 */
function getGeneralOpenIntervalsForDay(
  normalized: NormalizedSettings,
  dayTw: TaipeiTimeComponents
): DayOpenInterval[] {
  // Explicit current-date rest-day gate (cannot rely solely on slotMatchesAt which only checks prevDateStr)
  if (normalized.restDaySet.has(dayTw.dateStr)) {
    return [];
  }

  if (!normalized.hasConfiguredSlotsArray) {
    return normalized.legacyExplicitClosed
      ? []
      : [{ startMin: 0, endMin: 24 * 60, isOvernightSpillover: false }];
  }

  const generalSlots = normalized.activeSlots.filter((s) => !s.isReservableOnly);
  if (generalSlots.length === 0) {
    return [];
  }

  const intervals: DayOpenInterval[] = [];
  for (const slot of generalSlots) {
    if (slot.isAllDay) {
      if (slot.days.includes(dayTw.dayOfWeek)) {
        intervals.push({ startMin: 0, endMin: 24 * 60, isOvernightSpillover: false });
      }
      continue;
    }

    if (!slot.isOvernight) {
      if (slot.days.includes(dayTw.dayOfWeek) && slot.endMinutes > slot.startMinutes) {
        intervals.push({
          startMin: slot.startMinutes,
          endMin: slot.endMinutes,
          isOvernightSpillover: false,
        });
      }
      continue;
    }

    // Overnight shift (e.g. 17:00 - 00:30):
    // Segment 1: post-midnight spillover [00:00, endMinutes) belonging to previous day's shift
    if (
      slot.endMinutes > 0 &&
      slot.days.includes(dayTw.prevDayOfWeek) &&
      !normalized.restDaySet.has(dayTw.prevDateStr)
    ) {
      intervals.push({
        startMin: 0,
        endMin: slot.endMinutes,
        isOvernightSpillover: true,
      });
    }

    // Segment 2: evening segment [startMinutes, 24:00) on this day's shift
    if (slot.days.includes(dayTw.dayOfWeek) && slot.startMinutes < 24 * 60) {
      intervals.push({
        startMin: slot.startMinutes,
        endMin: 24 * 60,
        isOvernightSpillover: false,
      });
    }
  }

  return intervals;
}

/**
 * SSOT generator for available takeout pickup dates and time slots in Asia/Taipei (UTC+8).
 * Enforces general (non-reservable-only) slots, explicit restDays, overnight spillover,
 * 20-min prep buffer, and multi-day rollover up to `maxLookaheadDays` (default 7).
 */
export function getAvailableTakeoutPickupOptions(
  settings: StoreScheduleSettingsInput | null | undefined,
  nowMs: number = Date.now(),
  opts?: TakeoutPickupOptionsConfig
): TakeoutPickupOptionsResult {
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const prepBufferMinutes =
    typeof opts?.prepBufferMinutes === 'number' && opts.prepBufferMinutes >= 0
      ? opts.prepBufferMinutes
      : 20;
  const stepMinutes =
    typeof opts?.stepMinutes === 'number' && opts.stepMinutes >= 1 ? Math.floor(opts.stepMinutes) : 15;
  const maxLookaheadDays =
    typeof opts?.maxLookaheadDays === 'number' && opts.maxLookaheadDays >= 0
      ? Math.floor(opts.maxLookaheadDays)
      : 7;

  const normalized = normalizeSettings(settings);
  const todayTw = getTaipeiTimeComponents(safeNowMs);
  const instant = evaluateInstant(normalized, safeNowMs, false);

  if (normalized.isServicePaused) {
    return {
      nowMs: safeNowMs,
      todayDateStr: todayTw.dateStr,
      isServicePaused: true,
      isStoreOpenNow: false,
      isTodayRestDay: instant.isRestDay,
      days: [],
      defaultDate: null,
      defaultTime: null,
    };
  }

  const earliestAllowedMs = safeNowMs + prepBufferMinutes * MINUTE_MS;
  const days: TakeoutPickupDayOption[] = [];

  for (let dayOffset = 0; dayOffset <= maxLookaheadDays; dayOffset++) {
    const dayStartMs = todayTw.dayStartUtcMs + dayOffset * DAY_MS;
    const dayTw = getTaipeiTimeComponents(dayStartMs + 1000);
    const intervals = getGeneralOpenIntervalsForDay(normalized, dayTw);
    if (intervals.length === 0) continue;

    const earliestMinOnDay =
      earliestAllowedMs > dayStartMs
        ? Math.ceil((earliestAllowedMs - dayStartMs) / MINUTE_MS)
        : 0;

    const slotMap = new Map<number, TakeoutPickupTimeOption>();
    for (const interval of intervals) {
      const stepsToSkip =
        earliestMinOnDay > interval.startMin
          ? Math.ceil((earliestMinOnDay - interval.startMin) / stepMinutes)
          : 0;
      const firstMin = interval.startMin + Math.max(0, stepsToSkip) * stepMinutes;

      for (let m = firstMin; m < interval.endMin; m += stepMinutes) {
        if (m < 0 || m >= 24 * 60) continue;
        const timestampMs = dayStartMs + m * MINUTE_MS;
        if (timestampMs < earliestAllowedMs) continue;
        if (!slotMap.has(m)) {
          slotMap.set(m, {
            time: formatClockMinutes(m),
            timestampMs,
            isOvernightSpillover: interval.isOvernightSpillover,
          });
        }
      }
    }

    if (slotMap.size > 0) {
      const sortedSlots = Array.from(slotMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, opt]) => opt);

      days.push({
        date: dayTw.dateStr,
        dayOfWeek: dayTw.dayOfWeek,
        isToday: dayOffset === 0,
        isTomorrow: dayOffset === 1,
        dayOffset,
        slots: sortedSlots,
        times: sortedSlots.map((s) => s.time),
      });
    }
  }

  return {
    nowMs: safeNowMs,
    todayDateStr: todayTw.dateStr,
    isServicePaused: false,
    isStoreOpenNow: instant.isOpen,
    isTodayRestDay: instant.isRestDay,
    days,
    defaultDate: days[0]?.date ?? null,
    defaultTime: days[0]?.times[0] ?? null,
  };
}

/**
 * SSOT validator for customer/API takeout pickup times in Asia/Taipei (UTC+8).
 * Enforces strict 24h HH:MM format, restDays, general operating intervals, overnight spillover,
 * and prep buffer (with configurable server grace, default 20m - 5m = 15m).
 * When `pickupDate` is omitted (legacy callers), scans `0..maxLookaheadDays` for the earliest valid date.
 */
export function validateTakeoutPickupTime(
  settings: StoreScheduleSettingsInput | null | undefined,
  pickupTime: string | null | undefined,
  opts?: ValidateTakeoutPickupTimeOptions
): ValidateTakeoutPickupTimeResult {
  const trimmedTime = typeof pickupTime === 'string' ? pickupTime.trim() : '';
  if (!trimmedTime || !STRICT_24H_TIME_REGEX.test(trimmedTime)) {
    return {
      isValid: false,
      error: '預計取餐時間格式不正確，請使用 24 小時制 HH:MM（例如 18:30）',
      reason: 'invalid_format',
    };
  }

  const targetMinutes = parseTimeToMinutes(trimmedTime);
  if (targetMinutes === null || targetMinutes >= 24 * 60) {
    return {
      isValid: false,
      error: '預計取餐時間格式不正確，請使用 24 小時制 HH:MM（例如 18:30）',
      reason: 'invalid_format',
    };
  }

  const safeNowMs = typeof opts?.nowMs === 'number' && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const prepBufferMinutes =
    typeof opts?.prepBufferMinutes === 'number' && opts.prepBufferMinutes >= 0
      ? opts.prepBufferMinutes
      : 20;
  const graceMinutes =
    typeof opts?.graceMinutes === 'number' && opts.graceMinutes >= 0 ? opts.graceMinutes : 5;
  const maxLookaheadDays =
    typeof opts?.maxLookaheadDays === 'number' && opts.maxLookaheadDays >= 0
      ? Math.floor(opts.maxLookaheadDays)
      : 7;

  const normalized = normalizeSettings(settings);
  if (normalized.isServicePaused) {
    return {
      isValid: false,
      error: '目前店家暫停接單中，暫時無法預約外帶取餐',
      reason: 'service_paused',
    };
  }

  const todayTw = getTaipeiTimeComponents(safeNowMs);
  const effectiveLeadMinutes = Math.max(0, prepBufferMinutes - graceMinutes);
  const minAllowedMs = safeNowMs + effectiveLeadMinutes * MINUTE_MS;

  const rawDate = typeof opts?.pickupDate === 'string' ? opts.pickupDate.trim() : '';

  if (rawDate) {
    const targetDayStartUtcMs = parseTaipeiDateStartUtcMs(rawDate);
    if (targetDayStartUtcMs === null) {
      return {
        isValid: false,
        error: '預計取餐日期格式不正確，請使用 YYYY-MM-DD',
        reason: 'invalid_date',
      };
    }

    const dayDiff = Math.round((targetDayStartUtcMs - todayTw.dayStartUtcMs) / DAY_MS);
    if (dayDiff > maxLookaheadDays) {
      return {
        isValid: false,
        error: `外帶預約最多僅開放未來 ${maxLookaheadDays} 天內取餐`,
        reason: 'out_of_range',
      };
    }

    const targetMs = targetDayStartUtcMs + targetMinutes * MINUTE_MS;
    if (dayDiff < 0 || targetMs < minAllowedMs) {
      return {
        isValid: false,
        error: '預計取餐時間早於目前可製作時間，請重新選擇有效取餐時段',
        reason: 'too_soon',
      };
    }

    if (normalized.restDaySet.has(rawDate)) {
      return {
        isValid: false,
        error: `${rawDate} 為店家特休日，請改選其他營業日取餐`,
        reason: 'rest_day',
      };
    }

    const targetDayTw = getTaipeiTimeComponents(targetDayStartUtcMs + 1000);
    const intervals = getGeneralOpenIntervalsForDay(normalized, targetDayTw);
    const inOpenSlot = intervals.some(
      (iv) => targetMinutes >= iv.startMin && targetMinutes < iv.endMin
    );

    if (!inOpenSlot) {
      return {
        isValid: false,
        error: `${rawDate} ${trimmedTime} 非外帶營業取餐時段，請選擇營業時間內之時段`,
        reason: 'outside_hours',
      };
    }

    return {
      isValid: true,
      resolvedDate: rawDate,
      resolvedTime: trimmedTime,
      pickupTimestampMs: targetMs,
    };
  }

  // Backward-compatible path when pickupDate is omitted:
  // Scan 0..maxLookaheadDays for the earliest open general day where targetMs >= minAllowedMs.
  for (let dayOffset = 0; dayOffset <= maxLookaheadDays; dayOffset++) {
    const dayStartMs = todayTw.dayStartUtcMs + dayOffset * DAY_MS;
    const dayTw = getTaipeiTimeComponents(dayStartMs + 1000);
    if (normalized.restDaySet.has(dayTw.dateStr)) continue;

    const targetMs = dayStartMs + targetMinutes * MINUTE_MS;
    if (targetMs < minAllowedMs) continue;

    const intervals = getGeneralOpenIntervalsForDay(normalized, dayTw);
    const inOpenSlot = intervals.some(
      (iv) => targetMinutes >= iv.startMin && targetMinutes < iv.endMin
    );
    if (inOpenSlot) {
      return {
        isValid: true,
        resolvedDate: dayTw.dateStr,
        resolvedTime: trimmedTime,
        pickupTimestampMs: targetMs,
      };
    }
  }

  return {
    isValid: false,
    error: `${trimmedTime} 非外帶營業取餐時段，請選擇營業時間內之時段`,
    reason: 'outside_hours',
  };
}
