import { apiFetch } from "../lib/api";
import React, { useState, useEffect, useRef, useMemo, useCallback, useDeferredValue } from 'react';
import {
  Order,
  OrderStatus,
  Language,
  TableConfig,
  MenuItem,
  Category,
  Ingredient,
  Reservation,
} from '../types';
import { getLocalizedText } from '../utils/i18n';
import { isActiveKdsOrder } from '@sabay/shared';
import { TRANSLATIONS } from '../data';
import { safeStorage } from '../lib/safeStorage';
import { useKdsAudio } from '../hooks/useKdsAudio';
import { useKDSContinuousAlarm } from '../hooks/useKDSContinuousAlarm';
import { useKdsDictation } from '../hooks/useKdsDictation';
import { useOrderData } from '../context/OrderDataContext';
import { stopFirebaseSync, startFirebaseSync } from '../lib/firebase';
import { useIdleTimeout } from '../hooks/useIdleTimeout';
import {
  getKdsUrgencyText,
  getKdsElapsedTime,
  getKdsTableOccupancyElapsedTime,
  isKdsOrderLateForPrepTime,
} from '../utils/kdsTimeUtils';
import { KdsHourlyChart } from './KdsHourlyChart';
import { KdsHeader } from './kds/KdsHeader';
import { KdsMergedView } from './kds/KdsMergedView';
import { KdsTicketCard } from './kds/KdsTicketCard';
import { KdsStationSummary } from './kds/KdsStationSummary';
import { KdsQuickViewModal, KdsPrintConfirmModal, KdsStatusOverlays } from './kds/KdsModals';

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[#121212] border border-[#E5B453]/40 p-2.5 rounded-lg shadow-xl text-xs font-mono">
        <p className="text-white font-bold">{label}</p>
        <p className="text-[#E5B453] mt-1">訂單量: {payload[0].value} 筆</p>
      </div>
    );
  }
  return null;
};

interface KitchenDisplaySystemProps {
  currentLang: Language;
  orders: Order[];
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  printLogs: any[];
  onClearPrintLogs: () => Promise<void>;
  printerIp: string;
  onUpdatePrinterIp: (ip: string) => Promise<{ success: boolean; error?: string }>;
  onPrintTestPage: (target?: 'kitchen' | 'bill' | 'all') => Promise<{ success: boolean; error?: string }>;
  onUpdateTableNumber?: (
    orderId: string,
    tableNumber: string
  ) => Promise<{ success: boolean; error?: string }>;
  onUpdateQuickNotes?: (
    orderId: string,
    quickNotes: string
  ) => Promise<{ success: boolean; error?: string }>;
  onToggleOrderFlag?: (
    orderId: string,
    isFlagged: boolean,
    flagReason: string
  ) => Promise<{ success: boolean; error?: string }>;
  tables?: TableConfig[];
  menuItems?: MenuItem[];
  categories?: Category[];
  onToggleMenuItemAvailability?: (id: string) => Promise<void>;
  ingredients?: Ingredient[];
  onAdjustIngredientStock?: (
    ingredientId: string,
    quantityChanged: number,
    note: string
  ) => Promise<void>;
  operatingHours?: any[];
  servicePaused?: boolean;
  onToggleServicePause?: (paused: boolean) => Promise<void>;
  onToggleOrderItemComplete?: (
    orderId: string,
    itemId: string,
    isCompleted: boolean,
    isPrepared?: boolean
  ) => Promise<void>;
  reservations?: Reservation[];
}

export const KitchenDisplaySystem: React.FC<KitchenDisplaySystemProps> = ({
  currentLang,
  orders = [],
  onUpdateOrderStatus,
  printLogs = [],
  onClearPrintLogs,
  printerIp,
  onUpdatePrinterIp,
  onPrintTestPage,
  onUpdateTableNumber,
  onUpdateQuickNotes,
  onToggleOrderFlag,
  tables = [],
  menuItems = [],
  categories = [],
  onToggleMenuItemAvailability,
  ingredients = [],
  onAdjustIngredientStock,
  operatingHours = [],
  servicePaused = false,
  onToggleServicePause,
  onToggleOrderItemComplete,
  reservations = [],
}) => {
  const deferredOrders = useDeferredValue(orders);

  const t = useCallback(
    (key: string): string => {
      return TRANSLATIONS[key]?.[currentLang] || TRANSLATIONS[key]?.zh || key;
    },
    [currentLang]
  );

  const [filterStatus, setFilterStatus] = useState<'all' | 'active'>('active');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isMergedView, setIsMergedView] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Hook: useKdsAudio
  const {
    ttsEnabled,
    audioNeedsUnlock,
    handleUnlockAudio,
    handleToggleTts,
    announceOrderNotification,
    playOvertimeBeepSound,
    notifyStatusChange,
    isAudioLeader,
    claimAudioLeader,
  } = useKdsAudio(currentLang);

  // 🔔 KDS Continuous Alarm Loop
  useKDSContinuousAlarm({
    orders: deferredOrders,
    intervalMs: 8000,
    enabled: ttsEnabled,
    lang: currentLang,
  });

  // 🍳 Mutex Lock & Role Session Management (SSOT from OrderDataContext)
  const {
    kdsRole,
    isKitchenPreempted,
    handleClaimKitchenRole,
    handleReleaseKitchenRole,
    dismissPreemptedAlert,
  } = useOrderData();

  // 💤 KDS Idle Timeout (30 minutes)
  const isSystemIdle = useIdleTimeout(
    30 * 60 * 1000,
    () => {
      console.log('[KDS FinOps] System idle for 30 mins. Pausing Firebase Sync.');
      stopFirebaseSync();
    },
    () => {
      console.log('[KDS FinOps] System woke up. Resuming Firebase Sync.');
      startFirebaseSync();
    }
  );

  // Modal states for Mutex Lease
  const [showOccupiedModal, setShowOccupiedModal] = useState<boolean>(false);
  const [occupiedDeviceId, setOccupiedDeviceId] = useState<string>('');

  const executeRoleSwitch = useCallback(async (newRole: 'kitchen' | 'staff', force: boolean = false) => {
    if (newRole === 'kitchen') {
      const res = await handleClaimKitchenRole(force);
      if (res.conflict) {
        setOccupiedDeviceId(res.activeKitchenDeviceId || '其他平板設備');
        setShowOccupiedModal(true);
        return;
      }
      setShowOccupiedModal(false);
    } else {
      await handleReleaseKitchenRole();
    }
  }, [handleClaimKitchenRole, handleReleaseKitchenRole]);

  const handleRoleSwitch = useCallback((newRole: 'kitchen' | 'staff') => {
    executeRoleSwitch(newRole, false);
  }, [executeRoleSwitch]);

  // Initial claim on mount if role is kitchen (cooldown-protected in useKdsMutexSession)
  useEffect(() => {
    if (kdsRole === 'kitchen') {
      executeRoleSwitch('kitchen', false);
    }
  }, []);

  const [activeChartTab, setActiveChartTab] = useState<'current' | 'predictive'>('current');
  const [collapsedOrders, setCollapsedOrders] = useState<Set<string>>(new Set());
  const toggleOrderCollapse = useCallback((orderId: string) => {
    setCollapsedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  }, []);

  const [processingOrderIds, setProcessingOrderIds] = useState<Set<string>>(new Set());
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editingTableValue, setEditingTableValue] = useState<string>('');
  const [quickViewOrder, setQuickViewOrder] = useState<Order | null>(null);
  const [printConfirmData, setPrintConfirmData] = useState<any>(null);

  // Flag states
  const [flaggingOrderId, setFlaggingOrderId] = useState<string | null>(null);
  const [flagReasonInput, setFlagReasonInput] = useState<string>('');
  const [flagError, setFlagError] = useState<string | null>(null);

  // Dictation hook
  const {
    dictatingOrderId,
    isDictating,
    dictatedText,
    setDictatedText,
    noteError,
    startDictation,
    cancelDictation,
    stopRecordingAndParse,
    saveDictatedNote,
    clearQuickNote,
  } = useKdsDictation({ onUpdateQuickNotes });

  const isMountedRef = useRef<boolean>(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Auto-scroll toggle
  const [autoScrollEnabled, setAutoScrollEnabled] = useState<boolean>(() => {
    try {
      const saved = safeStorage.getItem('kds-autoscroll-enabled');
      return saved !== 'false';
    } catch {
      return true;
    }
  });

  // Hide completed orders > 30 mins
  const [hideOlderCompleted, setHideOlderCompleted] = useState<boolean>(() => {
    try {
      const saved = safeStorage.getItem('kds-hide-completed-30m');
      return saved === 'true';
    } catch {
      return false;
    }
  });

  const kdsHeaderRef = useRef<HTMLDivElement>(null);
  const scrollToHeaderTop = useCallback(() => {
    if (typeof kdsHeaderRef.current?.scrollIntoView === 'function') {
      kdsHeaderRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  // Auto-scroll to header top when a new active order arrives while enabled
  const mountedAtRef = useRef<number>(Date.now());
  const hasInitializedAutoScrollRef = useRef<boolean>(false);
  const prevActiveOrderIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const activeOrders = deferredOrders.filter((o) => isActiveKdsOrder(o));
    const currentIds = new Set(activeOrders.map((o) => o.id));

    if (!hasInitializedAutoScrollRef.current) {
      hasInitializedAutoScrollRef.current = true;
      prevActiveOrderIdsRef.current = currentIds;
      return;
    }

    if (autoScrollEnabled) {
      const hadBaselineOrders = prevActiveOrderIdsRef.current.size > 0;
      const hasNewOrder = activeOrders.some((o) => {
        if (prevActiveOrderIdsRef.current.has(o.id)) return false;
        if (hadBaselineOrders) return true;
        const createdMs = Date.parse(o.createdAt || '');
        return Number.isFinite(createdMs) && createdMs >= mountedAtRef.current - 10_000;
      });
      if (hasNewOrder) {
        scrollToHeaderTop();
      }
    }

    prevActiveOrderIdsRef.current = currentIds;
  }, [deferredOrders, autoScrollEnabled, scrollToHeaderTop]);

  // Track Severely Overtime Orders (> 30 mins)
  const [overtimeCount, setOvertimeCount] = useState(0);
  const lastOvertimeBeepRef = useRef<number>(0);

  useEffect(() => {
    const evaluateOvertimeOrders = () => {
      const now = Date.now();
      const lateCount = orders.filter((o) => {
        if (!['pending', 'pending_kitchen_verification', 'preparing'].includes(o.status)) return false;
        const waitMins = (now - new Date(o.createdAt).getTime()) / 60000;
        return waitMins >= 30;
      }).length;

      setOvertimeCount(lateCount);

      if (lateCount > 0 && ttsEnabled && isAudioLeader) {
        if (now - lastOvertimeBeepRef.current >= 60000) {
          lastOvertimeBeepRef.current = now;
          void playOvertimeBeepSound();
        }
      }
    };

    evaluateOvertimeOrders();
    const timer = setInterval(evaluateOvertimeOrders, 60000);
    return () => clearInterval(timer);
  }, [orders, ttsEnabled, isAudioLeader, playOvertimeBeepSound]);

  // Printer Ping Status
  const [pingState, setPingState] = useState<{
    reachable: boolean;
    loading: boolean;
    error?: string | null;
    lastChecked?: string;
    skipped?: boolean;
  }>({
    reachable: true,
    loading: false,
  });

  const checkPrinterReachability = useCallback(async (ip: string) => {
    if (!ip) return false;
    try {
      const res = await apiFetch(`/api/printer/ping?ip=${encodeURIComponent(ip)}`);
      if (!res.ok) return false;
      const data = await res.json();
      return !!data.reachable;
    } catch {
      return false;
    }
  }, []);

  const triggerPrinterPing = useCallback(
    async (ip: string) => {
      if (!isMountedRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const trimmedIp = (ip || '').trim();
      if (!trimmedIp) return;

      const isNonLocalHost =
        typeof window !== 'undefined' &&
        !['localhost', '127.0.0.1'].includes(window.location.hostname);
      const isPrivateLanIp = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(trimmedIp);

      if (isNonLocalHost && isPrivateLanIp) {
        setPingState({
          reachable: false,
          loading: false,
          skipped: true,
          error: null,
          lastChecked: new Date().toLocaleTimeString(),
        });
        return;
      }

      setPingState((prev) => ({ ...prev, loading: true, error: null, skipped: false }));
      try {
        const isReachable = await checkPrinterReachability(trimmedIp);

        if (!isMountedRef.current) return;
        setPingState({
          reachable: isReachable,
          loading: false,
          error: isReachable ? null : '印表機離線或無法連線',
          lastChecked: new Date().toLocaleTimeString(),
        });
      } catch (err: any) {
        if (!isMountedRef.current) return;
        setPingState({
          reachable: false,
          loading: false,
          error: err?.message || '印表機離線',
          lastChecked: new Date().toLocaleTimeString(),
        });
      }
    },
    [checkPrinterReachability]
  );

  useEffect(() => {
    triggerPrinterPing(printerIp);
    const interval = setInterval(() => triggerPrinterPing(printerIp), 30000);
    return () => clearInterval(interval);
  }, [printerIp, triggerPrinterPing]);

  const handleRetryPing = () => triggerPrinterPing(printerIp);
  const handleSkipPing = () => setPingState((prev) => ({ ...prev, skipped: true }));

  // Status changes (synchronous ref guard prevents duplicate calls in the same event tick)
  const processingOrderIdsRef = useRef<Set<string>>(new Set());
  const handleStatusChange = useCallback(async (orderId: string, newStatus: OrderStatus) => {
    if (processingOrderIdsRef.current.has(orderId)) return;

    processingOrderIdsRef.current.add(orderId);
    setProcessingOrderIds((prev) => new Set(prev).add(orderId));
    try {
      await onUpdateOrderStatus(orderId, newStatus);
      notifyStatusChange();
    } catch (e) {
      console.error('[KDS Update Status Error]', e);
    } finally {
      processingOrderIdsRef.current.delete(orderId);
      setProcessingOrderIds((prev) => {
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
    }
  }, [onUpdateOrderStatus, notifyStatusChange]);

  const handleItemStatusToggle = useCallback(async (
    orderId: string,
    itemId: string,
    isCompleted: boolean,
    isPrepared?: boolean
  ) => {
    if (onToggleOrderItemComplete) {
      await onToggleOrderItemComplete(orderId, itemId, isCompleted, isPrepared);
    }
  }, [onToggleOrderItemComplete]);

  // Flag helpers
  const toggleFlagState = useCallback(async (orderId: string, currentFlagged: boolean, _reason?: string) => {
    if (!currentFlagged) {
      setFlaggingOrderId(orderId);
      setFlagReasonInput('');
      setFlagError(null);
    } else if (onToggleOrderFlag) {
      await onToggleOrderFlag(orderId, false, '');
    }
  }, [onToggleOrderFlag]);

  const submitFlagReason = useCallback(async (orderId: string) => {
    if (!flagReasonInput.trim()) {
      setFlagError('請輸入關注原因');
      return;
    }
    if (onToggleOrderFlag) {
      await onToggleOrderFlag(orderId, true, flagReasonInput.trim());
    }
    setFlaggingOrderId(null);
    setFlagReasonInput('');
    setFlagError(null);
  }, [flagReasonInput, onToggleOrderFlag]);

  const getTableOccupancyElapsedTime = useCallback(
    (tableNumber: string) => getKdsTableOccupancyElapsedTime(tableNumber, deferredOrders),
    [deferredOrders]
  );

  // Filtered orders
  const filteredOrders = useMemo(() => {
    return deferredOrders
      .filter((o) => {
        if (filterStatus === 'active') {
          return isActiveKdsOrder(o);
        }
        if (hideOlderCompleted && (o.status === 'completed' || o.status === 'cancelled')) {
          const diffMins = (Date.now() - new Date(o.createdAt).getTime()) / 60000;
          if (diffMins > 30) return false;
        }
        return true;
      })
      .filter((o) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          o.tableNumber.toLowerCase().includes(q) ||
          o.id.toLowerCase().includes(q) ||
          o.items.some((it) => getLocalizedText(it.name, 'zh').toLowerCase().includes(q))
        );
      });
  }, [deferredOrders, filterStatus, hideOlderCompleted, searchQuery]);

  // Merged dish items
  const mergedDishes = useMemo(() => {
    const dishMap = new Map<string, any>();

    filteredOrders.forEach((order) => {
      order.items.forEach((item) => {
        const dishId = item.menuItemId;
        if (!dishMap.has(dishId)) {
          dishMap.set(dishId, {
            id: dishId,
            name: item.name,
            totalQty: 0,
            orderItems: [],
          });
        }
        const record = dishMap.get(dishId);
        record.totalQty += item.qty;
        record.orderItems.push({
          orderId: order.id,
          tableNumber: order.tableNumber,
          createdAt: order.createdAt,
          qty: item.qty,
          customization: item.customization || { spiciness: 0, notes: '', selectedAddOns: [] },
          originalOrder: order,
        });
      });
    });

    return Array.from(dishMap.values());
  }, [filteredOrders]);

  // Hourly chart data (wired to KdsHourlyChart label + count contract)
  const hourlyData = useMemo(() => {
    const hourlyMap: Record<number, number> = {};
    for (let i = 11; i <= 22; i++) {
      hourlyMap[i] = 0;
    }
    deferredOrders.forEach((o) => {
      if (o.status === 'cancelled' || o.isDeleted) return;
      const d = new Date(o.createdAt);
      if (isNaN(d.getTime())) return;
      const h = d.getHours();
      if (hourlyMap[h] !== undefined) {
        hourlyMap[h] += 1;
      }
    });
    return Object.entries(hourlyMap).map(([hour, count]) => ({
      label: `${hour}:00`,
      count,
      hour: `${hour}:00`,
      orders: count,
    }));
  }, [deferredOrders]);

  const maxCount = useMemo(() => {
    return Math.max(...hourlyData.map((d) => d.count), 5);
  }, [hourlyData]);

  const predictionData = useMemo(() => {
    const basePattern = [
      { hourNum: 17, label: '17:00', expectedVolume: 8, historicalAvg: 7, upperBound: 11, confidence: '高' },
      { hourNum: 18, label: '18:00', expectedVolume: 18, historicalAvg: 16, upperBound: 22, confidence: '極高' },
      { hourNum: 19, label: '19:00', expectedVolume: 24, historicalAvg: 21, upperBound: 28, confidence: '極高 (巔峰)' },
      { hourNum: 20, label: '20:00', expectedVolume: 15, historicalAvg: 14, upperBound: 19, confidence: '高' },
      { hourNum: 21, label: '21:00', expectedVolume: 7, historicalAvg: 6, upperBound: 10, confidence: '中' },
    ];
    return basePattern.map((slot) => {
      const matchedHour = hourlyData.find((h) => h.label === slot.label);
      return {
        ...slot,
        actualToday: matchedHour ? matchedHour.count : 0,
      };
    });
  }, [hourlyData]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 p-4 lg:p-6 select-none" id="kds-root-workspace">
      <KdsQuickViewModal
        quickViewOrder={quickViewOrder}
        setQuickViewOrder={setQuickViewOrder}
        currentLang={currentLang}
        t={t}
        getElapsedTime={getKdsElapsedTime}
        operatingHours={operatingHours}
        getTableOccupancyElapsedTime={getTableOccupancyElapsedTime}
        orders={deferredOrders}
        printerIp={printerIp}
        setPrintConfirmData={setPrintConfirmData}
        handleItemStatusToggle={handleItemStatusToggle}
      />

      <KdsPrintConfirmModal
        printConfirmData={printConfirmData}
        setPrintConfirmData={setPrintConfirmData}
      />

      <div className="xl:col-span-3 space-y-5" ref={kdsHeaderRef}>
        {overtimeCount > 0 && (
          <div className="bg-red-950/80 border-2 border-red-500 rounded-xl p-3 flex items-center justify-between shadow-[0_0_20px_rgba(239,68,68,0.4)] animate-red-breathing-glow">
            <div className="flex items-center gap-3">
              <span className="text-3xl animate-bounce">🚨</span>
              <div>
                <h3 className="text-red-400 font-black text-lg uppercase tracking-widest text-shadow-sm">
                  警告：發生嚴重超時出餐 (Overtime Alert)
                </h3>
                <p className="text-red-200 text-sm font-bold font-sans">
                  目前有 <span className="text-white text-base bg-red-600 px-2 py-0.5 rounded-full mx-1">{overtimeCount}</span> 筆訂單等待超過 30 分鐘，請全體廚房人員優先集中處理！
                </p>
              </div>
            </div>
          </div>
        )}

        <KdsHeader
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          kdsRole={kdsRole}
          handleRoleSwitch={handleRoleSwitch}
          filterStatus={filterStatus}
          setFilterStatus={setFilterStatus}
          isMergedView={isMergedView}
          setIsMergedView={setIsMergedView}
          autoScrollEnabled={autoScrollEnabled}
          setAutoScrollEnabled={setAutoScrollEnabled}
          scrollToHeaderTop={scrollToHeaderTop}
          hideOlderCompleted={hideOlderCompleted}
          setHideOlderCompleted={setHideOlderCompleted}
          audioNeedsUnlock={audioNeedsUnlock}
          handleUnlockAudio={handleUnlockAudio}
          ttsEnabled={ttsEnabled}
          handleToggleTts={handleToggleTts}
          announceOrderNotification={announceOrderNotification}
          selectedCategory={selectedCategory}
          setSelectedCategory={setSelectedCategory}
          categories={categories}
          currentLang={currentLang}
          isAudioLeader={isAudioLeader}
          claimAudioLeader={claimAudioLeader}
        />

        <div aria-label="訂單/餐點列表" className="min-h-[300px]">
          {filteredOrders.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 bg-black/20 border border-white/5 rounded-xl text-white/40">
              <span className="text-4xl mb-3">🍳</span>
              <p className="text-lg font-bold">目前沒有新訂單/餐點</p>
              <p className="text-sm mt-1">請等待顧客下單...</p>
            </div>
          ) : isMergedView ? (
            <KdsMergedView
              mergedDishes={mergedDishes}
              currentLang={currentLang}
              t={t}
              getElapsedTime={getKdsElapsedTime}
              operatingHours={operatingHours}
              setQuickViewOrder={setQuickViewOrder}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5" id="kds-tickets-grid">
              {filteredOrders.map((order) => (
                <KdsTicketCard
                  key={order.id}
                  order={order}
                  menuItems={menuItems}
                  tables={tables}
                  reservations={reservations}
                  currentLang={currentLang}
                  t={t}
                  selectedCategory={selectedCategory}
                  printerIp={printerIp}
                  operatingHours={operatingHours}
                  getUrgencyText={getKdsUrgencyText}
                  getElapsedTime={getKdsElapsedTime}
                  getTableOccupancyElapsedTime={getTableOccupancyElapsedTime}
                  isOrderLateForPrepTime={isKdsOrderLateForPrepTime}
                  collapsedOrders={collapsedOrders}
                  toggleOrderCollapse={toggleOrderCollapse}
                  editingOrderId={editingOrderId}
                  setEditingOrderId={setEditingOrderId}
                  editingTableValue={editingTableValue}
                  setEditingTableValue={setEditingTableValue}
                  onUpdateTableNumber={onUpdateTableNumber}
                  setQuickViewOrder={setQuickViewOrder}
                  setPrintConfirmData={setPrintConfirmData}
                  toggleFlagState={toggleFlagState}
                  flaggingOrderId={flaggingOrderId}
                  setFlaggingOrderId={setFlaggingOrderId}
                  flagReasonInput={flagReasonInput}
                  setFlagReasonInput={setFlagReasonInput}
                  flagError={flagError}
                  setFlagError={setFlagError}
                  submitFlagReason={submitFlagReason}
                  handleItemStatusToggle={handleItemStatusToggle}
                  startDictation={startDictation}
                  dictatingOrderId={dictatingOrderId}
                  isDictating={isDictating}
                  dictatedText={dictatedText}
                  setDictatedText={setDictatedText}
                  noteError={noteError}
                  cancelDictation={cancelDictation}
                  stopRecordingAndParse={stopRecordingAndParse}
                  saveDictatedNote={saveDictatedNote}
                  clearQuickNote={clearQuickNote}
                  handleStatusChange={handleStatusChange}
                  processingOrderIds={processingOrderIds}
                />
              ))}
            </div>
          )}
        </div>

        <KdsHourlyChart
          activeChartTab={activeChartTab}
          setActiveChartTab={setActiveChartTab}
          orders={deferredOrders}
          hourlyData={hourlyData}
          maxCount={maxCount}
          predictionData={predictionData}
          CustomTooltip={CustomTooltip}
        />
      </div>

      <KdsStationSummary
        servicePaused={servicePaused}
        onToggleServicePause={onToggleServicePause}
        categories={categories}
        menuItems={menuItems}
        ingredients={ingredients}
        currentLang={currentLang}
        onToggleMenuItemAvailability={onToggleMenuItemAvailability}
        onAdjustIngredientStock={onAdjustIngredientStock}
        printerIp={printerIp}
        onUpdatePrinterIp={onUpdatePrinterIp}
        pingState={pingState}
        triggerPrinterPing={triggerPrinterPing}
        handleRetryPing={handleRetryPing}
        handleSkipPing={handleSkipPing}
        printLogs={printLogs}
        onClearPrintLogs={onClearPrintLogs}
        onPrintTestPage={onPrintTestPage}
        setPrintConfirmData={setPrintConfirmData}
      />

      <KdsStatusOverlays
        showOccupiedModal={showOccupiedModal}
        occupiedDeviceId={occupiedDeviceId}
        setShowOccupiedModal={setShowOccupiedModal}
        executeRoleSwitch={executeRoleSwitch}
        isSystemIdle={isSystemIdle}
        isKitchenPreempted={isKitchenPreempted}
        dismissPreemptedAlert={dismissPreemptedAlert}
      />
    </div>
  );
};
