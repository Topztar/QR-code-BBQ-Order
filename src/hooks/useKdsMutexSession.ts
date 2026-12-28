import { useState, useEffect, useRef, useCallback } from 'react';
import {
  KDS_HEARTBEAT_INTERVAL_MS,
  KDS_LEASE_DURATION_MS,
  isKdsLeaseActiveByOther,
} from '@sabay/shared';
import { KdsSession } from '../types';
import { safeStorage, safeSessionStorage } from '../lib/safeStorage';
import { apiFetch } from '../lib/api';
import { isFirebaseSyncEnabled, ensureFirebaseAuthReady, getFirestoreDb, getFirestoreModule } from '../lib/firebase';
import { sessionAuth } from '../lib/sessionAuth';
import { useStaffAuthState } from './useStaffAuthState';

const KDS_TAB_ID_KEY = 'sabay_kds_tab_id';
// v2 key: legacy 'kds-login-role' values (often 'kitchen') are intentionally ignored so every device boots as 'staff'
const KDS_ROLE_STORAGE_KEY = 'kds-login-role-v2';
const KDS_ROLE_BROADCAST_CHANNEL = 'sabay_kds_role_mutex';
const CLAIM_COOLDOWN_MS = 15_000;

export type KdsRole = 'kitchen' | 'staff';

export function useKdsMutexSession(
  activeTab: string,
  isNetworkOnline: boolean,
  syncActive: boolean
) {
  const isStaffAuthenticated = useStaffAuthState();

  // Stable tab-level identifier stored in sessionStorage (survives route switches & reloads; distinct per browser tab)
  const [currentDeviceId] = useState<string>(() => {
    try {
      let id = safeSessionStorage.getItem(KDS_TAB_ID_KEY);
      if (!id) {
        id = `tab_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;
        safeSessionStorage.setItem(KDS_TAB_ID_KEY, id);
      }
      return id;
    } catch {
      return `tab_fallback_${Date.now()}`;
    }
  });

  // SSOT KDS role lives above the lazy-loaded KitchenDisplaySystem route lifecycle.
  // Defaults to 'staff' (店員 對齊廚房); only an explicit, successful kitchen claim persists 'kitchen'.
  const [kdsRole, setKdsRoleState] = useState<KdsRole>(() => {
    try {
      const saved = safeStorage.getItem(KDS_ROLE_STORAGE_KEY);
      return saved === 'kitchen' ? 'kitchen' : 'staff';
    } catch {
      return 'staff';
    }
  });

  const [kdsSession, setKdsSession] = useState<KdsSession | null>(null);
  const [isKitchenPreempted, setIsKitchenPreempted] = useState<boolean>(false);

  const kdsRoleRef = useRef<KdsRole>(kdsRole);
  const hasConfirmedLockRef = useRef<boolean>(false);
  const lastConfirmedAtRef = useRef<number>(0);
  const isClaimingRef = useRef<boolean>(false);
  const requestSeqRef = useRef<number>(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const roleChannelRef = useRef<BroadcastChannel | null>(null);

  const persistRole = useCallback((nextRole: KdsRole) => {
    kdsRoleRef.current = nextRole;
    setKdsRoleState(nextRole);
    try {
      safeStorage.setItem(KDS_ROLE_STORAGE_KEY, nextRole);
    } catch (_) {}
  }, []);

  const demoteDueToPreemption = useCallback(() => {
    hasConfirmedLockRef.current = false;
    lastConfirmedAtRef.current = 0;
    persistRole('staff');
    setIsKitchenPreempted(true);
  }, [persistRole]);

  // Zero-cost same-browser multi-tab coordination via native BroadcastChannel
  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(KDS_ROLE_BROADCAST_CHANNEL);
      roleChannelRef.current = channel;
      const handleMessage = (event: MessageEvent) => {
        const msg = event?.data;
        if (!msg || msg.type !== 'KDS_ROLE_CLAIMED') return;
        if (msg.tabId && msg.tabId !== currentDeviceId) {
          if (kdsRoleRef.current === 'kitchen' && hasConfirmedLockRef.current && !isClaimingRef.current) {
            demoteDueToPreemption();
          }
        }
      };
      channel.addEventListener('message', handleMessage);
      return () => {
        channel?.removeEventListener('message', handleMessage);
        channel?.close();
        if (roleChannelRef.current === channel) {
          roleChannelRef.current = null;
        }
      };
    } catch (_) {
      return undefined;
    }
  }, [currentDeviceId, demoteDueToPreemption]);

  // Firestore real-time presence listener (server-confirmed snapshots only; ignores stale IndexedDB cache)
  useEffect(() => {
    // GUARD: Attach KDS presence listener strictly on kitchen view with verified session credentials
    if (activeTab !== 'kitchen' || !isStaffAuthenticated) return;
    let unsubscribeFirestore = () => {};
    let isCancelled = false;

    if (isFirebaseSyncEnabled()) {
      (async () => {
        try {
          const user = await ensureFirebaseAuthReady();
          if (isCancelled || !user) return;

          const [db, { doc, onSnapshot }] = await Promise.all([
            getFirestoreDb(),
            getFirestoreModule(),
          ]);
          if (isCancelled || !db) return;

          unsubscribeFirestore = onSnapshot(doc(db, 'kds_presence', 'kitchen'), (snapshot) => {
            if (isCancelled) return;

            // Skip stale local IndexedDB cache or unconfirmed local writes to prevent false-positive preemption popups
            if (snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites) {
              return;
            }

            if (snapshot.exists()) {
              const data = snapshot.data();
              const formatted: KdsSession = {
                activeKitchenDeviceId: data.activeKitchenDeviceId || null,
                claimedAt: data.claimedAt || null,
                lastHeartbeat: data.lastHeartbeat || null,
                leaseExpiresAt: data.leaseExpiresAt || null,
              };
              setKdsSession(formatted);

              if (formatted.activeKitchenDeviceId === currentDeviceId) {
                hasConfirmedLockRef.current = true;
                lastConfirmedAtRef.current = Date.now();
                return;
              }

              // Only trigger preemption if THIS tab was confirmed as active kitchen master,
              // is not mid-claim, and another device holds an unexpired lease.
              if (
                kdsRoleRef.current === 'kitchen' &&
                hasConfirmedLockRef.current &&
                !isClaimingRef.current &&
                isKdsLeaseActiveByOther(formatted, currentDeviceId, Date.now(), KDS_LEASE_DURATION_MS)
              ) {
                demoteDueToPreemption();
              }
            } else {
              setKdsSession(null);
            }
          }, (error) => {
            console.warn('[KDS Presence] Firestore subscription error:', error);
          });
        } catch (err) {
          console.warn('[KDS Presence] Failed to initialize Firestore listener:', err);
        }
      })();
    }

    return () => {
      isCancelled = true;
      unsubscribeFirestore();
    };
  }, [syncActive, currentDeviceId, activeTab, isStaffAuthenticated, demoteDueToPreemption]);

  // Low-frequency lease renewal (60s) & tab-close cleanup (ONLY when holding active kitchen role)
  useEffect(() => {
    if (activeTab !== 'kitchen' || !isStaffAuthenticated || kdsRole !== 'kitchen') return;

    const handleBeforeUnload = () => {
      if (kdsRoleRef.current === 'kitchen' && hasConfirmedLockRef.current && currentDeviceId) {
        try {
          const payload = JSON.stringify({ deviceId: currentDeviceId });
          if (typeof fetch !== 'undefined') {
            const token = sessionAuth.getToken();
            const headers: Record<string, string> = { 'Content-Type': 'application/json' };
            if (token) {
              headers['Authorization'] = `Bearer ${token}`;
            }
            fetch('/api/kds/release-kitchen', {
              method: 'POST',
              headers,
              body: payload,
              keepalive: true,
            }).catch(() => {});
          }
        } catch (_) {}
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);

    const heartbeatInterval = setInterval(async () => {
      if (!isNetworkOnline || !sessionAuth.isAuthenticated()) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (kdsRoleRef.current !== 'kitchen' || !hasConfirmedLockRef.current || isClaimingRef.current) return;

      const reqSeq = requestSeqRef.current;
      try {
        const res = await apiFetch('/api/kds/heartbeat', {
          method: 'POST',
          body: JSON.stringify({ deviceId: currentDeviceId }),
        });
        if (reqSeq !== requestSeqRef.current || kdsRoleRef.current !== 'kitchen') return;

        if (res.ok) {
          lastConfirmedAtRef.current = Date.now();
          return;
        }
        if (res.status === 409 || res.status === 403) {
          const data = await res.json().catch(() => ({}));
          if (data.code === 'PREEMPTED' || data.error?.includes('取代')) {
            demoteDueToPreemption();
          }
        }
      } catch (err) {
        console.warn('[KDS Heartbeat Network Error]', err);
      }
    }, KDS_HEARTBEAT_INTERVAL_MS);

    return () => {
      clearInterval(heartbeatInterval);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, [activeTab, currentDeviceId, isNetworkOnline, isStaffAuthenticated, kdsRole, demoteDueToPreemption]);

  const handleClaimKitchenRole = useCallback(async (force: boolean = false): Promise<{ success: boolean; conflict?: boolean; activeKitchenDeviceId?: string }> => {
    // Rapid route-switch guard: skip redundant network claim if already confirmed within cooldown window
    if (
      !force &&
      kdsRoleRef.current === 'kitchen' &&
      hasConfirmedLockRef.current &&
      Date.now() - lastConfirmedAtRef.current < CLAIM_COOLDOWN_MS
    ) {
      setIsKitchenPreempted(false);
      return { success: true };
    }

    activeAbortRef.current?.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    activeAbortRef.current = controller;
    const reqSeq = ++requestSeqRef.current;
    isClaimingRef.current = true;

    try {
      const res = await apiFetch('/api/kds/claim-kitchen', {
        method: 'POST',
        body: JSON.stringify({ deviceId: currentDeviceId, force }),
        ...(controller ? { signal: controller.signal } : {}),
      });

      if (reqSeq !== requestSeqRef.current) {
        return { success: false };
      }

      if (res.status === 409) {
        const data = await res.json().catch(() => ({}));
        hasConfirmedLockRef.current = false;
        lastConfirmedAtRef.current = 0;
        // Demote THIS tab in-memory only; do not write shared localStorage so a
        // sibling tab that legitimately holds the kitchen role keeps its persisted value.
        kdsRoleRef.current = 'staff';
        setKdsRoleState('staff');
        return { success: false, conflict: true, activeKitchenDeviceId: data.activeKitchenDeviceId };
      }

      if (res.ok) {
        hasConfirmedLockRef.current = true;
        lastConfirmedAtRef.current = Date.now();
        persistRole('kitchen');
        setIsKitchenPreempted(false);
        try {
          roleChannelRef.current?.postMessage({ type: 'KDS_ROLE_CLAIMED', tabId: currentDeviceId });
        } catch (_) {}
        return { success: true };
      }

      return { success: false };
    } catch (err: any) {
      if (err?.name === 'AbortError' || reqSeq !== requestSeqRef.current) {
        return { success: false };
      }
      console.error('[KDS Claim Role Error]', err);
      persistRole('kitchen');
      return { success: true };
    } finally {
      if (reqSeq === requestSeqRef.current) {
        isClaimingRef.current = false;
      }
    }
  }, [currentDeviceId, persistRole]);

  const handleReleaseKitchenRole = useCallback(async () => {
    activeAbortRef.current?.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    activeAbortRef.current = controller;
    const reqSeq = ++requestSeqRef.current;

    hasConfirmedLockRef.current = false;
    lastConfirmedAtRef.current = 0;
    persistRole('staff');
    setIsKitchenPreempted(false);

    try {
      await apiFetch('/api/kds/release-kitchen', {
        method: 'POST',
        body: JSON.stringify({ deviceId: currentDeviceId }),
        ...(controller ? { signal: controller.signal } : {}),
      });
    } catch (err: any) {
      if (err?.name === 'AbortError' || reqSeq !== requestSeqRef.current) return;
      console.warn('[KDS Release Role Error]', err);
    }
  }, [currentDeviceId, persistRole]);

  const dismissPreemptedAlert = useCallback(() => {
    setIsKitchenPreempted(false);
  }, []);

  return {
    kdsSession,
    kdsRole,
    currentDeviceId,
    isKitchenPreempted,
    handleClaimKitchenRole,
    handleReleaseKitchenRole,
    dismissPreemptedAlert,
  };
}
