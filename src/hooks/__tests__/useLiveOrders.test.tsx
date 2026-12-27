/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Order } from '../../types';

let snapshotSuccessCb: ((snapshot: any) => void) | null = null;
let snapshotErrorCb: ((err: any) => void) | null = null;
const mockApiFetch = vi.fn();

vi.mock('../../lib/api', () => ({
  apiFetch: (...args: any[]) => mockApiFetch(...args),
}));

vi.mock('../../lib/sessionAuth', () => ({
  sessionAuth: {
    isAuthenticated: () => true,
  },
}));

vi.mock('../useStaffAuthState', () => ({
  useStaffAuthState: () => true,
}));

vi.mock('../../lib/firebase', () => ({
  isFirebaseSyncEnabled: () => true,
  ensureFirebaseAuthReady: vi.fn().mockResolvedValue({ uid: 'staff-1' }),
  getFirestoreDb: vi.fn().mockResolvedValue({}),
  getFirestoreModule: vi.fn().mockResolvedValue({
    collection: vi.fn(() => ({})),
    query: vi.fn(() => ({})),
    where: vi.fn(() => ({})),
    orderBy: vi.fn(() => ({})),
    limit: vi.fn(() => ({})),
    onSnapshot: vi.fn((_q: any, onNext: any, onError: any) => {
      snapshotSuccessCb = onNext;
      snapshotErrorCb = onError;
      return vi.fn();
    }),
  }),
}));

vi.mock('../orders/orderBroadcast', () => ({
  broadcastOrderEvent: vi.fn(),
  subscribeToOrderBroadcasts: vi.fn(() => () => {}),
}));

import { useLiveOrders } from '../useLiveOrders';

function makeOrderDoc(id: string, status: Order['status'], createdAt = new Date().toISOString()) {
  return {
    id,
    data: () => ({
      tableNumber: '1',
      items: [],
      subtotal: 100,
      serviceCharge: 0,
      total: 100,
      status,
      createdAt,
      customerAvatar: '',
      paymentMethod: 'cash',
      isMember: false,
      isPaid: false,
      isDeleted: false,
    }),
  };
}

describe('useLiveOrders fromCache baseline & API fallback event consistency', () => {
  beforeEach(() => {
    snapshotSuccessCb = null;
    snapshotErrorCb = null;
    mockApiFetch.mockReset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('ignores pre-existing orders across fromCache initial snapshot and first server sync, then alerts on new orders and API fallback new orders', async () => {
    const dispatchedEvents: Order[][] = [];
    const listener = (e: Event) => {
      dispatchedEvents.push((e as CustomEvent<{ orders: Order[] }>).detail.orders);
    };
    window.addEventListener('sabay_new_orders_detected', listener);

    const handleUpdateTableStatus = vi.fn().mockResolvedValue({ success: true });
    renderHook(() =>
      useLiveOrders('kitchen', 'dev-1', true, true, handleUpdateTableStatus, 'kitchen')
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(snapshotSuccessCb).toBeTruthy();

    // 1. Initial cached snapshot (persistentLocalCache) -> must NOT dispatch
    act(() => {
      snapshotSuccessCb!({
        metadata: { fromCache: true },
        docs: [makeOrderDoc('ord-cached-1', 'pending')],
      });
    });
    expect(dispatchedEvents).toHaveLength(0);

    // 2. First authoritative server snapshot containing an additional pre-existing server order -> must NOT dispatch
    act(() => {
      snapshotSuccessCb!({
        metadata: { fromCache: false },
        docs: [makeOrderDoc('ord-cached-1', 'pending'), makeOrderDoc('ord-server-old', 'pending')],
      });
    });
    expect(dispatchedEvents).toHaveLength(0);

    // 3. Subsequent snapshot with a truly new pending order -> MUST dispatch
    act(() => {
      snapshotSuccessCb!({
        metadata: { fromCache: false },
        docs: [
          makeOrderDoc('ord-cached-1', 'pending'),
          makeOrderDoc('ord-server-old', 'pending'),
          makeOrderDoc('ord-brand-new', 'pending'),
        ],
      });
    });
    expect(dispatchedEvents).toHaveLength(1);
    expect(dispatchedEvents[0].map((o) => o.id)).toEqual(['ord-brand-new']);

    // 4. Snapshot error triggers API fallback polling -> new pending order from API MUST dispatch
    mockApiFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [
        { id: 'ord-cached-1', status: 'pending', items: [], createdAt: new Date().toISOString() },
        { id: 'ord-server-old', status: 'pending', items: [], createdAt: new Date().toISOString() },
        { id: 'ord-brand-new', status: 'pending', items: [], createdAt: new Date().toISOString() },
        { id: 'ord-fallback-new', status: 'pending', items: [], createdAt: new Date().toISOString() },
      ],
    });

    await act(async () => {
      snapshotErrorCb!({ code: 'permission-denied' });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(dispatchedEvents).toHaveLength(2);
    expect(dispatchedEvents[1].map((o) => o.id)).toEqual(['ord-fallback-new']);

    window.removeEventListener('sabay_new_orders_detected', listener);
  });
});
