// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { KDS_LEASE_DURATION_MS, KDS_HEARTBEAT_INTERVAL_MS, isKdsLeaseActiveByOther } from '@sabay/shared';

const mockState = {
  apiFetch: vi.fn(),
  isStaffAuthenticated: true,
  onSnapshotCalled: 0,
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
  isFirebaseSyncEnabled: () => true,
  ensureFirebaseAuthReady: async () => ({ uid: 'staff-uid-1' }),
  getFirestoreDb: async () => ({ __mockDb: true }),
  getFirestoreModule: async () => ({
    doc: (_db: any, col: string, id: string) => ({ col, id }),
    onSnapshot: () => {
      mockState.onSnapshotCalled += 1;
      return () => {};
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

describe('useKdsMutexSession — Multi-Station Alignment, 180s Heartbeat & Zero Dead Listeners', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.isStaffAuthenticated = true;
    mockState.onSnapshotCalled = 0;
    window.localStorage.clear();
    window.sessionStorage.clear();

    mockState.apiFetch.mockImplementation(async (url: string) => {
      if (url === '/api/kds/claim-kitchen') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            session: {
              activeKitchenDeviceId: 'tab_self',
              claimedAt: new Date().toISOString(),
              lastHeartbeat: new Date().toISOString(),
              leaseExpiresAt: Date.now() + KDS_LEASE_DURATION_MS,
            },
          }),
        };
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

  it('Uses tuned 180s heartbeat and 450s lease constants and accurately checks lease expiry', () => {
    expect(KDS_HEARTBEAT_INTERVAL_MS).toBe(180_000);
    expect(KDS_LEASE_DURATION_MS).toBe(450_000);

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
          claimedAt: new Date(now - 600_000).toISOString(),
          lastHeartbeat: new Date(now - 500_000).toISOString(),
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

  it('Does not open legacy singleton kds_presence/kitchen Firestore onSnapshot listener in multi-station mode', async () => {
    const { result } = renderHook(() => useKdsMutexSession('kitchen', true, true));
    await flushMicrotasks();

    await act(async () => {
      const claimRes = await result.current.handleClaimKitchenRole(false);
      expect(claimRes.success).toBe(true);
    });

    expect(mockState.onSnapshotCalled).toBe(0);
    expect(result.current.kdsRole).toBe('kitchen');
    expect(result.current.kdsSession?.activeKitchenDeviceId).toBe('tab_self');
  });

  it('Rapid page-switch test: 10 switches kitchen -> cashier -> kitchen keeps kdsTabId stable and respects cooldown', async () => {
    const { result, rerender } = renderHook(
      ({ activeTab }) => useKdsMutexSession(activeTab, true, true),
      { initialProps: { activeTab: 'kitchen' } }
    );
    await flushMicrotasks();

    const initialTabId = result.current.currentDeviceId;
    expect(initialTabId).toMatch(/^tab_/);
    expect(window.sessionStorage.getItem('sabay_kds_tab_id')).toBe(initialTabId);

    await act(async () => {
      const claimRes = await result.current.handleClaimKitchenRole(false);
      expect(claimRes.success).toBe(true);
    });
    expect(mockState.apiFetch).toHaveBeenCalledTimes(1);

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
    expect(mockState.apiFetch).toHaveBeenCalledTimes(1);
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

    let pendingRelease: Promise<void>;
    act(() => {
      pendingRelease = result.current.handleReleaseKitchenRole();
    });
    expect(result.current.kdsRole).toBe('staff');

    await act(async () => {
      const claimRes = await result.current.handleClaimKitchenRole(true);
      expect(claimRes.success).toBe(true);
    });
    expect(result.current.kdsRole).toBe('kitchen');

    await act(async () => {
      resolveRelease({ ok: true, status: 200, json: async () => ({ success: true }) });
      await pendingRelease!;
    });

    expect(result.current.kdsRole).toBe('kitchen');
    expect(result.current.isKitchenPreempted).toBe(false);
  });

  it('Sends heartbeat at 180s interval when holding kitchen role and demotes on HTTP 409 PREEMPTED', async () => {
    vi.useFakeTimers();

    const { result } = renderHook(() => useKdsMutexSession('kitchen', true, true));
    await flushMicrotasks();

    await act(async () => {
      await result.current.handleClaimKitchenRole(false);
    });
    expect(mockState.apiFetch).toHaveBeenCalledTimes(1);

    // At 60s (old interval): no heartbeat yet
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(mockState.apiFetch).toHaveBeenCalledTimes(1);

    // At 180s: heartbeat fires once
    await act(async () => {
      vi.advanceTimersByTime(120_000);
    });
    expect(mockState.apiFetch).toHaveBeenCalledWith(
      '/api/kds/heartbeat',
      expect.objectContaining({ method: 'POST' })
    );

    // Next heartbeat responds 409 PREEMPTED -> demotes cleanly
    mockState.apiFetch.mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({ code: 'PREEMPTED' }),
    });
    await act(async () => {
      vi.advanceTimersByTime(KDS_HEARTBEAT_INTERVAL_MS);
    });

    expect(result.current.kdsRole).toBe('staff');
    expect(result.current.isKitchenPreempted).toBe(true);

    act(() => {
      result.current.dismissPreemptedAlert();
    });
    expect(result.current.isKitchenPreempted).toBe(false);
  });

  it('Staff mode zero-write guard: staff role sends 0 heartbeats', async () => {
    vi.useFakeTimers();
    window.localStorage.setItem('kds-login-role-v2', 'staff');

    const { result } = renderHook(() => useKdsMutexSession('kitchen', true, true));
    await flushMicrotasks();

    expect(result.current.kdsRole).toBe('staff');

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
});
