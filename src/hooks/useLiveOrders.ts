import { useState, useEffect, useRef, useCallback } from 'react';
import { Order, OrderStatus, TableConfig } from '../types';
import { apiFetch } from '../lib/api';
import { isFirebaseSyncEnabled, ensureFirebaseAuthReady, getFirestoreDb, getFirestoreModule } from '../lib/firebase';
import { sessionAuth } from '../lib/sessionAuth';
import { useStaffAuthState } from './useStaffAuthState';
import { broadcastOrderEvent, subscribeToOrderBroadcasts } from './orders/orderBroadcast';
import { reconcileIncomingOrders, RecentOrderTransition, BoundedSet } from './orders/orderReconciler';
import { useOrderMutations } from './orders/useOrderMutations';

export { broadcastOrderEvent, reconcileIncomingOrders };
export type { RecentOrderTransition };

export function useLiveOrders(
  activeTab: string,
  currentDeviceId: string,
  isNetworkOnline: boolean,
  syncActive: boolean,
  handleUpdateTableStatus: (id: string, updates: Partial<Omit<TableConfig, 'id' | 'qrCodeUrl'>>) => Promise<{ success: boolean }>,
  kdsRole: 'kitchen' | 'staff' = 'staff'
) {
  const [orders, setOrders] = useState<Order[]>([]);
  const ordersRef = useRef(orders);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const runtimeCtxRef = useRef({ activeTab, kdsRole, currentDeviceId, handleUpdateTableStatus });
  useEffect(() => {
    runtimeCtxRef.current = { activeTab, kdsRole, currentDeviceId, handleUpdateTableStatus };
  }, [activeTab, kdsRole, currentDeviceId, handleUpdateTableStatus]);

  const recentStatusTransitionsRef = useRef<Map<string, RecentOrderTransition>>(new Map());
  const pendingMutationsRef = useRef<Map<string, number>>(new Map());
  const deletedOrderIdsRef = useRef<BoundedSet<string>>(new BoundedSet(1000));
  const isSnapshotHealthyRef = useRef<boolean>(false);
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const hasServerSnapshotAlignedRef = useRef<boolean>(false);
  const hasApiBaselineRef = useRef<boolean>(false);
  const isStaffView = activeTab !== 'customer';
  const isStaffAuthenticated = useStaffAuthState();

  const reconcileOrders = useCallback((incomingOrders: Order[]): Order[] => {
    if (!Array.isArray(incomingOrders)) return [];

    if (import.meta.env.VITE_USE_NATIVE_PERSISTENCE === 'true') {
      return incomingOrders.filter((ord) => !deletedOrderIdsRef.current.has(ord.id));
    }

    return reconcileIncomingOrders(
      incomingOrders,
      recentStatusTransitionsRef.current,
      deletedOrderIdsRef.current,
      pendingMutationsRef.current
    );
  }, []);

  useEffect(() => {
    return subscribeToOrderBroadcasts((data) => {
      if (data.type === 'ORDER_CREATED' && data.order) {
        setOrders(prev => {
          if (prev.some(o => o.id === data.order!.id)) return prev;
          return [data.order!, ...prev];
        });
      } else if (data.type === 'ORDER_UPDATED' && data.orderId && data.updates) {
        setOrders(prev => prev.map(o => o.id === data.orderId ? { ...o, ...data.updates } : o));
      } else if (data.type === 'ORDER_DELETED' && data.orderId) {
        deletedOrderIdsRef.current.add(data.orderId);
        setOrders(prev => prev.filter(o => o.id !== data.orderId));
      }
    });
  }, []);

  useEffect(() => {
    let unsubscribeOrders = () => {};
    let isCancelled = false;

    // GUARD: Do not poll or listen to orders if not on staff view, or if unauthenticated
    if (!isStaffAuthenticated) {
      recentStatusTransitionsRef.current.clear();
    }
    if (!isStaffView || !isStaffAuthenticated) {
      isSnapshotHealthyRef.current = false;
      knownOrderIdsRef.current.clear();
      hasServerSnapshotAlignedRef.current = false;
      hasApiBaselineRef.current = false;
      return () => {
        unsubscribeOrders();
      };
    }

    const isAlertableNewOrder = (ord: Order): boolean =>
      ord.isDeleted !== true &&
      (ord.status === 'pending' ||
        ord.status === 'pending_kitchen_verification' ||
        ord.status === 'confirmed');

    const detectAndDispatchNewOrders = (incoming: Order[]) => {
      const newlyAdded: Order[] = [];
      for (const ord of incoming) {
        if (!knownOrderIdsRef.current.has(ord.id)) {
          knownOrderIdsRef.current.add(ord.id);
          if (isAlertableNewOrder(ord)) {
            newlyAdded.push(ord);
          }
        }
      }
      if (newlyAdded.length > 0 && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sabay_new_orders_detected', { detail: { orders: newlyAdded } }));
      }
    };

    const fetchOrdersFromApi = async () => {
      if (!sessionAuth.isAuthenticated() || isCancelled) return;
      try {
        const res = await apiFetch(`/api/orders?_t=${Date.now()}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            const activeData = data.filter((o: Order) => !o?.isDeleted);
            activeData.sort((a: Order, b: Order) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
            const normalizedData = activeData.map((o: Order) => ({
              ...o,
              items: Array.isArray(o.items) ? o.items.map(it => ({
                ...it,
                customization: it.customization || { spiciness: 0, notes: '', selectedAddOns: [] },
              })) : [],
            }));
            if (!hasServerSnapshotAlignedRef.current && !hasApiBaselineRef.current) {
              for (const ord of data as Order[]) {
                if (ord?.id) knownOrderIdsRef.current.add(ord.id);
              }
              hasApiBaselineRef.current = true;
            } else {
              detectAndDispatchNewOrders(normalizedData);
            }
            setOrders(() => reconcileOrders(normalizedData));
          }
        }
      } catch (_e) {}
    };

    let reconnectTimer: any = null;
    let fallbackPollInterval: any = null;
    let retryCount = 0;

    const setupRealtimeListener = async () => {
      if (!sessionAuth.isAuthenticated() || isCancelled) return;
      try {
        const user = await ensureFirebaseAuthReady();
        if (isCancelled || !sessionAuth.isAuthenticated()) return;

        if (fallbackPollInterval) {
          clearInterval(fallbackPollInterval);
          fallbackPollInterval = null;
        }

        if (!user) {
          isSnapshotHealthyRef.current = false;
          if (sessionAuth.isAuthenticated()) {
            fetchOrdersFromApi();
            if (!reconnectTimer && !isCancelled) {
              reconnectTimer = setTimeout(() => {
                reconnectTimer = null;
                setupRealtimeListener();
              }, 3000);
            }
          }
          return;
        }

        const [db, { collection, onSnapshot, query, limit, where, orderBy }] = await Promise.all([
          getFirestoreDb(),
          getFirestoreModule(),
        ]);
        if (isCancelled || !sessionAuth.isAuthenticated()) return;
        if (!db) {
          isSnapshotHealthyRef.current = false;
          fetchOrdersFromApi();
          return;
        }

        const activeStatuses: OrderStatus[] = [
          'pending',
          'confirmed',
          'pending_kitchen_verification',
          'preparing',
          'delivering',
          'completed',
          'paid',
        ];
        const ordersQuery = query(
          collection(db, "orders"),
          where("status", "in", activeStatuses),
          orderBy("createdAt", "desc"),
          limit(200)
        );

        try { unsubscribeOrders(); } catch (_) {}

        unsubscribeOrders = onSnapshot(ordersQuery, (snapshot) => {
          isSnapshotHealthyRef.current = true;
          const isFromCache = snapshot.metadata?.fromCache === true;
          const rawDocs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Order));
          const updatedOrders = rawDocs.filter(o => o.isDeleted !== true);
          updatedOrders.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

          const normalizedOrders = updatedOrders.map(o => ({
            ...o,
            items: Array.isArray(o.items) ? o.items.map(it => ({
              ...it,
              customization: it.customization || { spiciness: 0, notes: '', selectedAddOns: [] },
            })) : [],
          }));

          if (!hasServerSnapshotAlignedRef.current) {
            if (isFromCache) {
              // Initial persistentLocalCache snapshot: record known IDs without dispatching alert
              for (const ord of rawDocs) {
                knownOrderIdsRef.current.add(ord.id);
              }
            } else {
              hasServerSnapshotAlignedRef.current = true;
              if (!hasApiBaselineRef.current) {
                // First authoritative server sync: record baseline IDs silently
                for (const ord of rawDocs) {
                  knownOrderIdsRef.current.add(ord.id);
                }
              } else {
                // API already established baseline before Firestore synced
                detectAndDispatchNewOrders(normalizedOrders);
              }
            }
          } else {
            detectAndDispatchNewOrders(normalizedOrders);
          }

          retryCount = 0;
          if (fallbackPollInterval) {
            clearInterval(fallbackPollInterval);
            fallbackPollInterval = null;
          }
          setOrders(reconcileOrders(normalizedOrders));
        }, (error) => {
          isSnapshotHealthyRef.current = false;
          if ((error as any)?.code === 'unavailable') return;
          fetchOrdersFromApi();
          if (!fallbackPollInterval && !isCancelled) {
            fallbackPollInterval = setInterval(() => {
              if (!isCancelled) fetchOrdersFromApi();
            }, 15000);
          }
          if (!reconnectTimer && !isCancelled) {
            retryCount++;
            const retryDelay = Math.min(1000 * Math.pow(2, retryCount - 1), 30000) + Math.floor(Math.random() * 500);
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              try { unsubscribeOrders(); } catch (_) {}
              if (!isCancelled) setupRealtimeListener();
            }, retryDelay);
          }
        });
      } catch (_e) {
        isSnapshotHealthyRef.current = false;
        fetchOrdersFromApi();
        if (!fallbackPollInterval && !isCancelled) {
          fallbackPollInterval = setInterval(() => {
            if (!isCancelled) fetchOrdersFromApi();
          }, 15000);
        }
        if (!reconnectTimer && !isCancelled) {
          retryCount++;
          const retryDelay = Math.min(1000 * Math.pow(2, retryCount - 1), 30000) + Math.floor(Math.random() * 500);
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            if (!isCancelled) setupRealtimeListener();
          }, retryDelay);
        }
      }
    };

    if (syncActive && isFirebaseSyncEnabled()) {
      setupRealtimeListener();
    } else {
      fetchOrdersFromApi();
      fallbackPollInterval = setInterval(() => {
        fetchOrdersFromApi();
      }, 15000);
    }

    const handleOnline = () => {
      if (!isCancelled) fetchOrdersFromApi();
    };
    window.addEventListener('online', handleOnline);

    const handleVisibility = () => {
      if (
        !isCancelled &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        (!isSnapshotHealthyRef.current || !syncActive)
      ) {
        fetchOrdersFromApi();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      isCancelled = true;
      isSnapshotHealthyRef.current = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (fallbackPollInterval) clearInterval(fallbackPollInterval);
      window.removeEventListener('online', handleOnline);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      setTimeout(() => {
        try { unsubscribeOrders(); } catch (_) {}
      }, 0);
    };
  }, [isStaffView, isStaffAuthenticated, syncActive, reconcileOrders]);

  const mutations = useOrderMutations({
    setOrders,
    ordersRef,
    runtimeCtxRef,
    recentStatusTransitionsRef,
    pendingMutationsRef,
    deletedOrderIdsRef,
  });

  return {
    orders,
    setOrders,
    ...mutations,
  };
}
