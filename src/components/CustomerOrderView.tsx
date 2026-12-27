import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import {
  MenuItem,
  OrderItem,
  Order,
  Language,
  Category,
  TableConfig,
  CustomAddOn,
  SoldOutType,
  Reservation,
} from '../types';
import { TRANSLATIONS } from '../data';
import { ShoppingCart, ChevronRight, ArrowUp } from 'lucide-react';
import { resilientLazy } from '../lib/resilientLazy';
import { ModalErrorBoundary } from './common/ModalErrorBoundary';
import { sanitizePhoneDigits } from '../utils/phoneValidator';
import { useCustomerCart } from '../hooks/useCustomerCart';
import { useCustomerRouteContext } from '../hooks/useCustomerRouteContext';
import { useCustomerReservationForm } from '../hooks/useCustomerReservationForm';
import { safeStorage } from '../lib/safeStorage';
import { evaluateStoreSchedule, isTakeoutTable } from '@sabay/shared';
import type { TakeoutCheckoutOverride } from './customer/CustomerModals';
import { CustomerHeader } from './customer/CustomerHeader';
import { CustomerCategoryTabs } from './customer/CustomerCategoryTabs';
import { CustomerMenuGrid } from './customer/CustomerMenuGrid';
import { CustomerHoverCartDialog } from './customer/CustomerHoverCartDialog';

const CustomerCustomizerModal = resilientLazy(() => import('./customer/CustomerCustomizerModal').then(m => ({ default: m.CustomerCustomizerModal })));
const CustomerCartDrawer = resilientLazy(() => import('./customer/CustomerCartDrawer').then(m => ({ default: m.CustomerCartDrawer })));
const CustomerOrderTracker = resilientLazy(() => import('./customer/CustomerOrderTracker').then(m => ({ default: m.CustomerOrderTracker })));
const CustomerReservationModal = resilientLazy(() => import('./customer/CustomerReservationModal').then(m => ({ default: m.CustomerReservationModal })));
const CustomerStaffPinModal = resilientLazy(() => import('./customer/CustomerStaffPinModal').then(m => ({ default: m.CustomerStaffPinModal })));
const CustomerLightboxModal = resilientLazy(() => import('./customer/CustomerModals').then(m => ({ default: m.CustomerLightboxModal })));
const CustomerTakeoutModal = resilientLazy(() => import('./customer/CustomerModals').then(m => ({ default: m.CustomerTakeoutModal })));

interface CustomerOrderViewProps {
  currentLang: Language;
  menuItems: MenuItem[];
  categories: Category[];
  tables: TableConfig[];
  reservations?: Reservation[];
  onAddReservation?: (
    reservation: Omit<Reservation, 'id' | 'createdAt'>
  ) => Promise<{ success: boolean; error?: string }>;
  onPlaceOrder: (orderData: {
    tableNumber: string;
    items: OrderItem[];
    paymentMethod: 'cash' | 'credit' | 'member' | 'twqr';
    guestCount?: number;
    clientOrderId?: string;
    reservationNo?: string;
    reservationDate?: string;
    reservationTime?: string;
    customerName?: string;
    customerPhone?: string;
    pickupTime?: string;
    pickupDate?: string;
    takeoutInfo?: {
      customerName?: string;
      phone?: string;
      pickupTime?: string;
      pickupDate?: string;
    };
    source?: string;
    utm_medium?: string;
  }) => Promise<Order | null>;
  activeOrders: Order[];
  inventoryWarnings: any[];
  minSpend?: number;
  userBalance?: number;
  isOpen?: boolean;
  isRestDay?: boolean;
  isReservableOnlyNow?: boolean;
  customerNotice?: string;
  operatingHours?: any[];
  restDays?: string[];
  promoCombo?: any;
  ingredients?: any[];
  onToggleMenuItemAvailability?: (id: string, targetType?: SoldOutType) => Promise<void>;
  onAdjustIngredientStock?: (
    ingredientId: string,
    quantityChanged: number,
    note: string
  ) => Promise<void>;
  popularItemIds?: string[];
  servicePaused?: boolean;
  autoOpenReservationModal?: boolean;
  isOrderRoute?: boolean;
  isStaffAuthenticated?: boolean;
}

export const CustomerOrderView: React.FC<CustomerOrderViewProps> = ({
  currentLang,
  menuItems,
  categories,
  tables,
  reservations = [],
  onAddReservation,
  onPlaceOrder,
  activeOrders,
  inventoryWarnings,
  minSpend = 200,
  userBalance = 0,
  isOpen = true,
  isRestDay: isRestDayProp,
  isReservableOnlyNow: isReservableOnlyNowProp,
  customerNotice = '',
  operatingHours = [],
  restDays = [],
  promoCombo = { enabled: false, combos: [] } as any,
  autoOpenReservationModal = false,
  isOrderRoute = false,
  isStaffAuthenticated = false,
  ingredients = [],
  onToggleMenuItemAvailability,
  onAdjustIngredientStock,
  popularItemIds = ['ty-01', 'nd-01', 'sk-02', 'sk-01'],
  servicePaused = false,
}) => {
  const t = useCallback(
    (key: string) => TRANSLATIONS[key]?.[currentLang] || TRANSLATIONS[key]?.['zh'] || key,
    [currentLang]
  );

  const {
    selectedTable,
    setSelectedTable,
    isTableFixed,
    urlReservationParams,
    validUrlReservationParams,
    urlReservationCheckDone,
    entrySourceInfo,
  } = useCustomerRouteContext(isOrderRoute);

  const reservationForm = useCustomerReservationForm({
    tables,
    reservations,
    operatingHours,
    restDays,
    autoOpenReservationModal,
    entrySourceInfo,
    onAddReservation,
  });

  const [selectedCategory, setSelectedCategory] = useState('tomyum');
  const [selectedDetailItem, setSelectedDetailItem] = useState<MenuItem | null>(null);
  const [guestCount, setGuestCount] = useState<number>(2);
  const [qrScannedInfo, setQrScannedInfo] = useState<string | null>(null);
  const [activeLightboxImg, setActiveLightboxImg] = useState<string | null>(null);

  const [isMerchantMode, setIsMerchantMode] = useState(false);
  const [staffTestOrderingMode, setStaffTestOrderingMode] = useState(false);
  const [showPasscodeModal, setShowPasscodeModal] = useState(false);
  const [pincodeInput, setPincodeInput] = useState('');
  const [pincodeError, setPincodeError] = useState(false);

  const [activeSegmentTab, setActiveSegmentTab] = useState<'bestsellers' | 'history'>('bestsellers');
  const [ratingStates, setRatingStates] = useState<
    Record<string, { rating: number; feedback: string; isSubmitted: boolean; isEditing: boolean }>
  >({});
  const [isCheckoutSubmitting, setIsCheckoutSubmitting] = useState(false);
  const [ratingSubmitting, setRatingSubmitting] = useState<Record<string, boolean>>({});

  // Takeout Form Modal
  const [showTakeoutFormModal, setShowTakeoutFormModal] = useState(false);
  const [takeoutCustomerName, setTakeoutCustomerName] = useState('');
  const [takeoutPhone, setTakeoutPhone] = useState('');
  const [takeoutPickupDate, setTakeoutPickupDate] = useState('');
  const [takeoutPickupTime, setTakeoutPickupTime] = useState('');
  const [takeoutTimeError, setTakeoutTimeError] = useState<string | null>(null);

  // Customizer inputs
  const [qty, setQty] = useState(1);
  const [spiciness, setSpiciness] = useState(1);
  const [noodleType, setNoodleType] = useState('rice-noodle');
  const [soupBase, setSoupBase] = useState('plain');
  const [customNotes, setCustomNotes] = useState('');
  const [selectedAddOns, setSelectedAddOns] = useState<CustomAddOn[]>([]);

  // Checkout and alerts
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'credit' | 'member' | 'twqr'>('cash');
  const [orderSentSuccess, setOrderSentSuccess] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<any[]>([]);
  const [isSimplifiedMode, setIsSimplifiedMode] = useState<boolean>(() => {
    return safeStorage.getItem('sabay_simplified_mode') === 'true';
  });
  const [showBackToTop, setShowBackToTop] = useState(false);

  const shouldEvalLocalSchedule = isRestDayProp === undefined || isReservableOnlyNowProp === undefined;
  const scheduleEvaluation = useMemo(() => {
    if (!shouldEvalLocalSchedule) return null;
    return evaluateStoreSchedule({ operatingHours, restDays, servicePaused });
  }, [shouldEvalLocalSchedule, operatingHours, restDays, servicePaused]);

  const isTaiwanRestDay = isRestDayProp !== undefined ? isRestDayProp : (scheduleEvaluation?.isRestDay ?? false);
  const isCurrentSlotReservableOnly =
    isReservableOnlyNowProp !== undefined ? isReservableOnlyNowProp : (scheduleEvaluation?.isReservableOnlyNow ?? false);
  const isHasReservation = Boolean(validUrlReservationParams?.reservationNo);

  const isStoreCurrentlyOpen = useMemo(() => {
    if (!isOpen) return false;
    if (isTaiwanRestDay) return false;
    return true;
  }, [isOpen, isTaiwanRestDay]);

  useEffect(() => {
    if (!isStaffAuthenticated && staffTestOrderingMode) {
      setStaffTestOrderingMode(false);
    }
  }, [isStaffAuthenticated, staffTestOrderingMode]);

  const isTakeoutMode = isTakeoutTable(selectedTable) || isOrderRoute;
  const isStaffTestPreviewActive = Boolean(isStaffAuthenticated && staffTestOrderingMode);
  const effectiveIsStoreCurrentlyOpen =
    isStoreCurrentlyOpen ||
    isTakeoutMode ||
    Boolean(validUrlReservationParams?.reservationNo) ||
    isStaffTestPreviewActive;

  const {
    cart,
    isCartOpen,
    setIsCartOpen,
    hoverCartItem,
    isHoverCartOpen,
    setIsHoverCartOpen,
    handleAddToCart: hookAddToCart,
    handleQuickAddToCart,
    handleRemoveFromCart,
    handleUpdateCartQty,
    clearCart,
    activeCombosAndDiscounts,
    promoComboDiscount,
    cartSubtotal,
    expressFee,
    cartTotal,
    cartItemsCount,
    handleReorderItems,
    clientOrderId,
  } = useCustomerCart({
    promoCombo,
    paymentMethod,
    isStoreCurrentlyOpen: effectiveIsStoreCurrentlyOpen,
  });

  const displayedMenuItems = useMemo(
    () => menuItems.filter((item) => item.showOnCustomerPage !== false),
    [menuItems]
  );

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.showOnCustomerPage !== false),
    [categories]
  );

  useEffect(() => {
    if (visibleCategories.length > 0 && !visibleCategories.some((c) => c.id === selectedCategory)) {
      setSelectedCategory(visibleCategories[0].id);
    }
  }, [visibleCategories, selectedCategory]);

  const isManualScrollingRef = React.useRef(false);
  const scrollTimeoutRef = React.useRef<number | null>(null);

  const handleSelectCategory = useCallback((catId: string) => {
    setSelectedCategory(catId);
    isManualScrollingRef.current = true;
    if (scrollTimeoutRef.current) {
      window.clearTimeout(scrollTimeoutRef.current);
    }
    const targetSec = document.getElementById(`cat-section-${catId}`);
    if (targetSec) {
      targetSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    scrollTimeoutRef.current = window.setTimeout(() => {
      isManualScrollingRef.current = false;
    }, 800);
  }, []);

  useEffect(() => {
    let ticking = false;
    const handleScrollSpy = () => {
      if (isManualScrollingRef.current) return;
      if (!ticking) {
        window.requestAnimationFrame(() => {
          ticking = false;
          if (isManualScrollingRef.current) return;
          const sections = document.querySelectorAll<HTMLElement>('.category-section');
          if (sections.length === 0) return;

          const threshold = 180;
          let currentCatId: string | null = null;
          for (let i = 0; i < sections.length; i++) {
            const section = sections[i];
            const rect = section.getBoundingClientRect();
            const catId = section.getAttribute('data-category-id');
            if (rect.top <= threshold && rect.bottom > threshold) {
              currentCatId = catId;
              break;
            }
          }

          if (window.scrollY < 200 && sections.length > 0) {
            const firstCatId = sections[0].getAttribute('data-category-id');
            if (firstCatId) currentCatId = firstCatId;
          } else if (!currentCatId) {
            const isBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 60;
            if (isBottom && sections.length > 0) {
              const lastCatId = sections[sections.length - 1].getAttribute('data-category-id');
              if (lastCatId) currentCatId = lastCatId;
            } else {
              let minDistance = Infinity;
              sections.forEach((section) => {
                const rect = section.getBoundingClientRect();
                if (rect.top <= threshold) {
                  const dist = Math.abs(threshold - rect.top);
                  if (dist < minDistance) {
                    minDistance = dist;
                    currentCatId = section.getAttribute('data-category-id');
                  }
                }
              });
            }
          }

          if (currentCatId && currentCatId !== selectedCategory) {
            setSelectedCategory(currentCatId);
          }
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScrollSpy, { passive: true });
    handleScrollSpy();
    return () => {
      window.removeEventListener('scroll', handleScrollSpy);
      if (scrollTimeoutRef.current) window.clearTimeout(scrollTimeoutRef.current);
    };
  }, [displayedMenuItems.length, selectedCategory]);

  const showToast = useCallback((message: string, type: 'success' | 'error') => {
    const newToast = { id: `toast-${Date.now()}`, message, type };
    setToasts((prev) => [...prev, newToast]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== newToast.id));
    }, 4000);
  }, []);

  useEffect(() => {
    const handleOfflineOrderFailed = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      const errMsg =
        detail?.error || '離線暫存的訂單未能成功送出，請重新確認餐點與取餐時段後再下單。';
      setOrderSentSuccess(null);
      setOrderError(errMsg);
      showToast(errMsg, 'error');
    };
    window.addEventListener('sabay_offline_order_failed', handleOfflineOrderFailed);
    return () => {
      window.removeEventListener('sabay_offline_order_failed', handleOfflineOrderFailed);
    };
  }, [showToast]);

  useEffect(() => {
    const handleScroll = () => setShowBackToTop(window.scrollY > 300);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleOpenDetail = useCallback((item: MenuItem) => {
    if (!item.available) return;
    setSelectedDetailItem(item);
    setQty(1);
    setSpiciness(
      item.category === 'tomyum' || item.category === 'noodles' || item.category === 'skewers' ? 1 : 0
    );
    setNoodleType('rice-noodle');
    setSoupBase('plain');
    setCustomNotes('');
    setSelectedAddOns([]);
  }, []);

  const handleCustomizerAddToCart = () => {
    if (!selectedDetailItem) return;
    hookAddToCart({
      item: selectedDetailItem,
      qty,
      spiciness,
      noodleType,
      soupBase,
      customNotes,
      selectedAddOns,
    });
    setSelectedDetailItem(null);
    setOrderError(null);
  };

  const handleSimulateScan = (tableId: string) => {
    if (tableId === 'takeout') {
      const nextNum = Math.floor(100 + Math.random() * 900);
      const takeoutId = `外帶 ${nextNum}`;
      setSelectedTable(takeoutId);
      setQrScannedInfo(`已為您識別並切換至「${takeoutId}」取餐序號模式！`);
    } else {
      setSelectedTable(tableId);
      setQrScannedInfo(`已為您識別並就座至「${tableId} 號桌」！`);
    }
  };

  const handleCheckout = async (
    skipTakeoutCheck?: boolean,
    takeoutOverride?: TakeoutCheckoutOverride
  ) => {
    if (cart.length === 0) {
      showToast('購物車內尚無任何餐點！', 'error');
      return;
    }
    if (isTakeoutMode && isOrderRoute && !skipTakeoutCheck) {
      setIsCartOpen(false);
      setShowTakeoutFormModal(true);
      return;
    }

    setIsCheckoutSubmitting(true);
    setOrderError(null);

    const effectiveTakeoutName = (takeoutOverride?.customerName ?? takeoutCustomerName).trim();
    const effectiveTakeoutPhone = sanitizePhoneDigits(takeoutOverride?.phone ?? takeoutPhone, 10);
    const effectivePickupDate = (takeoutOverride?.pickupDate ?? takeoutPickupDate).trim() || undefined;
    const effectivePickupTime = (takeoutOverride?.pickupTime ?? takeoutPickupTime).trim() || undefined;
    const shouldAttachTakeoutInfo = Boolean(isOrderRoute);

    try {
      const result = await onPlaceOrder({
        tableNumber: selectedTable,
        items: cart,
        paymentMethod,
        guestCount,
        clientOrderId,
        reservationNo: validUrlReservationParams?.reservationNo || undefined,
        reservationDate: validUrlReservationParams?.resDate || undefined,
        reservationTime: validUrlReservationParams?.resTime || undefined,
        customerName:
          (shouldAttachTakeoutInfo ? effectiveTakeoutName : undefined) ||
          validUrlReservationParams?.resName ||
          undefined,
        customerPhone: shouldAttachTakeoutInfo ? effectiveTakeoutPhone || undefined : undefined,
        pickupTime: shouldAttachTakeoutInfo ? effectivePickupTime : undefined,
        pickupDate: shouldAttachTakeoutInfo ? effectivePickupDate : undefined,
        source: entrySourceInfo.source,
        utm_medium: entrySourceInfo.utm_medium,
        takeoutInfo: shouldAttachTakeoutInfo
          ? {
              customerName: effectiveTakeoutName,
              phone: effectiveTakeoutPhone,
              pickupTime: effectivePickupTime,
              pickupDate: effectivePickupDate,
            }
          : undefined,
      });

      if (result) {
        setOrderSentSuccess(result.id || clientOrderId);
        clearCart();
        setIsCartOpen(false);
        setShowTakeoutFormModal(false);
      } else {
        setOrderError('送出訂單失敗，請洽詢現場工作人員。');
      }
    } catch (err: any) {
      console.error('[Customer Checkout Error]', err);
      setOrderError(err?.message || '傳送訂單發生異常，請重試！');
    } finally {
      setIsCheckoutSubmitting(false);
    }
  };

  const handleReorderOrder = (orderItems: any[]) => {
    handleReorderItems(orderItems, displayedMenuItems);
  };

  const clientActiveOrders = useMemo(() => {
    return activeOrders.filter(
      (o) => o.tableNumber === selectedTable || o.tableNumber === selectedTable.replace('外帶', '').trim()
    );
  }, [activeOrders, selectedTable]);

  const isOrderHistoryVisible = clientActiveOrders.length > 0;

  return (
    <div
      className={`space-y-6 transition-all duration-300 ${
        isSimplifiedMode ? 'bg-[#FFFFFF] text-[#000000]' : ''
      }`}
      id="customer-order-panel"
    >
      {/* Modals with internal ModalErrorBoundary (True conditional lazy mounting) */}
      {showPasscodeModal && (
        <Suspense fallback={null}>
          <CustomerStaffPinModal
            showPasscodeModal={showPasscodeModal}
            setShowPasscodeModal={setShowPasscodeModal}
            pincodeInput={pincodeInput}
            setPincodeInput={setPincodeInput}
            pincodeError={pincodeError}
            setPincodeError={setPincodeError}
            setIsMerchantMode={setIsMerchantMode}
          />
        </Suspense>
      )}

      {Boolean(activeLightboxImg) && (
        <Suspense fallback={null}>
          <CustomerLightboxModal
            activeLightboxImg={activeLightboxImg}
            setActiveLightboxImg={setActiveLightboxImg}
          />
        </Suspense>
      )}

      {showTakeoutFormModal && (
        <Suspense fallback={null}>
          <CustomerTakeoutModal
            showTakeoutFormModal={showTakeoutFormModal}
            setShowTakeoutFormModal={setShowTakeoutFormModal}
            takeoutCustomerName={takeoutCustomerName}
            setTakeoutCustomerName={setTakeoutCustomerName}
            takeoutPhone={takeoutPhone}
            setTakeoutPhone={setTakeoutPhone}
            takeoutPickupDate={takeoutPickupDate}
            setTakeoutPickupDate={setTakeoutPickupDate}
            takeoutPickupTime={takeoutPickupTime}
            setTakeoutPickupTime={setTakeoutPickupTime}
            takeoutTimeError={takeoutTimeError}
            setTakeoutTimeError={setTakeoutTimeError}
            operatingHours={operatingHours}
            restDays={restDays}
            servicePaused={servicePaused}
            isCheckoutSubmitting={isCheckoutSubmitting}
            handleCheckout={handleCheckout}
            setIsCartOpen={setIsCartOpen}
          />
        </Suspense>
      )}

      {(reservationForm.showReservationModal || autoOpenReservationModal) && (
        <Suspense fallback={null}>
          <CustomerReservationModal
            {...reservationForm}
            autoOpenReservationModal={autoOpenReservationModal}
            restDays={restDays}
            tables={tables}
          />
        </Suspense>
      )}

      {/* Customer Header and Banners */}
      <CustomerHeader
        toasts={toasts}
        setToasts={setToasts}
        customerNotice={customerNotice}
        isStoreCurrentlyOpen={isStoreCurrentlyOpen}
        effectiveIsStoreCurrentlyOpen={effectiveIsStoreCurrentlyOpen}
        isTakeoutMode={isTakeoutMode}
        isStaffAuthenticated={isStaffAuthenticated}
        staffTestOrderingMode={isStaffTestPreviewActive}
        onToggleStaffTestOrderingMode={() => setStaffTestOrderingMode((prev) => !prev)}
        isTaiwanRestDay={isTaiwanRestDay}
        isCurrentSlotReservableOnly={isCurrentSlotReservableOnly}
        isHasReservation={isHasReservation}
        operatingHours={operatingHours}
        isOpen={isOpen}
        servicePaused={servicePaused}
        isSimplifiedMode={isSimplifiedMode}
        setIsSimplifiedMode={setIsSimplifiedMode}
        currentLang={currentLang}
        selectedTable={selectedTable}
        setSelectedTable={setSelectedTable}
        isTableFixed={isTableFixed}
        tables={tables}
        validUrlReservationParams={validUrlReservationParams}
        urlReservationParams={urlReservationCheckDone ? urlReservationParams : null}
        isOrderRoute={isOrderRoute}
        minSpend={minSpend}
        guestCount={guestCount}
        setGuestCount={setGuestCount}
        handleSimulateScan={handleSimulateScan}
        qrScannedInfo={qrScannedInfo}
        setQrScannedInfo={setQrScannedInfo}
        orderSentSuccess={orderSentSuccess}
        setOrderSentSuccess={setOrderSentSuccess}
        activeOrders={activeOrders}
        orderError={orderError}
        activeCustomerReservation={null}
        setShowReservationModal={reservationForm.setShowReservationModal}
      />

      {/* Horizontal Category Carousel Tabs */}
      <CustomerCategoryTabs
        categories={categories}
        selectedCategory={selectedCategory}
        setSelectedCategory={handleSelectCategory}
        currentLang={currentLang}
        isSimplifiedMode={isSimplifiedMode}
        isMerchantMode={isMerchantMode}
        isStaffAuthenticated={isStaffAuthenticated}
        setIsMerchantMode={setIsMerchantMode}
        setShowPasscodeModal={setShowPasscodeModal}
      />

      {/* Categorized Menu Grid */}
      <CustomerMenuGrid
        categories={categories}
        displayedMenuItems={displayedMenuItems}
        popularItemIds={popularItemIds}
        isSimplifiedMode={isSimplifiedMode}
        isTakeoutMode={isTakeoutMode}
        currentLang={currentLang}
        t={t}
        handleOpenDetail={handleOpenDetail}
        setActiveLightboxImg={setActiveLightboxImg}
      />

      {/* Floating Bottom Cart Bar */}
      {cart.length > 0 && effectiveIsStoreCurrentlyOpen && (
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 w-full max-w-sm px-4 z-40 animate-slide-up"
          id="floating-cart-bar"
        >
          <button
            id="view-cart-trigger"
            onClick={() => setIsCartOpen(true)}
            className="w-full bg-[#161616] hover:bg-[#1E1E1E] text-white p-4 flex items-center justify-between border border-white/15 rounded-full shadow-2xl transition transform active:scale-95 cursor-pointer"
          >
            <div className="flex items-center space-x-3">
              <div className="relative bg-[#E5B453] text-[#0F0F0F] w-9 h-9 rounded-full flex items-center justify-center font-black text-sm shadow-md">
                <ShoppingCart size={15} />
                <span className="absolute -top-1.5 -right-1.5 bg-[#FF4D4D] text-white text-[10px] w-5 h-5 rounded-full flex items-center justify-center border-2 border-[#161616] font-sans font-bold">
                  {cartItemsCount}
                </span>
              </div>
              <div className="text-left leading-none">
                <span className="text-[10px] text-white/40 uppercase font-bold tracking-wider">
                  {TRANSLATIONS.cartList?.[currentLang] || '購物車清單'}
                </span>
                <p className="text-sm font-extrabold text-[#E5B453] mt-1 font-mono">
                  NT$ {cartTotal}
                </p>
              </div>
            </div>
            <span className="bg-[#E5B453] hover:bg-[#F0C46B] text-[#0F0F0F] text-xs font-black px-4 py-2 rounded-full cursor-pointer flex items-center space-x-1 shadow-sm font-sans">
              <span>{TRANSLATIONS.checkoutNow?.[currentLang] || '立即結帳下單'}</span>
              <ChevronRight size={14} />
            </span>
          </button>
        </div>
      )}

      {/* Floating Back to Top Button */}
      {showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className={`fixed bottom-24 right-4 sm:right-6 z-40 p-3 sm:p-3.5 rounded-full shadow-2xl transition-all duration-300 active:scale-95 cursor-pointer transform hover:scale-110 flex items-center justify-center border-2 animate-fade-in ${
            isSimplifiedMode
              ? 'bg-[#FFA500] text-black border-4 border-black font-extrabold hover:bg-amber-400'
              : 'bg-[#161616]/95 backdrop-blur-md text-[#E5B453] border-[#E5B453]/40 hover:border-[#E5B453] hover:text-[#0F0F0F] hover:bg-[#E5B453]'
          }`}
          id="back-to-top-floating-btn"
          title="回到最頂端 Back to Top"
        >
          <ArrowUp size={20} className="stroke-[2.5]" />
        </button>
      )}

      {/* Mini Hover Cart Toast Dialog */}
      <CustomerHoverCartDialog
        isHoverCartOpen={isHoverCartOpen}
        hoverCartItem={hoverCartItem}
        currentLang={currentLang}
        isSimplifiedMode={isSimplifiedMode}
        cartItemsCount={cartItemsCount}
        cartTotal={cartTotal}
        onContinue={() => setIsHoverCartOpen(false)}
        onGoToCheckout={() => {
          setIsHoverCartOpen(false);
          setIsCartOpen(true);
        }}
      />

      {/* Customizer Modal (internal ModalErrorBoundary) */}
      {Boolean(selectedDetailItem) && (
        <Suspense fallback={null}>
          <CustomerCustomizerModal
            selectedDetailItem={selectedDetailItem}
            setSelectedDetailItem={setSelectedDetailItem}
            currentLang={currentLang}
            isSimplifiedMode={isSimplifiedMode}
            isStoreCurrentlyOpen={effectiveIsStoreCurrentlyOpen}
            isMerchantMode={isMerchantMode}
            qty={qty}
            setQty={setQty}
            noodleType={noodleType}
            setNoodleType={setNoodleType}
            soupBase={soupBase}
            setSoupBase={setSoupBase}
            selectedAddOns={selectedAddOns}
            setSelectedAddOns={setSelectedAddOns}
            inventoryWarnings={isMerchantMode ? inventoryWarnings : []}
            ingredients={isMerchantMode ? ingredients : []}
            onToggleMenuItemAvailability={onToggleMenuItemAvailability}
            onAdjustIngredientStock={onAdjustIngredientStock}
            handleAddToCart={handleCustomizerAddToCart}
            setActiveLightboxImg={setActiveLightboxImg}
          />
        </Suspense>
      )}

      {/* Cart Drawer */}
      {isCartOpen && (
        <ModalErrorBoundary onClose={() => setIsCartOpen(false)}>
          <Suspense fallback={null}>
            <CustomerCartDrawer
              isCartOpen={isCartOpen}
              setIsCartOpen={setIsCartOpen}
              cart={cart}
              menuItems={displayedMenuItems}
              currentLang={currentLang}
              isSimplifiedMode={isSimplifiedMode}
              paymentMethod={paymentMethod}
              setPaymentMethod={setPaymentMethod}
              handleUpdateCartQty={handleUpdateCartQty}
              handleRemoveFromCart={handleRemoveFromCart}
              cartSubtotal={cartSubtotal}
              promoCombo={promoCombo}
              promoComboDiscount={promoComboDiscount}
              activeCombosAndDiscounts={activeCombosAndDiscounts}
              expressFee={expressFee}
              userBalance={userBalance}
              cartTotal={cartTotal}
              servicePaused={servicePaused}
              urlReservationParams={validUrlReservationParams}
              isCheckoutSubmitting={isCheckoutSubmitting}
              handleCheckout={handleCheckout}
              selectedTable={selectedTable}
              t={t}
            />
          </Suspense>
        </ModalErrorBoundary>
      )}

      {/* Order Tracker and History */}
      {(isOrderHistoryVisible || displayedMenuItems.length > 0) && (
        <ModalErrorBoundary onClose={() => {}} isInline={true}>
          <Suspense fallback={null}>
            <CustomerOrderTracker
              isOrderHistoryVisible={isOrderHistoryVisible}
              activeSegmentTab={activeSegmentTab}
              setActiveSegmentTab={setActiveSegmentTab}
              clientActiveOrders={clientActiveOrders}
              currentLang={currentLang}
              isSimplifiedMode={isSimplifiedMode}
              categories={categories}
              displayedMenuItems={displayedMenuItems}
              popularItemIds={popularItemIds}
              isStoreCurrentlyOpen={effectiveIsStoreCurrentlyOpen}
              ratingStates={ratingStates}
              setRatingStates={setRatingStates}
              ratingSubmitting={ratingSubmitting}
              setRatingSubmitting={setRatingSubmitting}
              showToast={showToast}
              handleReorderOrder={handleReorderOrder}
              setSelectedDetailItem={setSelectedDetailItem}
              handleQuickAddToCart={handleQuickAddToCart}
              t={t}
            />
          </Suspense>
        </ModalErrorBoundary>
      )}
    </div>
  );
};
