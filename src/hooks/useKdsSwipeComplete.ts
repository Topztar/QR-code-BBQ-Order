import { useState, useCallback, useRef } from 'react';
import { OrderStatus } from '../types';

export interface KdsDragState {
  startX: number;
  currentX: number;
  isDragging: boolean;
}

export interface UseKdsSwipeCompleteParams {
  onComplete: (orderId: string, newStatus: OrderStatus) => void | Promise<void>;
  thresholdPx?: number;
}

/**
 * Manages swipe-to-complete drag state for KDS tickets without stale closures
 * on `onComplete` (uses a ref to always invoke the latest status handler).
 */
export function useKdsSwipeComplete({
  onComplete,
  thresholdPx = 150,
}: UseKdsSwipeCompleteParams) {
  const [dragStates, setDragStates] = useState<Record<string, KdsDragState>>({});
  const dragStatesRef = useRef<Record<string, KdsDragState>>({});
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const handleCardTouchStart = useCallback((orderId: string, clientX: number) => {
    setDragStates((prev) => {
      const next = {
        ...prev,
        [orderId]: { startX: clientX, currentX: clientX, isDragging: true },
      };
      dragStatesRef.current = next;
      return next;
    });
  }, []);

  const handleCardTouchMove = useCallback((orderId: string, clientX: number) => {
    setDragStates((prev) => {
      const drag = prev[orderId];
      if (!drag || !drag.isDragging) return prev;
      const next = {
        ...prev,
        [orderId]: { ...drag, currentX: clientX },
      };
      dragStatesRef.current = next;
      return next;
    });
  }, []);

  const handleCardTouchEnd = useCallback(
    (orderId: string) => {
      const drag = dragStatesRef.current[orderId];
      if (!drag || !drag.isDragging) return;

      const offset = Math.max(0, drag.currentX - drag.startX);
      setDragStates((prev) => {
        if (!prev[orderId]) return prev;
        const next = { ...prev };
        delete next[orderId];
        dragStatesRef.current = next;
        return next;
      });

      if (offset >= thresholdPx) {
        void onCompleteRef.current(orderId, 'completed');
      }
    },
    [thresholdPx]
  );

  return {
    dragStates,
    handleCardTouchStart,
    handleCardTouchMove,
    handleCardTouchEnd,
  };
}
