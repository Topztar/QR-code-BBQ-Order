import { apiFetch } from './api';

const migrateLegacyLocalStorageToken = (): string | null => {
  try {
    const legacyToken = localStorage.getItem('sabay_jwt_token');
    const legacyAuth = localStorage.getItem('sabay-staff-auth');
    if (legacyToken) {
      sessionStorage.setItem('staff_token', legacyToken);
      sessionStorage.setItem('sabay_jwt_token', legacyToken);
      if (legacyAuth === 'true') {
        sessionStorage.setItem('sabay-staff-auth', 'true');
      }
    }
    if (legacyToken !== null || legacyAuth !== null) {
      localStorage.removeItem('sabay_jwt_token');
      localStorage.removeItem('sabay-staff-auth');
      localStorage.removeItem('staff_token');
    }
    return legacyToken;
  } catch {
    return null;
  }
};

export const sessionAuth = {
  getToken: () => {
    try {
      const sessionToken = sessionStorage.getItem('sabay_jwt_token') || sessionStorage.getItem('staff_token');
      if (sessionToken) return sessionToken;
      return migrateLegacyLocalStorageToken();
    } catch { return null; }
  },
  setToken: (token: string) => {
    try {
      // Store staff JWT in sessionStorage only so shared tablets/browsers never leak credentials across sessions
      sessionStorage.setItem('staff_token', token);
      sessionStorage.setItem('sabay_jwt_token', token);
      sessionStorage.setItem('sabay-staff-auth', 'true');
      localStorage.removeItem('sabay_jwt_token');
      localStorage.removeItem('sabay-staff-auth');
      localStorage.removeItem('staff_token');
    } catch {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sabay_auth_changed', { detail: { isAuthenticated: true } }));
    }
  },
  clear: () => {
    try {
      localStorage.removeItem('sabay_jwt_token');
      localStorage.removeItem('sabay-staff-auth');
      localStorage.removeItem('staff_token');
      localStorage.removeItem('sabay-staff-active-tab');
      localStorage.removeItem('sabay-staff-subtab');
      sessionStorage.removeItem('staff_token');
      sessionStorage.removeItem('sabay_jwt_token');
      sessionStorage.removeItem('sabay-staff-auth');
      sessionStorage.removeItem('sabay-staff-active-tab');
      sessionStorage.removeItem('sabay-staff-subtab');
    } catch {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sabay_auth_changed', { detail: { isAuthenticated: false } }));
    }
  },
  isAuthenticated: () => {
    try {
      let hasToken = !!sessionStorage.getItem('sabay_jwt_token') || !!sessionStorage.getItem('staff_token');
      let hasAuth = sessionStorage.getItem('sabay-staff-auth') === 'true';
      if (!hasToken) {
        const migrated = migrateLegacyLocalStorageToken();
        if (migrated) {
          hasToken = true;
          hasAuth = sessionStorage.getItem('sabay-staff-auth') === 'true';
        }
      }
      return hasAuth && hasToken;
    } catch { return false; }
  },
  verify: async (): Promise<boolean> => {
    if (!sessionAuth.isAuthenticated()) {
      sessionAuth.clear();
      return false;
    }
    // If device is currently offline, preserve authenticated state locally
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return true;
    }
    try {
      const res = await apiFetch('/api/staff/verify');
      if (res.ok) {
        return true;
      }
      // Only clear credentials if the server explicitly tells us the token is invalid/expired (401)
      if (res.status === 401) {
        sessionAuth.clear();
        return false;
      }
      if (res.status === 403) {
        return false;
      }
      // For transient 5xx server issues, retain existing session to prevent work disruption
      return true;
    } catch (e) {
      console.warn('Session verification network check failed, preserving local session:', e);
      return true;
    }
  }
};
