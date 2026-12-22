// ============================================================================
// ⚠️ ARCHITECTURE DIRECTIVE: LOCAL DEVELOPMENT / MOCK SERVER ONLY
// ============================================================================
// This server is strictly used for local development (`npm run dev`) and Vite HMR.
// Production runtime is hosted on Firebase Cloud Functions Gen 2 (/functions/src/)
// and Firebase Hosting as defined in firebase.json.
// ============================================================================

import 'dotenv/config';

if (process.env.NODE_ENV === 'production' && !process.env.SERVE_STATIC && !process.env.CI) {
  console.error('FATAL: server.ts is the local mock dev server and MUST NOT be run in production. Use Firebase Cloud Functions.');
  process.exit(1);
}

import express from 'express';
import path from 'path';
import { doc, deleteDoc, setDoc } from 'firebase/firestore';
import { createServer as createViteServer } from 'vite';
import { Order, Ingredient, MenuItem, Category, TableConfig, OperatingHourSlot, Reservation } from './src/types';
import { triggerRealCashDrawer } from './hardware/printerDriver';
import { sendReservationNotifications } from './functions/src/services/notification';
import { getTaiwanDateString } from './src/utils/dateUtils';

import { initFirebaseStorage, gcsBucket, app, PORT } from './src/server/init';
import { setupMiddleware, createRateLimiter } from './src/server/middleware';
import { registerOrdersRoutes } from './src/server/routes/orders';
import { registerPrinterRoutes } from './src/server/routes/printer';
import { registerImagesRoutes } from './src/server/routes/images';
import { registerMenuRoutes } from './src/server/routes/menu';
import { registerTablesRoutes } from './src/server/routes/tables';
import { registerStaffRoutes } from './src/server/routes/staff';
import { registerInventoryRoutes } from './src/server/routes/inventory';
import { registerMembersRoutes } from './src/server/routes/members';
import { registerSettingsRoutes } from './src/server/routes/settings';
import { createInitialLocalServerState, getMimeTypeFromExt } from './src/server/seedData';
import {
  calculatePromoDiscountForState,
  validateReservationBookingForState,
  syncTableStatusesWithTodayReservationsForState,
  cleanupUnlistedReservationDataForState,
  isStoreOpenForState,
  sanitizeMenu,
  checkAndRestoreSoldOutMenuItemsForState,
} from './src/server/stateHelpers';
import { initLocalClientFirestore, loadStateFromFirestore } from './src/server/firestoreSync';
import { createDiskPersistenceController } from './src/server/diskPersistence';

initFirebaseStorage();

const webpMetadata = { contentType: 'image/webp', cacheControl: 'public, max-age=31536000, immutable' };
const avifMetadata = { contentType: 'image/avif', cacheControl: 'public, max-age=31536000, immutable' };
export { webpMetadata, avifMetadata };

const orderRateLimiter = createRateLimiter(15, 60 * 1000, '訂單提交');
const reservationRateLimiter = createRateLimiter(10, 60 * 1000, '預約提交');
const ratingRateLimiter = createRateLimiter(15, 60 * 1000, '訂單評價');

setupMiddleware(app);

const state = createInitialLocalServerState();
export const printerStateManager = state.printerStateManager;

export function calculatePromoDiscount(items: any[]): number {
  return calculatePromoDiscountForState(state, items);
}

// Never touch the real production Firestore project from unit tests unless FIRESTORE_EMULATOR_HOST is configured.
const IS_TEST_ENV = (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) && !process.env.FIRESTORE_EMULATOR_HOST;
const DISABLE_FIREBASE_SYNC = process.env.DISABLE_FIREBASE_SYNC === 'true' || process.env.CI === 'true' || IS_TEST_ENV;
const firestoreDb = initLocalClientFirestore(DISABLE_FIREBASE_SYNC);

const { saveStateToDisk, loadStateFromDisk } = createDiskPersistenceController(state, () => firestoreDb);

const checkAndRestoreSoldOutMenuItems = () => checkAndRestoreSoldOutMenuItemsForState(state, saveStateToDisk);
const syncTableStatusesWithTodayReservations = () => syncTableStatusesWithTodayReservationsForState(state);
const cleanupUnlistedReservationData = () => cleanupUnlistedReservationDataForState(state);
const isStoreOpen = (ts?: number, isRes?: boolean) => isStoreOpenForState(state, ts, isRes);

async function initializeState() {
  const loadedFromFirestore = await loadStateFromFirestore(firestoreDb, state);
  if (!loadedFromFirestore) {
    loadStateFromDisk();
  }
  checkAndRestoreSoldOutMenuItems();
  cleanupUnlistedReservationData();
  syncTableStatusesWithTodayReservations();
  saveStateToDisk();
}

// --- Modular Route Registrations ---
registerPrinterRoutes(app, {
  getLivePrinterIp: () => printerStateManager.getPrinterIp(),
  setLivePrinterIp: (ip: string) => printerStateManager.setPrinterIp(ip),
  getLiveStaffPin: () => state.liveStaffPin,
  setLiveStaffPin: (pin: string) => { state.liveStaffPin = pin; },
  getLivePrinterSettings: () => printerStateManager.getAllSettings(),
  getPrintLogs: () => state.printLogs,
  setPrintLogs: (logs: any[]) => { state.printLogs = logs; },
  getPromoNotifications: () => state.promoNotifications,
  saveStateToDisk,
});

registerImagesRoutes(app, {
  getGcsBucket: () => gcsBucket,
  getMimeTypeFromExt,
});

registerMenuRoutes(app, {
  getLiveMenu: () => state.liveMenu,
  setLiveMenu: (menu: MenuItem[]) => { state.liveMenu = menu; },
  getLiveCategories: () => state.liveCategories,
  setLiveCategories: (cats: Category[]) => { state.liveCategories = cats; },
  getLiveOptionRules: () => state.liveOptionRules,
  setLiveOptionRules: (rules: any[]) => { state.liveOptionRules = rules; },
  getLivePromoCombo: () => state.livePromoCombo,
  setLivePromoCombo: (combo: any) => { state.livePromoCombo = combo; },
  getLivePromoCombos: () => state.livePromoCombos,
  setLivePromoCombos: (combos: any[]) => { state.livePromoCombos = combos; },
  checkAndRestoreSoldOutMenuItems,
  sanitizeMenu,
  saveStateToDisk,
});

registerTablesRoutes(app, {
  getLiveTables: () => state.liveTables,
  setLiveTables: (tables: TableConfig[]) => { state.liveTables = tables; },
  getLiveReservations: () => state.liveReservations,
  setLiveReservations: (resList: Reservation[]) => { state.liveReservations = resList; },
  getLiveOrders: () => state.liveOrders,
  setLiveOrders: (orders: Order[]) => { state.liveOrders = orders; },
  getLiveNotificationSettings: () => state.liveNotificationSettings,
  getFirestoreDb: () => firestoreDb,
  getTableCheckoutTimeouts: () => state.tableCheckoutTimeouts,
  getLiveTakeoutSeq: () => state.liveTakeoutSeq,
  setLiveTakeoutSeq: (seq: number) => { state.liveTakeoutSeq = seq; },
  getLastTakeoutDate: () => state.lastTakeoutDate,
  setLastTakeoutDate: (d: string) => { state.lastTakeoutDate = d; },
  syncTableStatusesWithTodayReservations,
  cleanupUnlistedReservationData,
  validateReservationBooking: (date, time, count, tbl, override, id) =>
    validateReservationBookingForState(state, date, time, count, tbl, override, id),
  sendReservationNotifications: (resObj, opts) => sendReservationNotifications(resObj, opts),
  saveStateToDisk,
  reservationRateLimiter,
  setDoc,
  doc,
  deleteDoc,
});

registerStaffRoutes(app, {
  getLiveStaffPin: () => state.liveStaffPin,
  setLiveStaffPin: (pin: string) => { state.liveStaffPin = pin; },
  clearTestData: () => {
    state.liveOrders.length = 0;
    state.liveReservations.length = 0;
    state.inventoryLogs.length = 0;
    state.printLogs.length = 0;
    state.promoNotifications.length = 0;
    state.liveTables = state.liveTables.map((t) => ({ ...t, status: 'available', preservedFor: '' }));
    state.liveTakeoutSeq = 0;
    if (process.env.RESET_PIN_ON_CLEAR === 'true') {
      state.liveStaffPin = '070718';
    }
  },
  saveStateToDisk,
});

registerInventoryRoutes(app, {
  getLiveIngredients: () => state.liveIngredients,
  setLiveIngredients: (ings: Ingredient[]) => { state.liveIngredients = ings; },
  getInventoryLogs: () => state.inventoryLogs,
  setInventoryLogs: (logs: any[]) => { state.inventoryLogs = logs; },
  saveStateToDisk,
});

registerMembersRoutes(app, {
  getLiveMembers: () => state.liveMembers,
  setLiveMembers: (mems: any[]) => { state.liveMembers = mems; },
  getLiveMemberPointsRatio: () => state.liveMemberPointsRatio,
  saveStateToDisk,
});

registerOrdersRoutes(app, {
  getLiveOrders: () => state.liveOrders,
  setLiveOrders: (orders: Order[]) => { state.liveOrders = orders; },
  getLiveTables: () => state.liveTables,
  getLiveMenu: () => state.liveMenu,
  getLiveCategories: () => state.liveCategories,
  getLiveReservations: () => state.liveReservations,
  getLivePrinterIp: () => printerStateManager.getPrinterIp(),
  getLivePrinterSettings: () => printerStateManager.getAllSettings(),
  getPrintLogs: () => state.printLogs,
  getFirestoreDb: () => firestoreDb,
  isStoreOpen: () => isStoreOpen(),
  getTaiwanDateString: () => getTaiwanDateString(),
  calculatePromoDiscount: (items: any[]) => calculatePromoDiscount(items),
  triggerCashDrawerOpen: (settings: any) => triggerRealCashDrawer(settings),
  saveStateToDisk,
  orderRateLimiter,
  ratingRateLimiter,
  getLiveIngredients: () => state.liveIngredients,
  getInventoryLogs: () => state.inventoryLogs,
  getLiveStaffPin: () => state.liveStaffPin,
  getLiveOperatingHours: () => state.liveOperatingHours,
  getLiveRestDays: () => state.liveRestDays,
  getLiveServicePaused: () => state.liveServicePaused,
});

registerSettingsRoutes(app, {
  getLiveMinSpendPerPerson: () => state.liveMinSpendPerPerson,
  setLiveMinSpendPerPerson: (val: number) => { state.liveMinSpendPerPerson = val; },
  getLiveOperatingHours: () => state.liveOperatingHours,
  setLiveOperatingHours: (slots: OperatingHourSlot[]) => { state.liveOperatingHours = slots; },
  getLiveRestDays: () => state.liveRestDays,
  setLiveRestDays: (days: string[]) => { state.liveRestDays = days; },
  isStoreOpen: () => isStoreOpen(),
  getLiveCustomerNotice: () => state.liveCustomerNotice,
  setLiveCustomerNotice: (notice: string) => { state.liveCustomerNotice = notice; },
  getLiveServicePaused: () => state.liveServicePaused,
  setLiveServicePaused: (paused: boolean) => { state.liveServicePaused = paused; },
  getPromoNotifications: () => state.promoNotifications,
  getLiveSystemVersion: () => state.liveSystemVersion,
  setLiveSystemVersion: (ver: string) => { state.liveSystemVersion = ver; },
  getLivePopularItemIds: () => state.livePopularItemIds,
  setLivePopularItemIds: (ids: string[]) => { state.livePopularItemIds = ids; },
  getLiveMemberConfig: () => ({
    pointsRatio: state.liveMemberPointsRatio,
    vipThreshold: state.liveMemberVipThreshold,
    vipDiscountRate: state.liveMemberVipDiscountRate,
    enablePointsDiscount: state.liveMemberEnablePointsDiscount,
    pointsRedeemRate: state.liveMemberPointsRedeemRate,
    rewards: state.liveMemberRewards,
  }),
  setLiveMemberConfig: (cfg) => {
    if (cfg.pointsRatio !== undefined) state.liveMemberPointsRatio = cfg.pointsRatio;
    if (cfg.vipThreshold !== undefined) state.liveMemberVipThreshold = cfg.vipThreshold;
    if (cfg.vipDiscountRate !== undefined) state.liveMemberVipDiscountRate = cfg.vipDiscountRate;
    if (cfg.enablePointsDiscount !== undefined) state.liveMemberEnablePointsDiscount = cfg.enablePointsDiscount;
    if (cfg.pointsRedeemRate !== undefined) state.liveMemberPointsRedeemRate = cfg.pointsRedeemRate;
    if (cfg.rewards !== undefined) state.liveMemberRewards = cfg.rewards;
  },
  getLiveNotificationSettings: () => state.liveNotificationSettings,
  setLiveNotificationSettings: (settings: any) => { state.liveNotificationSettings = settings; },
  getLiveMenu: () => state.liveMenu,
  getLiveCategories: () => state.liveCategories,
  getLiveTables: () => state.liveTables,
  getLivePromoCombo: () => state.livePromoCombo,
  getLiveIngredients: () => state.liveIngredients,
  getLiveReservations: () => state.liveReservations,
  getLiveOrders: () => state.liveOrders,
  getPrinterIp: () => printerStateManager.getPrinterIp(),
  checkAndRestoreSoldOutMenuItems,
  syncTableStatusesWithTodayReservations,
  getTaiwanDateString: () => getTaiwanDateString(),
  saveStateToDisk,
  isFirebaseSyncEnabled: () => !DISABLE_FIREBASE_SYNC,
});

async function main() {
  try {
    await initializeState();

    const takeoutResetTimer = setInterval(() => {
      const today = getTaiwanDateString();
      if (state.lastTakeoutDate && today !== state.lastTakeoutDate) {
        state.liveTakeoutSeq = 0;
        state.lastTakeoutDate = today;
        saveStateToDisk();
      }
    }, 10000);
    takeoutResetTimer.unref();

    const upcomingResTimer = setInterval(() => {
      try {
        const prevStatuses = new Map(state.liveReservations.map((r) => [r.id, r.status]));
        syncTableStatusesWithTodayReservations();
        const changed = state.liveReservations.some(
          (res) => res.status === 'upcoming' && prevStatuses.get(res.id) === 'confirmed'
        );
        if (changed) {
          saveStateToDisk();
          if (firestoreDb) {
            state.liveReservations.forEach((res) => {
              if (res.status === 'upcoming' && prevStatuses.get(res.id) === 'confirmed') {
                setDoc(doc(firestoreDb, 'reservations', res.id), res).catch((fsErr) =>
                  console.error('[Firebase] Failed to auto-sync upcoming reservation status:', fsErr)
                );
              }
            });
          }
        }
      } catch (checkErr) {
        console.error('[Reservation Auto-Check Error]', checkErr);
      }
    }, 15000);
    upcomingResTimer.unref();

    const menuRestoreTimer = setInterval(() => {
      try {
        checkAndRestoreSoldOutMenuItems();
      } catch (menuErr) {
        console.error('[Menu Auto-Restore Check Error]', menuErr);
      }
    }, 15000);
    menuRestoreTimer.unref();
  } catch (err) {
    console.error('[Sabay Server] Failed to initialize state on boot, falling back to disk:', err);
    loadStateFromDisk();
  }

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found', timestamp: Date.now() });
  });

  const isDistBuild = typeof __filename !== 'undefined' && __filename.includes('dist');
  const isStaticMode = process.env.SERVE_STATIC === 'true' || process.env.CI === 'true' || isDistBuild;
  if (!isStaticMode) {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        maxAge: '1d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  if (!isTest || process.env.START_SERVER === 'true') {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[Sabay Server] Sabay Grilled BBQ System Running on URL http://localhost:${PORT}`);
    });
  }
}

main().catch((err) => {
  console.error('[Sabay Server] Error during bootup:', err);
});
