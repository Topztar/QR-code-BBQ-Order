import React, { createContext, useContext, useState, useEffect, useRef, useMemo, useCallback, ReactNode } from 'react';
import { validateReservationConflicts } from '@sabay/shared';
import { MenuItem, Category, TableConfig, OperatingHourSlot, Reservation, Order } from '../types';
import { apiFetch } from '../lib/api';
import { INITIAL_MENU, INITIAL_CATEGORIES, loadData } from '../data';
import { getMsUntilTaiwanMidnight } from '../utils/dateUtils';
import { enrichMenuItems, enrichCategories } from './restaurant/menuEnrichment';
import { useStoreSchedule } from './restaurant/useStoreSchedule';

export interface CustomerRestaurantContextType {
  menuItems: MenuItem[];
  categories: Category[];
  tables: TableConfig[];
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
  loading: boolean;
  systemVersion: string;
  fetchData: (forceFull?: boolean) => Promise<void>;
  handleAddReservation: (
    reservation: Omit<Reservation, 'id' | 'createdAt'>
  ) => Promise<{ success: boolean; error?: string }>;
  emptyOrders: Order[];
}

const CustomerRestaurantContext = createContext<CustomerRestaurantContextType | undefined>(undefined);
const EMPTY_ORDERS: Order[] = [];

export function CustomerRestaurantProvider({ children }: { children: ReactNode }) {
  const [rawMenuItems, setMenuItems] = useState<MenuItem[]>(INITIAL_MENU);
  const [rawCategories, setCategories] = useState<Category[]>(INITIAL_CATEGORIES);
  const [tables, setTables] = useState<TableConfig[]>([]);
  const [minSpend, setMinSpend] = useState<number>(200);
  const [promoCombo, setPromoCombo] = useState<any>({
    enabled: false,
    requiredQty: 0,
    discountAmount: 0,
    eligibleItemIds: [],
  });
  const [customerNotice, setCustomerNotice] = useState<string>('');
  const [popularItemIds, setPopularItemIds] = useState<string[]>([
    'dish-2005282340194',
    'dish-2208121912457',
    'dish-2209081804158',
    'dish-2505041843176',
    'dish-2505041844456',
  ]);
  const [loading, setLoading] = useState<boolean>(true);
  const [systemVersion, setSystemVersion] = useState<string>('1.0.1');

  const schedule = useStoreSchedule(setMenuItems);
  const isFetchingRef = useRef<boolean>(false);
  const lastFetchTimeRef = useRef<number>(0);

  // Midnight Auto-Refresh for Dual-Mode Sold-Out
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    const setupMidnightRefresh = () => {
      timeoutId = setTimeout(() => {
        setMenuItems((prev) => [...prev]);
        setupMidnightRefresh();
      }, getMsUntilTaiwanMidnight());
    };
    setupMidnightRefresh();
    return () => clearTimeout(timeoutId);
  }, []);

  const fetchData = useCallback(async (forceFull: boolean = true) => {
    const now = Date.now();
    if (isFetchingRef.current && now - lastFetchTimeRef.current < 250) return;
    isFetchingRef.current = true;
    lastFetchTimeRef.current = now;

    const loadingTimeoutId = setTimeout(() => setLoading(false), 8000);

    const safeFetch = async (url: string) => {
      try {
        return await apiFetch(url, { forceAuth: false });
      } catch (err) {
        console.warn(`[Sabay Customer Sync] Failed network fetch for ${url}:`, err);
        return null;
      }
    };

    const safeJson = async (res: Response | null) => {
      try {
        if (!res || !res.ok) return null;
        const ct = res.headers?.get ? res.headers.get('content-type') : null;
        if (ct && !ct.includes('application/json')) return null;
        return await res.json();
      } catch {
        return null;
      }
    };

    try {
      if (forceFull) {
        const bootstrapPromise = safeFetch('/api/bootstrap').then(safeJson);
        const storeStatusPromise = safeFetch('/api/store-status').then(safeJson);

        // ⚡ Non-blocking render: mount menu immediately on CDN bootstrap hit
        const bootstrapData = await bootstrapPromise;
        if (bootstrapData) {
          if (Array.isArray(bootstrapData.tables)) setTables(bootstrapData.tables);
          if (Array.isArray(bootstrapData.menu)) setMenuItems(bootstrapData.menu);
          if (Array.isArray(bootstrapData.categories)) setCategories(bootstrapData.categories);
          if (bootstrapData.servicePaused) {
            schedule.setServicePaused(!!bootstrapData.servicePaused.servicePaused);
          }
          if (bootstrapData.version) setSystemVersion(bootstrapData.version);
          else if (bootstrapData.liveSystemVersion) setSystemVersion(bootstrapData.liveSystemVersion);
          if (Array.isArray(bootstrapData.popularItemIds)) setPopularItemIds(bootstrapData.popularItemIds);
          if (bootstrapData.promoCombo) setPromoCombo(bootstrapData.promoCombo);
          if (bootstrapData.minSpend?.minSpend !== undefined) setMinSpend(bootstrapData.minSpend.minSpend);
          if (bootstrapData.customerNotice?.notice !== undefined) setCustomerNotice(bootstrapData.customerNotice.notice);
          schedule.syncServerClockOffset(bootstrapData.serverNowMs ?? bootstrapData.operatingHours?.serverNowMs);
          if (bootstrapData.operatingHours) {
            const nextSlots = bootstrapData.operatingHours.slots || [];
            const nextRestDays = bootstrapData.operatingHours.restDays || [];
            const nextPaused = !!bootstrapData.servicePaused?.servicePaused;
            const fallbackTransition =
              bootstrapData.nextTransitionAtMs ?? bootstrapData.operatingHours.nextTransitionAtMs ?? null;
            schedule.applySchedulePayload(null, nextSlots, nextRestDays, nextPaused, fallbackTransition);
          }
          setLoading(false);
        } else {
          // Offline fallback only when /api/bootstrap fails
          await loadData();
          if (INITIAL_MENU.length > 0) setMenuItems([...INITIAL_MENU]);
          if (INITIAL_CATEGORIES.length > 0) setCategories([...INITIAL_CATEGORIES]);
        }

        const storeStatusData = await storeStatusPromise;
        if (storeStatusData) {
          schedule.syncServerClockOffset(storeStatusData.serverNowMs ?? storeStatusData.timestamp);
          schedule.lastStoreStatusRefreshRef.current = Date.now();
          if (storeStatusData.servicePaused !== undefined) {
            schedule.setServicePaused(!!storeStatusData.servicePaused);
          }
          if (Array.isArray(storeStatusData.soldOutItemIds)) {
            const soldOutSet = new Set(storeStatusData.soldOutItemIds);
            setMenuItems((prev) => prev.map((m) => ({ ...m, available: !soldOutSet.has(m.id) })));
          }
          const nextSlots = Array.isArray(storeStatusData.operatingHours)
            ? storeStatusData.operatingHours
            : bootstrapData?.operatingHours?.slots;
          const nextRestDays = Array.isArray(storeStatusData.restDays)
            ? storeStatusData.restDays
            : bootstrapData?.operatingHours?.restDays;
          const nextPaused =
            storeStatusData.servicePaused !== undefined
              ? !!storeStatusData.servicePaused
              : !!bootstrapData?.servicePaused?.servicePaused;
          const fallbackTransition =
            bootstrapData?.nextTransitionAtMs ?? bootstrapData?.operatingHours?.nextTransitionAtMs ?? null;
          schedule.applySchedulePayload(storeStatusData, nextSlots, nextRestDays, nextPaused, fallbackTransition);
        }
      } else {
        await schedule.refreshStoreStatus(false, 30_000);
      }
    } catch (err) {
      console.warn('[Sabay Customer Sync] Unexpected fetch error:', err);
    } finally {
      clearTimeout(loadingTimeoutId);
      setLoading(false);
      isFetchingRef.current = false;
    }
  }, []);

  useEffect(() => {
    void fetchData(true);

    const handleOnline = () => {
      void fetchData(false);
    };
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (schedule.hasLoadedScheduleRef.current) {
          schedule.recalculateScheduleLocally();
        }
        void schedule.refreshStoreStatus(false, 30_000);
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchData]);

  const tablesRef = useRef<TableConfig[]>(tables);
  tablesRef.current = tables;

  const handleAddReservation = useCallback(
    async (reservation: Omit<Reservation, 'id' | 'createdAt'>) => {
      const validation = validateReservationConflicts(
        {
          date: String(reservation.date || '').trim(),
          time: String(reservation.time || '').trim(),
          guestCount: Number(reservation.guestCount) || 1,
          tableNumber: String(reservation.tableNumber || '').trim(),
          isStaffOverride: false,
        },
        [],
        tablesRef.current,
        {
          nowMs: Date.now() + schedule.serverClockOffsetMsRef.current,
          enforceDateAndAdvanceRules: true,
          maxMonthsAhead: 3,
          advanceMinutes: 240,
        }
      );

      if (!validation.isValid) {
        return { success: false, error: validation.error || '預約驗證失敗' };
      }

      try {
        const res = await apiFetch('/api/reservations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...reservation,
            source: reservation.source || 'direct',
            notificationSent: false,
          }),
        });
        if (res.ok) {
          return { success: true };
        }
        const data = await res.json().catch(() => ({}));
        return { success: false, error: data.error || '無法新增預約' };
      } catch (err: any) {
        console.error('[Customer Add Reservation Error]', err);
        return { success: false, error: err.message || '連線錯誤' };
      }
    },
    []
  );

  const menuItems = useMemo(() => enrichMenuItems(rawMenuItems), [rawMenuItems]);
  const categories = useMemo(() => enrichCategories(rawCategories), [rawCategories]);

  const value = useMemo<CustomerRestaurantContextType>(
    () => ({
      menuItems,
      categories,
      tables,
      minSpend,
      promoCombo,
      operatingHours: schedule.operatingHours,
      isOpen: schedule.isOpen,
      isRestDay: schedule.isRestDay,
      isReservableOnlyNow: schedule.isReservableOnlyNow,
      restDays: schedule.restDays,
      customerNotice,
      servicePaused: schedule.servicePaused,
      popularItemIds,
      loading,
      systemVersion,
      fetchData,
      handleAddReservation,
      emptyOrders: EMPTY_ORDERS,
    }),
    [
      menuItems,
      categories,
      tables,
      minSpend,
      promoCombo,
      schedule.operatingHours,
      schedule.isOpen,
      schedule.isRestDay,
      schedule.isReservableOnlyNow,
      schedule.restDays,
      customerNotice,
      schedule.servicePaused,
      popularItemIds,
      loading,
      systemVersion,
      fetchData,
      handleAddReservation,
    ]
  );

  return (
    <CustomerRestaurantContext.Provider value={value}>
      {children}
    </CustomerRestaurantContext.Provider>
  );
}

export function useCustomerRestaurantData(): CustomerRestaurantContextType {
  const ctx = useContext(CustomerRestaurantContext);
  if (!ctx) {
    throw new Error('useCustomerRestaurantData must be used within CustomerRestaurantProvider');
  }
  return ctx;
}
