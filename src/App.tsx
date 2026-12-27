import { useState, useEffect, Suspense, useCallback, startTransition } from 'react';
import type { StaffRole } from '@sabay/shared';
import type { Language } from './types';
import { safeStorage, safeSessionStorage } from './lib/safeStorage';
import { sessionAuth } from './lib/sessionAuth';
import { useAdminHotkey } from './hooks/useAdminHotkey';
import { resilientLazy } from './lib/resilientLazy';
import { ViewLoadingFallback } from './components/common/ViewLoadingFallback';
import type { AdminSubTab } from './components/layout/AppNavbar';
import { CustomerAppShell } from './components/CustomerAppShell';

// Re-export resilientLazy for backwards compatibility; delegates to React.lazy( in ./lib/resilientLazy
export { resilientLazy };

const StaffLoginGate = resilientLazy(() => import('./components/StaffLoginGate').then(m => ({ default: m.StaffLoginGate })));
const StaffAppShell = resilientLazy(() => import('./components/StaffAppShell'));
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
            const restoredPath =
              savedTab === 'admin'
                ? savedSubTab
                  ? `/admin?tab=${savedSubTab}`
                  : '/admin'
                : `/${savedTab}`;
            window.history.replaceState({}, '', restoredPath);
            return savedTab;
          }
        }
      } catch { /* ignore */ }
    }
    return 'customer';
  });

  const [lang, setLang] = useState<Language>(() => {
    try {
      const stored = safeStorage.getItem('sabay-language');
      return (stored as Language) || 'zh';
    } catch {
      return 'zh';
    }
  });

  const handleLanguageChange = useCallback((newLang: Language) => {
    setLang(newLang);
    safeStorage.setItem('sabay-language', newLang);
  }, []);

  const [adminSubTab, setAdminSubTab] = useState<AdminSubTab | undefined>(() => {
    try {
      const urlSubTab =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('tab')
          : null;
      const validSubTabs = [
        'stats',
        'orders',
        'inventory',
        'menu',
        'members',
        'cashier',
        'printer',
        'options',
        'notifications',
        'eod',
        'terminal',
      ];
      if (urlSubTab && validSubTabs.includes(urlSubTab)) return urlSubTab as AdminSubTab;
      const stored =
        safeSessionStorage.getItem('sabay-staff-subtab') ||
        safeStorage.getItem('sabay-staff-subtab');
      if (stored && validSubTabs.includes(stored)) return stored as AdminSubTab;
    } catch { /* ignore */ }
    return undefined;
  });

  const [isStaff, setIsStaff] = useState<boolean>(() => sessionAuth.isAuthenticated());
  const [staffRole, setStaffRole] = useState<StaffRole>(() => sessionAuth.getRole());

  useEffect(() => {
    const handlePopState = () => {
      setActiveTab(getTabFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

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
    } catch {
      // Safe fallback for strict sandboxes/iOS Private Mode
    }
  }, []);

  const navigateTo = useCallback((path: string, options?: { replace?: boolean }) => {
    if (options?.replace) {
      window.history.replaceState({}, '', path);
    } else {
      window.history.pushState({}, '', path);
    }
    setActiveTab(getTabFromPath(path));
  }, []);

  const handleStaffTabSwitch = useCallback(
    (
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
    },
    [navigateTo]
  );

  const handleStaffLogout = useCallback(() => {
    void sessionAuth.logout();
    setIsStaff(false);
    navigateTo('/', { replace: true });
  }, [navigateTo]);

  // Hidden backdoor hotkey for non-staff to access the staff login gate securely
  useAdminHotkey(
    { ctrl: true, shift: true, key: 'l' },
    useCallback(() => {
      if (!isStaff) {
        handleStaffTabSwitch('/admin?tab=stats', 'admin', 'stats');
      }
    }, [isStaff, handleStaffTabSwitch])
  );

  if (activeTab === 'customer' && !isStaff) {
    return (
      <CustomerAppShell
        lang={lang}
        onLanguageChange={handleLanguageChange}
        staffRole={staffRole}
        setActiveTab={setActiveTab}
        setAdminSubTab={setAdminSubTab}
        navigateTo={navigateTo}
        onStaffTabSwitch={handleStaffTabSwitch}
        onStaffLogout={handleStaffLogout}
        CustomerOrderViewComponent={CustomerOrderView}
      />
    );
  }

  return (
    <Suspense fallback={<ViewLoadingFallback />}>
      <StaffAppShell
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        adminSubTab={adminSubTab}
        setAdminSubTab={setAdminSubTab}
        lang={lang}
        onLanguageChange={handleLanguageChange}
        isStaff={isStaff}
        setIsStaff={setIsStaff}
        staffRole={staffRole}
        setStaffRole={setStaffRole}
        navigateTo={navigateTo}
        onStaffTabSwitch={handleStaffTabSwitch}
        onStaffLogout={handleStaffLogout}
        StaffLoginGateComponent={StaffLoginGate}
        CustomerOrderViewComponent={CustomerOrderView}
      />
    </Suspense>
  );
}
