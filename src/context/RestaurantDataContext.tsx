import React, { createContext, useContext, useState, useEffect, useRef, useMemo, ReactNode } from 'react';
import { MenuItem, Ingredient, Category, TableConfig, OperatingHourSlot, Reservation, Language, SoldOutType } from '../types';
import { evaluateDishAvailability } from '../utils/menuAvailability';
import { apiFetch } from '../lib/api';
import { sessionAuth } from '../lib/sessionAuth';
import { isFirebaseSyncEnabled, startFirebaseSync, stopFirebaseSync, getFirestoreDb, getFirestoreModule } from '../lib/firebase';
import { INITIAL_MENU, INITIAL_CATEGORIES, loadData } from '../data';
import { saveMenuItem } from '../lib/menuService';
import { addRequestToQueue } from '../lib/offlineQueue';
import { validateTableMonopoly } from '../utils/reservationValidator';
import { getMsUntilTaiwanMidnight, getTaiwanDateString } from '../utils/dateUtils';
import { resolveCategoryId, resolveCategoryMultilingualNames } from '../utils/i18n';
import { evaluateStoreSchedule, getTaipeiTimeComponents } from '@sabay/shared';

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
  setMenuItems: (val: MenuItem[] | ((prev: MenuItem[]) => MenuItem[])) => void;
  categories: Category[];
  setCategories: (val: Category[] | ((prev: Category[]) => Category[])) => void;
  tables: TableConfig[];
  setTables: React.Dispatch<React.SetStateAction<TableConfig[]>>;
  ingredients: Ingredient[];
  setIngredients: React.Dispatch<React.SetStateAction<Ingredient[]>>;
  reservations: Reservation[];
  setReservations: React.Dispatch<React.SetStateAction<Reservation[]>>;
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

/**
 * ⚡ 純前端動態計算預約是否「即將到來 (Upcoming)」
 * 避免客戶端使用 setInterval (每10秒) 不斷對 Firestore 執行 mutation 寫入，
 * 消除高頻率 PUT /api/reservations/:id 與伴隨的 bootstrap 讀取暴增。
 */
export const isReservationUpcoming = (res: { status: string; date?: string; time?: string }): boolean => {
  if (res.status === 'upcoming') return true;
  if (res.status !== 'confirmed') return false;
  if (!res.date || !res.time) return false;
  const [year, month, day] = res.date.split('-').map(Number);
  const [hour, minute] = res.time.split(':').map(Number);
  if (isNaN(year) || isNaN(month) || isNaN(day) || isNaN(hour) || isNaN(minute)) return false;
  const resDateTime = new Date(year, month - 1, day, hour, minute);
  const diffMinutes = (resDateTime.getTime() - Date.now()) / (1000 * 60);
  return diffMinutes > -120 && diffMinutes <= 60;
};

const RestaurantDataContext = createContext<RestaurantDataContextType | undefined>(undefined);

// Deterministic orderIndex comparator (nulls/undefined pushed to bottom, tie-break by id)
export const sortByOrderIndex = <T extends { id?: string; orderIndex?: number }>(items: T[]): T[] => {
  return [...items].sort((a, b) => {
    const idxA = typeof a.orderIndex === 'number' && Number.isFinite(a.orderIndex) ? a.orderIndex : 999999;
    const idxB = typeof b.orderIndex === 'number' && Number.isFinite(b.orderIndex) ? b.orderIndex : 999999;
    if (idxA !== idxB) return idxA - idxB;
    return String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });
};

// Helper to enrich menu items with missing translations and enforce deterministic orderIndex sorting
const enrichMenuItems = (items: MenuItem[]): MenuItem[] => {
  if (!Array.isArray(items)) return [];
  const defaults = INITIAL_MENU || [];
  const enriched = items.map(item => {
    const todayStr = getTaiwanDateString();
    let processedItem = item;
    const defaultItem = defaults.find(x => x.id === item.id);

    if (defaultItem) {
      const cleanName = { ...item.name };
      const cleanDesc = { ...item.description };
      ['ko', 'ja', 'th', 'vi', 'ru', 'es'].forEach(lang => {
        if (cleanName[lang as Language] === cleanName['zh']) delete cleanName[lang as Language];
        if (cleanDesc[lang as Language] === cleanDesc['zh']) delete cleanDesc[lang as Language];
      });
      const name = { ...defaultItem.name, ...cleanName };
      const description = { ...defaultItem.description, ...cleanDesc };
      processedItem = { ...item, name, description };
    }

    const { isAvailable, effectiveSoldOutType } = evaluateDishAvailability(processedItem, todayStr);
    return {
      ...processedItem,
      available: isAvailable,
      soldOutType: effectiveSoldOutType,
    };
  });
  return sortByOrderIndex(enriched);
};

// Helper to enrich categories with missing translations and enforce deterministic orderIndex sorting
const enrichCategories = (cats: Category[]): Category[] => {
  if (!Array.isArray(cats)) return [];
  const defaults = INITIAL_CATEGORIES || [];
  const enriched = cats.map(cat => {
    const defaultCat = defaults.find(c => c.id === cat.id);
    if (defaultCat) {
      const name = { ...defaultCat.name, ...cat.name };
      return { ...cat, name };
    }
    return cat;
  });
  return sortByOrderIndex(enriched);
};

interface ProviderProps {
  children: ReactNode;
  activeTab: 'customer' | 'kitchen' | 'admin' | 'cashier';
}

export function RestaurantDataProvider({ children, activeTab }: ProviderProps) {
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
  const [operatingHours, setOperatingHours] = useState<OperatingHourSlot[]>([]);
  const [isOpen, setIsOpen] = useState<boolean>(true);
  const [isRestDay, setIsRestDay] = useState<boolean>(false);
  const [isReservableOnlyNow, setIsReservableOnlyNow] = useState<boolean>(false);
  const [restDays, setRestDays] = useState<string[]>([]);
  const [nextTransitionAtMs, setNextTransitionAtMs] = useState<number | null>(null);
  const [customerNotice, setCustomerNotice] = useState<string>('');
  const [servicePaused, setServicePaused] = useState<boolean>(false);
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
  const serverClockOffsetMsRef = useRef<number>(0);
  const lastStoreStatusRefreshRef = useRef<number>(0);
  const hasLoadedScheduleRef = useRef<boolean>(false);
  const operatingHoursRef = useRef<OperatingHourSlot[]>([]);
  const restDaysRef = useRef<string[]>([]);
  const servicePausedRef = useRef<boolean>(false);

  operatingHoursRef.current = operatingHours;
  restDaysRef.current = restDays;
  servicePausedRef.current = servicePaused;

  const syncServerClockOffset = (serverNowMs: unknown) => {
    if (typeof serverNowMs === 'number' && Number.isFinite(serverNowMs) && serverNowMs > 0) {
      serverClockOffsetMsRef.current = serverNowMs - Date.now();
    }
  };

  const recalculateScheduleLocally = (
    slotsOverride?: OperatingHourSlot[],
    restDaysOverride?: string[],
    pausedOverride?: boolean
  ) => {
    const slots = slotsOverride ?? operatingHoursRef.current;
    const rDays = restDaysOverride ?? restDaysRef.current;
    const paused = pausedOverride ?? servicePausedRef.current;
    const effectiveNowMs = Date.now() + serverClockOffsetMsRef.current;
    const evalResult = evaluateStoreSchedule(
      { operatingHours: slots, restDays: rDays, servicePaused: paused },
      effectiveNowMs
    );
    setIsOpen(evalResult.isOpen);
    setIsRestDay(evalResult.isRestDay);
    setIsReservableOnlyNow(evalResult.isReservableOnlyNow);
    setNextTransitionAtMs(evalResult.nextTransitionAtMs);
    return evalResult;
  };

  const refreshStoreStatus = async (force: boolean = false) => {
    const now = Date.now();
    if (!force && now - lastStoreStatusRefreshRef.current < 15000) {
      return;
    }
    lastStoreStatusRefreshRef.current = now;
    try {
      const res = await apiFetch('/api/store-status', { forceAuth: false });
      if (!res || !res.ok) return;
      const contentType = res.headers?.get ? res.headers.get('content-type') : null;
      if (contentType && !contentType.includes('application/json')) return;
      const statusData = await res.json();
      if (!statusData || typeof statusData !== 'object') return;

      syncServerClockOffset(statusData.serverNowMs ?? statusData.timestamp);

      const nextSlots = Array.isArray(statusData.operatingHours)
        ? statusData.operatingHours
        : operatingHoursRef.current;
      const nextRestDays = Array.isArray(statusData.restDays)
        ? statusData.restDays
        : restDaysRef.current;
      const nextPaused =
        statusData.servicePaused !== undefined
          ? !!statusData.servicePaused
          : servicePausedRef.current;

      if (Array.isArray(statusData.operatingHours)) {
        setOperatingHours(statusData.operatingHours);
      }
      if (Array.isArray(statusData.restDays)) {
        setRestDays(statusData.restDays);
      }
      if (statusData.servicePaused !== undefined) {
        setServicePaused(nextPaused);
      }

      hasLoadedScheduleRef.current = true;
      const localEval = evaluateStoreSchedule(
        { operatingHours: nextSlots, restDays: nextRestDays, servicePaused: nextPaused },
        Date.now() + serverClockOffsetMsRef.current
      );
      setIsOpen(statusData.isOpen !== undefined ? !!statusData.isOpen : localEval.isOpen);
      setIsRestDay(statusData.isRestDay !== undefined ? !!statusData.isRestDay : localEval.isRestDay);
      setIsReservableOnlyNow(
        statusData.isReservableOnlyNow !== undefined
          ? !!statusData.isReservableOnlyNow
          : localEval.isReservableOnlyNow
      );
      setNextTransitionAtMs(
        statusData.nextTransitionAtMs !== undefined
          ? statusData.nextTransitionAtMs
          : localEval.nextTransitionAtMs
      );

      if (Array.isArray(statusData.soldOutItemIds)) {
        const soldOutSet = new Set(statusData.soldOutItemIds);
        setMenuItems((prev) =>
          prev.map((m) => ({
            ...m,
            available: !soldOutSet.has(m.id),
          }))
        );
      }
    } catch (err) {
      console.warn('[Sabay Sync] Lightweight /api/store-status refresh failed:', err);
    }
  };

  const [analytics, setAnalytics] = useState<AnalyticsData>({
    totalRevenue: 0,
    ordersCount: 0,
    categorySales: [],
    hourlyDistribution: [],
    topDishes: [],
    stockWarnings: [],
  });

  // Midnight Auto-Refresh logic for Dual-Mode Sold-Out
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;

    const setupMidnightRefresh = () => {
      const msUntilMidnight = getMsUntilTaiwanMidnight();
      
      timeoutId = setTimeout(() => {
        // Trigger a re-evaluation of all menu items in state
        setMenuItems(prev => [...prev]);
        // Setup next day's timer
        setupMidnightRefresh();
      }, msUntilMidnight);
    };

    setupMidnightRefresh();

    return () => {
      clearTimeout(timeoutId);
    };
  }, []);

  const fetchData = async (forceFull: boolean = true, bypassReorderLock: boolean = false) => {
    // 🛡️ 認證前置依賴檢查：後台視圖下若未通過員工登入，立即終止拉取，防止登入門戶渲染時觸發未授權呼叫與無限迴圈
    if (activeTab !== 'customer' && !sessionAuth.isAuthenticated()) {
      setLoading(false);
      return;
    }

    // 🛡️ 防抖與併發防護：避免短時間連續 mutation 觸發重複 API 風暴
    // (post-mutation refetches — bypassReorderLock — are never dropped, to guarantee read-your-writes)
    const now = Date.now();
    if (!bypassReorderLock && isFetchingRef.current && (now - lastFetchTimeRef.current < 250)) {
      return;
    }
    isFetchingRef.current = true;
    lastFetchTimeRef.current = now;

    const fetchStartTime = now;


    // Safety timeout to ensure loading screen never hangs indefinitely (e.g. if bootstrap takes > 8s)
    const loadingTimeoutId = setTimeout(() => {
      setLoading(false);
    }, 8000);

    try {
      const fallbackAnalytics: AnalyticsData = {
        totalRevenue: 0,
        ordersCount: 0,
        categorySales: [],
        hourlyDistribution: [],
        topDishes: [],
        stockWarnings: [],
      };

      const safeFetch = async (url: string, fallbackVal: any) => {
        try {
          const res = await apiFetch(url, { forceAuth: activeTab !== 'customer' });
          return res;
        } catch (err) {
          console.warn(`[Sabay Sync] Failed network fetch for ${url}:`, err);
          return {
            ok: false,
            status: 503,
            headers: new Headers(),
            json: async () => fallbackVal,
            text: async () => '',
            clone: function() { return this; }
          } as unknown as Response;
        }
      };

      const isFullCycle = forceFull || pollingCycleRef.current === 0 || pollingCycleRef.current % 5 === 0;
      pollingCycleRef.current = pollingCycleRef.current + 1;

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

      if (isFullCycle) {
        const isStaffFreshRefetch = bypassReorderLock && activeTab !== 'customer';
        const fetchPromises: Promise<Response>[] = [
          // bypassReorderLock === post-mutation refetch → request a fresh (non-cached) staff snapshot
          safeFetch(isStaffFreshRefetch ? '/api/bootstrap?fresh=1' : '/api/bootstrap', null),
          safeFetch(isStaffFreshRefetch ? '/api/store-status?fresh=1' : '/api/store-status', null),
        ];

        const results = await Promise.all(fetchPromises);
        const bootstrapData = await safeJson(results[0], null);
        const storeStatusData = await safeJson(results[1], null);

        setAnalytics(fallbackAnalytics);

        if (bootstrapData) {
          if (bootstrapData.isFirebaseSyncEnabled !== undefined) {
            if (bootstrapData.isFirebaseSyncEnabled) {
              startFirebaseSync();
            } else {
              stopFirebaseSync();
            }
          }
          if (bootstrapData.ingredients && activeTab !== 'customer') setIngredients(bootstrapData.ingredients);
          if (bootstrapData.tables) setTables(bootstrapData.tables);
          if (bootstrapData.reservations && activeTab !== 'customer') setReservations(bootstrapData.reservations);
          
          // ⚡ 動態狀態優先覆蓋：即時 /api/store-status 覆蓋長效快取之 bootstrap.servicePaused
          if (storeStatusData && storeStatusData.servicePaused !== undefined) {
            setServicePaused(!!storeStatusData.servicePaused);
          } else if (bootstrapData.servicePaused) {
            setServicePaused(!!bootstrapData.servicePaused.servicePaused);
          }

          if (bootstrapData.menu && (bypassReorderLock || fetchStartTime > lastMenuReorderTimeRef.current)) {
            // ⚡ 售罄狀態即時覆蓋：若即時 storeStatus 回傳了目前 soldOutItemIds，動態同步 menu 中的可用狀態
            let enrichedMenu = bootstrapData.menu;
            if (storeStatusData && Array.isArray(storeStatusData.soldOutItemIds)) {
              const soldOutSet = new Set(storeStatusData.soldOutItemIds);
              enrichedMenu = enrichedMenu.map((m: any) => ({
                ...m,
                available: !soldOutSet.has(m.id)
              }));
            }
            setMenuItems(enrichedMenu);
          }
          if (bootstrapData.categories && (bypassReorderLock || fetchStartTime > lastCategoryReorderTimeRef.current)) {
            setCategories(bootstrapData.categories);
          }
          if (bootstrapData.version) {
            setSystemVersion(bootstrapData.version);
          } else if (bootstrapData.liveSystemVersion) {
            setSystemVersion(bootstrapData.liveSystemVersion);
          }
          if (Array.isArray(bootstrapData.popularItemIds)) setPopularItemIds(bootstrapData.popularItemIds);
          if (bootstrapData.membersConfig) {
            if (bootstrapData.membersConfig.pointsRatio !== undefined) setMemberPointsRatio(bootstrapData.membersConfig.pointsRatio);
            if (bootstrapData.membersConfig.vipThreshold !== undefined) setMemberVipThreshold(bootstrapData.membersConfig.vipThreshold);
            if (bootstrapData.membersConfig.vipDiscountRate !== undefined) setMemberVipDiscountRate(bootstrapData.membersConfig.vipDiscountRate);
            if (bootstrapData.membersConfig.enablePointsDiscount !== undefined) setMemberEnablePointsDiscount(bootstrapData.membersConfig.enablePointsDiscount);
            if (bootstrapData.membersConfig.pointsRedeemRate !== undefined) setMemberPointsRedeemRate(bootstrapData.membersConfig.pointsRedeemRate);
            if (bootstrapData.membersConfig.rewards) setMemberRewards(bootstrapData.membersConfig.rewards);
          }
          if (bootstrapData.promoCombo) setPromoCombo(bootstrapData.promoCombo);
          if (bootstrapData.minSpend?.minSpend !== undefined) setMinSpend(bootstrapData.minSpend.minSpend);
          if (storeStatusData) {
            syncServerClockOffset(storeStatusData.serverNowMs ?? storeStatusData.timestamp);
            lastStoreStatusRefreshRef.current = Date.now();
          } else {
            syncServerClockOffset(bootstrapData.serverNowMs ?? bootstrapData.operatingHours?.serverNowMs);
          }

          if (bootstrapData.operatingHours) {
            const nextSlots = Array.isArray(storeStatusData?.operatingHours)
              ? storeStatusData.operatingHours
              : (bootstrapData.operatingHours.slots || []);
            const nextRestDays = Array.isArray(storeStatusData?.restDays)
              ? storeStatusData.restDays
              : (bootstrapData.operatingHours.restDays || []);
            const nextPaused =
              storeStatusData && storeStatusData.servicePaused !== undefined
                ? !!storeStatusData.servicePaused
                : !!bootstrapData.servicePaused?.servicePaused;

            setOperatingHours(nextSlots);
            setRestDays(nextRestDays);
            hasLoadedScheduleRef.current = true;

            const localEval = evaluateStoreSchedule(
              { operatingHours: nextSlots, restDays: nextRestDays, servicePaused: nextPaused },
              Date.now() + serverClockOffsetMsRef.current
            );

            // ⚡ 營業開關優先覆蓋：以即時 /api/store-status 優先，其次本地 SSOT 即時計算（避免 CDN 舊快取覆蓋）
            if (storeStatusData && storeStatusData.isOpen !== undefined) {
              setIsOpen(!!storeStatusData.isOpen);
            } else {
              setIsOpen(localEval.isOpen);
            }
            setIsRestDay(
              storeStatusData && storeStatusData.isRestDay !== undefined
                ? !!storeStatusData.isRestDay
                : localEval.isRestDay
            );
            setIsReservableOnlyNow(
              storeStatusData && storeStatusData.isReservableOnlyNow !== undefined
                ? !!storeStatusData.isReservableOnlyNow
                : localEval.isReservableOnlyNow
            );

            const resolvedTransition =
              storeStatusData && storeStatusData.nextTransitionAtMs !== undefined
                ? storeStatusData.nextTransitionAtMs
                : (bootstrapData.nextTransitionAtMs ??
                   bootstrapData.operatingHours.nextTransitionAtMs ??
                   localEval.nextTransitionAtMs);
            setNextTransitionAtMs(resolvedTransition);
          }
          if (bootstrapData.customerNotice?.notice !== undefined) setCustomerNotice(bootstrapData.customerNotice.notice);
        } else if (storeStatusData) {
          // Graceful fallback: even if /api/bootstrap failed transiently, still sync live store status
          syncServerClockOffset(storeStatusData.serverNowMs ?? storeStatusData.timestamp);
          lastStoreStatusRefreshRef.current = Date.now();
          const nextSlots = Array.isArray(storeStatusData.operatingHours)
            ? storeStatusData.operatingHours
            : operatingHoursRef.current;
          const nextRestDays = Array.isArray(storeStatusData.restDays)
            ? storeStatusData.restDays
            : restDaysRef.current;
          const nextPaused =
            storeStatusData.servicePaused !== undefined
              ? !!storeStatusData.servicePaused
              : servicePausedRef.current;
          if (Array.isArray(storeStatusData.operatingHours)) setOperatingHours(storeStatusData.operatingHours);
          if (Array.isArray(storeStatusData.restDays)) setRestDays(storeStatusData.restDays);
          if (storeStatusData.servicePaused !== undefined) setServicePaused(nextPaused);
          hasLoadedScheduleRef.current = true;
          const localEval = evaluateStoreSchedule(
            { operatingHours: nextSlots, restDays: nextRestDays, servicePaused: nextPaused },
            Date.now() + serverClockOffsetMsRef.current
          );
          setIsOpen(storeStatusData.isOpen !== undefined ? !!storeStatusData.isOpen : localEval.isOpen);
          setIsRestDay(storeStatusData.isRestDay !== undefined ? !!storeStatusData.isRestDay : localEval.isRestDay);
          setIsReservableOnlyNow(
            storeStatusData.isReservableOnlyNow !== undefined
              ? !!storeStatusData.isReservableOnlyNow
              : localEval.isReservableOnlyNow
          );
          setNextTransitionAtMs(
            storeStatusData.nextTransitionAtMs !== undefined
              ? storeStatusData.nextTransitionAtMs
              : localEval.nextTransitionAtMs
          );
        }
      } else {
        const syncEnabled = isFirebaseSyncEnabled();
        // ⚡ 輕量刷新週期：並行拉取桌位 + 公開設定聚合 (CDN s-maxage=600)
        // /api/settings/public 已由 Firebase Hosting CDN 在邊緣快取 10 分鐘，0 Function 喚醒成本
        const fetchPromises: Promise<Response>[] = [
          safeFetch('/api/tables', []),
          safeFetch('/api/settings/public', null),
          syncEnabled ? Promise.resolve({ ok: true, json: async () => null } as unknown as Response) : safeFetch('/api/ingredients', [])
        ];

        const results = await Promise.all(fetchPromises);
        const tablesData = await safeJson(results[0], []);
        const publicSettingsData = await safeJson(results[1], null);
        const ingData = await safeJson(results[2], []);

        if (Array.isArray(tablesData)) setTables(tablesData);
        if (!syncEnabled && Array.isArray(ingData) && activeTab !== 'customer') setIngredients(ingData);
        if (publicSettingsData) {
          if (publicSettingsData.servicePaused !== undefined) setServicePaused(!!publicSettingsData.servicePaused);
          if (publicSettingsData.minSpend !== undefined) setMinSpend(publicSettingsData.minSpend);
          if (publicSettingsData.customerNotice !== undefined) setCustomerNotice(publicSettingsData.customerNotice);
          if (publicSettingsData.promoCombo) setPromoCombo(publicSettingsData.promoCombo);
          if (Array.isArray(publicSettingsData.popularItemIds)) setPopularItemIds(publicSettingsData.popularItemIds);
          if (publicSettingsData.operatingHours) {
            const nextSlots = publicSettingsData.operatingHours.slots || operatingHoursRef.current;
            const nextRestDays = publicSettingsData.operatingHours.restDays || restDaysRef.current;
            const nextPaused =
              publicSettingsData.servicePaused !== undefined
                ? !!publicSettingsData.servicePaused
                : servicePausedRef.current;
            if (publicSettingsData.operatingHours.slots) setOperatingHours(publicSettingsData.operatingHours.slots);
            if (publicSettingsData.operatingHours.restDays) setRestDays(publicSettingsData.operatingHours.restDays);
            syncServerClockOffset(publicSettingsData.operatingHours.serverNowMs);
            hasLoadedScheduleRef.current = true;
            // Re-evaluate locally instead of trusting CDN-cached s-maxage=600 boolean
            recalculateScheduleLocally(nextSlots, nextRestDays, nextPaused);
          }
          if (publicSettingsData.membersConfig) {
            if (publicSettingsData.membersConfig.pointsRatio !== undefined) setMemberPointsRatio(publicSettingsData.membersConfig.pointsRatio);
            if (publicSettingsData.membersConfig.vipThreshold !== undefined) setMemberVipThreshold(publicSettingsData.membersConfig.vipThreshold);
            if (publicSettingsData.membersConfig.vipDiscountRate !== undefined) setMemberVipDiscountRate(publicSettingsData.membersConfig.vipDiscountRate);
            if (publicSettingsData.membersConfig.enablePointsDiscount !== undefined) setMemberEnablePointsDiscount(publicSettingsData.membersConfig.enablePointsDiscount);
            if (publicSettingsData.membersConfig.pointsRedeemRate !== undefined) setMemberPointsRedeemRate(publicSettingsData.membersConfig.pointsRedeemRate);
            if (publicSettingsData.membersConfig.rewards) setMemberRewards(publicSettingsData.membersConfig.rewards);
          }
        }
        void refreshStoreStatus(false);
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

  const isStaffView = activeTab !== 'customer';
  const pendingTableMutationsRef = useRef<Map<string, number>>(new Map());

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
        if (hasLoadedScheduleRef.current) {
          recalculateScheduleLocally();
        }
        void refreshStoreStatus(false);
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
          if (Array.isArray(data)) {
            setReservations(data);
          }
        }
      } catch {
        // silent background reservation sync
      }
    }, 60_000);

    return () => {
      clearInterval(reservationSyncInterval);
    };
  }, [activeTab]);

  // ⏱️ Zero-extra-Firestore-read schedule boundary timer:
  // Automatically unlocks/locks at exact nextTransitionAtMs (e.g. 17:29 -> 17:30) without polling storms.
  useEffect(() => {
    if (!hasLoadedScheduleRef.current || servicePaused) return;

    const effectiveNowMs = Date.now() + serverClockOffsetMsRef.current;
    const targetTransitionMs =
      nextTransitionAtMs ??
      evaluateStoreSchedule(
        { operatingHours, restDays, servicePaused },
        effectiveNowMs
      ).nextTransitionAtMs;

    if (!targetTransitionMs) return;

    const MAX_TIMEOUT_MS = 24 * 60 * 60 * 1000;
    const rawDelayMs = targetTransitionMs - effectiveNowMs + 250;
    const delayMs = Math.min(Math.max(250, rawDelayMs), MAX_TIMEOUT_MS);

    const timerId = setTimeout(() => {
      recalculateScheduleLocally();
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshStoreStatus(false);
      }
    }, delayMs);

    return () => {
      clearTimeout(timerId);
    };
  }, [operatingHours, restDays, servicePaused, nextTransitionAtMs]);

  useEffect(() => {
    let unsubscribeMenu = () => {};
    let unsubscribeCategories = () => {};
    let unsubscribeTables = () => {};
    let isCancelled = false;

    if (syncActive && isFirebaseSyncEnabled() && isStaffView) {
      (async () => {
        try {
          const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
            getFirestoreDb(),
            getFirestoreModule(),
          ]);
          if (isCancelled || !db) return;

          // Ingredients listener is scoped strictly to ManagerInventoryTab to ensure cross-tab isolation (TC-PERF-INV-003)

          // Menu listener
          unsubscribeMenu = onSnapshot(query(collection(db, "menu"), limit(300)), (snapshot) => {
            // Guard against in-flight reorder mutation race condition (Flaw 3)
            if (Date.now() < lastMenuReorderTimeRef.current) return;
            const items = snapshot.docs.map(doc => {
              const d = doc.data() as MenuItem;
              return { ...d, id: d.id ?? doc.id };
            });
            setMenuItems(enrichMenuItems(items));
          }, (error) => {
            console.warn('[Firebase Sync] Menu listener paused/disabled:', error);
          });
          // Categories listener
          unsubscribeCategories = onSnapshot(query(collection(db, "categories"), limit(50)), (snapshot) => {
            // Guard against in-flight category reorder mutation race condition (Flaw 3)
            if (Date.now() < lastCategoryReorderTimeRef.current) return;
            const cats = snapshot.docs.map(doc => {
              const d = doc.data() as Category;
              return { ...d, id: d.id ?? doc.id };
            });
            setCategories(enrichCategories(cats));
          }, (error) => {
            console.warn('[Firebase Sync] Categories listener paused/disabled:', error);
          });
          // Tables listener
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
  }, [isStaffView, syncActive]);

  // 🛡️ 效能優化：已移除每 10 秒發起 Firestore 寫入的 checkUpcomingInterval 輪詢。
  // 改由純函數 isReservationUpcoming 在前端動態計算，杜絕全體客戶端同時產生的海量寫入與 bootstrap 重讀。

  // CRUD Handlers
  const handleRestock = async (id: string, amount: number) => {
    try {
      await apiFetch('/api/ingredients/restock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, amount }),
      });
      await fetchData();
    } catch (err) {
      console.error('[Sabay Stocking update error]', err);
    }
  };

  const handleAddIngredient = async (id: string, name: { zh: string; en?: string }, stock: number, minThreshold: number, unit: string) => {
    try {
      const res = await apiFetch('/api/ingredients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, name, stock, minThreshold, unit }),
      });
      if (!res.ok) {
        const errData = await res.json();
        return { success: false, error: errData.error || 'Failed to add ingredient' };
      }
      await fetchData();
      return { success: true };
    } catch (err) {
      console.error('[Add Ingredient Error]', err);
      return { success: false, error: 'Network error adding ingredient' };
    }
  };

  const handleToggleMenuItemAvailability = async (id: string, targetType?: SoldOutType) => {
    recentMenuMutationsRef.current.delete(id);
    lastMenuReorderTimeRef.current = Date.now() + 15000;
    
    // Optimistic Update
    setMenuItems(prev => prev.map(m => {
      if (m.id !== id) return m;
      if (targetType) {
        const nextAvailable = targetType === 'none';
        return { 
          ...m, 
          soldOutType: targetType, 
          available: nextAvailable,
          soldOutDate: targetType === 'daily' ? getTaiwanDateString() : undefined
        };
      }
      return { ...m, available: !m.available }; // Legacy fallback
    }));

    try {
      const payload: any = { id };
      if (targetType) {
        payload.soldOutType = targetType;
        payload.soldOutDate = targetType === 'daily' ? getTaiwanDateString() : undefined;
      }

      const res = await apiFetch('/api/menu/toggle-available', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.item) {
          setMenuItems(prev => prev.map(m => m.id === id ? { 
            ...m, 
            available: data.item.available,
            soldOutType: data.item.soldOutType || targetType || (data.item.available ? 'none' : 'permanent'),
            soldOutDate: data.item.soldOutDate !== undefined ? data.item.soldOutDate : (targetType === 'daily' ? getTaiwanDateString() : undefined)
          } : m));
        }
      } else {
        // Rollback on failure
        lastMenuReorderTimeRef.current = 0;
        await fetchData(true, false);
      }
    } catch (err) {
      console.error('[Sabay Menu lock toggle error]', err);
      lastMenuReorderTimeRef.current = 0;
      await fetchData(true, false);
    } finally {
      lastMenuReorderTimeRef.current = 0;
    }
  };

  const handleAdjustIngredientStock = async (ingredientId: string, quantityChanged: number, note: string) => {
    const description = `調整原料庫存 ID:${ingredientId} (${quantityChanged > 0 ? '+' : ''}${quantityChanged})`;
    if (!navigator.onLine) {
      addRequestToQueue('/api/inventory/adjust', 'POST', { ingredientId, quantityChanged, note }, description);
      setIngredients(prev => prev.map(i => i.id === ingredientId ? { ...i, stock: i.stock + quantityChanged } : i));
      return;
    }
    try {
      await apiFetch('/api/inventory/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ingredientId, quantityChanged, note }),
      });
      await fetchData();
    } catch (_err) {
      addRequestToQueue('/api/inventory/adjust', 'POST', { ingredientId, quantityChanged, note }, description);
    }
  };

  const handleAddMenuItem = async (itemData: any) => {
    lastMenuReorderTimeRef.current = Date.now();
    const res = await apiFetch('/api/menu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(itemData),
    });
    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      console.error('[Sabay Menu Add error]', errorData);
      // 🛡️ Propagate so the modal surfaces the failure instead of closing as if saved
      throw new Error(errorData.error || `Menu add failed with status ${res.status}`);
    }
    await fetchData(true, true);
  };

  const handleEditMenuItem = async (id: string, itemData: any) => {
    lastMenuReorderTimeRef.current = Date.now() + 15000;
    const optimisticPatch: Partial<MenuItem> = { ...itemData, id };
    recentMenuMutationsRef.current.set(id, { item: optimisticPatch, expiresAt: Date.now() + 15000 });
    setMenuItems(prev => prev.map(m => m.id === id ? { ...m, ...optimisticPatch } : m));
    try {
      const saved = await saveMenuItem(id, itemData);
      const confirmedItem = (saved && typeof saved === 'object' && saved.item)
        ? saved.item
        : (saved && typeof saved === 'object' && saved.id ? saved : optimisticPatch);
      const mergedPatch: Partial<MenuItem> = { ...optimisticPatch, ...confirmedItem, id };
      recentMenuMutationsRef.current.set(id, { item: mergedPatch, expiresAt: Date.now() + 15000 });
      setMenuItems(prev => prev.map(m => m.id === id ? { ...m, ...mergedPatch } : m));
    } catch (err) {
      recentMenuMutationsRef.current.delete(id);
      lastMenuReorderTimeRef.current = 0;
      console.error('[Sabay Menu Edit error]', err);
      await fetchData(true, true);
      throw err;
    } finally {
      lastMenuReorderTimeRef.current = 0;
    }
    await fetchData(true, true);
  };

  const handleDeleteMenuItem = async (id: string) => {
    recentMenuMutationsRef.current.delete(id);
    lastMenuReorderTimeRef.current = Date.now();
    try {
      const res = await apiFetch(`/api/menu/${id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchData(true, true);
      }
    } catch (err) {
      console.error('[Sabay Menu Delete error]', err);
    }
  };

  const handleAddCategory = async (id: string, name: any, showOnCustomerPage?: boolean) => {
    lastCategoryReorderTimeRef.current = Date.now();
    try {
      const res = await apiFetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: resolveCategoryId(id), name: resolveCategoryMultilingualNames(name, { overwriteExisting: false, fallbackToSource: true }), showOnCustomerPage }),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法新增類別' };
      }
    } catch (err: any) {
      console.error('[Sabay Category Add error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleEditCategory = async (id: string, name: any, showOnCustomerPage?: boolean, previousId?: string) => {
    lastCategoryReorderTimeRef.current = Date.now();
    try {
      const finalId = name !== undefined ? resolveCategoryId(id) : ((id && id.trim()) ? id.trim() : '__empty__');
      const res = await apiFetch(`/api/categories/${encodeURIComponent(finalId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: finalId, previousId, name: resolveCategoryMultilingualNames(name, { overwriteExisting: false, fallbackToSource: true }), showOnCustomerPage }),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法編輯類別' };
      }
    } catch (err: any) {
      console.error('[Sabay Category Edit error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleDeleteCategory = async (id: string, name?: any) => {
    lastCategoryReorderTimeRef.current = Date.now();
    try {
      const finalId = name !== undefined ? resolveCategoryId(id) : ((id && id.trim()) ? id.trim() : '__empty__');
      const res = await apiFetch(`/api/categories/${encodeURIComponent(finalId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法刪除類別' };
      }
    } catch (err: any) {
      console.error('[Sabay Category Delete error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleReorderCategories = async (order: string[]) => {
    const previousCategories = categories;
    lastCategoryReorderTimeRef.current = Date.now() + 15000;
    const mappedCategories = order
      .map((id, index): Category | undefined => {
        const found = categories.find(c => c.id === id);
        return found ? { ...found, orderIndex: index } : undefined;
      })
      .filter((c): c is Category => !!c);
    setCategories(mappedCategories);

    try {
      const res = await apiFetch('/api/categories/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order }),
      });
      lastCategoryReorderTimeRef.current = 0;
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.categories)) {
          setCategories(data.categories);
        }
        await fetchData(true, true);
      } else {
        setCategories(previousCategories);
      }
    } catch (err) {
      lastCategoryReorderTimeRef.current = 0;
      setCategories(previousCategories);
      console.error('[Sabay Categories Reorder error]', err);
    }
  };

  const handleReorderMenuItems = async (order: string[]) => {
    const previousMenuItems = menuItems;
    lastMenuReorderTimeRef.current = Date.now() + 15000;
    const mappedItems = order
      .map((id, index): MenuItem | undefined => {
        const found = menuItems.find(m => m.id === id);
        return found ? { ...found, orderIndex: index } : undefined;
      })
      .filter((m): m is MenuItem => !!m);
    setMenuItems(mappedItems);

    try {
      const res = await apiFetch('/api/menu/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order }),
      });
      lastMenuReorderTimeRef.current = 0;
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.menu)) {
          setMenuItems(data.menu);
        }
        await fetchData(true, true);
      } else {
        setMenuItems(previousMenuItems);
      }
    } catch (err) {
      lastMenuReorderTimeRef.current = 0;
      setMenuItems(previousMenuItems);
      console.error('[Sabay Menu Reorder error]', err);
    }
  };

  const handleToggleServicePause = async (paused: boolean) => {
    try {
      const res = await apiFetch('/api/settings/service-pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ servicePaused: paused }),
      });
      if (res.ok) {
        setServicePaused(paused);
        recalculateScheduleLocally(undefined, undefined, paused);
        await fetchData(true, true);
      }
    } catch (err) {
      console.error('[Sabay Service Pause Toggle Error]', err);
    }
  };

  const handleAddTable = async (id: string, qrCodeUrl?: string, maxCapacity?: number) => {
    try {
      const res = await apiFetch('/api/tables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, qrCodeUrl, maxCapacity }),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法新增桌號' };
      }
    } catch (err: any) {
      console.error('[Add Table error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleEditTable = async (id: string, qrCodeUrl: string, maxCapacity?: number) => {
    try {
      const res = await apiFetch(`/api/tables/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qrCodeUrl, maxCapacity }),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法編輯桌號 QR CODE' };
      }
    } catch (err: any) {
      console.error('[Edit Table error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleDeleteTable = async (id: string) => {
    try {
      const res = await apiFetch(`/api/tables/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法刪除桌號' };
      }
    } catch (err: any) {
      console.error('[Delete Table error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleUpdateTableStatus = async (id: string, updates: Partial<Omit<TableConfig, 'id' | 'qrCodeUrl'>>) => {
    const description = `變更 🥢 ${id} 桌狀態 -> ${updates.status || '設定項目'}`;
    pendingTableMutationsRef.current.set(id, Date.now() + 5000);
    setTables(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));

    if (!navigator.onLine) {
      addRequestToQueue(`/api/tables/${encodeURIComponent(id)}`, 'PUT', updates, description);
      return { success: true };
    }

    try {
      const res = await apiFetch(`/api/tables/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        await fetchData(true, true);
        pendingTableMutationsRef.current.delete(id);
        return { success: true };
      } else {
        addRequestToQueue(`/api/tables/${encodeURIComponent(id)}`, 'PUT', updates, description);
        return { success: true };
      }
    } catch (err: any) {
      console.warn('[Offline Fallback] Update Table Status failed, queued:', err);
      addRequestToQueue(`/api/tables/${encodeURIComponent(id)}`, 'PUT', updates, description);
      return { success: true };
    }
  };

  const handleAddReservation = async (reservation: Omit<Reservation, 'id' | 'createdAt'>) => {
    const maxThreeMonthsDateStr = (() => {
      const now = new Date();
      now.setMonth(now.getMonth() + 3);
      const yr = now.getFullYear();
      const mo = String(now.getMonth() + 1).padStart(2, '0');
      const dy = String(now.getDate()).padStart(2, '0');
      return `${yr}-${mo}-${dy}`;
    })();

    if (reservation.date && reservation.date.trim() > maxThreeMonthsDateStr) {
      return {
        success: false,
        error: `預約日期最多只能提前 3 個月 (最晚至 ${maxThreeMonthsDateStr})！`
      };
    }

    const parseMins = (t: string) => {
      if (!t) return 0;
      const [h, m] = t.split(':').map(Number);
      return (h || 0) * 60 + (m || 0);
    };

    const targetMins = parseMins(reservation.time);
    const targetDateStr = String(reservation.date).trim();

    // 4-Hour advance reservation rule for same-day bookings to prevent table conflicts with walk-in guests
    const twNow = getTaipeiTimeComponents(Date.now() + serverClockOffsetMsRef.current);
    const todayDateStr = twNow.dateStr;
    if (targetDateStr === todayDateStr && !(reservation as any).isStaffOverride) {
      const currentMins = twNow.totalMinutes;
      if (targetMins < currentMins + 240) {
        return {
          success: false,
          error: '預約時間必須為現在時間 4 小時之後，避免與現場顧客發生桌席衝突！',
        };
      }
    }

    const requestedTables = String(reservation.tableNumber).split(',').map(t => t.trim()).filter(Boolean);
    const requestedTableObjs = (tables || []).filter(t => requestedTables.includes(t.id));
    const selectedTablesCapacity = requestedTableObjs.reduce((sum, t) => sum + (t.maxCapacity || 4), 0);
    const newGuestCount = Number(reservation.guestCount) || 1;

    if (selectedTablesCapacity > 0 && selectedTablesCapacity < newGuestCount) {
      return {
        success: false,
        error: `指定桌號加總人數上限 (${selectedTablesCapacity}人) 不足：不可低於用餐人數 (${newGuestCount}人)！`
      };
    }

    const monopolyCheck = validateTableMonopoly(requestedTableObjs, newGuestCount);
    if (!monopolyCheck.valid) {
      return { success: false, error: monopolyCheck.error };
    }

    const conflict = (reservations || []).find(r => {
      if (r.status === 'cancelled' || (r as any).status === 'rejected') return false;
      if (String(r.date).trim() !== targetDateStr) return false;
      const rMins = parseMins(r.time);
      if (Math.abs(rMins - targetMins) >= 180) return false;
      const rTables = String(r.tableNumber || '').split(',').map(t => t.trim()).filter(Boolean);
      return requestedTables.some(t => rTables.includes(t));
    });

    if (conflict) {
      return {
        success: false,
        error: `預約時段衝突：所選桌號【${reservation.tableNumber}】在 ${reservation.date} ${reservation.time} 前後 3 小時內已有預約 (${conflict.time} ${conflict.customerName})，該時段無法重複預約。`
      };
    }

    try {
      const reservationPayload = {
        ...reservation,
        source: reservation.source || 'direct',
        notificationSent: false,
      };
      const res = await apiFetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reservationPayload),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法新增預約' };
      }
    } catch (err: any) {
      console.error('[Add Reservation Error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleUpdateReservation = async (id: string, updates: Partial<Reservation>) => {
    if (updates.date || updates.time || updates.tableNumber || updates.guestCount !== undefined) {
      const current = (reservations || []).find(r => r.id === id);
      const targetDate = (updates.date || current?.date || '').trim();
      const targetTime = (updates.time || current?.time || '').trim();
      const targetTable = String(updates.tableNumber || current?.tableNumber || '').trim();
      const targetStatus = updates.status || current?.status;
      const targetGuestCount = updates.guestCount !== undefined ? Number(updates.guestCount) || 1 : (current?.guestCount || 1);

      if (targetDate && targetTime && targetTable && targetStatus !== 'cancelled' && (targetStatus as string) !== 'rejected') {
        const parseMins = (t: string) => {
          if (!t) return 0;
          const [h, m] = t.split(':').map(Number);
          return (h || 0) * 60 + (m || 0);
        };
        const targetMins = parseMins(targetTime);
        const requestedTables = targetTable.split(',').map(t => t.trim()).filter(Boolean);
        const requestedTableObjs = (tables || []).filter(t => requestedTables.includes(t.id));
        const selectedTablesCapacity = requestedTableObjs.reduce((sum, t) => sum + (t.maxCapacity || 4), 0);

        if (selectedTablesCapacity > 0 && selectedTablesCapacity < targetGuestCount) {
          return {
            success: false,
            error: `指定桌號加總人數上限 (${selectedTablesCapacity}人) 不足：不可低於用餐人數 (${targetGuestCount}人)！`
          };
        }

        const monopolyCheck = validateTableMonopoly(requestedTableObjs, targetGuestCount);
        if (!monopolyCheck.valid) {
          return { success: false, error: monopolyCheck.error };
        }

        const conflict = (reservations || []).find(r => {
          if (r.id === id) return false;
          if (r.status === 'cancelled' || (r as any).status === 'rejected') return false;
          if (String(r.date).trim() !== targetDate) return false;
          const rMins = parseMins(r.time);
          if (Math.abs(rMins - targetMins) >= 180) return false;
          const rTables = String(r.tableNumber || '').split(',').map(t => t.trim()).filter(Boolean);
          return requestedTables.some(t => rTables.includes(t));
        });

        if (conflict) {
          return {
            success: false,
            error: `預約時段衝突：所選桌號【${targetTable}】在 ${targetDate} ${targetTime} 前後 3 小時內已有預約 (${conflict.time} ${conflict.customerName})，該時段無法重複預約。`
          };
        }
      }
    }

    try {
      const res = await apiFetch(`/api/reservations/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法更新預約狀態' };
      }
    } catch (err: any) {
      console.error('[Update Reservation Error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleDeleteReservation = async (id: string) => {
    try {
      const res = await apiFetch(`/api/reservations/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法刪除預約' };
      }
    } catch (err: any) {
      console.error('[Delete Reservation Error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleSavePromoComboConfig = async (newConfig: any) => {
    try {
      const res = await apiFetch('/api/promo-combo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newConfig)
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.config) {
          setPromoCombo(data.config);
          return { success: true };
        }
      }
      return { success: false, error: '無法更新優惠套餐設定' };
    } catch (e: any) {
      console.error('[Save Promo Combo Config Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  const handleUpdateMinSpend = async (newVal: number) => {
    try {
      const res = await apiFetch('/api/settings/min-spend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minSpend: newVal }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.minSpend !== undefined) {
          setMinSpend(data.minSpend);
          return { success: true };
        }
      }
      return { success: false, error: '無法更新低消設定' };
    } catch (e: any) {
      console.error('[Update Min Spend Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  const handleUpdateOperatingHours = async (slots: OperatingHourSlot[], restDays?: string[]) => {
    try {
      const res = await apiFetch('/api/settings/operating-hours', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slots, restDays }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.slots) {
          const nextRestDays = data.restDays ?? restDaysRef.current;
          setOperatingHours(data.slots);
          if (data.restDays) {
            setRestDays(data.restDays);
          }
          syncServerClockOffset(data.serverNowMs);
          hasLoadedScheduleRef.current = true;
          const evalResult = evaluateStoreSchedule(
            { operatingHours: data.slots, restDays: nextRestDays, servicePaused: servicePausedRef.current },
            Date.now() + serverClockOffsetMsRef.current
          );
          setIsOpen(data.isOpen !== undefined ? !!data.isOpen : evalResult.isOpen);
          setIsRestDay(data.isRestDay !== undefined ? !!data.isRestDay : evalResult.isRestDay);
          setIsReservableOnlyNow(
            data.isReservableOnlyNow !== undefined ? !!data.isReservableOnlyNow : evalResult.isReservableOnlyNow
          );
          setNextTransitionAtMs(
            data.nextTransitionAtMs !== undefined ? data.nextTransitionAtMs : evalResult.nextTransitionAtMs
          );
          return { success: true };
        }
      }
      return { success: false, error: '無法更新營業時間設定' };
    } catch (e: any) {
      console.error('[Update Operating Hours Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  const handleUpdateCustomerNotice = async (notice: string) => {
    try {
      const res = await apiFetch('/api/settings/customer-notice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notice }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.notice !== undefined) {
          setCustomerNotice(data.notice);
          return { success: true };
        }
      }
      return { success: false, error: '無法更新顧客注意事項' };
    } catch (e: any) {
      console.error('[Update Customer Notice Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  const handleUpdatePopularItemIds = async (ids: string[]) => {
    try {
      const res = await apiFetch('/api/settings/popular-item-ids', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ popularItemIds: ids }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.popularItemIds) {
          setPopularItemIds(data.popularItemIds);
          return { success: true };
        }
      }
      return { success: false, error: '無法更新今日熱銷品項' };
    } catch (e: any) {
      console.error('[Update Popular Item Ids Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  const handleUpdateSystemVersion = async (version: string) => {
    try {
      const res = await apiFetch('/api/settings/version', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.success) {
          const newVer = data.version || version;
          setSystemVersion(newVer);
          return { success: true, version: newVer };
        }
      }
      const errData = await res.json().catch(() => null);
      return { success: false, error: errData?.error || '無法更新系統版本號' };
    } catch (e: any) {
      console.error('[Update System Version Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  const value = useMemo<RestaurantDataContextType>(() => ({
    menuItems,
    setMenuItems,
    categories,
    setCategories,
    tables,
    setTables,
    ingredients,
    setIngredients,
    reservations,
    setReservations,
    minSpend,
    promoCombo,
    operatingHours,
    isOpen,
    isRestDay,
    isReservableOnlyNow,
    restDays,
    customerNotice,
    servicePaused,
    popularItemIds,
    memberPointsRatio,
    memberVipThreshold,
    memberVipDiscountRate,
    memberEnablePointsDiscount,
    memberPointsRedeemRate,
    memberRewards,
    analytics,
    loading,
    systemVersion,
    syncActive,
    fetchData,
    handleAddMenuItem,
    handleEditMenuItem,
    handleDeleteMenuItem,
    handleToggleMenuItemAvailability,
    handleReorderMenuItems,
    handleAddCategory,
    handleEditCategory,
    handleDeleteCategory,
    handleReorderCategories,
    handleAddTable,
    handleEditTable,
    handleDeleteTable,
    handleUpdateTableStatus,
    handleAddReservation,
    handleUpdateReservation,
    handleDeleteReservation,
    handleRestock,
    handleAddIngredient,
    handleAdjustIngredientStock,
    handleToggleServicePause,
    handleSavePromoComboConfig,
    handleUpdateMinSpend,
    handleUpdateOperatingHours,
    handleUpdateCustomerNotice,
    handleUpdatePopularItemIds,
    handleUpdateSystemVersion,
  }), [
    menuItems, categories, tables, ingredients, reservations, minSpend, promoCombo,
    operatingHours, isOpen, isRestDay, isReservableOnlyNow, restDays, customerNotice, servicePaused, popularItemIds,
    memberPointsRatio, memberVipThreshold, memberVipDiscountRate, memberEnablePointsDiscount, memberPointsRedeemRate, memberRewards, analytics, loading, systemVersion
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
