import { isValidStaffRole, type StaffRole } from '@sabay/shared';
import { apiFetch } from './api';
import {
  clearStaffSessionTokens,
  safeStorage,
  safeSessionStorage,
  getOrCreateBrowserDeviceId,
  getOrCreateTabSessionId,
} from './safeStorage';

const migrateLegacyLocalStorageToken = (): string | null => {
  try {
    const legacyToken = safeStorage.getItem('sabay_jwt_token');
    const legacyAuth = safeStorage.getItem('sabay-staff-auth');
    if (legacyToken) {
      safeSessionStorage.setItem('staff_token', legacyToken);
      safeSessionStorage.setItem('sabay_jwt_token', legacyToken);
      if (legacyAuth === 'true') {
        safeSessionStorage.setItem('sabay-staff-auth', 'true');
      }
    }
    if (legacyToken !== null || legacyAuth !== null) {
      safeStorage.removeItem('sabay_jwt_token');
      safeStorage.removeItem('sabay-staff-auth');
      safeStorage.removeItem('staff_token');
    }
    return legacyToken;
  } catch {
    return null;
  }
};

export const sessionAuth = {
  getDeviceId: () => getOrCreateBrowserDeviceId(),
  getTabId: () => getOrCreateTabSessionId(),
  getToken: () => {
    try {
      const sessionToken = safeSessionStorage.getItem('sabay_jwt_token') || safeSessionStorage.getItem('staff_token');
      if (sessionToken) return sessionToken;
      return migrateLegacyLocalStorageToken();
    } catch { return null; }
  },
  getRole: (): StaffRole => {
    try {
      const raw = safeSessionStorage.getItem('sabay_staff_role');
      return isValidStaffRole(raw) ? raw : 'admin';
    } catch {
      return 'admin';
    }
  },
  setRole: (role: StaffRole) => {
    try {
      if (isValidStaffRole(role)) {
        safeSessionStorage.setItem('sabay_staff_role', role);
      }
    } catch {}
  },
  setToken: (token: string, role?: StaffRole) => {
    try {
      // Store staff JWT in sessionStorage only so shared tablets/browsers never leak credentials across sessions
      safeSessionStorage.setItem('staff_token', token);
      safeSessionStorage.setItem('sabay_jwt_token', token);
      safeSessionStorage.setItem('sabay-staff-auth', 'true');
      if (role && isValidStaffRole(role)) {
        safeSessionStorage.setItem('sabay_staff_role', role);
      }
      safeStorage.removeItem('sabay_jwt_token');
      safeStorage.removeItem('sabay-staff-auth');
      safeStorage.removeItem('staff_token');
    } catch {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sabay_auth_changed', {
        detail: { isAuthenticated: true, role: role || sessionAuth.getRole() },
      }));
    }
  },
  clear: () => {
    clearStaffSessionTokens();
  },
  logout: async () => {
    const token = sessionAuth.getToken();
    clearStaffSessionTokens();
    if (token) {
      try {
        await fetch('/api/staff/logout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
      } catch {
        // Best-effort remote revocation; local session is already cleared
      }
    }
  },
  isAuthenticated: () => {
    try {
      let hasToken = !!safeSessionStorage.getItem('sabay_jwt_token') || !!safeSessionStorage.getItem('staff_token');
      let hasAuth = safeSessionStorage.getItem('sabay-staff-auth') === 'true';
      if (!hasToken) {
        const migrated = migrateLegacyLocalStorageToken();
        if (migrated) {
          hasToken = true;
          hasAuth = safeSessionStorage.getItem('sabay-staff-auth') === 'true';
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
        const data = await res.json().catch(() => null);
        if (data?.role && isValidStaffRole(data.role)) {
          sessionAuth.setRole(data.role);
        }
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
