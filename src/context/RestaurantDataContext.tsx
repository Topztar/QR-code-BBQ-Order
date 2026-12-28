import React, { createContext, useContext, useState, useEffect, useRef, useMemo, ReactNode } from 'react';
import { MenuItem, Ingredient, Category, TableConfig, OperatingHourSlot, Reservation, SoldOutType } from '../types';
import { apiFetch } from '../lib/api';
import { sessionAuth } from '../lib/sessionAuth';
import { useStaffAuthState } from '../hooks/useStaffAuthState';
import { isFirebaseSyncEnabled, startFirebaseSync, stopFirebaseSync, getFirestoreDb, getFirestoreModule } from '../lib/firebase';
import { INITIAL_MENU, INITIAL_CATEGORIES, loadData } from '../data';
import { getMsUntilTaiwanMidnight } from '../utils/dateUtils';
import {
  enrichMenuItems,
  enrichCategories,
  sortByOrderIndex,
  isReservationUpcoming,
} from './restaurant/menuEnrichment';
import { useStoreSchedule } from './restaurant/useStoreSchedule';
import { useMenuAndCategoryActions } from './restaurant/useMenuAndCategoryActions';
import { useTableAndReservationActions } from './restaurant/useTableAndReservationActions';
import { useSettingsAndInventoryActions } from './restaurant/useSettingsAndInventoryActions';

export { sortByOrderIndex, isReservationUpcoming };

export interface AnalyticsData {
  totalRevenue: number;
  ordersCount: number;
  categorySales: { category: string; revenue: number }[];
  hourlyDistribution: { timeSlot: string; orders: number }[];
  topDishes: { name: string; qty: number }[];
  stockWarnings: Ingredient[];
}

export interface RestaurantDataContextType {
  menuItems: MenuItem[];
  categories: Category[];
  tables: TableConfig[];
  setTables: React.Dispatch<React.SetStateAction<TableConfig[]>>;
  ingredients: Ingredient[];
  reservations: Reservation[];
  minSpend: number;
  promoCombo: any;
  operatingHours: OperatingHourSlot[];
  isOpen: boolean;
  isRestDay: boolean;
  isReservableOnlyNow: boolean;
  restDays: string[];
  customerNotice: string;
  servicePaused: boolean;
  popularItemIds: string[];
  memberPointsRatio: number;
  memberVipThreshold: number;
  memberVipDiscountRate: number;
  memberEnablePointsDiscount: boolean;
  memberPointsRedeemRate: number;
  memberRewards: any[];
  analytics: AnalyticsData;
  loading: boolean;
  systemVersion: string;
  fetchData: (forceFull?: boolean, bypassReorderLock?: boolean) => Promise<void>;
  handleAddMenuItem: (itemData: any) => Promise<void>;
  handleEditMenuItem: (id: string, itemData: any) => Promise<void>;
  handleDeleteMenuItem: (id: string) => Promise<void>;
  handleToggleMenuItemAvailability: (id: string, targetType?: SoldOutType) => Promise<void>;
  handleReorderMenuItems: (order: string[]) => Promise<void>;
  handleAddCategory: (id: string, name: any, showOnCustomerPage?: boolean) => Promise<{ success: boolean; error?: string }>;
  handleEditCategory: (id: string, name: any, showOnCustomerPage?: boolean, previousId?: string) => Promise<{ success: boolean; error?: string }>;
  handleDeleteCategory: (id: string) => Promise<{ success: boolean; error?: string }>;
  handleReorderCategories: (order: string[]) => Promise<void>;
  handleAddTable: (id: string, qrCodeUrl?: string, maxCapacity?: number) => Promise<{ success: boolean; error?: string }>;
  handleEditTable: (id: string, qrCodeUrl: string, maxCapacity?: number) => Promise<{ success: boolean; error?: string }>;
  handleDeleteTable: (id: string) => Promise<{ success: boolean; error?: string }>;
  handleUpdateTableStatus: (id: string, updates: Partial<Omit<TableConfig, 'id' | 'qrCodeUrl'>>) => Promise<{ success: boolean }>;
  handleAddReservation: (reservation: Omit<Reservation, 'id' | 'createdAt'>) => Promise<{ success: boolean; error?: string }>;
  handleUpdateReservation: (id: string, updates: Partial<Reservation>) => Promise<{ success: boolean; error?: string }>;
  handleDeleteReservation: (id: string) => Promise<{ success: boolean; error?: string }>;
  handleRestock: (id: string, amount: number) => Promise<void>;
  handleAddIngredient: (id: string, name: { zh: string; en?: string }, stock: number, minThreshold: number, unit: string) => Promise<{ success: boolean; error?: string }>;
  handleAdjustIngredientStock: (ingredientId: string, quantityChanged: number, note: string) => Promise<void>;
  handleToggleServicePause: (paused: boolean) => Promise<void>;
  handleSavePromoComboConfig: (newConfig: any) => Promise<{ success: boolean; error?: string }>;
  handleUpdateMinSpend: (newVal: number) => Promise<{ success: boolean; error?: string }>;
  handleUpdateOperatingHours: (slots: OperatingHourSlot[], restDays?: string[]) => Promise<{ success: boolean; error?: string }>;
  handleUpdateCustomerNotice: (notice: string) => Promise<{ success: boolean; error?: string }>;
  handleUpdatePopularItemIds: (ids: string[]) => Promise<{ success: boolean; error?: string }>;
  handleUpdateSystemVersion: (version: string) => Promise<{ success: boolean; version?: string; error?: string }>;
  syncActive: boolean;
}

const RestaurantDataContext = createContext<RestaurantDataContextType | undefined>(undefined);

interface ProviderProps {
  children: ReactNode;
  activeTab: 'customer' | 'kitchen' | 'admin' | 'cashier';
}

export function RestaurantDataProvider({ children, activeTab }: ProviderProps) {
  const isStaffAuthenticated = useStaffAuthState();
  const recentMenuMutationsRef = useRef<Map<string, { item: Partial<MenuItem>; expiresAt: number }>>(new Map());
  const applyRecentMenuMutations = (items: MenuItem[]): MenuItem[] => {
    if (recentMenuMutationsRef.current.size === 0) return items;
    const nowMs = Date.now();
    return items.map(item => {
      const pending = recentMenuMutationsRef.current.get(item.id);
      if (!pending) return item;
      if (nowMs > pending.expiresAt) {
        recentMenuMutationsRef.current.delete(item.id);
        return item;
      }
      return { ...item, ...pending.item, id: item.id };
    });
  };

  const [menuItems, setMenuItemsRaw] = useState<MenuItem[]>(() => enrichMenuItems(INITIAL_MENU || []));
  const setMenuItems = (val: MenuItem[] | ((prev: MenuItem[]) => MenuItem[])) => {
    if (typeof val === 'function') {
      setMenuItemsRaw(prev => enrichMenuItems(applyRecentMenuMutations(val(prev))));
    } else {
      setMenuItemsRaw(enrichMenuItems(applyRecentMenuMutations(val)));
    }
  };

  const [categories, setCategoriesRaw] = useState<Category[]>(() => enrichCategories(INITIAL_CATEGORIES || []));
  const setCategories = (val: Category[] | ((prev: Category[]) => Category[])) => {
    if (typeof val === 'function') {
      setCategoriesRaw(prev => enrichCategories(val(prev)));
    } else {
      setCategoriesRaw(enrichCategories(val));
    }
  };

  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [tables, setTables] = useState<TableConfig[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [minSpend, setMinSpend] = useState<number>(200);
  const [promoCombo, setPromoCombo] = useState<any>({ enabled: false, combos: [] });
  const [customerNotice, setCustomerNotice] = useState<string>('');
  const [popularItemIds, setPopularItemIds] = useState<string[]>(['ty-01', 'nd-01', 'sk-02', 'sk-01']);
  const [memberPointsRatio, setMemberPointsRatio] = useState<number>(20);
  const [memberVipThreshold, setMemberVipThreshold] = useState<number>(1000);
  const [memberVipDiscountRate, setMemberVipDiscountRate] = useState<number>(0.9);
  const [memberEnablePointsDiscount, setMemberEnablePointsDiscount] = useState<boolean>(true);
  const [memberPointsRedeemRate, setMemberPointsRedeemRate] = useState<number>(1);
  const [memberRewards, setMemberRewards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [systemVersion, setSystemVersion] = useState<string>('1.0.1');
  const [syncActive, setSyncActive] = useState<boolean>(() => isFirebaseSyncEnabled());
  const [analytics, setAnalytics] = useState<AnalyticsData>({
    totalRevenue: 0,
    ordersCount: 0,
    categorySales: [],
    hourlyDistribution: [],
    topDishes: [],
    stockWarnings: [],
  });

  const schedule = useStoreSchedule(setMenuItems);

  useEffect(() => {
    const handleSyncChanged = (e: Event) => {
      const customEvent = e as CustomEvent<{ syncEnabled: boolean }>;
      if (customEvent.detail && typeof customEvent.detail.syncEnabled === 'boolean') {
        setSyncActive(customEvent.detail.syncEnabled);
      } else {
        setSyncActive(isFirebaseSyncEnabled());
      }
    };
    window.addEventListener('firebase_sync_changed', handleSyncChanged);
    return () => window.removeEventListener('firebase_sync_changed', handleSyncChanged);
  }, []);

  const lastCategoryReorderTimeRef = useRef<number>(0);
  const lastMenuReorderTimeRef = useRef<number>(0);
  const pollingCycleRef = useRef<number>(0);
  const lastFetchTimeRef = useRef<number>(0);
  const isFetchingRef = useRef<boolean>(false);
  const pendingTableMutationsRef = useRef<Map<string, number>>(new Map());
  const isStaffView = activeTab !== 'customer';

  // Midnight Auto-Refresh logic for Dual-Mode Sold-Out
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    const setupMidnightRefresh = () => {
      const msUntilMidnight = getMsUntilTaiwanMidnight();
      timeoutId = setTimeout(() => {
        setMenuItems(prev => [...prev]);
        setupMidnightRefresh();
      }, msUntilMidnight);
    };
    setupMidnightRefresh();
    return () => clearTimeout(timeoutId);
  }, []);

  const applyMembersConfig = (cfg: any) => {
    if (!cfg) return;
    if (cfg.pointsRatio !== undefined) setMemberPointsRatio(cfg.pointsRatio);
    if (cfg.vipThreshold !== undefined) setMemberVipThreshold(cfg.vipThreshold);
    if (cfg.vipDiscountRate !== undefined) setMemberVipDiscountRate(cfg.vipDiscountRate);
    if (cfg.enablePointsDiscount !== undefined) setMemberEnablePointsDiscount(cfg.enablePointsDiscount);
    if (cfg.pointsRedeemRate !== undefined) setMemberPointsRedeemRate(cfg.pointsRedeemRate);
    if (cfg.rewards) setMemberRewards(cfg.rewards);
  };

  const fetchData = async (forceFull: boolean = true, bypassReorderLock: boolean = false) => {
    if (activeTab !== 'customer' && !sessionAuth.isAuthenticated()) {
      setLoading(false);
      return;
    }

    const now = Date.now();
    if (!bypassReorderLock && isFetchingRef.current && (now - lastFetchTimeRef.current < 250)) {
      return;
    }
    isFetchingRef.current = true;
    lastFetchTimeRef.current = now;
    const fetchStartTime = now;

    const loadingTimeoutId = setTimeout(() => setLoading(false), 8000);

    try {
      const safeFetch = async (url: string, fallbackVal: any) => {
        try {
          return await apiFetch(url, { forceAuth: activeTab !== 'customer' });
        } catch (err) {
          console.warn(`[Sabay Sync] Failed network fetch for ${url}:`, err);
          return {
            ok: false, status: 503, headers: new Headers(),
            json: async () => fallbackVal, text: async () => '',
            clone: function () { return this; },
          } as unknown as Response;
        }
      };

      const safeJson = async (res: Response, fallback: any) => {
        try {
          if (!res || !res.ok) return fallback;
          const contentType = res.headers?.get ? res.headers.get('content-type') : null;
          if (contentType && !contentType.includes('application/json')) return fallback;
          return await res.json();
        } catch (_e) {
          return fallback;
        }
      };

      const isFullCycle = forceFull || pollingCycleRef.current === 0 || pollingCycleRef.current % 5 === 0;
      pollingCycleRef.current = pollingCycleRef.current + 1;

      if (isFullCycle) {
        const isStaffFreshRefetch = bypassReorderLock && activeTab !== 'customer';
        const bootstrapPromise = safeFetch(
          isStaffFreshRefetch ? '/api/bootstrap?fresh=1' : '/api/bootstrap',
          null
        ).then((res) => safeJson(res, null));
        const storeStatusPromise = safeFetch(
          isStaffFreshRefetch ? '/api/store-status?fresh=1' : '/api/store-status',
          null
        ).then((res) => safeJson(res, null));

        // ⚡ Non-blocking render: apply bootstrap immediately without waiting for uncached store-status
        const bootstrapData = await bootstrapPromise;

        setAnalytics({ totalRevenue: 0, ordersCount: 0, categorySales: [], hourlyDistribution: [], topDishes: [], stockWarnings: [] });

        if (bootstrapData) {
          if (bootstrapData.isFirebaseSyncEnabled !== undefined) {
            if (bootstrapData.isFirebaseSyncEnabled) startFirebaseSync();
            else stopFirebaseSync();
          }
          if (bootstrapData.ingredients && activeTab !== 'customer') setIngredients(bootstrapData.ingredients);
          if (bootstrapData.tables) setTables(bootstrapData.tables);
          if (bootstrapData.reservations && activeTab !== 'customer') setReservations(bootstrapData.reservations);
          if (bootstrapData.servicePaused) {
            schedule.setServicePaused(!!bootstrapData.servicePaused.servicePaused);
          }
          if (bootstrapData.menu && (bypassReorderLock || fetchStartTime > lastMenuReorderTimeRef.current)) {
            setMenuItems(bootstrapData.menu);
          }
          if (bootstrapData.categories && (bypassReorderLock || fetchStartTime > lastCategoryReorderTimeRef.current)) {
            setCategories(bootstrapData.categories);
          }
          if (bootstrapData.version) setSystemVersion(bootstrapData.version);
          else if (bootstrapData.liveSystemVersion) setSystemVersion(bootstrapData.liveSystemVersion);
          if (Array.isArray(bootstrapData.popularItemIds)) setPopularItemIds(bootstrapData.popularItemIds);
          applyMembersConfig(bootstrapData.membersConfig);
          if (bootstrapData.promoCombo) setPromoCombo(bootstrapData.promoCombo);
          if (bootstrapData.minSpend?.minSpend !== undefined) setMinSpend(bootstrapData.minSpend.minSpend);
          schedule.syncServerClockOffset(bootstrapData.serverNowMs ?? bootstrapData.operatingHours?.serverNowMs);
          if (bootstrapData.operatingHours) {
            const nextSlots = bootstrapData.operatingHours.slots || [];
            const nextRestDays = bootstrapData.operatingHours.restDays || [];
            const nextPaused = !!bootstrapData.servicePaused?.servicePaused;
            const fallbackTransition = bootstrapData.nextTransitionAtMs ?? bootstrapData.operatingHours.nextTransitionAtMs ?? null;
            schedule.applySchedulePayload(null, nextSlots, nextRestDays, nextPaused, fallbackTransition);
          }
          if (bootstrapData.customerNotice?.notice !== undefined) setCustomerNotice(bootstrapData.customerNotice.notice);
          setLoading(false);
        }

        const storeStatusData = await storeStatusPromise;
        if (storeStatusData) {
          schedule.syncServerClockOffset(storeStatusData.serverNowMs ?? storeStatusData.timestamp);
          schedule.lastStoreStatusRefreshRef.current = Date.now();
          if (storeStatusData.servicePaused !== undefined) {
            schedule.setServicePaused(!!storeStatusData.servicePaused);
          }
          if (Array.isArray(storeStatusData.soldOutItemIds) && (bypassReorderLock || fetchStartTime > lastMenuReorderTimeRef.current)) {
            const soldOutSet = new Set(storeStatusData.soldOutItemIds);
            setMenuItems((prev) => prev.map((m) => ({ ...m, available: !soldOutSet.has(m.id) })));
          }
          const nextSlots = Array.isArray(storeStatusData.operatingHours)
            ? storeStatusData.operatingHours
            : bootstrapData?.operatingHours?.slots;
          const nextRestDays = Array.isArray(storeStatusData.restDays)
            ? storeStatusData.restDays
            : bootstrapData?.operatingHours?.restDays;
          const nextPaused = storeStatusData.servicePaused !== undefined
            ? !!storeStatusData.servicePaused
            : !!bootstrapData?.servicePaused?.servicePaused;
          const fallbackTransition = bootstrapData?.nextTransitionAtMs ?? bootstrapData?.operatingHours?.nextTransitionAtMs ?? null;
          schedule.applySchedulePayload(storeStatusData, nextSlots, nextRestDays, nextPaused, fallbackTransition);
        }
      } else {
        const syncEnabled = isFirebaseSyncEnabled();
        const results = await Promise.all([
          safeFetch('/api/tables', []),
          safeFetch('/api/settings/public', null),
          syncEnabled ? Promise.resolve({ ok: true, json: async () => null } as unknown as Response) : safeFetch('/api/ingredients', []),
        ]);
        const tablesData = await safeJson(results[0], []);
        const publicSettingsData = await safeJson(results[1], null);
        const ingData = await safeJson(results[2], []);

        if (Array.isArray(tablesData)) setTables(tablesData);
        if (!syncEnabled && Array.isArray(ingData) && activeTab !== 'customer') setIngredients(ingData);
        if (publicSettingsData) {
          if (publicSettingsData.servicePaused !== undefined) schedule.setServicePaused(!!publicSettingsData.servicePaused);
          if (publicSettingsData.minSpend !== undefined) setMinSpend(publicSettingsData.minSpend);
          if (publicSettingsData.customerNotice !== undefined) setCustomerNotice(publicSettingsData.customerNotice);
          if (publicSettingsData.promoCombo) setPromoCombo(publicSettingsData.promoCombo);
          if (Array.isArray(publicSettingsData.popularItemIds)) setPopularItemIds(publicSettingsData.popularItemIds);
          if (publicSettingsData.operatingHours) {
            const nextSlots = publicSettingsData.operatingHours.slots || schedule.operatingHoursRef.current;
            const nextRestDays = publicSettingsData.operatingHours.restDays || schedule.restDaysRef.current;
            const nextPaused = publicSettingsData.servicePaused !== undefined ? !!publicSettingsData.servicePaused : schedule.servicePausedRef.current;
            if (publicSettingsData.operatingHours.slots) schedule.setOperatingHours(publicSettingsData.operatingHours.slots);
            if (publicSettingsData.operatingHours.restDays) schedule.setRestDays(publicSettingsData.operatingHours.restDays);
            schedule.syncServerClockOffset(publicSettingsData.operatingHours.serverNowMs);
            schedule.hasLoadedScheduleRef.current = true;
            schedule.recalculateScheduleLocally(nextSlots, nextRestDays, nextPaused);
          }
          applyMembersConfig(publicSettingsData.membersConfig);
        }
        void schedule.refreshStoreStatus(false, 30_000);
      }
    } catch (err: any) {
      console.warn('[Sabay Sync] Fetch error, attempting offline data fallback:', err);
      try {
        if (activeTab !== 'customer' && menuItems.length > 0 && categories.length > 0) {
          console.warn('[Sabay Sync] Admin fallback bypassed to preserve current state');
        } else {
          await loadData();
        }
      } catch (_e) {}
    } finally {
      clearTimeout(loadingTimeoutId);
      setLoading(false);
      isFetchingRef.current = false;
    }
  };

  useEffect(() => {
    fetchData();

    const handleAuthChanged = () => {
      if (isStaffView && sessionAuth.isAuthenticated()) {
        void fetchData(true, true);
      }
    };
    const handleOnline = () => {
      console.log('[Sabay Sync] Network connection restored. Refreshing restaurant data...');
      fetchData(false);
    };
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (schedule.hasLoadedScheduleRef.current) {
          schedule.recalculateScheduleLocally();
        }
        void schedule.refreshStoreStatus(false, 30_000);
      }
    };
    window.addEventListener('sabay_auth_changed', handleAuthChanged);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('sabay_auth_changed', handleAuthChanged);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isStaffView]);

  // Scope background reservation poll strictly to cashier view at 60s cadence
  useEffect(() => {
    if (activeTab !== 'cashier') return;
    const reservationSyncInterval = setInterval(async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!sessionAuth.isAuthenticated()) return;
      try {
        const res = await apiFetch('/api/reservations', { forceAuth: true });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) setReservations(data);
        }
      } catch {}
    }, 60_000);
    return () => clearInterval(reservationSyncInterval);
  }, [activeTab]);

  useEffect(() => {
    let unsubscribeMenu = () => {};
    let unsubscribeCategories = () => {};
    let unsubscribeTables = () => {};
    let isCancelled = false;

    if (syncActive && isFirebaseSyncEnabled() && isStaffView && isStaffAuthenticated) {
      (async () => {
        try {
          const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
            getFirestoreDb(),
            getFirestoreModule(),
          ]);
          if (isCancelled || !db) return;

          unsubscribeMenu = onSnapshot(query(collection(db, "menu"), limit(300)), (snapshot) => {
            if (Date.now() < lastMenuReorderTimeRef.current) return;
            const items = snapshot.docs.map(doc => {
              const d = doc.data() as MenuItem;
              return { ...d, id: d.id ?? doc.id };
            });
            setMenuItems(enrichMenuItems(items));
          }, (error) => {
            console.warn('[Firebase Sync] Menu listener paused/disabled:', error);
          });

          unsubscribeCategories = onSnapshot(query(collection(db, "categories"), limit(50)), (snapshot) => {
            if (Date.now() < lastCategoryReorderTimeRef.current) return;
            const cats = snapshot.docs.map(doc => {
              const d = doc.data() as Category;
              return { ...d, id: d.id ?? doc.id };
            });
            setCategories(enrichCategories(cats));
          }, (error) => {
            console.warn('[Firebase Sync] Categories listener paused/disabled:', error);
          });

          unsubscribeTables = onSnapshot(query(collection(db, "tables"), limit(50)), (snapshot) => {
            const incoming = snapshot.docs.map(doc => doc.data() as TableConfig);
            const now = Date.now();
            setTables(prev => {
              const prevMap = new Map(prev.map(t => [t.id, t]));
              return incoming.map(inc => {
                const local = prevMap.get(inc.id);
                const lockUntil = pendingTableMutationsRef.current.get(inc.id) ?? 0;
                if (local && lockUntil > now) {
                  // Merge tables onSnapshot with optimistic state during active short-TTL local mutation lock (S-05)
                  return {
                    ...inc,
                    status: local.status ?? inc.status,
                    cleaningStartedAt: local.cleaningStartedAt ?? inc.cleaningStartedAt,
                    preservedFor: local.preservedFor ?? inc.preservedFor,
                    preservedSource: local.preservedSource ?? inc.preservedSource,
                  };
                }
                if (lockUntil > 0 && lockUntil <= now) {
                  pendingTableMutationsRef.current.delete(inc.id);
                }
                return inc;
              });
            });
          }, (error) => {
            console.warn('[Firebase Sync] Tables listener paused/disabled:', error);
          });
        } catch (e) {
          console.warn('[Firebase Sync] Realtime listener initialization skipped:', e);
        }
      })();
    }

    return () => {
      isCancelled = true;
      unsubscribeMenu();
      unsubscribeCategories();
      unsubscribeTables();
    };
  }, [isStaffView, syncActive, isStaffAuthenticated]);

  const menuActions = useMenuAndCategoryActions({
    menuItems, setMenuItems, categories, setCategories,
    recentMenuMutationsRef, lastMenuReorderTimeRef, lastCategoryReorderTimeRef, fetchData,
  });

  const tableActions = useTableAndReservationActions({
    tables, setTables, reservations, pendingTableMutationsRef,
    serverClockOffsetMsRef: schedule.serverClockOffsetMsRef, fetchData,
  });

  const settingsActions = useSettingsAndInventoryActions({
    setIngredients,
    setServicePaused: schedule.setServicePaused,
    setPromoCombo, setMinSpend, setCustomerNotice, setPopularItemIds, setSystemVersion,
    restDaysRef: schedule.restDaysRef,
    servicePausedRef: schedule.servicePausedRef,
    syncServerClockOffset: schedule.syncServerClockOffset,
    recalculateScheduleLocally: schedule.recalculateScheduleLocally,
    applySchedulePayload: schedule.applySchedulePayload,
    fetchData,
  });

  const value = useMemo<RestaurantDataContextType>(() => ({
    menuItems, categories, tables, setTables, ingredients, reservations,
    minSpend, promoCombo,
    operatingHours: schedule.operatingHours,
    isOpen: schedule.isOpen,
    isRestDay: schedule.isRestDay,
    isReservableOnlyNow: schedule.isReservableOnlyNow,
    restDays: schedule.restDays,
    customerNotice,
    servicePaused: schedule.servicePaused,
    popularItemIds,
    memberPointsRatio, memberVipThreshold, memberVipDiscountRate,
    memberEnablePointsDiscount, memberPointsRedeemRate, memberRewards,
    analytics, loading, systemVersion, syncActive, fetchData,
    ...menuActions,
    ...tableActions,
    ...settingsActions,
  }), [
    menuItems, categories, tables, ingredients, reservations, minSpend, promoCombo,
    schedule.operatingHours, schedule.isOpen, schedule.isRestDay, schedule.isReservableOnlyNow,
    schedule.restDays, customerNotice, schedule.servicePaused, popularItemIds,
    memberPointsRatio, memberVipThreshold, memberVipDiscountRate,
    memberEnablePointsDiscount, memberPointsRedeemRate, memberRewards,
    analytics, loading, systemVersion, syncActive,
  ]);

  return (
    <RestaurantDataContext.Provider value={value}>
      {children}
    </RestaurantDataContext.Provider>
  );
}

export function useRestaurantData(): RestaurantDataContextType {
  const context = useContext(RestaurantDataContext);
  if (!context) {
    throw new Error('useRestaurantData must be used within a RestaurantDataProvider');
  }
  return context;
}
