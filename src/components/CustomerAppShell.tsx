import React, { useState, useEffect, Suspense, useCallback, useMemo } from 'react';
import type { StaffRole } from '@sabay/shared';
import type { Language, Order } from '../types';
import { CustomerRestaurantProvider, useCustomerRestaurantData } from '../context/CustomerRestaurantContext';
import { useOfflineSync } from '../hooks/useOfflineSync';
import { useOrderSubmit } from '../hooks/useOrderSubmit';
import { ensureDishTranslationDictionary } from '../utils/i18n';
import { ErrorBoundary } from './ErrorBoundary';
import { ViewLoadingFallback } from './common/ViewLoadingFallback';
import { AppNavbar, type AdminSubTab } from './layout/AppNavbar';
import { OfflineSyncHud } from './layout/OfflineSyncHud';
import { AppFooter } from './layout/AppFooter';

export interface CustomerAppShellProps {
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  staffRole: StaffRole;
  setActiveTab: React.Dispatch<React.SetStateAction<'customer' | 'kitchen' | 'admin' | 'cashier'>>;
  setAdminSubTab: React.Dispatch<React.SetStateAction<AdminSubTab | undefined>>;
  navigateTo: (path: string, options?: { replace?: boolean }) => void;
  onStaffTabSwitch: (
    targetPath: string,
    targetTab: 'kitchen' | 'admin' | 'cashier' | 'customer',
    subTab?: AdminSubTab
  ) => void;
  onStaffLogout: () => void;
  CustomerOrderViewComponent: React.ComponentType<any>;
}

const EMPTY_WARNINGS: any[] = [];
const EMPTY_RESERVATIONS: any[] = [];
const NOOP_SET_ORDERS: React.Dispatch<React.SetStateAction<Order[]>> = () => {};

function CustomerAppShellInner({
  lang,
  onLanguageChange,
  staffRole,
  setActiveTab,
  setAdminSubTab,
  navigateTo,
  onStaffTabSwitch,
  onStaffLogout,
  CustomerOrderViewComponent,
}: CustomerAppShellProps) {
  const [showContactDetails, setShowContactDetails] = useState(false);
  const [, setDictLoadedVersion] = useState(0);

  useEffect(() => {
    if (lang !== 'zh') {
      void ensureDishTranslationDictionary().then(() => setDictLoadedVersion((v) => v + 1));
    }
  }, [lang]);

  const {
    menuItems,
    categories,
    tables,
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
    systemVersion,
    fetchData,
    handleAddReservation,
    emptyOrders,
  } = useCustomerRestaurantData();

  const onRefreshData = useCallback(() => fetchData(false), [fetchData]);
  const { offlineQueue, isSyncing, syncProgressMsg, isNetworkOnline, handleForceSync } =
    useOfflineSync(onRefreshData);
  const { handlePlaceOrder } = useOrderSubmit(NOOP_SET_ORDERS, menuItems);

  const normalizePathname = (pathname: string): string =>
    pathname.replace(/\/+$/, '').toLowerCase() || '/';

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

  return (
    <div className="min-h-screen bg-[#0F0F0F] text-white flex flex-col font-sans">
      <AppNavbar
        activeTab="customer"
        adminSubTab={undefined}
        isAtStaffPath={false}
        isStaff={false}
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
                reservations={EMPTY_RESERVATIONS}
                onAddReservation={handleAddReservation}
                onPlaceOrder={handlePlaceOrder}
                activeOrders={emptyOrders}
                inventoryWarnings={EMPTY_WARNINGS}
                minSpend={minSpend}
                isOpen={isOpen}
                isRestDay={isRestDay}
                isReservableOnlyNow={isReservableOnlyNow}
                customerNotice={customerNotice}
                operatingHours={operatingHours}
                restDays={restDays}
                promoCombo={promoCombo}
                popularItemIds={popularItemIds}
                servicePaused={servicePaused}
                autoOpenReservationModal={isReserveRoute}
                isOrderRoute={isOrderRoute}
                isStaffAuthenticated={false}
              />
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>

      <AppFooter
        isAtStaffPath={false}
        setActiveTab={setActiveTab}
        setAdminSubTab={setAdminSubTab}
        navigateTo={navigateTo}
      />
    </div>
  );
}

export function CustomerAppShell(props: CustomerAppShellProps) {
  return (
    <CustomerRestaurantProvider>
      <CustomerAppShellInner {...props} />
    </CustomerRestaurantProvider>
  );
}
export default CustomerAppShell;
