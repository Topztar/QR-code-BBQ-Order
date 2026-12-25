// Safe localStorage and sessionStorage wrapper to prevent crash in sandboxed iframes or environments with disabled storage
class SafeStorage implements Storage {
  private memStore: Record<string, string> = {};
  private isAvailable: boolean;
  private storageType: 'localStorage' | 'sessionStorage';

  constructor(type: 'localStorage' | 'sessionStorage' = 'localStorage') {
    this.storageType = type;
    this.isAvailable = this.checkAvailability();
  }

  private checkAvailability(): boolean {
    try {
      const storage = window[this.storageType];
      if (!storage) return false;
      const testKey = '__storage_test__';
      storage.setItem(testKey, testKey);
      storage.removeItem(testKey);
      return true;
    } catch (_e) {
      console.warn(`[SafeStorage] ${this.storageType} is not available (likely sandboxed iframe or disabled). Falling back to in-memory store.`);
      return false;
    }
  }

  get length(): number {
    if (this.isAvailable) {
      try {
        return window[this.storageType].length;
      } catch (_e) {
        return Object.keys(this.memStore).length;
      }
    }
    return Object.keys(this.memStore).length;
  }

  clear(): void {
    if (this.isAvailable) {
      try {
        window[this.storageType].clear();
      } catch (_e) {
        // Fallback
      }
    }
    this.memStore = {};
  }

  getItem(key: string): string | null {
    if (this.isAvailable) {
      try {
        return window[this.storageType].getItem(key);
      } catch (_e) {
        return this.memStore[key] || null;
      }
    }
    return this.memStore[key] || null;
  }

  key(index: number): string | null {
    if (this.isAvailable) {
      try {
        return window[this.storageType].key(index);
      } catch (_e) {
        const keys = Object.keys(this.memStore);
        return keys[index] || null;
      }
    }
    const keys = Object.keys(this.memStore);
    return keys[index] || null;
  }

  removeItem(key: string): void {
    if (this.isAvailable) {
      try {
        window[this.storageType].removeItem(key);
      } catch (_e) {
        // Fallback
      }
    }
    delete this.memStore[key];
  }

  setItem(key: string, value: string): void {
    if (this.isAvailable) {
      try {
        window[this.storageType].setItem(key, value);
        return;
      } catch (_e) {
        // Fallback
      }
    }
    this.memStore[key] = String(value);
  }
}

export const safeStorage = new SafeStorage('localStorage');
export const safeSessionStorage = new SafeStorage('sessionStorage');

export function getOrCreateBrowserDeviceId(): string {
  const existing = safeStorage.getItem('sabay_device_id');
  if (existing) return existing;
  const generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  safeStorage.setItem('sabay_device_id', generated);
  return generated;
}

export function getOrCreateTabSessionId(): string {
  const existing = safeSessionStorage.getItem('sabay_tab_id');
  if (existing) return existing;
  const generated = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  safeSessionStorage.setItem('sabay_tab_id', generated);
  return generated;
}

export function clearStaffSessionTokens(): void {
  const keys = [
    'sabay_jwt_token',
    'sabay-staff-auth',
    'staff_token',
    'sabay_staff_role',
    'sabay-staff-active-tab',
    'sabay-staff-subtab',
  ];
  for (const key of keys) {
    safeStorage.removeItem(key);
    safeSessionStorage.removeItem(key);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sabay_auth_changed', { detail: { isAuthenticated: false } }));
  }
}
