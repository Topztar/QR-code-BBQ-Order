import { useState, useEffect, useRef } from 'react';
import { MenuItem, OperatingHourSlot } from '../../types';
import { apiFetch } from '../../lib/api';
import { evaluateStoreSchedule } from '@sabay/shared';

export function useStoreSchedule(
  setMenuItems: (val: MenuItem[] | ((prev: MenuItem[]) => MenuItem[])) => void
) {
  const [operatingHours, setOperatingHours] = useState<OperatingHourSlot[]>([]);
  const [isOpen, setIsOpen] = useState<boolean>(true);
  const [isRestDay, setIsRestDay] = useState<boolean>(false);
  const [isReservableOnlyNow, setIsReservableOnlyNow] = useState<boolean>(false);
  const [restDays, setRestDays] = useState<string[]>([]);
  const [nextTransitionAtMs, setNextTransitionAtMs] = useState<number | null>(null);
  const [servicePaused, setServicePaused] = useState<boolean>(false);

  const serverClockOffsetMsRef = useRef<number>(0);
  const lastStoreStatusRefreshRef = useRef<number>(0);
  const hasLoadedScheduleRef = useRef<boolean>(false);
  const operatingHoursRef = useRef<OperatingHourSlot[]>([]);
  const restDaysRef = useRef<string[]>([]);
  const servicePausedRef = useRef<boolean>(false);

  operatingHoursRef.current = operatingHours;
  restDaysRef.current = restDays;
  servicePausedRef.current = servicePaused;

  const syncServerClockOffset = (serverNowMs: unknown) => {
    if (typeof serverNowMs === 'number' && Number.isFinite(serverNowMs) && serverNowMs > 0) {
      serverClockOffsetMsRef.current = serverNowMs - Date.now();
    }
  };

  const recalculateScheduleLocally = (
    slotsOverride?: OperatingHourSlot[],
    restDaysOverride?: string[],
    pausedOverride?: boolean
  ) => {
    const slots = slotsOverride ?? operatingHoursRef.current;
    const rDays = restDaysOverride ?? restDaysRef.current;
    const paused = pausedOverride ?? servicePausedRef.current;
    const effectiveNowMs = Date.now() + serverClockOffsetMsRef.current;
    const evalResult = evaluateStoreSchedule(
      { operatingHours: slots, restDays: rDays, servicePaused: paused },
      effectiveNowMs
    );
    setIsOpen(evalResult.isOpen);
    setIsRestDay(evalResult.isRestDay);
    setIsReservableOnlyNow(evalResult.isReservableOnlyNow);
    setNextTransitionAtMs(evalResult.nextTransitionAtMs);
    return evalResult;
  };

  const applySchedulePayload = (
    statusData: any,
    slotsOverride?: OperatingHourSlot[],
    restDaysOverride?: string[],
    pausedOverride?: boolean,
    fallbackNextTransition?: number | null
  ) => {
    const nextSlots = slotsOverride ?? (Array.isArray(statusData?.operatingHours) ? statusData.operatingHours : operatingHoursRef.current);
    const nextRestDays = restDaysOverride ?? (Array.isArray(statusData?.restDays) ? statusData.restDays : restDaysRef.current);
    const nextPaused = pausedOverride !== undefined
      ? pausedOverride
      : (statusData?.servicePaused !== undefined ? !!statusData.servicePaused : servicePausedRef.current);

    if (slotsOverride !== undefined || Array.isArray(statusData?.operatingHours)) {
      setOperatingHours(nextSlots);
    }
    if (restDaysOverride !== undefined || Array.isArray(statusData?.restDays)) {
      setRestDays(nextRestDays);
    }
    if (pausedOverride !== undefined || statusData?.servicePaused !== undefined) {
      setServicePaused(nextPaused);
    }

    hasLoadedScheduleRef.current = true;
    const localEval = evaluateStoreSchedule(
      { operatingHours: nextSlots, restDays: nextRestDays, servicePaused: nextPaused },
      Date.now() + serverClockOffsetMsRef.current
    );
    setIsOpen(statusData?.isOpen !== undefined ? !!statusData.isOpen : localEval.isOpen);
    setIsRestDay(statusData?.isRestDay !== undefined ? !!statusData.isRestDay : localEval.isRestDay);
    setIsReservableOnlyNow(
      statusData?.isReservableOnlyNow !== undefined
        ? !!statusData.isReservableOnlyNow
        : localEval.isReservableOnlyNow
    );
    const resolvedTransition =
      statusData?.nextTransitionAtMs !== undefined
        ? statusData.nextTransitionAtMs
        : (fallbackNextTransition ?? localEval.nextTransitionAtMs);
    setNextTransitionAtMs(resolvedTransition);
  };

  const refreshStoreStatus = async (force: boolean = false, minIntervalMs: number = 15000) => {
    const now = Date.now();
    if (!force && now - lastStoreStatusRefreshRef.current < minIntervalMs) {
      return;
    }
    lastStoreStatusRefreshRef.current = now;
    try {
      const res = await apiFetch('/api/store-status', { forceAuth: false });
      if (!res || !res.ok) return;
      const contentType = res.headers?.get ? res.headers.get('content-type') : null;
      if (contentType && !contentType.includes('application/json')) return;
      const statusData = await res.json();
      if (!statusData || typeof statusData !== 'object') return;

      syncServerClockOffset(statusData.serverNowMs ?? statusData.timestamp);
      applySchedulePayload(statusData);

      if (Array.isArray(statusData.soldOutItemIds)) {
        const soldOutSet = new Set(statusData.soldOutItemIds);
        setMenuItems((prev) =>
          prev.map((m) => ({
            ...m,
            available: !soldOutSet.has(m.id),
          }))
        );
      }
    } catch (err) {
      console.warn('[Sabay Sync] Lightweight /api/store-status refresh failed:', err);
    }
  };

  // Zero-extra-Firestore-read schedule boundary timer:
  // Automatically unlocks/locks at exact nextTransitionAtMs without polling storms.
  useEffect(() => {
    if (!hasLoadedScheduleRef.current || servicePaused) return;

    const effectiveNowMs = Date.now() + serverClockOffsetMsRef.current;
    const targetTransitionMs =
      nextTransitionAtMs ??
      evaluateStoreSchedule(
        { operatingHours, restDays, servicePaused },
        effectiveNowMs
      ).nextTransitionAtMs;

    if (!targetTransitionMs) return;

    const MAX_TIMEOUT_MS = 24 * 60 * 60 * 1000;
    const rawDelayMs = targetTransitionMs - effectiveNowMs + 250;
    const delayMs = Math.min(Math.max(250, rawDelayMs), MAX_TIMEOUT_MS);

    const timerId = setTimeout(() => {
      recalculateScheduleLocally();
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshStoreStatus(false);
      }
    }, delayMs);

    return () => {
      clearTimeout(timerId);
    };
  }, [operatingHours, restDays, servicePaused, nextTransitionAtMs]);

  return {
    operatingHours,
    setOperatingHours,
    isOpen,
    setIsOpen,
    isRestDay,
    setIsRestDay,
    isReservableOnlyNow,
    setIsReservableOnlyNow,
    restDays,
    setRestDays,
    nextTransitionAtMs,
    setNextTransitionAtMs,
    servicePaused,
    setServicePaused,
    serverClockOffsetMsRef,
    lastStoreStatusRefreshRef,
    hasLoadedScheduleRef,
    operatingHoursRef,
    restDaysRef,
    servicePausedRef,
    syncServerClockOffset,
    recalculateScheduleLocally,
    applySchedulePayload,
    refreshStoreStatus,
  };
}
