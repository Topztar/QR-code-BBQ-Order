/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import type { Order } from '../src/types';

const mockOrderCtx = {
  kdsRole: 'staff' as 'kitchen' | 'staff',
  isKitchenPreempted: false,
  handleClaimKitchenRole: vi.fn().mockResolvedValue({ success: true }),
  handleReleaseKitchenRole: vi.fn().mockResolvedValue(undefined),
  dismissPreemptedAlert: vi.fn(),
};

vi.mock('../src/context/OrderDataContext', () => ({
  useOrderData: () => mockOrderCtx,
}));

vi.mock('../src/hooks/useKDSContinuousAlarm', () => ({
  useKDSContinuousAlarm: () => ({
    pendingCount: 0,
  }),
}));

vi.mock('../src/hooks/useIdleTimeout', () => ({
  useIdleTimeout: () => false,
}));

vi.mock('../src/utils/kdsAudio', () => ({
  unlockAudio: vi.fn().mockResolvedValue(true),
  bindOneTimeAudioUnlock: vi.fn(() => () => {}),
  isAudioContextRunning: vi.fn(() => false),
  playOrderChimeSound: vi.fn().mockResolvedValue(undefined),
  playStatusBeepSound: vi.fn().mockResolvedValue(undefined),
  announceOrderNotification: vi.fn().mockResolvedValue(undefined),
  formatOrderAnnouncementText: vi.fn(() => ''),
  stopSpeech: vi.fn(),
  speakUtterance: vi.fn().mockResolvedValue(undefined),
  playOvertimeBeepSound: vi.fn().mockResolvedValue(undefined),
  isAudioLeader: vi.fn(() => true),
}));

import { KitchenDisplaySystem } from '../src/components/KitchenDisplaySystem';
import * as kdsAudio from '../src/utils/kdsAudio';
import { getKdsAudioLeaderManager, resetKdsAudioLeaderManagerForTests } from '../src/utils/kdsAudioLeader';

function makeOrder(id: string, status: Order['status'] = 'preparing', createdAt = new Date().toISOString()): Order {
  return {
    id,
    tableNumber: '3',
    items: [
      {
        id: `it-${id}`,
        menuItemId: 'sk-01',
        name: { zh: '炭烤豬肉串', en: 'Pork Skewer' },
        price: 100,
        qty: 1,
        isCompleted: false,
        customization: { spiciness: 0, notes: '' },
      },
    ],
    subtotal: 100,
    serviceCharge: 0,
    total: 100,
    status,
    createdAt,
    customerAvatar: '',
    paymentMethod: 'cash',
    isMember: false,
    isPaid: false,
  };
}

describe('KitchenDisplaySystem behavior fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockOrderCtx.kdsRole = 'staff';
  });

  afterEach(() => {
    cleanup();
    resetKdsAudioLeaderManagerForTests();
    vi.useRealTimers();
    delete (Element.prototype as any).scrollIntoView;
  });

  it('Does not auto-claim kitchen role on mount when kdsRole defaults to staff', () => {
    render(
      <KitchenDisplaySystem
        currentLang="zh"
        orders={[]}
        onUpdateOrderStatus={vi.fn().mockResolvedValue(undefined)}
        printLogs={[]}
        onClearPrintLogs={vi.fn().mockResolvedValue(undefined)}
        printerIp="192.168.123.100"
        onUpdatePrinterIp={vi.fn().mockResolvedValue({ success: true })}
        onPrintTestPage={vi.fn().mockResolvedValue({ success: true })}
      />
    );

    expect(mockOrderCtx.handleClaimKitchenRole).not.toHaveBeenCalled();
  });

  it('Does not show legacy "廚房票據機已列印全新工作單" banner when completing an order and deduplicates simultaneous calls', async () => {
    let resolveStatus!: () => void;
    const onUpdateOrderStatus = vi.fn().mockImplementation(
      () => new Promise<void>((resolve) => {
        resolveStatus = resolve;
      })
    );

    const order = makeOrder('ORD-STATUS-1', 'preparing');
    render(
      <KitchenDisplaySystem
        currentLang="zh"
        orders={[order]}
        onUpdateOrderStatus={onUpdateOrderStatus}
        printLogs={[]}
        onClearPrintLogs={vi.fn().mockResolvedValue(undefined)}
        printerIp="192.168.123.100"
        onUpdatePrinterIp={vi.fn().mockResolvedValue({ success: true })}
        onPrintTestPage={vi.fn().mockResolvedValue({ success: true })}
      />
    );

    const completeBtn = document.querySelector('#kds-complete-btn-ORD-STATUS-1') as HTMLButtonElement;
    expect(completeBtn).toBeTruthy();

    fireEvent.click(completeBtn);
    fireEvent.click(completeBtn);

    expect(onUpdateOrderStatus).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveStatus();
      await Promise.resolve();
    });

    expect(screen.queryByText(/廚房票據機已列印全新工作單/)).toBeNull();
  });

  it('Auto-scrolls header into view when a new active order arrives and autoScrollEnabled is ON, and skips when OFF', () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    const initialOrder = makeOrder('ORD-OLD-1', 'preparing', new Date(Date.now() - 120_000).toISOString());
    const { rerender } = render(
      <KitchenDisplaySystem
        currentLang="zh"
        orders={[initialOrder]}
        onUpdateOrderStatus={vi.fn().mockResolvedValue(undefined)}
        printLogs={[]}
        onClearPrintLogs={vi.fn().mockResolvedValue(undefined)}
        printerIp="192.168.123.100"
        onUpdatePrinterIp={vi.fn().mockResolvedValue({ success: true })}
        onPrintTestPage={vi.fn().mockResolvedValue({ success: true })}
      />
    );

    expect(scrollIntoViewMock).not.toHaveBeenCalled();

    // New active order arrives with autoScrollEnabled ON -> scrolls once
    const newOrder1 = makeOrder('ORD-NEW-1', 'pending', new Date().toISOString());
    rerender(
      <KitchenDisplaySystem
        currentLang="zh"
        orders={[newOrder1, initialOrder]}
        onUpdateOrderStatus={vi.fn().mockResolvedValue(undefined)}
        printLogs={[]}
        onClearPrintLogs={vi.fn().mockResolvedValue(undefined)}
        printerIp="192.168.123.100"
        onUpdatePrinterIp={vi.fn().mockResolvedValue({ success: true })}
        onPrintTestPage={vi.fn().mockResolvedValue({ success: true })}
      />
    );
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

    // Toggle auto-scroll OFF
    const toggleBtn = document.querySelector('#kds-autoscroll-toggle-btn') as HTMLButtonElement;
    expect(toggleBtn).toBeTruthy();
    fireEvent.click(toggleBtn);

    const newOrder2 = makeOrder('ORD-NEW-2', 'pending', new Date().toISOString());
    rerender(
      <KitchenDisplaySystem
        currentLang="zh"
        orders={[newOrder2, newOrder1, initialOrder]}
        onUpdateOrderStatus={vi.fn().mockResolvedValue(undefined)}
        printLogs={[]}
        onClearPrintLogs={vi.fn().mockResolvedValue(undefined)}
        printerIp="192.168.123.100"
        onUpdatePrinterIp={vi.fn().mockResolvedValue({ success: true })}
        onPrintTestPage={vi.fn().mockResolvedValue({ success: true })}
      />
    );
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
  });

  it('Guards playOvertimeBeepSound behind ttsEnabled and isAudioLeader, and checks periodically every 60s', async () => {
    const originalBC = (globalThis as any).BroadcastChannel;
    (globalThis as any).BroadcastChannel = undefined;
    resetKdsAudioLeaderManagerForTests();
    vi.useFakeTimers();

    try {
      const overtimeCreatedAt = new Date(Date.now() - 35 * 60 * 1000).toISOString();
      const overtimeOrder = makeOrder('ORD-OT-1', 'preparing', overtimeCreatedAt);

      // 1. ttsEnabled === false -> must NOT beep
      window.localStorage.setItem('kds-tts-enabled', 'false');
      const { unmount: unmountMuted } = render(
        <KitchenDisplaySystem
          currentLang="zh"
          orders={[overtimeOrder]}
          onUpdateOrderStatus={vi.fn().mockResolvedValue(undefined)}
          printLogs={[]}
          onClearPrintLogs={vi.fn().mockResolvedValue(undefined)}
          printerIp="192.168.123.100"
          onUpdatePrinterIp={vi.fn().mockResolvedValue({ success: true })}
          onPrintTestPage={vi.fn().mockResolvedValue({ success: true })}
        />
      );
      expect(kdsAudio.playOvertimeBeepSound).not.toHaveBeenCalled();

      // Verify muted leader badge visual indicator retains DOM ID
      const badge = document.querySelector('#kds-audio-leader-badge');
      expect(badge?.textContent).toContain('已靜音');
      unmountMuted();

      // 2. ttsEnabled === true, isAudioLeader === false -> must NOT beep
      window.localStorage.setItem('kds-tts-enabled', 'true');
      vi.mocked(kdsAudio.playOvertimeBeepSound).mockClear();
      const { unmount: unmountFollower } = render(
        <KitchenDisplaySystem
          currentLang="zh"
          orders={[overtimeOrder]}
          onUpdateOrderStatus={vi.fn().mockResolvedValue(undefined)}
          printLogs={[]}
          onClearPrintLogs={vi.fn().mockResolvedValue(undefined)}
          printerIp="192.168.123.100"
          onUpdatePrinterIp={vi.fn().mockResolvedValue({ success: true })}
          onPrintTestPage={vi.fn().mockResolvedValue({ success: true })}
        />
      );
      // Demote immediately to simulate follower tab
      act(() => {
        getKdsAudioLeaderManager().demoteToFollower('other_tab');
      });
      vi.mocked(kdsAudio.playOvertimeBeepSound).mockClear();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(kdsAudio.playOvertimeBeepSound).not.toHaveBeenCalled();
      unmountFollower();

      // 3. Order at 29.5 minutes crosses 30 minutes without orders prop changing -> periodic 60s timer fires beep
      resetKdsAudioLeaderManagerForTests();
      vi.mocked(kdsAudio.playOvertimeBeepSound).mockClear();
      const almostOvertimeOrder = makeOrder('ORD-OT-2', 'preparing', new Date(Date.now() - 29.5 * 60 * 1000).toISOString());
      render(
        <KitchenDisplaySystem
          currentLang="en"
          orders={[almostOvertimeOrder]}
          onUpdateOrderStatus={vi.fn().mockResolvedValue(undefined)}
          printLogs={[]}
          onClearPrintLogs={vi.fn().mockResolvedValue(undefined)}
          printerIp="192.168.123.100"
          onUpdatePrinterIp={vi.fn().mockResolvedValue({ success: true })}
          onPrintTestPage={vi.fn().mockResolvedValue({ success: true })}
        />
      );
      expect(kdsAudio.playOvertimeBeepSound).not.toHaveBeenCalled();

      // Verify manual TTS test button passes (msg, true, currentLang, { force: true })
      const testBtn = document.querySelector('#kds-tts-test-btn') as HTMLButtonElement;
      expect(testBtn).toBeTruthy();
      await act(async () => {
        fireEvent.click(testBtn);
        await Promise.resolve();
      });
      expect(kdsAudio.announceOrderNotification).toHaveBeenCalledWith(
        '語音測試，沙貝燒烤祝您用餐愉快',
        true,
        'en',
        { force: true }
      );

      // Advance 60s so 29.5m order becomes 30.5m
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(kdsAudio.playOvertimeBeepSound).toHaveBeenCalledTimes(1);
    } finally {
      (globalThis as any).BroadcastChannel = originalBC;
    }
  });
});
