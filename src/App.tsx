import React, { useState, useEffect, Suspense, useMemo, useCallback, startTransition } from 'react';
import { canStaffRoleAccessTab, getDefaultPathForStaffRole, type StaffRole } from '@sabay/shared';
import { Language } from './types';
import { resumeOfflineQueue } from './lib/offlineQueue';
import { safeStorage, safeSessionStorage } from './lib/safeStorage';
import { sessionAuth } from './lib/sessionAuth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RestaurantDataProvider, useRestaurantData } from './context/RestaurantDataContext';
import { OrderDataProvider, useOrderData } from './context/OrderDataContext';
import { useAdminHotkey } from './hooks/useAdminHotkey';
import { TableStatusSync } from './components/TableStatusSync';
import { resilientLazy } from './lib/resilientLazy';
import { ViewLoadingFallback } from './components/common/ViewLoadingFallback';
import { AppNavbar, type AdminSubTab } from './components/layout/AppNavbar';
import { OfflineSyncHud } from './components/layout/OfflineSyncHud';
import { AppFooter } from './components/layout/AppFooter';

// Re-export resilientLazy for backwards compatibility; delegates to React.lazy( in ./lib/resilientLazy
export { resilientLazy };

const StaffLoginGate = resilientLazy(() => import('./components/StaffLoginGate').then(m => ({ default: m.StaffLoginGate })));
const StaffPortalContainer = resilientLazy(() => import('./components/StaffPortalContainer'));
const CustomerOrderView = resilientLazy(() => import('./components/CustomerOrderView').then(m => ({ default: m.CustomerOrderView })));

const normalizePathname = (pathname: string): string => {
  return pathname.replace(/\/+$/, '').toLowerCase() || '/';
};

const getTabFromPath = (path: string): 'customer' | 'kitchen' | 'admin' | 'cashier' => {
  const lower = normalizePathname(path);
  if (lower.startsWith('/kitchen')) return 'kitchen';
  if (lower.startsWith('/admin')) return 'admin';
  if (lower.startsWith('/cashier')) return 'cashier';
  return 'customer';
};

function AppContent({
  activeTab,
  setActiveTab,
  navigateTo,
}: {
  activeTab: 'customer' | 'kitchen' | 'admin' | 'cashier';
  setActiveTab: React.Dispatch<React.SetStateAction<'customer' | 'kitchen' | 'admin' | 'cashier'>>;
  navigateTo: (path: string, options?: { replace?: boolean }) => void;
}) {
  const [lang, setLang] = useState<Language>(() => {
    try {
      const stored = safeStorage.getItem('sabay-language');
      return (stored as Language) || 'zh';
    } catch {
      return 'zh';
    }
  });

  const handleLanguageChange = (newLang: Language) => {
    setLang(newLang);
    safeStorage.setItem('sabay-language', newLang);
  };

  const [adminSubTab, setAdminSubTab] = useState<AdminSubTab | undefined>(() => {
    try {
      const urlSubTab = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;
      const validSubTabs = ['stats', 'orders', 'inventory', 'menu', 'members', 'cashier', 'printer', 'options', 'notifications', 'eod', 'terminal'];
      if (urlSubTab && validSubTabs.includes(urlSubTab)) return urlSubTab as AdminSubTab;
      const stored = safeSessionStorage.getItem('sabay-staff-subtab') || safeStorage.getItem('sabay-staff-subtab');
      if (stored && validSubTabs.includes(stored)) return stored as AdminSubTab;
    } catch { /* ignore */ }
    return undefined;
  });

  const [isStaff, setIsStaff] = useState<boolean>(() => sessionAuth.isAuthenticated());
  const [staffRole, setStaffRole] = useState<StaffRole>(() => sessionAuth.getRole());
  const [showContactDetails, setShowContactDetails] = useState<boolean>(false);

  useEffect(() => {
    const handleAuthExpired = () => {
      console.warn('[App] Received sabay_auth_expired event. Forcing PIN re-auth.');
      sessionAuth.clear();
      setIsStaff(false);
    };
    const handleAuthChanged = () => {
      setIsStaff(sessionAuth.isAuthenticated());
      setStaffRole(sessionAuth.getRole());
    };
    window.addEventListener('sabay_auth_expired', handleAuthExpired);
    window.addEventListener('sabay_auth_changed', handleAuthChanged);
    return () => {
      window.removeEventListener('sabay_auth_expired', handleAuthExpired);
      window.removeEventListener('sabay_auth_changed', handleAuthChanged);
    };
  }, []);

  const handleStaffTabSwitch = useCallback((
    targetPath: string,
    targetTab: 'kitchen' | 'admin' | 'cashier' | 'customer',
    subTab?: AdminSubTab
  ) => {
    startTransition(() => {
      navigateTo(targetPath);
      setAdminSubTab(subTab);
    });
    if (targetTab !== 'customer') {
      safeSessionStorage.setItem('sabay-staff-active-tab', targetTab);
      if (subTab) {
        safeSessionStorage.setItem('sabay-staff-subtab', subTab);
      } else {
        safeSessionStorage.removeItem('sabay-staff-subtab');
      }
    } else {
      safeSessionStorage.removeItem('sabay-staff-active-tab');
      safeSessionStorage.removeItem('sabay-staff-subtab');
      safeStorage.removeItem('sabay-staff-active-tab');
      safeStorage.removeItem('sabay-staff-subtab');
    }
  }, [navigateTo]);

  const handleStaffLogout = useCallback(() => {
    void sessionAuth.logout();
    setIsStaff(false);
    navigateTo('/', { replace: true });
  }, [navigateTo]);

  // Clean legacy loyalty storage keys from client browsers
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (key && key.startsWith('google-points-')) {
            localStorage.removeItem(key);
          }
        }
      }
    } catch (_e) {
      // Safe fallback for strict sandboxes/iOS Private Mode
    }
  }, []);

  useEffect(() => {
    if (isStaff) {
      sessionAuth.verify().then(isValid => {
        if (!isValid) {
          sessionAuth.clear();
          setIsStaff(false);
          navigateTo('/', { replace: true });
        }
      });
    }
  }, [isStaff, navigateTo]);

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

  // Hidden backdoor hotkey for non-staff to access the staff login gate securely
  useAdminHotkey({ ctrl: true, shift: true, key: 'l' }, useCallback(() => {
    if (!isStaff) {
      handleStaffTabSwitch('/admin?tab=stats', 'admin', 'stats');
    }
  }, [isStaff, handleStaffTabSwitch]));

  // Keyboard hotkeys for switching staff workspace tabs instantly (Ctrl+1 to Ctrl+5)
  useEffect(() => {
    if (!isStaff) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement)?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
        if (e.key === '1') {
          e.preventDefault();
          handleStaffTabSwitch('/cashier', 'cashier', 'cashier');
        } else if (e.key === '2') {
          e.preventDefault();
          handleStaffTabSwitch('/kitchen', 'kitchen');
        } else if (e.key === '3') {
          e.preventDefault();
          handleStaffTabSwitch('/admin?tab=stats', 'admin', 'stats');
        } else if (e.key === '4') {
          e.preventDefault();
          handleStaffTabSwitch('/', 'customer');
        } else if (e.key === '5') {
          e.preventDefault();
          handleStaffTabSwitch('/admin?tab=eod', 'admin', 'eod');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isStaff, handleStaffTabSwitch]);

  const {
    menuItems, categories, tables, ingredients, reservations,
    minSpend, promoCombo, operatingHours, isOpen, isRestDay,
    isReservableOnlyNow, restDays, customerNotice, servicePaused,
    popularItemIds, analytics, loading, systemVersion,
    handleToggleMenuItemAvailability, handleAddReservation, handleAdjustIngredientStock,
  } = useRestaurantData();

  const {
    orders, offlineQueue, isSyncing, syncProgressMsg, isNetworkOnline,
    handlePlaceOrder, handleForceSync,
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
        onLanguageChange={handleLanguageChange}
        onStaffTabSwitch={handleStaffTabSwitch}
        onStaffLogout={handleStaffLogout}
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
                <h2 className="text-2xl font-serif font-black text-white tracking-wide mt-2">沙貝管理後台獨立驗證門戶</h2>
                <p className="text-xs text-white/50 max-w-xs mx-auto">
                  本頁面為管理階層專屬之獨立防護選單。已與顧客共用選單安全防禦硬化，防止任何未授權之側錄、入侵或探測。
                </p>
              </div>
              <ErrorBoundary fallbackTitle="員工登入門戶載入異常" fallbackMessage="安全驗證門戶載入遇到問題，請點擊下方按鈕重試。">
                <Suspense fallback={<ViewLoadingFallback />}>
                  <StaffLoginGate
                    defaultRole={activeTab === 'kitchen' ? 'kitchen' : activeTab === 'cashier' ? 'cashier' : 'admin'}
                    onLoginSuccess={(role) => {
                      const resolvedRole: StaffRole = role || sessionAuth.getRole();
                      setIsStaff(true);
                      setStaffRole(resolvedRole);
                      resumeOfflineQueue();
                      // 若原造訪路徑在角色權限內（如直接開 /kitchen 或 /cashier），留駐原路徑；否則導向角色預設工作台
                      if (canStaffRoleAccessTab(resolvedRole, activeTab)) {
                        const targetPath = activeTab === 'admin'
                          ? `/admin?tab=${adminSubTab || 'stats'}`
                          : `/${activeTab}`;
                        handleStaffTabSwitch(targetPath, activeTab, activeTab === 'admin' ? (adminSubTab || 'stats') : activeTab === 'cashier' ? 'cashier' : undefined);
                      } else {
                        const def = getDefaultPathForStaffRole(resolvedRole);
                        handleStaffTabSwitch(def.path, def.tab, def.subTab);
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
              <ErrorBoundary fallbackTitle="系統視圖載入異常" fallbackMessage="視圖載入遇到問題，請點擊下方按鈕重試。">
                <Suspense fallback={<ViewLoadingFallback />}>
                  <StaffPortalContainer
                    activeTab={activeTab as 'kitchen' | 'admin' | 'cashier'}
                    lang={lang}
                    adminSubTab={adminSubTab}
                    setAdminSubTab={setAdminSubTab}
                    onStaffLogout={handleStaffLogout}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          )
        ) : (
          <div>
            <ErrorBoundary fallbackTitle="顧客前台載入異常" fallbackMessage="前台點餐畫面載入遇到問題，請點擊下方按鈕重試。">
              <Suspense fallback={<ViewLoadingFallback />}>
                <CustomerOrderView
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

function OrderDataConsumerWrapper({
  activeTab,
  setActiveTab,
  navigateTo,
}: {
  activeTab: 'customer' | 'kitchen' | 'admin' | 'cashier';
  setActiveTab: React.Dispatch<React.SetStateAction<'customer' | 'kitchen' | 'admin' | 'cashier'>>;
  navigateTo: (path: string, options?: { replace?: boolean }) => void;
}) {
  const { handleUpdateTableStatus, fetchData, menuItems, syncActive } = useRestaurantData();

  return (
    <OrderDataProvider
      activeTab={activeTab}
      menuItems={menuItems}
      handleUpdateTableStatus={handleUpdateTableStatus}
      onRefreshData={fetchData}
      syncActive={syncActive}
    >
      <TableStatusSync />
      <AppContent
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        navigateTo={navigateTo}
      />
    </OrderDataProvider>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'customer' | 'kitchen' | 'admin' | 'cashier'>(() => {
    if (typeof window === 'undefined') return 'customer';
    const normalizedPath = normalizePathname(window.location.pathname);
    const fromPath = getTabFromPath(normalizedPath);
    if (fromPath !== 'customer') return fromPath;
    if (normalizedPath === '/' && !window.location.search) {
      try {
        if (sessionAuth.isAuthenticated()) {
          const savedTab =
            safeSessionStorage.getItem('sabay-staff-active-tab') ||
            safeStorage.getItem('sabay-staff-active-tab');
          if (savedTab === 'admin' || savedTab === 'cashier' || savedTab === 'kitchen') {
            const savedSubTab =
              safeSessionStorage.getItem('sabay-staff-subtab') ||
              safeStorage.getItem('sabay-staff-subtab');
            const restoredPath = savedTab === 'admin'
              ? (savedSubTab ? `/admin?tab=${savedSubTab}` : '/admin')
              : `/${savedTab}`;
            window.history.replaceState({}, '', restoredPath);
            return savedTab;
          }
        }
      } catch { /* ignore */ }
    }
    return 'customer';
  });

  useEffect(() => {
    const handlePopState = () => {
      setActiveTab(getTabFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = useCallback((path: string, options?: { replace?: boolean }) => {
    if (options?.replace) {
      window.history.replaceState({}, '', path);
    } else {
      window.history.pushState({}, '', path);
    }
    setActiveTab(getTabFromPath(path));
  }, []);

  return (
    <RestaurantDataProvider activeTab={activeTab}>
      <OrderDataConsumerWrapper
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        navigateTo={navigateTo}
      />
    </RestaurantDataProvider>
  );
}
