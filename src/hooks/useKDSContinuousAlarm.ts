import { useEffect, useRef, useMemo, useCallback } from 'react';
import { Language, Order } from '../types';
import { announceOrderNotification, formatOrderAnnouncementText, stopSpeech, isAudioLeader } from '../utils/kdsAudio';

interface UseKDSAlarmOptions {
  orders: Order[];
  intervalMs?: number; // Repetition cadence, default 8000ms
  enabled?: boolean;   // Kitchen audio toggle
  lang?: Language;     // Active KDS language, default 'zh'
}

export const useKDSContinuousAlarm = ({
  orders,
  intervalMs = 8000,
  enabled = true,
  lang = 'zh',
}: UseKDSAlarmOptions) => {
  const isPlayingRef = useRef<boolean>(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 1. Strict SSOT filter for unacknowledged orders
  const pendingOrders = useMemo(() => {
    return orders.filter(
      (order) => order.status === 'pending' || order.status === 'confirmed' || order.status === 'pending_kitchen_verification'
    );
  }, [orders]);

  // Keep latest pending orders & language in refs so unrelated order updates never reset the 8s timer
  const pendingOrdersRef = useRef<Order[]>(pendingOrders);
  pendingOrdersRef.current = pendingOrders;

  const langRef = useRef<Language>(lang);
  langRef.current = lang;

  const hasPendingOrders = pendingOrders.length > 0;

  // 2. Execution cycle: Chime -> Vocalize using existing KDS audio utilities
  const executeAlarmCycle = useCallback(async () => {
    const currentPending = pendingOrdersRef.current;
    if (isPlayingRef.current || currentPending.length === 0) return;
    // Cross-Tab Leader Election: Follower tabs remain silent
    if (!isAudioLeader()) return;

    isPlayingRef.current = true;
    try {
      const activeLang = langRef.current || 'zh';
      const text = formatOrderAnnouncementText(currentPending, activeLang);
      // announceOrderNotification plays Web Audio chime, then speaks text
      await announceOrderNotification(text, true, activeLang);
    } catch (err) {
      console.warn('[KDS Alarm Cycle Error]', err);
    } finally {
      isPlayingRef.current = false;
    }
  }, []);

  // 3. Polling lifecycle management (depends only on stable booleans & intervalMs)
  useEffect(() => {
    if (!enabled || !hasPendingOrders) {
      // Termination condition: Clear intervals and abort speech immediately
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      stopSpeech();
      isPlayingRef.current = false;
      return;
    }

    if (!timerRef.current) {
      void executeAlarmCycle(); // Trigger first iteration immediately
      timerRef.current = setInterval(() => {
        void executeAlarmCycle();
      }, intervalMs);
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [enabled, hasPendingOrders, intervalMs, executeAlarmCycle]);

  return {
    pendingCount: pendingOrders.length,
  };
};
