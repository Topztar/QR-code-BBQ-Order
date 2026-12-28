import { safeStorage, safeSessionStorage, clearStaffSessionTokens } from './safeStorage';

let _cachedAppCheckToken: string | null = null;
let _appCheckTokenExpiry: number = 0;
let _appCheckTokenInFlight: Promise<string | null> | null = null;

/** @internal Reset module-level App Check cache for isolated unit tests */
export function resetAppCheckCacheForTests(): void {
  _cachedAppCheckToken = null;
  _appCheckTokenExpiry = 0;
  _appCheckTokenInFlight = null;
}

export const getAuthHeader = async (opts: { skipAuth?: boolean; skipAppCheck?: boolean } = {}) => {
  const headers: Record<string, string> = {};
  if (!opts.skipAuth) {
    // 嚴格以 sessionStorage 為優先（避免殘留舊 localStorage Token 覆蓋剛登入的新 Session）
    const token =
      safeSessionStorage.getItem('sabay_jwt_token') ||
      safeSessionStorage.getItem('staff_token') ||
      safeStorage.getItem('sabay_jwt_token');
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  const hasAppCheckKey =
    typeof window !== 'undefined' &&
    Boolean((window as any).__FIREBASE_APPCHECK_KEY__ || (import.meta as any).env?.VITE_RECAPTCHA_SITE_KEY);

  if (!opts.skipAppCheck && hasAppCheckKey) {
    const now = Date.now();
    // If we have a valid unexpired token, reuse it directly
    if (_cachedAppCheckToken && now <= _appCheckTokenExpiry) {
      headers['X-Firebase-AppCheck'] = _cachedAppCheckToken;
    } else if (now > _appCheckTokenExpiry) {
      if (!_appCheckTokenInFlight) {
        _appCheckTokenInFlight = (async () => {
          try {
            // Lazily load Firebase App Check only when a protected/write API request actually runs
            const { getAppCheckTokenSafe } = await import('./firebase');
            const token = await getAppCheckTokenSafe(2500);
            if (token) {
              _cachedAppCheckToken = token;
              _appCheckTokenExpiry = Date.now() + 55 * 60 * 1000;
              return token;
            }
            return null;
          } catch (err) {
            console.warn('App Check Token 獲取超時或失敗 (暫緩重試 60 秒，軟性放行):', err);
            // Back off for 60 seconds so subsequent requests don't repeatedly block
            _appCheckTokenExpiry = Date.now() + 60 * 1000;
            return null;
          } finally {
            _appCheckTokenInFlight = null;
          }
        })();
      }
      const token = await _appCheckTokenInFlight;
      if (token) {
        headers['X-Firebase-AppCheck'] = token;
      }
    }
  }
  return headers;
};

export const apiFetch = async (url: string, options: any = {}) => {
  const method = (options.method || 'GET').toUpperCase();
  const isPublicGet = method === 'GET' && /^\/api\/(bootstrap|store-status|menu|categories|settings\/version)/.test(url);
  const skipAuth = options.skipAuth ?? (isPublicGet && !options.forceAuth && !/[?&]fresh=/.test(url));

  // 🛡️ Global timeout controller starts BEFORE getAuthHeader to guarantee bounded execution on iOS WebKit
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs || 20000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // ⚡ 公開 GET (bootstrap/store-status/menu) 不等待 reCAPTCHA App Check：
    // 後端 requireAppCheck 為軟性放行，iOS WebKit (Safari/Firefox, ITP) 取得 token 常耗時數秒，阻塞菜單首載
    const authHeaders = await getAuthHeader({ skipAuth, skipAppCheck: isPublicGet && !options.forceAuth });
    const headers = {
      'Content-Type': 'application/json',
      ...options.headers,
      ...authHeaders,
    };
    const sentAuthHeader = typeof headers['Authorization'] === 'string' ? headers['Authorization'] : '';
    const sentToken = sentAuthHeader.startsWith('Bearer ') ? sentAuthHeader.slice(7).trim() : '';

    let signal = controller.signal;
    if (options.signal) {
      if (typeof (AbortSignal as any).any === 'function') {
        signal = (AbortSignal as any).any([options.signal, controller.signal]);
      } else if (options.signal.aborted) {
        controller.abort();
      } else {
        options.signal.addEventListener('abort', () => controller.abort(), { once: true });
      }
    }

    const response = await fetch(url, { ...options, headers, signal });

    // 🛡️ 區分 401 (認證失效) 與 403 (權限不足/規則拒絕)
    if (response.status === 401) {
      // 僅當「發出請求時的 Token」與「目前分頁最新 Token」完全一致時才清除並廣播登出，
      // 防止登入前殘留的背景請求遲到回傳 401 誤殺剛登入成功的新工作階段！
      const currentToken =
        safeSessionStorage.getItem('sabay_jwt_token') ||
        safeSessionStorage.getItem('staff_token') ||
        safeStorage.getItem('sabay_jwt_token') ||
        '';
      if (sentToken && sentToken === currentToken) {
        clearStaffSessionTokens();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sabay_auth_expired', { detail: { url, status: 401 } }));
        }
      }
    } else if (response.status === 403) {
      // 403 Forbidden: 憑證有效但操作被拒 (如權限不符或業務規則限制)，保留憑證不觸發無限登出迴圈
      console.warn(`[apiFetch] 403 Forbidden for ${url}. Preserving staff session (permission/rule constraint).`);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sabay_permission_denied', { detail: { url, status: 403, message: '權限不足 (Insufficient permissions)' } }));
      }
    }

    return response;
  } finally {
    clearTimeout(timeoutId);
  }
};
