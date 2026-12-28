// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { KDS_LEASE_DURATION_MS, KDS_HEARTBEAT_INTERVAL_MS, isKdsLeaseActiveByOther } from '@sabay/shared';

type SnapshotCallback = (snapshot: {
  exists: () => boolean;
  data: () => Record<string, any>;
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}) => void;

const mockState = {
  snapshotCallbacks: [] as SnapshotCallback[],
  apiFetch: vi.fn(),
  isStaffAuthenticated: true,
  isFirebaseSyncEnabled: true,
  firebaseUser: { uid: 'staff-uid-1' } as { uid: string } | null,
};

vi.mock('../src/hooks/useStaffAuthState', () => ({
  useStaffAuthState: () => mockState.isStaffAuthenticated,
}));

vi.mock('../src/lib/api', () => ({
  apiFetch: (...args: any[]) => mockState.apiFetch(...args),
}));

vi.mock('../src/lib/sessionAuth', () => ({
  sessionAuth: {
    isAuthenticated: () => mockState.isStaffAuthenticated,
    getToken: () => 'mock-staff-token',
  },
}));

vi.mock('../src/lib/firebase', () => ({
  isFirebaseSyncEnabled: () => mockState.isFirebaseSyncEnabled,
  ensureFirebaseAuthReady: async () => mockState.firebaseUser,
  getFirestoreDb: async () => ({ __mockDb: true }),
  getFirestoreModule: async () => ({
    doc: (_db: any, col: string, id: string) => ({ col, id }),
    onSnapshot: (_ref: any, onNext: SnapshotCallback) => {
      mockState.snapshotCallbacks.push(onNext);
      return () => {
        mockState.snapshotCallbacks = mockState.snapshotCallbacks.filter((cb) => cb !== onNext);
      };
    },
  }),
}));

import { useKdsMutexSession } from '../src/hooks/useKdsMutexSession';

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('useKdsMutexSession — SSOT, Stale Cache, Race Conditions & Preemption', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.snapshotCallbacks = [];
    mockState.isStaffAuthenticated = true;
    mockState.isFirebaseSyncEnabled = true;
    mockState.firebaseUser = { uid: 'staff-uid-1' };
    window.localStorage.clear();
    window.sessionStorage.clear();

    mockState.apiFetch.mockImplementation(async (url: string) => {
      if (url === '/api/kds/claim-kitchen') {
        return { ok: true, status: 200, json: async () => ({ success: true }) };
      }
      if (url === '/api/kds/heartbeat') {
        return { ok: true, status: 200, json: async () => ({ success: true }) };
      }
      if (url === '/api/kds/release-kitchen') {
        return { ok: true, status: 200, json: async () => ({ success: true }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('isKdsLeaseActiveByOther accurately distinguishes active vs expired vs self leases', () => {
    const now = Date.now();
    expect(
      isKdsLeaseActiveByOther(
        {
          activeKitchenDeviceId: 'tab_self',
          claimedAt: new Date(now).toISOString(),
          lastHeartbeat: new Date(now).toISOString(),
          leaseExpiresAt: new Date(now + KDS_LEASE_DURATION_MS).toISOString(),
        },
        'tab_self',
        now
      )
    ).toBe(false);

    expect(
      isKdsLeaseActiveByOther(
        {
          activeKitchenDeviceId: 'tab_other',
          claimedAt: new Date(now - 300_000).toISOString(),
          lastHeartbeat: new Date(now - 200_000).toISOString(),
          leaseExpiresAt: new Date(now - 50_000).toISOString(),
        },
        'tab_self',
        now
      )
    ).toBe(false);

    expect(
      isKdsLeaseActiveByOther(
        {
          activeKitchenDeviceId: 'tab_other',
          claimedAt: new Date(now - 20_000).toISOString(),
          lastHeartbeat: new Date(now - 10_000).toISOString(),
          leaseExpiresAt: new Date(now + 140_000).toISOString(),
        },
        'tab_self',
        now
      )
    ).toBe(true);
  });

  it('Rapid page-switch test: 10 switches kitchen -> cashier -> kitchen keeps kdsTabId stable and fires 0 preemption popups', async () => {
    const { result, rerender } = renderHook(
      ({ activeTab }) => useKdsMutexSession(activeTab, true, true),
      { initialProps: { activeTab: 'kitchen' } }
    );
    await flushMicrotasks();

    const initialTabId = result.current.currentDeviceId;
    expect(initialTabId).toMatch(/^tab_/);
    expect(window.sessionStorage.getItem('sabay_kds_tab_id')).toBe(initialTabId);

    // Initial claim succeeds
    await act(async () => {
      const claimRes = await result.current.handleClaimKitchenRole(false);
      expect(claimRes.success).toBe(true);
    });
    expect(mockState.apiFetch).toHaveBeenCalledTimes(1);

    // Switch kitchen -> cashier -> kitchen 10 times consecutively
    for (let i = 0; i < 10; i++) {
      rerender({ activeTab: 'cashier' });
      rerender({ activeTab: 'kitchen' });
      await act(async () => {
        const res = await result.current.handleClaimKitchenRole(false);
        expect(res.success).toBe(true);
      });
    }

    expect(result.current.currentDeviceId).toBe(initialTabId);
    expect(result.current.isKitchenPreempted).toBe(false);
    expect(result.current.kdsRole).toBe('kitchen');
    // Cooldown prevents redundant claim spam during rapid tab switches
    expect(mockState.apiFetch).toHaveBeenCalledTimes(1);
  });

  it('Stale-cache test: ignores fromCache=true and expired server snapshots with 0 false popups', async () => {
    const { result } = renderHook(() => useKdsMutexSession('kitchen', true, true));
    await flushMicrotasks();

    await act(async () => {
      await result.current.handleClaimKitchenRole(false);
    });
    expect(mockState.snapshotCallbacks.length).toBe(1);

    const now = Date.now();
    // 1. Stale IndexedDB cache snapshot claiming another tablet is owner -> MUST be ignored
    await act(async () => {
      mockState.snapshotCallbacks[0]({
        exists: () => true,
        data: () => ({
          activeKitchenDeviceId: 'tab_stale_cached_other',
          lastHeartbeat: new Date(now).toISOString(),
          leaseExpiresAt: new Date(now + KDS_LEASE_DURATION_MS).toISOString(),
        }),
        metadata: { fromCache: true, hasPendingWrites: false },
      });
    });
    expect(result.current.isKitchenPreempted).toBe(false);
    expect(result.current.kdsRole).toBe('kitchen');

    // 2. Server-confirmed snapshot with an EXPIRED lease from another tablet -> MUST be ignored
    await act(async () => {
      mockState.snapshotCallbacks[0]({
        exists: () => true,
        data: () => ({
          activeKitchenDeviceId: 'tab_expired_other',
          lastHeartbeat: new Date(now - 300_000).toISOString(),
          leaseExpiresAt: new Date(now - 150_000).toISOString(),
        }),
        metadata: { fromCache: false, hasPendingWrites: false },
      });
    });
    expect(result.current.isKitchenPreempted).toBe(false);
    expect(result.current.kdsRole).toBe('kitchen');

    // 3. Server-confirmed snapshot with own tabId -> confirms lock cleanly
    await act(async () => {
      mockState.snapshotCallbacks[0]({
        exists: () => true,
        data: () => ({
          activeKitchenDeviceId: result.current.currentDeviceId,
          lastHeartbeat: new Date(now).toISOString(),
          leaseExpiresAt: new Date(now + KDS_LEASE_DURATION_MS).toISOString(),
        }),
        metadata: { fromCache: false, hasPendingWrites: false },
      });
    });
    expect(result.current.isKitchenPreempted).toBe(false);
    expect(result.current.kdsRole).toBe('kitchen');
  });

  it('Out-of-order response test: slow release resolving after newer claim does not overwrite kitchen role', async () => {
    let resolveRelease!: (val: any) => void;
    const releasePromise = new Promise((resolve) => {
      resolveRelease = resolve;
    });

    mockState.apiFetch.mockImplementation((url: string) => {
      if (url === '/api/kds/release-kitchen') {
        return releasePromise;
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ success: true }) });
    });

    const { result } = renderHook(() => useKdsMutexSession('kitchen', true, true));
    await flushMicrotasks();

    // Start slow release (do not await yet)
    let pendingRelease: Promise<void>;
    act(() => {
      pendingRelease = result.current.handleReleaseKitchenRole();
    });
    expect(result.current.kdsRole).toBe('staff');

    // Immediately re-claim kitchen role before release finishes
    await act(async () => {
      const claimRes = await result.current.handleClaimKitchenRole(true);
      expect(claimRes.success).toBe(true);
    });
    expect(result.current.kdsRole).toBe('kitchen');

    // Now the stale release finishes late
    await act(async () => {
      resolveRelease({ ok: true, status: 200, json: async () => ({ success: true }) });
      await pendingRelease!;
    });

    // Must remain kitchen with no preemption
    expect(result.current.kdsRole).toBe('kitchen');
    expect(result.current.isKitchenPreempted).toBe(false);
  });

  it('Real preemption test: active unexpired takeover by another device demotes to staff and fires popup once', async () => {
    const { result } = renderHook(() => useKdsMutexSession('kitchen', true, true));
    await flushMicrotasks();

    await act(async () => {
      const claimRes = await result.current.handleClaimKitchenRole(false);
      expect(claimRes.success).toBe(true);
    });
    expect(result.current.kdsRole).toBe('kitchen');

    const now = Date.now();
    // Server confirms another tablet has actively taken over the unexpired lease
    await act(async () => {
      mockState.snapshotCallbacks[0]({
        exists: () => true,
        data: () => ({
          activeKitchenDeviceId: 'tab_tablet_B',
          lastHeartbeat: new Date(now).toISOString(),
          leaseExpiresAt: new Date(now + KDS_LEASE_DURATION_MS).toISOString(),
        }),
        metadata: { fromCache: false, hasPendingWrites: false },
      });
    });

    expect(result.current.kdsRole).toBe('staff');
    expect(result.current.isKitchenPreempted).toBe(true);

    // Dismissing alert clears popup and subsequent snapshots while in staff mode do NOT re-trigger it
    act(() => {
      result.current.dismissPreemptedAlert();
    });
    expect(result.current.isKitchenPreempted).toBe(false);

    await act(async () => {
      mockState.snapshotCallbacks[0]({
        exists: () => true,
        data: () => ({
          activeKitchenDeviceId: 'tab_tablet_B',
          lastHeartbeat: new Date(now + 5000).toISOString(),
          leaseExpiresAt: new Date(now + 5000 + KDS_LEASE_DURATION_MS).toISOString(),
        }),
        metadata: { fromCache: false, hasPendingWrites: false },
      });
    });
    expect(result.current.isKitchenPreempted).toBe(false);
  });

  it('Staff mode zero-write guard: staff role sends 0 heartbeats and never triggers false preemption', async () => {
    vi.useFakeTimers();
    window.localStorage.setItem('kds-login-role-v2', 'staff');

    const { result } = renderHook(() => useKdsMutexSession('kitchen', true, true));
    await flushMicrotasks();

    expect(result.current.kdsRole).toBe('staff');
    const now = Date.now();

    // Another device holds active kitchen role
    await act(async () => {
      mockState.snapshotCallbacks[0]?.({
        exists: () => true,
        data: () => ({
          activeKitchenDeviceId: 'tab_tablet_master',
          lastHeartbeat: new Date(now).toISOString(),
          leaseExpiresAt: new Date(now + KDS_LEASE_DURATION_MS).toISOString(),
        }),
        metadata: { fromCache: false, hasPendingWrites: false },
      });
    });

    // Advance well past multiple heartbeat intervals
    await act(async () => {
      vi.advanceTimersByTime(KDS_HEARTBEAT_INTERVAL_MS * 3);
    });

    expect(result.current.isKitchenPreempted).toBe(false);
    expect(mockState.apiFetch).not.toHaveBeenCalled();
  });

  it('Defaults to staff on clean boot and ignores legacy kds-login-role=kitchen cache', async () => {
    window.localStorage.setItem('kds-login-role', 'kitchen');

    const { result } = renderHook(() => useKdsMutexSession('kitchen', true, true));
    await flushMicrotasks();

    expect(result.current.kdsRole).toBe('staff');
    expect(mockState.apiFetch).not.toHaveBeenCalled();
  });

  it('Demotes tab in-memory to staff on 409 conflict without clobbering shared localStorage', async () => {
    window.localStorage.setItem('kds-login-role-v2', 'kitchen');
    mockState.apiFetch.mockImplementation(async (url: string) => {
      if (url === '/api/kds/claim-kitchen') {
        return {
          ok: false,
          status: 409,
          json: async () => ({ activeKitchenDeviceId: 'tab_master_other' }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ success: true }) };
    });

    const { result } = renderHook(() => useKdsMutexSession('kitchen', true, true));
    await flushMicrotasks();

    expect(result.current.kdsRole).toBe('kitchen');
    await act(async () => {
      const claimRes = await result.current.handleClaimKitchenRole(false);
      expect(claimRes.success).toBe(false);
      expect(claimRes.conflict).toBe(true);
    });

    expect(result.current.kdsRole).toBe('staff');
    expect(window.localStorage.getItem('kds-login-role-v2')).toBe('kitchen');
  });

  it('Skips kds_presence Firestore subscription when Firebase Auth has no restored user', async () => {
    mockState.firebaseUser = null;

    renderHook(() => useKdsMutexSession('kitchen', true, true));
    await flushMicrotasks();

    expect(mockState.snapshotCallbacks).toHaveLength(0);
  });
});
