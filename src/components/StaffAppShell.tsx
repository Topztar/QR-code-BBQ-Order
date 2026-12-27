import React, { useState, useEffect, Suspense, useMemo } from 'react';
import { canStaffRoleAccessTab, getDefaultPathForStaffRole, type StaffRole } from '@sabay/shared';
import type { Language } from '../types';
import { resumeOfflineQueue } from '../lib/offlineQueue';
import { sessionAuth } from '../lib/sessionAuth';
import { initFirebasePerformance } from '../lib/firebase';
import { ensureDishTranslationDictionary } from '../utils/i18n';
import { ErrorBoundary } from './ErrorBoundary';
import { RestaurantDataProvider, useRestaurantData } from '../context/RestaurantDataContext';
import { OrderDataProvider, useOrderData } from '../context/OrderDataContext';
import { TableStatusSync } from './TableStatusSync';
import { resilientLazy } from '../lib/resilientLazy';
import { ViewLoadingFallback } from './common/ViewLoadingFallback';
import { AppNavbar, type AdminSubTab } from './layout/AppNavbar';
import { OfflineSyncHud } from './layout/OfflineSyncHud';
import { AppFooter } from './layout/AppFooter';

const StaffPortalContainer = resilientLazy(() => import('./StaffPortalContainer'));

const normalizePathname = (pathname: string): string =>
  pathname.replace(/\/+$/, '').toLowerCase() || '/';

export interface StaffAppShellProps {
  activeTab: 'customer' | 'kitchen' | 'admin' | 'cashier';
  setActiveTab: React.Dispatch<React.SetStateAction<'customer' | 'kitchen' | 'admin' | 'cashier'>>;
  adminSubTab: AdminSubTab | undefined;
  setAdminSubTab: React.Dispatch<React.SetStateAction<AdminSubTab | undefined>>;
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  isStaff: boolean;
  setIsStaff: React.Dispatch<React.SetStateAction<boolean>>;
  staffRole: StaffRole;
  setStaffRole: React.Dispatch<React.SetStateAction<StaffRole>>;
  navigateTo: (path: string, options?: { replace?: boolean }) => void;
  onStaffTabSwitch: (
    targetPath: string,
    targetTab: 'kitchen' | 'admin' | 'cashier' | 'customer',
    subTab?: AdminSubTab
  ) => void;
  onStaffLogout: () => void;
  StaffLoginGateComponent: React.ComponentType<any>;
  CustomerOrderViewComponent: React.ComponentType<any>;
}

function StaffAppShellContent({
  activeTab,
  setActiveTab,
  adminSubTab,
  setAdminSubTab,
  lang,
  onLanguageChange,
  isStaff,
  setIsStaff,
  staffRole,
  setStaffRole,
  navigateTo,
  onStaffTabSwitch,
  onStaffLogout,
  StaffLoginGateComponent,
  CustomerOrderViewComponent,
}: StaffAppShellProps) {
  const [showContactDetails, setShowContactDetails] = useState(false);
  const [, setDictLoadedVersion] = useState(0);

  useEffect(() => {
    initFirebasePerformance();
  }, []);

  useEffect(() => {
    if (lang !== 'zh') {
      void ensureDishTranslationDictionary().then(() => setDictLoadedVersion((v) => v + 1));
    }
  }, [lang]);

  useEffect(() => {
    if (isStaff) {
      sessionAuth.verify().then((isValid) => {
        if (!isValid) {
          sessionAuth.clear();
          setIsStaff(false);
          navigateTo('/', { replace: true });
        }
      });
    }
  }, [isStaff, setIsStaff, navigateTo]);

  // Keyboard hotkeys for switching staff workspace tabs instantly (Ctrl+1 to Ctrl+5)
  useEffect(() => {
    if (!isStaff) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement)?.tagName;
      if (
        targetTag === 'INPUT' ||
        targetTag === 'TEXTAREA' ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
        if (e.key === '1') {
          e.preventDefault();
          onStaffTabSwitch('/cashier', 'cashier', 'cashier');
        } else if (e.key === '2') {
          e.preventDefault();
          onStaffTabSwitch('/kitchen', 'kitchen');
        } else if (e.key === '3') {
          e.preventDefault();
          onStaffTabSwitch('/admin?tab=stats', 'admin', 'stats');
        } else if (e.key === '4') {
          e.preventDefault();
          onStaffTabSwitch('/', 'customer');
        } else if (e.key === '5') {
          e.preventDefault();
          onStaffTabSwitch('/admin?tab=eod', 'admin', 'eod');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isStaff, onStaffTabSwitch]);

  const isAtStaffPath = activeTab !== 'customer';

  const isReserveRoute = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const path = normalizePathname(window.location.pathname);
    const search = new URLSearchParams(window.location.search);
    return (
      path === '/reserve' ||
      path === '/booking' ||
      path === '/reservation' ||
      search.get('mode') === 'reserve' ||
      search.get('action') === 'reserve' ||
      search.get('reserve') === 'true'
    );
  }, []);

  const isOrderRoute = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const path = normalizePathname(window.location.pathname);
    const search = new URLSearchParams(window.location.search);
    return (
      path === '/order' ||
      search.get('mode') === 'order' ||
      search.get('action') === 'order'
    );
  }, []);

  const {
    menuItems,
    categories,
    tables,
    ingredients,
    reservations,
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
    analytics,
    loading,
    systemVersion,
    handleToggleMenuItemAvailability,
    handleAddReservation,
    handleAdjustIngredientStock,
  } = useRestaurantData();

  const {
    orders,
    offlineQueue,
    isSyncing,
    syncProgressMsg,
    isNetworkOnline,
    handlePlaceOrder,
    handleForceSync,
  } = useOrderData();

  return (
    <div className="min-h-screen bg-[#0F0F0F] text-white flex flex-col font-sans">
      <AppNavbar
        activeTab={activeTab}
        adminSubTab={adminSubTab}
        isAtStaffPath={isAtStaffPath}
        isStaff={isStaff}
        staffRole={staffRole}
        lang={lang}
        onLanguageChange={onLanguageChange}
        onStaffTabSwitch={onStaffTabSwitch}
        onStaffLogout={onStaffLogout}
        systemVersion={systemVersion}
        showContactDetails={showContactDetails}
        setShowContactDetails={setShowContactDetails}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 relative">
        <OfflineSyncHud
          isNetworkOnline={isNetworkOnline}
          offlineQueue={offlineQueue}
          isSyncing={isSyncing}
          syncProgressMsg={syncProgressMsg}
          onForceSync={handleForceSync}
        />

        {loading && isAtStaffPath ? (
          <div className="flex flex-col items-center justify-center py-24 space-y-4">
            <div className="w-10 h-10 border-4 border-[#E5B453] border-t-transparent rounded-full animate-spin"></div>
            <p className="text-white/50 font-bold text-sm">沙貝管理終端 安全連線中...</p>
          </div>
        ) : isAtStaffPath ? (
          !isStaff ? (
            <div className="py-8">
              <div className="max-w-md mx-auto text-center space-y-2 mb-6">
                <span className="text-xs font-bold text-amber-500 bg-[#E5B453]/10 px-3.5 py-1.5 rounded-full border border-[#E5B453]/20 uppercase tracking-widest leading-none my-1 flex items-center justify-center gap-1.5 w-fit mx-auto">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse animate-duration-1000" />
                  🔒 ADMINISTRATIVE CONTROL PORTAL
                </span>
                <h2 className="text-2xl font-serif font-black text-white tracking-wide mt-2">
                  沙貝管理後台獨立驗證門戶
                </h2>
                <p className="text-xs text-white/50 max-w-xs mx-auto">
                  本頁面為管理階層專屬之獨立防護選單。已與顧客共用選單安全防禦硬化，防止任何未授權之側錄、入侵或探測。
                </p>
              </div>
              <ErrorBoundary
                fallbackTitle="員工登入門戶載入異常"
                fallbackMessage="安全驗證門戶載入遇到問題，請點擊下方按鈕重試。"
              >
                <Suspense fallback={<ViewLoadingFallback />}>
                  <StaffLoginGateComponent
                    defaultRole={
                      activeTab === 'kitchen'
                        ? 'kitchen'
                        : activeTab === 'cashier'
                          ? 'cashier'
                          : 'admin'
                    }
                    onLoginSuccess={(role: StaffRole | undefined) => {
                      const resolvedRole: StaffRole = role || sessionAuth.getRole();
                      setIsStaff(true);
                      setStaffRole(resolvedRole);
                      resumeOfflineQueue();
                      if (canStaffRoleAccessTab(resolvedRole, activeTab)) {
                        const targetPath =
                          activeTab === 'admin'
                            ? `/admin?tab=${adminSubTab || 'stats'}`
                            : `/${activeTab}`;
                        onStaffTabSwitch(
                          targetPath,
                          activeTab,
                          activeTab === 'admin'
                            ? adminSubTab || 'stats'
                            : activeTab === 'cashier'
                              ? 'cashier'
                              : undefined
                        );
                      } else {
                        const def = getDefaultPathForStaffRole(resolvedRole);
                        onStaffTabSwitch(def.path, def.tab, def.subTab);
                      }
                    }}
                    onCancel={() => {
                      setActiveTab('customer');
                      navigateTo('/', { replace: true });
                    }}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          ) : (
            <div>
              <ErrorBoundary
                fallbackTitle="系統視圖載入異常"
                fallbackMessage="視圖載入遇到問題，請點擊下方按鈕重試。"
              >
                <Suspense fallback={<ViewLoadingFallback />}>
                  <StaffPortalContainer
                    activeTab={activeTab as 'kitchen' | 'admin' | 'cashier'}
                    lang={lang}
                    adminSubTab={adminSubTab}
                    setAdminSubTab={setAdminSubTab}
                    onStaffLogout={onStaffLogout}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          )
        ) : (
          <div>
            <ErrorBoundary
              fallbackTitle="顧客前台載入異常"
              fallbackMessage="前台點餐畫面載入遇到問題，請點擊下方按鈕重試。"
            >
              <Suspense fallback={<ViewLoadingFallback />}>
                <CustomerOrderViewComponent
                  currentLang={lang}
                  menuItems={menuItems}
                  categories={categories}
                  tables={tables}
                  reservations={reservations}
                  onAddReservation={handleAddReservation}
                  onPlaceOrder={handlePlaceOrder}
                  activeOrders={orders}
                  inventoryWarnings={analytics.stockWarnings}
                  minSpend={minSpend}
                  isOpen={isOpen}
                  isRestDay={isRestDay}
                  isReservableOnlyNow={isReservableOnlyNow}
                  customerNotice={customerNotice}
                  operatingHours={operatingHours}
                  restDays={restDays}
                  promoCombo={promoCombo}
                  ingredients={ingredients}
                  onToggleMenuItemAvailability={handleToggleMenuItemAvailability}
                  onAdjustIngredientStock={handleAdjustIngredientStock}
                  popularItemIds={popularItemIds}
                  servicePaused={servicePaused}
                  autoOpenReservationModal={isReserveRoute}
                  isOrderRoute={isOrderRoute}
                  isStaffAuthenticated={isStaff}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}
      </main>

      <AppFooter
        isAtStaffPath={isAtStaffPath}
        setActiveTab={setActiveTab}
        setAdminSubTab={setAdminSubTab}
        navigateTo={navigateTo}
      />
    </div>
  );
}

function StaffOrderDataWrapper(props: StaffAppShellProps) {
  const { handleUpdateTableStatus, fetchData, menuItems, syncActive } = useRestaurantData();

  return (
    <OrderDataProvider
      activeTab={props.activeTab}
      menuItems={menuItems}
      handleUpdateTableStatus={handleUpdateTableStatus}
      onRefreshData={fetchData}
      syncActive={syncActive}
    >
      <TableStatusSync />
      <StaffAppShellContent {...props} />
    </OrderDataProvider>
  );
}

export function StaffAppShell(props: StaffAppShellProps) {
  return (
    <RestaurantDataProvider activeTab={props.activeTab}>
      <StaffOrderDataWrapper {...props} />
    </RestaurantDataProvider>
  );
}

export default StaffAppShell;
