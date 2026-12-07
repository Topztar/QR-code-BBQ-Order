import { PRINTER_CONSTANTS, evaluateStoreSchedule, getTaipeiTimeComponents } from '@sabay/shared';
import express from 'express';
import { Firestore } from 'firebase-admin/firestore';
import { Bucket } from '@google-cloud/storage';
import * as crypto from 'crypto';
import {
  processMenuItemSoldOut,
  evaluateStoreScheduleFromData,
  cachedMenu,
  cachedCategories,
  CACHE_TTL_MS,
  setCachedMenu,
  setCachedCategories,
  sanitizePublicImageUrl,
  createGetCachedSettings,
  setCachedSettings,
  setCachedServicePause,
} from '../helpers';
import { verifyStaffToken } from '../auth';
import { invalidateTablesCache, maskPreservedForPublic } from './tables';

// ============================================================
// BOOTSTRAP 路由模組
// ============================================================

type RouteRegister = (path: string, ...handlers: express.RequestHandler[]) => void;

export interface RouteContext {
  db: Firestore;
  storageBucket: Bucket;
  requireStaffAuth: express.RequestHandler;
  createRateLimiter: (max: number, windowMs: number, name: string) => express.RequestHandler;
  sendErrorResponse: (res: express.Response, error: any, ctx?: string) => void;
}

interface BootstrapCacheEntry {
  payload: any;
  etag: string;
  timestamp: number;
  isOpen: boolean;
  isRestDay: boolean;
  isReservableOnlyNow: boolean;
  nextTransitionAtMs: number | null;
}

let cachedPublicBootstrap: BootstrapCacheEntry | null = null;
let cachedStaffBootstrap: BootstrapCacheEntry | null = null;
let cachedStoreStatusMenu: { docs: any[]; timestamp: number } | null = null;
const BOOTSTRAP_CACHE_TTL_MS = 180 * 1000; // 3 minutes in-memory TTL to eliminate read storms
const STAFF_BOOTSTRAP_CACHE_TTL_MS = 45 * 1000; // 45 seconds in-memory TTL for staff management portal
export const STORE_STATUS_CACHE_TTL_MS = 15 * 1000; // 15 seconds in-memory TTL to eliminate /api/store-status read storms

function computeWeakEtag(payload: any): string {
  return `W/"${crypto.createHash('md5').update(JSON.stringify(payload)).digest('hex').substring(0, 16)}"`;
}

/**
 * Re-evaluates schedule open/close state on a cached bootstrap entry against current `nowMs`
 * with zero Firestore reads so crossing a boundary (e.g. 17:29 -> 17:30) never serves stale `isOpen`.
 */
function syncCachedBootstrapSchedule(entry: BootstrapCacheEntry, nowMs: number): BootstrapCacheEntry {
  const liveSchedule = evaluateStoreSchedule(
    {
      operatingHours: entry.payload?.operatingHours?.slots || [],
      restDays: entry.payload?.operatingHours?.restDays || [],
      servicePaused: entry.payload?.servicePaused?.servicePaused || false,
    },
    nowMs
  );

  if (
    liveSchedule.isOpen !== entry.isOpen ||
    liveSchedule.isRestDay !== entry.isRestDay ||
    liveSchedule.isReservableOnlyNow !== entry.isReservableOnlyNow ||
    liveSchedule.nextTransitionAtMs !== entry.nextTransitionAtMs
  ) {
    entry.payload = {
      ...entry.payload,
      operatingHours: {
        ...entry.payload.operatingHours,
        isOpen: liveSchedule.isOpen,
        isRestDay: liveSchedule.isRestDay,
        isReservableOnlyNow: liveSchedule.isReservableOnlyNow,
        nextTransitionAtMs: liveSchedule.nextTransitionAtMs,
      },
    };
    entry.isOpen = liveSchedule.isOpen;
    entry.isRestDay = liveSchedule.isRestDay;
    entry.isReservableOnlyNow = liveSchedule.isReservableOnlyNow;
    entry.nextTransitionAtMs = liveSchedule.nextTransitionAtMs;
    entry.etag = computeWeakEtag(entry.payload);
  }

  return entry;
}

/**
 * ⚡ 主動清除公開與管理員 Bootstrap 快取
 * 當管理員新增/修改/刪除菜單品項、分類、桌位或營業設定時調用
 */
export function invalidatePublicBootstrapCache() {
  cachedPublicBootstrap = null;
  cachedStaffBootstrap = null;
  cachedStoreStatusMenu = null;
  setCachedMenu(null);
  setCachedCategories(null);
  setCachedSettings(null);
  setCachedServicePause(null);
  invalidateTablesCache();
}

/**
 * ⚡ 僅清除桌位相關快取 (保留 60s 溫熱的菜單、分類、系統設定快取)
 * 供內用下單、結帳等高頻桌位狀態異動調用，避免每次下單都重讀 104 筆菜單 + 10 筆分類
 */
export function invalidateTablesOnlyCache() {
  cachedPublicBootstrap = null;
  cachedStaffBootstrap = null;
  invalidateTablesCache();
}

export function registerBootstrapRoutes(app: express.Application, ctx: RouteContext) {
  const { db, storageBucket, requireStaffAuth, createRateLimiter, sendErrorResponse } = ctx;
  const _storageBucket = storageBucket; // alias for unused var
  const _createRateLimiter = createRateLimiter; // alias for unused var
  const getCachedSettings = createGetCachedSettings(db);

  // 雙路徑路由包裝器
  const get: RouteRegister = (routePath, ...handlers) => app.get([`/api${routePath}`, routePath], ...handlers);
  const post: RouteRegister = (routePath, ...handlers) => app.post([`/api${routePath}`, routePath], ...handlers);
  const put: RouteRegister = (routePath, ...handlers) => app.put([`/api${routePath}`, routePath], ...handlers);
  const del: RouteRegister = (routePath, ...handlers) => app.delete([`/api${routePath}`, routePath], ...handlers);

  get('/bootstrap', async (req, res) => {
    try {
      const wantsFresh = Boolean(req?.query?.fresh);
      const hasAuthHeader = Boolean(req?.headers?.authorization);
      res.setHeader('Vary', 'Authorization');
      res.setHeader(
        'Cache-Control',
        hasAuthHeader || wantsFresh
          ? 'private, no-cache, no-store, must-revalidate'
          : 'public, max-age=60, s-maxage=180, stale-while-revalidate=600'
      );
      const nowMs = Date.now();
      const todayStr = getTaipeiTimeComponents(nowMs).dateStr;

      let isStaffRequest = false;
      const authHeader = req?.headers?.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.split('Bearer ')[1]?.trim();
        if (token) {
          const check = await verifyStaffToken(db, token);
          if (check.valid) {
            isStaffRequest = true;
          }
        }
      }

      if (!isStaffRequest && !wantsFresh && cachedPublicBootstrap && (nowMs - cachedPublicBootstrap.timestamp < BOOTSTRAP_CACHE_TTL_MS)) {
        const synced = syncCachedBootstrapSchedule(cachedPublicBootstrap, nowMs);
        res.setHeader('ETag', synced.etag);
        if (req.headers['if-none-match'] === synced.etag) {
          return res.status(304).end();
        }
        return res.json({
          ...synced.payload,
          serverNowMs: nowMs,
          nextTransitionAtMs: synced.nextTransitionAtMs,
          operatingHours: {
            ...synced.payload.operatingHours,
            serverNowMs: nowMs,
          },
        });
      }

      // 🔄 Post-mutation read-your-writes: staff `?fresh=1` bypasses the per-instance memory cache
      // (invalidation only clears the instance that handled the write; other instances may hold stale data)
      // wantsFresh is computed at start of handler above
      if (isStaffRequest && !wantsFresh && cachedStaffBootstrap && (nowMs - cachedStaffBootstrap.timestamp < STAFF_BOOTSTRAP_CACHE_TTL_MS)) {
        const synced = syncCachedBootstrapSchedule(cachedStaffBootstrap, nowMs);
        res.setHeader('ETag', synced.etag);
        res.setHeader('Vary', 'Authorization');
        res.setHeader('Cache-Control', 'private, max-age=0, no-cache');
        if (req.headers['if-none-match'] === synced.etag) {
          return res.status(304).end();
        }
        return res.json({
          ...synced.payload,
          serverNowMs: nowMs,
          nextTransitionAtMs: synced.nextTransitionAtMs,
          operatingHours: {
            ...synced.payload.operatingHours,
            serverNowMs: nowMs,
          },
        });
      }
      
      const now = new Date();

      const categoriesPromise: Promise<any[]> =
        !wantsFresh && cachedCategories && (nowMs - cachedCategories.timestamp < CACHE_TTL_MS)
          ? Promise.resolve(cachedCategories.data)
          : db.collection('categories')
              .select('id', 'name', 'showOnCustomerPage', 'orderIndex')
              .get()
              .then((snap) => {
                const list = snap.docs
                  .map((doc) => {
                    const d = doc.data() as any;
                    return { ...d, id: d.id ?? doc.id };
                  })
                  .sort((a, b) => {
                    const idxA = typeof a.orderIndex === 'number' && Number.isFinite(a.orderIndex) ? a.orderIndex : 999999;
                    const idxB = typeof b.orderIndex === 'number' && Number.isFinite(b.orderIndex) ? b.orderIndex : 999999;
                    return idxA !== idxB ? idxA - idxB : String(a.id ?? '').localeCompare(String(b.id ?? ''));
                  });
                setCachedCategories({ data: list, timestamp: nowMs });
                return list;
              });

      const menuPromise: Promise<any[]> =
        !wantsFresh && cachedMenu && (nowMs - cachedMenu.timestamp < CACHE_TTL_MS)
          ? Promise.resolve(cachedMenu.data)
          : db.collection('menu')
              .select('id', 'category', 'name', 'price', 'image', 'thumbnailUrl', 'avifUrl', 'avifThumbnailUrl', 'description', 'available', 'isSetMeal', 'requiredSaucesOption', 'hasNoodlesOption', 'hasCoconutsMilkOption', 'containsBeef', 'containsPork', 'containsSeafood', 'isNotSpicy', 'customAddOns', 'recipe', 'orderIndex', 'isTakeoutAvailable', 'soldOutAt', 'soldOutType', 'soldOutDate', 'trackInventory', 'inventoryCount', 'stockStatus')
              .get()
              .then((snap) => {
                const rawItems = snap.docs.map((doc) => {
                  const d = doc.data() as any;
                  return {
                    id: d.id ?? doc.id,
                    category: d.category ?? 'uncategorized',
                    name: d.name ?? { zh: '' },
                    price: typeof d.price === 'number' ? d.price : 0,
                    image: d.image ?? '',
                    thumbnailUrl: d.thumbnailUrl ?? '',
                    avifUrl: d.avifUrl ?? '',
                    avifThumbnailUrl: d.avifThumbnailUrl ?? '',
                    description: d.description ?? { zh: '' },
                    available: !!d.available || !!d.isAvailable, // fallback for legacy, but map to available
                    soldOutType: d.soldOutType || (d.available || d.isAvailable ? 'none' : 'permanent'),
                    soldOutDate: d.soldOutDate ?? null,
                    isSetMeal: !!d.isSetMeal,
                    requiredSaucesOption: !!d.requiredSaucesOption,
                    hasNoodlesOption: !!d.hasNoodlesOption,
                    hasCoconutsMilkOption: !!d.hasCoconutsMilkOption,
                    containsBeef: !!d.containsBeef,
                    containsPork: !!d.containsPork,
                    containsSeafood: !!d.containsSeafood,
                    isNotSpicy: !!d.isNotSpicy,
                    customAddOns: d.customAddOns ?? [],
                    recipe: d.recipe ?? [],
                    orderIndex: typeof d.orderIndex === 'number' ? d.orderIndex : 0,
                    isTakeoutAvailable: d.isTakeoutAvailable !== false,
                    soldOutAt: d.soldOutAt ?? null,
                    trackInventory: !!d.trackInventory,
                    inventoryCount: d.trackInventory ? (typeof d.inventoryCount === 'number' ? d.inventoryCount : 0) : null,
                    stockStatus: d.stockStatus || (d.available ? 'AVAILABLE' : 'SOLD_OUT'),
                    _docId: doc.id,
                  };
                });
                const processed = rawItems
                  .map((item: any) => {
                    const p = processMenuItemSoldOut(item, now);
                    delete p._docId;
                    return p;
                  })
                  .sort((a: any, b: any) => {
                    const idxA = typeof a.orderIndex === 'number' && Number.isFinite(a.orderIndex) ? a.orderIndex : 999999;
                    const idxB = typeof b.orderIndex === 'number' && Number.isFinite(b.orderIndex) ? b.orderIndex : 999999;
                    return idxA !== idxB ? idxA - idxB : String(a.id ?? '').localeCompare(String(b.id ?? ''));
                  });
                setCachedMenu({ data: processed, timestamp: nowMs });
                return processed;
              });

      const settingsPromise: Promise<any> = !wantsFresh
        ? getCachedSettings()
        : db.collection('settings').doc('system').get().then((snap) => {
            const data = snap.data() || {};
            setCachedSettings({ data, timestamp: nowMs });
            return data;
          });

      const [
        processedCategories,
        rawProcessedItems,
        tablesSnap,
        sysData,
        ingredientsSnap,
        reservationsSnap
      ] = await Promise.all([
        categoriesPromise,
        menuPromise,
        db.collection('tables').select('id', 'qrCodeUrl', 'status', 'cleaningStartedAt', 'maxCapacity', 'positionX', 'positionY', 'preservedFor', 'preservedSource', 'mergedWith').get(),
        settingsPromise,
        isStaffRequest 
          ? db.collection('ingredients').select('id', 'name', 'stock', 'minThreshold', 'unit').get()
          : Promise.resolve({ docs: [] }),
        isStaffRequest
          ? db.collection('reservations').select('id', 'customerName', 'phone', 'notes', 'createdAt', 'seatedAt', 'guestCount', 'tableNumber', 'date', 'time', 'status', 'reservationNo').where('date', '>=', todayStr).limit(100).get()
          : Promise.resolve({ docs: [] })
      ]);

      // 🧹 顧客端 payload 過濾畸形/內嵌 base64 圖片，避免 bootstrap 膨脹 (員工端保留原值以免編輯時覆寫)
      const processedItems = isStaffRequest
        ? rawProcessedItems
        : rawProcessedItems.map((item: any) => ({
            ...item,
            image: sanitizePublicImageUrl(item.image),
            thumbnailUrl: sanitizePublicImageUrl(item.thumbnailUrl),
            avifUrl: sanitizePublicImageUrl(item.avifUrl),
            avifThumbnailUrl: sanitizePublicImageUrl(item.avifThumbnailUrl),
          }));

      const tables = tablesSnap.docs.map(doc => {
        const tb = { ...(doc.data() as any) };
        if (tb.status === 'cleaning') {
          let cleaningStartMs = tb.cleaningStartedAt ? new Date(tb.cleaningStartedAt).getTime() : 0;
          if (!cleaningStartMs || isNaN(cleaningStartMs)) {
            cleaningStartMs = nowMs - (16 * 60 * 1000);
          }
          if (nowMs - cleaningStartMs >= 15 * 60 * 1000) {
            tb.status = 'available';
            tb.cleaningStartedAt = null;
          }
        }
        if (!isStaffRequest && tb.preservedFor) {
          tb.preservedFor = maskPreservedForPublic(tb.preservedFor);
        }
        return tb;
      });

      const schedule = evaluateStoreScheduleFromData(sysData, nowMs);

      const responsePayload = {
        menu: processedItems,
        categories: processedCategories,
        tables,
        operatingHours: {
          slots: sysData.liveOperatingHours || [],
          restDays: sysData.liveRestDays || [],
          isOpen: schedule.isOpen,
          isRestDay: schedule.isRestDay,
          isReservableOnlyNow: schedule.isReservableOnlyNow,
          nextTransitionAtMs: schedule.nextTransitionAtMs,
        },
        customerNotice: { notice: sysData.liveCustomerNotice || '' },
        promoCombo: sysData.livePromoCombo || { enabled: false, requiredQty: 0, discountAmount: 0, eligibleItemIds: [] },
        popularItemIds: sysData.livePopularItemIds || [],
        minSpend: { minSpend: sysData.liveMinSpendPerPerson ?? 200 },
        membersConfig: {
          pointsRatio: sysData.liveMemberPointsRatio ?? 20,
          vipThreshold: sysData.liveMemberVipThreshold ?? 1000,
          vipDiscountRate: sysData.liveMemberVipDiscountRate ?? 0.9,
          enablePointsDiscount: sysData.liveMemberEnablePointsDiscount ?? true,
          pointsRedeemRate: sysData.liveMemberPointsRedeemRate ?? 1,
          rewards: sysData.liveMemberRewards || []
        },
        servicePaused: { servicePaused: sysData.liveServicePaused || false },
        ...(isStaffRequest ? { printerConfig: { ip: sysData.livePrinterIp || PRINTER_CONSTANTS.DEFAULT_IP } } : {}),
        ingredients: ingredientsSnap.docs.map(doc => doc.data()),
        reservations: reservationsSnap.docs.map(doc => doc.data()),
        version: sysData.liveSystemVersion || sysData.version || '1.0.1',
        isFirebaseSyncEnabled: true
      };

      // 🚀 ETag 快取協商 (304 Not Modified): 減少重複序列化與頻寬消耗 (不含每毫秒變動的 serverNowMs)
      const etag = computeWeakEtag(responsePayload);

      const cacheEntry: BootstrapCacheEntry = {
        payload: responsePayload,
        etag,
        timestamp: Date.now(),
        isOpen: schedule.isOpen,
        isRestDay: schedule.isRestDay,
        isReservableOnlyNow: schedule.isReservableOnlyNow,
        nextTransitionAtMs: schedule.nextTransitionAtMs,
      };

      if (!isStaffRequest) {
        cachedPublicBootstrap = cacheEntry;
      } else {
        cachedStaffBootstrap = cacheEntry;
      }

      res.setHeader('ETag', etag);
      res.setHeader('Vary', 'Authorization');

      if (isStaffRequest || hasAuthHeader || wantsFresh) {
        res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=180, stale-while-revalidate=600');
      }

      if (req.headers['if-none-match'] === etag) {
        return res.status(304).end();
      }

      res.json({
        ...responsePayload,
        serverNowMs: nowMs,
        nextTransitionAtMs: schedule.nextTransitionAtMs,
        operatingHours: {
          ...responsePayload.operatingHours,
          serverNowMs: nowMs,
        },
      });
    } catch (error) {
      console.error('Error fetching bootstrap data:', error);
      sendErrorResponse(res, error);
    }
  });

  // ============================================================
  // ⚡ 修正 3：即時動態營運狀態端點 (/api/store-status)
  // 解耦 CDN 靜態長效快取與動態高急迫性營運狀態 (售罄/暫停接單/營業開關)
  // Cache-Control: no-cache, no-store, must-revalidate (杜絕顧客因 CDN 快取延遲點到售罄餐點)
  // 兼具 15 秒記憶體快取 (STORE_STATUS_CACHE_TTL_MS)，杜絕 300+ DAU 並行掃描 menu 集合造成的讀取暴增
  // ============================================================
  get('/store-status', async (req, res) => {
    try {
      const wantsFresh = Boolean(req.query.fresh);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      const now = new Date();
      const nowMs = Date.now();
      const todayStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Taipei',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now);

      const sysDataPromise = wantsFresh
        ? db.collection('settings').doc('system').get().then(snap => snap.data() || {})
        : getCachedSettings();

      let menuItemsPromise: Promise<any[]>;
      if (!wantsFresh && cachedStoreStatusMenu && (nowMs - cachedStoreStatusMenu.timestamp < STORE_STATUS_CACHE_TTL_MS)) {
        menuItemsPromise = Promise.resolve(cachedStoreStatusMenu.docs);
      } else {
        menuItemsPromise = db.collection('menu')
          .select('id', 'available', 'soldOutType', 'soldOutDate', 'trackInventory', 'inventoryCount')
          .get()
          .then(snap => {
            const rawDocs = snap.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) }));
            cachedStoreStatusMenu = { docs: rawDocs, timestamp: nowMs };
            return rawDocs;
          });
      }

      const [sysData, menuDocs] = await Promise.all([
        sysDataPromise,
        menuItemsPromise
      ]);

      const schedule = evaluateStoreScheduleFromData(sysData, nowMs);
      const isOpen = schedule.isOpen;
      const servicePaused = schedule.isServicePaused;

      // 提取目前真實售罄的品項 ID 清單
      const soldOutItemIds: string[] = [];
      for (const d of menuDocs) {
        let available = d.available ?? d.isAvailable ?? true;
        if (d.soldOutType === 'permanent') {
          available = false;
        } else if (d.soldOutType === 'daily') {
          if (d.soldOutDate === todayStr) {
            available = false;
          } else {
            available = true;
          }
        }
        if (d.trackInventory && typeof d.inventoryCount === 'number' && d.inventoryCount <= 0) available = false;
        if (!available) soldOutItemIds.push(d.id);
      }

      res.json({
        isOpen,
        isRestDay: schedule.isRestDay,
        isReservableOnlyNow: schedule.isReservableOnlyNow,
        servicePaused,
        soldOutItemIds,
        operatingHours: sysData.liveOperatingHours || [],
        restDays: sysData.liveRestDays || [],
        serverNowMs: nowMs,
        nextTransitionAtMs: schedule.nextTransitionAtMs,
        timestamp: nowMs
      });
    } catch (error) {
      console.error('Error fetching real-time store status:', error);
      sendErrorResponse(res, error);
    }
  });
}

