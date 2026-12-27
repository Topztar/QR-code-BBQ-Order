/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Order } from '../../types';
import * as kdsAudio from '../../utils/kdsAudio';
import { useKDSContinuousAlarm } from '../useKDSContinuousAlarm';
import { getKdsAudioLeaderManager, resetKdsAudioLeaderManagerForTests } from '../../utils/kdsAudioLeader';

function makeOrder(id: string, status: Order['status'], tableNumber = '5'): Order {
  return {
    id,
    tableNumber,
    items: [],
    subtotal: 100,
    serviceCharge: 0,
    total: 100,
    status,
    createdAt: new Date().toISOString(),
    customerAvatar: '',
    paymentMethod: 'cash',
    isMember: false,
    isPaid: false,
  };
}

describe('useKDSContinuousAlarm stability, multi-lang, and hang recovery', () => {
  const originalBC = (globalThis as any).BroadcastChannel;

  beforeEach(() => {
    (globalThis as any).BroadcastChannel = undefined;
    resetKdsAudioLeaderManagerForTests();
    getKdsAudioLeaderManager().promoteToLeader();
    vi.useFakeTimers();
  });

  afterEach(() => {
    kdsAudio.resetKdsAudioStateForTests();
    resetKdsAudioLeaderManagerForTests();
    (globalThis as any).BroadcastChannel = originalBC;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('does not reset the 8s cadence when unrelated orders change or orders array reference changes', async () => {
    const announceSpy = vi.spyOn(kdsAudio, 'announceOrderNotification').mockResolvedValue(undefined);
    const pendingOrder = makeOrder('ord-p1', 'pending', '3');

    const { rerender } = renderHook(
      ({ orders }) => useKDSContinuousAlarm({ orders, intervalMs: 8000, enabled: true, lang: 'zh' }),
      { initialProps: { orders: [pendingOrder] } }
    );

    // Initial cycle fires immediately
    expect(announceSpy).toHaveBeenCalledTimes(1);

    // After 2s, an unrelated preparing/completed order updates (new array reference)
    await vi.advanceTimersByTimeAsync(2000);
    rerender({
      orders: [pendingOrder, makeOrder('ord-prep', 'preparing', '7'), makeOrder('ord-done', 'completed', '8')],
    });
    expect(announceSpy).toHaveBeenCalledTimes(1);

    // Another 5900ms (total 7900ms): still should NOT have fired second cycle
    await vi.advanceTimersByTimeAsync(5900);
    expect(announceSpy).toHaveBeenCalledTimes(1);

    // Cross 8000ms mark (+100ms): fires second cycle accurately at 8s
    await vi.advanceTimersByTimeAsync(100);
    expect(announceSpy).toHaveBeenCalledTimes(2);
  });

  it('passes active lang ("en" and "vi") to formatOrderAnnouncementText and announceOrderNotification', async () => {
    const formatSpy = vi.spyOn(kdsAudio, 'formatOrderAnnouncementText');
    const announceSpy = vi.spyOn(kdsAudio, 'announceOrderNotification').mockResolvedValue(undefined);
    const pendingOrder = makeOrder('ord-lang-1', 'pending', '9');

    const enHook = renderHook(
      ({ lang }) => useKDSContinuousAlarm({ orders: [pendingOrder], intervalMs: 8000, enabled: true, lang }),
      { initialProps: { lang: 'en' as const } }
    );

    expect(formatSpy).toHaveBeenCalledWith([pendingOrder], 'en');
    expect(announceSpy).toHaveBeenCalledWith(expect.stringContaining('Table 9'), true, 'en');
    enHook.unmount();

    formatSpy.mockClear();
    announceSpy.mockClear();

    const viHook = renderHook(
      ({ lang }) => useKDSContinuousAlarm({ orders: [pendingOrder], intervalMs: 8000, enabled: true, lang }),
      { initialProps: { lang: 'vi' as const } }
    );

    expect(formatSpy).toHaveBeenCalledWith([pendingOrder], 'vi');
    expect(announceSpy).toHaveBeenCalledWith(expect.stringContaining('Bàn 9'), true, 'vi');
    viHook.unmount();
  });

  it('recovers after a hung TTS utterance via safety timeout so the next 8s cycle plays normally', async () => {
    // Install mock AudioContext & hanging speechSynthesis (never fires onend/onerror)
    (window as any).AudioContext = undefined;
    const synth = {
      speaking: false,
      pending: false,
      paused: false,
      onvoiceschanged: null,
      speak: vi.fn(() => {
        synth.speaking = true;
      }),
      cancel: vi.fn(() => {
        synth.speaking = false;
        synth.pending = false;
      }),
      pause: vi.fn(),
      resume: vi.fn(),
      getVoices: vi.fn(() => []),
    };
    (window as any).speechSynthesis = synth;
    (globalThis as any).SpeechSynthesisUtterance = class MockUtterance {
      lang = '';
      volume = 1;
      rate = 1;
      pitch = 1;
      voice: any = null;
      onend: (() => void) | null = null;
      onerror: ((err: any) => void) | null = null;
      constructor(public text: string) {}
    };

    const pendingOrder = makeOrder('ord-hang-1', 'pending', '2');

    await act(async () => {
      renderHook(() => useKDSContinuousAlarm({ orders: [pendingOrder], intervalMs: 8000, enabled: true, lang: 'en' }));
    });

    // Cycle 1 started speaking
    expect(synth.speak).toHaveBeenCalledTimes(1);

    // Advance past Cycle 1 safety timeout (~15.2s for "New order for Table 2, please confirm!") but before the 16s tick
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15500);
    });

    expect(synth.cancel).toHaveBeenCalled();
    expect((window as any).__kdsActiveUtterance).toBeNull();

    // Advance past the next 8s tick at 16s -> Cycle 2 plays normally because isPlayingRef was released
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(synth.speak).toHaveBeenCalledTimes(2);
  });
});
