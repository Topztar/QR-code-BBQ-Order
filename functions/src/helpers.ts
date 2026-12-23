import {
  PRINTER_CONSTANTS,
  evaluateStoreSchedule,
  getTaipeiTimeComponents,
  isMenuItemAvailable,
  isStoreOpenFromSchedule,
  type StoreScheduleEvaluation,
} from '@sabay/shared';
/**
 * functions/src/helpers.ts
 *
 * 共用 Helper 模組 (Phase 3 拆分)
 * 包含所有路由模組共享的工具函式、快取變數與 handler 工廠。
 */

import express from 'express';
import * as net from 'net';
import { Firestore } from 'firebase-admin/firestore';
import { Bucket } from '@google-cloud/storage';

// ============================================================
// 🗄️ 記憶體快取 (Module-level cache，隨 Cloud Function 實例存活)
// ============================================================
export interface BootstrapCacheEntry {
  payload: any;
  etag: string;
  timestamp: number;
  isOpen: boolean;
  isRestDay: boolean;
  isReservableOnlyNow: boolean;
  nextTransitionAtMs: number | null;
}

export let cachedMenu: { data: any; timestamp: number } | null = null;
export let cachedCategories: { data: any; timestamp: number } | null = null;
export let cachedSettings: { data: any; timestamp: number } | null = null;
export let cachedServicePause: { data: any; timestamp: number } | null = null;
export let cachedTablesData: { data: any; timestamp: number } | null = null;
export let cachedPublicBootstrap: BootstrapCacheEntry | null = null;
export let cachedStaffBootstrap: BootstrapCacheEntry | null = null;
export const STORE_STATUS_SUMMARY_DOC = 'store_status_summary';
export let cachedStoreStatusMenu: { docs: any[]; soldOutItemIds?: string[]; dateStr?: string; timestamp: number } | null = null;
let cachedNotificationSettings: { data: any; timestamp: number } | null = null;
export const CACHE_TTL_MS = 60 * 1000; // 60 秒

export function setCachedMenu(val: { data: any; timestamp: number } | null) { cachedMenu = val; }
export function setCachedCategories(val: { data: any; timestamp: number } | null) { cachedCategories = val; }
export function setCachedSettings(val: { data: any; timestamp: number } | null) { cachedSettings = val; }
export function setCachedServicePause(val: { data: any; timestamp: number } | null) { cachedServicePause = val; }
export function setCachedTablesData(val: { data: any; timestamp: number } | null) { cachedTablesData = val; }
export function setCachedPublicBootstrap(val: BootstrapCacheEntry | null) { cachedPublicBootstrap = val; }
export function setCachedStaffBootstrap(val: BootstrapCacheEntry | null) { cachedStaffBootstrap = val; }
export function setCachedStoreStatusMenu(val: { docs: any[]; soldOutItemIds?: string[]; dateStr?: string; timestamp: number } | null) { cachedStoreStatusMenu = val; }
export function setCachedNotificationSettings(val: { data: any; timestamp: number } | null) { cachedNotificationSettings = val; }

/**
 * Marks `settings/store_status_summary` dirty (0 reads, 1 lightweight write) and clears
 * in-memory cache so the very next `/api/store-status` request on ANY Cloud Functions
 * instance rebuilds fresh `soldOutItemIds` with strict Read-Your-Writes consistency,
 * while avoiding N-way `menu` scan fan-out during batch updates.
 */
export async function markStoreStatusSummaryDirty(db: Firestore): Promise<void> {
  setCachedStoreStatusMenu(null);
  try {
    await db.collection('settings').doc(STORE_STATUS_SUMMARY_DOC).set(
      {
        dateStr: '',
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('[StoreStatusSummary] Failed to mark summary dirty:', err);
  }
}

/**
 * Computes sold-out menu item IDs for the given Taipei date and persists the
 * compact summary to `settings/store_status_summary` so `/api/store-status`
 * reads 1 document instead of scanning the full `menu` collection.
 */
export async function syncStoreStatusSummary(
  db: Firestore,
  todayStrOverride?: string
): Promise<string[]> {
  const nowMs = Date.now();
  const todayStr = todayStrOverride || getTaipeiTimeComponents(nowMs).dateStr;
  const snap = await db.collection('menu')
    .select('id', 'available', 'soldOutType', 'soldOutDate', 'trackInventory', 'inventoryCount')
    .get();
  const rawDocs = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as any) }));
  const soldOutItemIds: string[] = [];
  for (const d of rawDocs) {
    if (!isMenuItemAvailable(d, todayStr).available) {
      soldOutItemIds.push(d.id);
    }
  }
  setCachedStoreStatusMenu({ docs: rawDocs, soldOutItemIds, dateStr: todayStr, timestamp: nowMs });
  await db.collection('settings').doc(STORE_STATUS_SUMMARY_DOC).set(
    {
      soldOutItemIds,
      dateStr: todayStr,
      updatedAt: new Date(nowMs).toISOString(),
      version: 1,
    },
    { merge: true }
  );
  return soldOutItemIds;
}

export function invalidateTablesCache() {
  cachedTablesData = null;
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

// ============================================================
// 🔧 getCachedSettings — 60 秒 TTL 快取系統設定
// ============================================================
export function createGetCachedSettings(db: Firestore) {
  return async function getCachedSettings() {
    const nowMs = Date.now();
    if (cachedSettings && (nowMs - cachedSettings.timestamp < CACHE_TTL_MS)) {
      return cachedSettings.data;
    }
    const doc = await db.collection('settings').doc('system').get();
    cachedSettings = { data: doc.data() || {}, timestamp: nowMs };
    return cachedSettings.data;
  };
}

// ============================================================
// 🔔 getCachedNotificationSettings — 60 秒 TTL 快取通知設定 (儲存於 secrets/notifications)
// ============================================================
export function createGetCachedNotificationSettings(db: Firestore) {
  return async function getCachedNotificationSettings() {
    const nowMs = Date.now();
    if (cachedNotificationSettings && (nowMs - cachedNotificationSettings.timestamp < CACHE_TTL_MS)) {
      return cachedNotificationSettings.data;
    }
    const doc = await db.collection('secrets').doc('notifications').get();
    cachedNotificationSettings = { data: doc.data() || {}, timestamp: nowMs };
    return cachedNotificationSettings.data;
  };
}

// ============================================================
// 🕐 isStoreOpenFromData / evaluateStoreScheduleFromData — SSOT 排程判斷 (@sabay/shared)
// ============================================================
export function evaluateStoreScheduleFromData(
  sysData: any,
  timestamp?: number,
  isReservation: boolean = false
): StoreScheduleEvaluation {
  return evaluateStoreSchedule(sysData, timestamp ?? Date.now(), { isReservation });
}

export function isStoreOpenFromData(sysData: any, timestamp?: number, isReservation: boolean = false): boolean {
  return isStoreOpenFromSchedule(sysData, timestamp, isReservation);
}

// ============================================================
// 🖨️ sendToNetworkPrinter — 透過 TCP Socket 傳送 ESC/POS 指令
// ============================================================
export async function sendToNetworkPrinter(
  host: string,
  port: number = 9100,
  data: string,
  timeoutMs: number = 4000
): Promise<{ success: boolean; log: string }> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let isSettled = false;
    const cleanup = () => {
      socket.removeAllListeners();
      if (!socket.destroyed) {
        socket.destroy();
      }
    };

    socket.setTimeout(timeoutMs);

    socket.on('connect', () => {
      socket.write(Buffer.from(data, 'utf-8'), (err) => {
        if (isSettled) return;
        isSettled = true;
        cleanup();
        if (err) {
          resolve({ success: false, log: `傳送失敗: ${err.message}` });
        } else {
          socket.end();
          resolve({ success: true, log: `已傳送 ${data.length} 位元組至網路印表機 ${host}:${port}` });
        }
      });
    });

    socket.on('timeout', () => {
      if (isSettled) return;
      isSettled = true;
      cleanup();
      resolve({ success: false, log: `網路連線逾時 (${timeoutMs}ms) (${host}:${port}) - 印表機可能已離線或網路中斷` });
    });

    socket.on('error', (err) => {
      if (isSettled) return;
      isSettled = true;
      cleanup();
      resolve({ success: false, log: `Socket 錯誤: ${err.message}` });
    });

    socket.on('close', () => {
      cleanup();
    });

    try {
      socket.connect(port, host);
    } catch (err: any) {
      if (isSettled) return;
      isSettled = true;
      cleanup();
      resolve({ success: false, log: `Socket 連線例外: ${err.message}` });
    }
  });
}

// ============================================================
// 🖨️ probePrinterTcpReachability — 測試網路出單機 TCP 連線可達性 (Port 9100)
// ============================================================
export interface PrinterTcpProbeResult {
  reachable: boolean;
  ip: string;
  port: number;
  simulated: false;
  error?: string;
  timestamp: string;
}

export function probePrinterTcpReachability(
  ip: string,
  port: number = PRINTER_CONSTANTS.DEFAULT_PORT,
  timeoutMs: number = PRINTER_CONSTANTS.CONNECTION_TIMEOUT_MS
): Promise<PrinterTcpProbeResult> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let completed = false;

    socket.setTimeout(timeoutMs);

    const cleanUp = () => {
      socket.removeAllListeners();
      if (!socket.destroyed) {
        socket.destroy();
      }
    };

    const finish = (reachable: boolean, error?: string) => {
      if (completed) return;
      completed = true;
      cleanUp();
      const payload: PrinterTcpProbeResult = {
        reachable,
        ip,
        port,
        simulated: false,
        timestamp: new Date().toISOString(),
      };
      if (error !== undefined) {
        payload.error = error;
      }
      resolve(payload);
    };

    socket.on('connect', () => finish(true));
    socket.on('error', (err) => finish(false, err.message));
    socket.on('timeout', () => finish(false, 'Network connection timeout (ETIMEDOUT) - Socket destroyed'));
    socket.on('close', () => cleanUp());

    try {
      socket.connect(port, ip);
    } catch (err: any) {
      finish(false, err?.message || 'Failed to initiate TCP connection');
    }
  });
}

// ============================================================
// 🔐 createHandleSavePrinterIp — Printer IP 儲存 handler 工廠
// ============================================================
export function createHandleSavePrinterIp(db: Firestore): express.RequestHandler {
  return async (req, res) => {
    const { ip } = req.body;
    const targetIp = String(ip || PRINTER_CONSTANTS.DEFAULT_IP);
    try {
      const systemRef = db.collection('settings').doc('system');
      const docSnap = await systemRef.get();
      const sysData = docSnap.data() || {};
      let currentSettings = sysData.livePrinterSettings || {};
      if (!currentSettings.kitchen) currentSettings.kitchen = {};
      if (!currentSettings.bill) currentSettings.bill = {};
      currentSettings.kitchen.ip = targetIp;
      currentSettings.bill.ip = targetIp;

      await systemRef.set({
        livePrinterIp: targetIp,
        livePrinterSettings: currentSettings
      }, { merge: true });
      setCachedSettings(null);

      res.json({ success: true, ip: targetIp });
    } catch (error) {
      res.status(500).send(error);
    }
  };
}

// ============================================================
// 🔐 createHandleSavePrinterSettings — Printer Settings handler 工廠
// ============================================================
export function createHandleSavePrinterSettings(db: Firestore): express.RequestHandler {
  return async (req, res) => {
    const { kitchen, bill } = req.body;
    try {
      const systemDoc = await db.collection('settings').doc('system').get();
      let currentSettings = systemDoc.data()?.livePrinterSettings || {};
      if (kitchen) {
        currentSettings.kitchen = { ...currentSettings.kitchen, ...kitchen };
      }
      if (bill) {
        currentSettings.bill = { ...currentSettings.bill, ...bill };
      }
      const updatePayload: Record<string, any> = { livePrinterSettings: currentSettings };
      if (kitchen?.ip && typeof kitchen.ip === 'string' && kitchen.ip.trim()) {
        updatePayload.livePrinterIp = kitchen.ip.trim();
      }
      await db.collection('settings').doc('system').set(
        updatePayload,
        { merge: true }
      );
      setCachedSettings(null);
      res.json({ success: true });
    } catch (error) {
      res.status(500).send(error);
    }
  };
}

// ============================================================
// 🧹 processMenuItemSoldOut — 消除重複的 soldOutAt 邏輯 (P2 改善 6)
// ============================================================
export function processMenuItemSoldOut(item: any, now: Date): any {
  // If inventory tracking is enabled and quantity <= 0, automatically lock as sold out
  if (item.trackInventory && typeof item.inventoryCount === 'number' && item.inventoryCount <= 0) {
    item.available = false;
    if (!item.soldOutType || item.soldOutType === 'none') {
      item.soldOutType = 'permanent';
    }
    if (!item.soldOutAt) {
      item.soldOutAt = now.toISOString();
    }
    return item;
  }

  if (item.available === false) {
    if (!item.soldOutAt) {
      item.soldOutAt = now.toISOString();
    } else if (item.soldOutType === 'daily') {
      const soldDate = new Date(item.soldOutAt);
      if (!isNaN(soldDate.getTime())) {
        // Convert soldDate to Asia/Taipei string (YYYY-MM-DD)
        const soldDateTwStr = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Taipei',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(soldDate);
        
        const nowDateTwStr = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Taipei',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(now);
        
        // If current Taiwan date is greater than the date it was sold out, it should be restored
        // (unless inventory tracking is enabled and inventory is still <= 0)
        if (nowDateTwStr > soldDateTwStr && (!item.trackInventory || (item.inventoryCount ?? 0) > 0)) {
          item.available = true;
          item.soldOutAt = null;
          item.soldOutType = 'none';
          item.soldOutDate = null;
        }
      }
    }
  } else if (item.soldOutAt) {
    item.soldOutAt = null;
  }
  return item;
}

// ============================================================
// 🔍 extractStoragePathFromUrl — 從 Firebase Storage 公開 URL 解析檔案路徑
// ============================================================
function extractStoragePathFromUrl(imageUrl: string | undefined, expectedBucketName?: string): string | null {
  if (!imageUrl || typeof imageUrl !== 'string') return null;

  // 1. Firebase Storage HTTP API format: /v0/b/<bucket>/o/<encodedPath>?...
  const fbPrefix = expectedBucketName
    ? `https://firebasestorage.googleapis.com/v0/b/${expectedBucketName}/o/`
    : `https://firebasestorage.googleapis.com/v0/b/`;

  if (imageUrl.startsWith(fbPrefix)) {
    let remainder = imageUrl.substring(fbPrefix.length);
    if (!expectedBucketName) {
      const slashIndex = remainder.indexOf('/o/');
      if (slashIndex === -1) return null;
      remainder = remainder.substring(slashIndex + 3);
    }
    const rawPath = remainder.split('?')[0];
    try {
      return decodeURIComponent(rawPath);
    } catch {
      return null;
    }
  }

  // 2. Google Cloud Storage standard URL format: https://storage.googleapis.com/<bucket>/<path>
  const gcsPrefix = expectedBucketName
    ? `https://storage.googleapis.com/${expectedBucketName}/`
    : `https://storage.googleapis.com/`;

  if (imageUrl.startsWith(gcsPrefix)) {
    let remainder = imageUrl.substring(gcsPrefix.length);
    if (!expectedBucketName) {
      const slashIndex = remainder.indexOf('/');
      if (slashIndex === -1) return null;
      remainder = remainder.substring(slashIndex + 1);
    }
    const rawPath = remainder.split('?')[0];
    try {
      return decodeURIComponent(rawPath);
    } catch {
      return null;
    }
  }

  return null;
}

// ============================================================
// 🗑️ cleanupStorageImage — 安全非同步清理 Cloud Storage 孤兒圖片
// ============================================================
export async function cleanupStorageImage(imageUrl: string | undefined, storageBucket: Bucket | any): Promise<boolean> {
  if (!imageUrl || !storageBucket) return false;

  const targetPath = extractStoragePathFromUrl(imageUrl, storageBucket.name);
  if (!targetPath) return false;

  // 🛡️ 安全防護：僅允許刪除 dishes/ 目錄下的圖片，防止路徑穿越或誤刪非餐點資源
  if (!targetPath.startsWith('dishes/')) {
    console.warn(`[Storage Cleanup] Ignored non-dish path: ${targetPath}`);
    return false;
  }

  try {
    const file = storageBucket.file(targetPath);
    await file.delete({ ignoreNotFound: true });
    console.log(`[Storage Cleanup] Successfully removed orphaned image: ${targetPath}`);
    return true;
  } catch (err: any) {
    console.warn(`[Storage Cleanup] Note: Failed to delete image (${targetPath}):`, err?.message);
    return false;
  }
}

// ============================================================
// 🗑️ cleanupMenuImages — 統一清理餐點圖片 4 種規格變體 (image, thumbnailUrl, avifUrl, avifThumbnailUrl)
// - before && !after: 刪除餐點，清理所有舊圖
// - before && after: 更新餐點，僅當新欄位有傳入 (after[field] !== undefined) 且與舊值不同時清理舊圖
// ============================================================
const MENU_IMAGE_VARIANT_FIELDS = ['image', 'thumbnailUrl', 'avifUrl', 'avifThumbnailUrl'] as const;

export async function cleanupMenuImages(
  before: Record<string, any> | null | undefined,
  after: Record<string, any> | null | undefined,
  storageBucket: Bucket | any
): Promise<void> {
  if (!before || !storageBucket) return;

  const urlsToClean: string[] = [];
  for (const field of MENU_IMAGE_VARIANT_FIELDS) {
    const oldUrl = before[field];
    if (!oldUrl || typeof oldUrl !== 'string') continue;

    if (!after) {
      urlsToClean.push(oldUrl);
    } else if (after[field] !== undefined && oldUrl !== after[field]) {
      urlsToClean.push(oldUrl);
    }
  }

  for (const url of urlsToClean) {
    await cleanupStorageImage(url, storageBucket);
  }
}

// ============================================================
// 🧹 sanitizePublicImageUrl — 公開 Payload 圖片欄位防膨脹
// 拒絕內嵌 base64 (data:) 與「把 base64 塞進 Storage 物件路徑」的畸形 URL
// (例: .../o/data%3Aimage%2Fjpeg%3Bbase64...?alt=media，單筆可達 600 KB)
// 這類值曾使 /api/bootstrap 膨脹至 ~6.5 MB，iOS 行動網路下超過 20s 逾時導致菜單無法載入
// ============================================================
const MAX_PUBLIC_IMAGE_URL_LENGTH = 2048;

export function sanitizePublicImageUrl(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  if (value.length > MAX_PUBLIC_IMAGE_URL_LENGTH) return '';
  if (value.startsWith('data:')) return '';
  if (/\/o\/data%3A/i.test(value)) return '';
  return value;
}

