import { useState, useEffect, useRef, useCallback } from 'react';
import { KdsSession } from '../types';
import { safeStorage } from '../lib/safeStorage';
import { apiFetch } from '../lib/api';
import { isFirebaseSyncEnabled, getFirestoreDb, getFirestoreModule } from '../lib/firebase';
import { sessionAuth } from '../lib/sessionAuth';


export function useKdsMutexSession(
  activeTab: string,
  isNetworkOnline: boolean,
  syncActive: boolean
) {
  const [isStaffAuthenticated, setIsStaffAuthenticated] = useState<boolean>(() => sessionAuth.isAuthenticated());

  useEffect(() => {
    const handleAuthChange = () => {
      setIsStaffAuthenticated(sessionAuth.isAuthenticated());
    };
    window.addEventListener('sabay_auth_changed', handleAuthChange);
    window.addEventListener('sabay_auth_expired', handleAuthChange);
    return () => {
      window.removeEventListener('sabay_auth_changed', handleAuthChange);
      window.removeEventListener('sabay_auth_expired', handleAuthChange);
    };
  }, []);

  const [currentDeviceId] = useState<string>(() => {
    try {
      let id = safeStorage.getItem('sabay_device_id');
      if (!id) {
        id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;
        safeStorage.setItem('sabay_device_id', id);
      }
      return id;
    } catch {
      return `dev_fallback_${Date.now()}`;
    }
  });

  const [kdsSession, setKdsSession] = useState<KdsSession | null>(null);
  const [isKitchenPreempted, setIsKitchenPreempted] = useState<boolean>(false);
  
  const currentRoleRef = useRef<string>(activeTab);
  useEffect(() => {
    currentRoleRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    // GUARD: Attach KDS presence listener strictly on kitchen view with verified session credentials
    if (activeTab !== 'kitchen' || !isStaffAuthenticated) return;
    let unsubscribeFirestore = () => {};
    let isCancelled = false;

    if (isFirebaseSyncEnabled()) {
      (async () => {
        try {
          const [db, { doc, onSnapshot }] = await Promise.all([
            getFirestoreDb(),
            getFirestoreModule(),
          ]);
          if (isCancelled || !db) return;

          unsubscribeFirestore = onSnapshot(doc(db, 'kds_presence', 'kitchen'), (snapshot) => {
            if (isCancelled) return;
            if (snapshot.exists()) {
              const data = snapshot.data();
              const formatted: KdsSession = {
                activeKitchenDeviceId: data.activeKitchenDeviceId || null,
                claimedAt: data.claimedAt || null,
                lastHeartbeat: data.lastHeartbeat || null,
                leaseExpiresAt: data.leaseExpiresAt || null
              };
              setKdsSession(formatted);
              if (currentRoleRef.current === 'kitchen' && formatted.activeKitchenDeviceId && formatted.activeKitchenDeviceId !== currentDeviceId) {
                setIsKitchenPreempted(true);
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
  }, [syncActive, currentDeviceId, activeTab, isStaffAuthenticated]);

  useEffect(() => {
    if (activeTab !== 'kitchen' || !isStaffAuthenticated) return;

    const handleBeforeUnload = () => {
      if (currentRoleRef.current === 'kitchen' && currentDeviceId) {
        try {
          const payload = JSON.stringify({ deviceId: currentDeviceId });
          if (typeof fetch !== 'undefined') {
            fetch('/api/kds/release-kitchen', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: payload,
              keepalive: true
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

      try {
        const res = await apiFetch('/api/kds/heartbeat', {
          method: 'POST',
          body: JSON.stringify({ deviceId: currentDeviceId })
        });
        if (res.status === 409 || res.status === 403) {
          const data = await res.json().catch(() => ({}));
          if (data.code === 'PREEMPTED' || data.error?.includes('取代')) {
            setIsKitchenPreempted(true);
          }
        }
      } catch (err) {
        console.warn('[KDS Heartbeat Network Error]', err);
      }
    }, 30000);

    return () => {
      clearInterval(heartbeatInterval);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, [activeTab, currentDeviceId, isNetworkOnline, isStaffAuthenticated]);

  const handleClaimKitchenRole = useCallback(async (force: boolean = false): Promise<{ success: boolean; conflict?: boolean; activeKitchenDeviceId?: string }> => {
    try {
      const res = await apiFetch('/api/kds/claim-kitchen', {
        method: 'POST',
        body: JSON.stringify({ deviceId: currentDeviceId, force })
      });

      if (res.status === 409) {
        const data = await res.json().catch(() => ({}));
        return { success: false, conflict: true, activeKitchenDeviceId: data.activeKitchenDeviceId };
      }

      if (res.ok) {
        setIsKitchenPreempted(false);
        return { success: true };
      }

      return { success: false };
    } catch (err) {
      console.error('[KDS Claim Role Error]', err);
      return { success: true };
    }
  }, [currentDeviceId]);

  const handleReleaseKitchenRole = useCallback(async () => {
    try {
      await apiFetch('/api/kds/release-kitchen', {
        method: 'POST',
        body: JSON.stringify({ deviceId: currentDeviceId })
      });
    } catch (err) {
      console.warn('[KDS Release Role Error]', err);
    }
  }, [currentDeviceId]);

  const dismissPreemptedAlert = useCallback(() => {
    setIsKitchenPreempted(false);
  }, []);

  return {
    kdsSession,
    currentDeviceId,
    isKitchenPreempted,
    handleClaimKitchenRole,
    handleReleaseKitchenRole,
    dismissPreemptedAlert
  };
}
