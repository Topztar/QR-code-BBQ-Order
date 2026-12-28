import type { User } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId || 'ai-studio-sabaythaibbqtabl-84418196-9d0c-459c-bced-ddc424dfba07';

const isEmulatorMode = (import.meta as any).env?.VITE_USE_FIREBASE_EMULATOR === 'true';

let appInstance: any = null;
let appInitPromise: Promise<any> | null = null;

export async function getFirebaseApp(): Promise<any> {
  if (appInstance) return appInstance;
  if (appInitPromise) return appInitPromise;
  appInitPromise = (async () => {
    const { initializeApp } = await import('firebase/app');
    appInstance = initializeApp(firebaseConfig);
    return appInstance;
  })().catch((err) => {
    appInitPromise = null;
    throw err;
  });
  return appInitPromise;
}

// 🤖 Firebase App Check (Lazily initialized only when protected write/API requests need a token)
let appCheckInstance: any = null;
let appCheckInitPromise: Promise<any> | null = null;

export const appCheck: any = null;

export async function ensureAppCheck(): Promise<any> {
  if (typeof window === 'undefined') return null;
  if (appCheckInstance) return appCheckInstance;
  if (appCheckInitPromise) return appCheckInitPromise;

  appCheckInitPromise = (async () => {
    const host = location.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '10.0.2.2' || isEmulatorMode || (import.meta as any).env?.DEV) {
      // @ts-ignore
      self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    }
    const recaptchaSiteKey = (window as any).__FIREBASE_APPCHECK_KEY__ || (import.meta as any).env?.VITE_RECAPTCHA_SITE_KEY;
    if (!recaptchaSiteKey) return null;

    try {
      const [app, { initializeAppCheck, ReCaptchaEnterpriseProvider }] = await Promise.all([
        getFirebaseApp(),
        import('firebase/app-check'),
      ]);
      appCheckInstance = initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
      console.log('[Firebase AppCheck] Initialized successfully with ReCaptchaEnterpriseProvider');
      return appCheckInstance;
    } catch (err) {
      console.warn('[Firebase AppCheck] Initialization skipped or debug fallback active:', err);
      return null;
    }
  })().catch(() => {
    appCheckInitPromise = null;
    return null;
  });

  return appCheckInitPromise;
}

export async function getAppCheckTokenSafe(timeoutMs: number = 2500): Promise<string | null> {
  const instance = await ensureAppCheck();
  if (!instance) return null;
  const { getToken } = await import('firebase/app-check');
  const tokenPromise = getToken(instance, false);
  const timeoutPromise = new Promise<{ token: string }>((_, reject) =>
    setTimeout(() => reject(new Error(`AppCheck getToken timeout (${timeoutMs}ms)`)), timeoutMs)
  );
  const res = await Promise.race([tokenPromise, timeoutPromise]);
  return res?.token || null;
}

let firestoreInstance: Firestore | null = null;
let firestoreModulePromise: Promise<typeof import('firebase/firestore')> | null = null;
let firestoreInitPromise: Promise<Firestore | null> | null = null;

export async function getFirestoreModule(): Promise<typeof import('firebase/firestore')> {
  if (!firestoreModulePromise) {
    firestoreModulePromise = import('firebase/firestore');
  }
  return firestoreModulePromise;
}

export function getFirestoreDbSync(): Firestore | null {
  return firestoreInstance;
}

// Helper to check indexedDB availability to prevent Firestore cache boot failures in sandboxed iframes and iOS WebKit Private Browsing
const checkIndexedDB = (): boolean => {
  try {
    if (typeof window === 'undefined' || !('indexedDB' in window) || !window.indexedDB) {
      return false;
    }
    // Safari Private Browsing / strict sandboxes throw SecurityError on open() synchronously
    const probeReq = window.indexedDB.open('__sabay_idb_probe__');
    probeReq.onsuccess = (e) => {
      try {
        const probeDb = (e.target as any).result;
        probeDb?.close();
        window.indexedDB.deleteDatabase('__sabay_idb_probe__');
      } catch (_) {}
    };
    probeReq.onerror = (e) => {
      // Prevent unhandled error event bubbling
      e.preventDefault?.();
    };
    return true;
  } catch (err) {
    console.warn('[Firebase] IndexedDB probe blocked (WebKit/Private Mode/Sandbox):', err);
    return false;
  }
};

const isIOSSafari = typeof navigator !== 'undefined' && (
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1) ||
  /CriOS|FxiOS/.test(navigator.userAgent)
);

// Check if multi-tab coordination (BroadcastChannel) is supported
const isBroadcastChannelSupported = typeof window !== 'undefined' && 'BroadcastChannel' in window;

export async function getFirestoreDb(): Promise<Firestore | null> {
  if (firestoreInstance) return firestoreInstance;
  if (firestoreInitPromise) return firestoreInitPromise;

  firestoreInitPromise = (async () => {
    const [
      app,
      {
        initializeFirestore,
        persistentLocalCache,
        persistentMultipleTabManager,
        persistentSingleTabManager,
        memoryLocalCache,
        connectFirestoreEmulator,
        getFirestore,
        doc,
        getDocFromCache,
      },
    ] = await Promise.all([getFirebaseApp(), getFirestoreModule()]);

    let instance: Firestore;
    try {
      if (isEmulatorMode) {
        // 🛡️ 模擬器環境強制使用記憶體快取，隔離生產環境 IndexedDB 髒資料與 Mutation Queue 衝突
        // 同時啟用 experimentalForceLongPolling: true 防止 Named DB 在 Emulator WebChannel 發生 ca9/b815 斷言風暴
        instance = initializeFirestore(app, {
          localCache: memoryLocalCache(),
          experimentalForceLongPolling: true,
        }, FIRESTORE_DATABASE_ID);

        connectFirestoreEmulator(instance, 'localhost', 8080);
        console.log('[Firebase] Connected to Local Firestore Emulator (Port 8080) with memoryLocalCache + longPolling.');
      } else if (isIOSSafari) {
        // 🛡️ iOS WebKit 安全防護：直通 memoryLocalCache，完全免疫 IndexedDB Web Lock 死鎖、孤兒租約與配額例外
        console.log('[Firebase] iOS Safari / WKWebView detected. Enforcing safe memoryLocalCache.');
        instance = initializeFirestore(app, {
          localCache: memoryLocalCache()
        }, FIRESTORE_DATABASE_ID);
      } else if (checkIndexedDB()) {
        try {
          // Desktop / Android: BroadcastChannel supported -> multi-tab; fallback -> single-tab
          const tabManager = isBroadcastChannelSupported
            ? persistentMultipleTabManager()
            : persistentSingleTabManager({});

          instance = initializeFirestore(app, {
            localCache: persistentLocalCache({
              tabManager,
              cacheSizeBytes: 100 * 1024 * 1024
            })
          }, FIRESTORE_DATABASE_ID);
        } catch (cacheErr: any) {
          console.warn('[Firebase Cache] Persistent cache setup failed. Degrading to memoryLocalCache:', cacheErr);
          instance = initializeFirestore(app, {
            localCache: memoryLocalCache()
          }, FIRESTORE_DATABASE_ID);
        }
      } else {
        // IndexedDB completely unavailable / restricted
        try {
          instance = initializeFirestore(app, {
            localCache: memoryLocalCache()
          }, FIRESTORE_DATABASE_ID);
        } catch {
          instance = getFirestore(app, FIRESTORE_DATABASE_ID);
        }
      }
    } catch (error: any) {
      if (error?.code === 'failed-precondition') {
        // Firestore already initialized (e.g. strict mode double-render), directly use it
        instance = getFirestore(app, FIRESTORE_DATABASE_ID);
      } else {
        console.warn('[Firebase] Firestore initialization cache fallback or double-init check:', error);
        try {
          // IndexedDB 鎖定或孤兒租約：安全降級至記憶體快取
          instance = initializeFirestore(app, {
            localCache: memoryLocalCache()
          }, FIRESTORE_DATABASE_ID);
          console.error('[FinOps Alert] Downgraded to memoryLocalCache due to IndexedDB failure. Cache miss rate may spike!');
        } catch (err: any) {
          if (err?.code !== 'failed-precondition') {
            console.error('[Firebase] Critical fallback initialization failed:', err);
          }
          instance = getFirestore(app, FIRESTORE_DATABASE_ID);
        }
      }
    }

    firestoreInstance = instance;

    // Asynchronous probe to detect and quietly handle latent IndexedDB SecurityError / QuotaExceededError in WebKit
    if (typeof window !== 'undefined' && !isEmulatorMode) {
      setTimeout(async () => {
        try {
          const probeDoc = doc(instance, '_system', 'probe');
          await getDocFromCache(probeDoc).catch((e: any) => {
            // Document not existing in cache is normal ('unavailable'); catch actual storage security/quota errors
            if (e?.name === 'SecurityError' || e?.name === 'QuotaExceededError') {
              console.warn('[Firebase Cache Probe] IndexedDB storage quota or security constraint detected:', e);
            }
          });
        } catch {
          // Benign probe failure
        }
      }, 100);
    }

    return firestoreInstance;
  })().catch((err) => {
    firestoreInitPromise = null;
    console.error('[Firebase] Failed to lazily initialize Firestore:', err);
    return null;
  });

  return firestoreInitPromise;
}

if (isEmulatorMode) {
  // Auth emulator will be connected lazily when auth is requested
  console.log('[Firebase] Running in emulator mode.');
}

let authInstance: any = null;

const getLazyAuth = async () => {
  if (authInstance) return authInstance;
  const [app, { getAuth, connectAuthEmulator }] = await Promise.all([
    getFirebaseApp(),
    import('firebase/auth'),
  ]);
  authInstance = getAuth(app);
  if (isEmulatorMode) {
    try {
      connectAuthEmulator(authInstance, 'http://localhost:9099', { disableWarnings: true });
      console.log('[Firebase] Connected to Local Auth (9099) Emulator.');
    } catch (emuErr) {
      console.warn('[Firebase] Auth Emulator connection warning:', emuErr);
    }
  }
  return authInstance;
};

export const authenticateFirebaseCustomToken = async (token: string) => {
  if (!token) return;
  try {
    const { signInWithCustomToken } = await import('firebase/auth');
    const auth = await getLazyAuth();
    // 🛡️ 不再早期返回：允許過期 Token 重新簽入，防止 F5 重載後 auth 過期導致 permission-denied 循環
    await signInWithCustomToken(auth, token);
    console.log('[Firebase Auth] Authenticated staff with Custom Token successfully!');
  } catch (err) {
    console.warn('[Firebase Auth] Custom Token login failed:', err);
  }
};

/**
 * 等待 Firebase Auth 狀態恢復（F5 重載後 SDK 從 IndexedDB 自動恢復）
 * 超時 3 秒保底，避免離線或 IndexedDB 損壞時永久阻塞
 */
export const ensureFirebaseAuthReady = async (timeoutMs = 3000): Promise<User | null> => {
  const auth = await getLazyAuth();
  if (!auth) return null;
  if (auth.currentUser) return auth.currentUser;
  try {
    await Promise.race([
      auth.authStateReady(),
      new Promise((resolve) => setTimeout(resolve, timeoutMs))
    ]);
  } catch (e) {
    console.warn('[Firebase Auth] authStateReady wait failed:', e);
  }
  return auth.currentUser;
};

// 🛡️ 生產環境預設啟用即時同步，Bootstrap API 仍可動態覆蓋此值
// 注意：舊有 `isEmulatorMode` 判斷已移除，避免生產環境冷啟動時監聽器停擺長達 10-30s
let syncEnabled = true;

export const isFirebaseSyncEnabled = () => syncEnabled;

export const stopFirebaseSync = async () => {
  syncEnabled = false;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('firebase_sync_changed', { detail: { syncEnabled: false } }));
  }
  console.log('[Firebase Sync] Firebase network synchronization is STOPPED (disableNetwork omitted to preserve manual queries).');
};

export const startFirebaseSync = async () => {
  syncEnabled = true;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('firebase_sync_changed', { detail: { syncEnabled: true } }));
  }
  try {
    const existingDb = getFirestoreDbSync();
    if (existingDb) {
      const { enableNetwork } = await getFirestoreModule();
      await enableNetwork(existingDb);
    }
    console.log('[Firebase Sync] Firebase network synchronization is ENABLED.');
  } catch (err) {
    console.warn('[Firebase Sync] Error enabling network:', err);
  }
};

// 🚀 Firebase Performance Monitoring (僅限員工端視圖按需動態載入，避免顧客手機觸發 CORB 與外部遙測請求)
let perfInitialized = false;
export function initFirebasePerformance(): void {
  if (perfInitialized) return;
  if (typeof window === 'undefined' || !(import.meta as any).env?.PROD || isEmulatorMode) return;
  perfInitialized = true;
  Promise.all([getFirebaseApp(), import('firebase/performance')])
    .then(([app, { getPerformance }]) => {
      try {
        getPerformance(app);
        console.log('[Firebase Performance] Initialized Core Web Vitals monitoring.');
      } catch (_err) {}
    })
    .catch(() => {
      perfInitialized = false;
    });
}

