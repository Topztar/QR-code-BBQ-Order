import { safeStorage } from './safeStorage';
import { getAuthHeader } from './api';
import { sessionAuth } from './sessionAuth';
import { getIdbItem, setIdbItem, isIndexedDbSupported } from './idbStorage';

export interface QueuedRequest {
  id: string;          // Unique request uuid/timestamp
  url: string;         // API path
  method: 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body: string;        // Stringified request payload
  description: string; // User-facing descriptive title (e.g. "送出 3 桌 5 份餐點" or "變更 2 號訂單為製作中")
  timestamp: number;   // Creation time
  retryCount?: number; // Attempt tracker for retry limits — persisted across page reloads
}

const STORAGE_KEY = 'sabay_offline_sync_queue_v1';

// In-memory synchronized cache for sub-millisecond synchronous access without main-thread blocking
let memoryQueueCache: QueuedRequest[] | null = null;

// Initialize and hydrate queue from IndexedDB on startup (runs in background)
if (typeof window !== 'undefined' && isIndexedDbSupported()) {
  getIdbItem<QueuedRequest[]>(STORAGE_KEY).then((idbQueue) => {
    if (Array.isArray(idbQueue) && idbQueue.length > 0) {
      const currentSyncQueue = getOfflineQueue();
      // Reconcile if IndexedDB contains items
      if (currentSyncQueue.length === 0 || JSON.stringify(idbQueue) !== JSON.stringify(currentSyncQueue)) {
        memoryQueueCache = idbQueue;
        try {
          safeStorage.setItem(STORAGE_KEY, JSON.stringify(idbQueue));
        } catch (_) {}
        window.dispatchEvent(new CustomEvent('offline_queue_changed', { detail: idbQueue }));
      }
    }
  }).catch((err) => {
    console.warn('[OfflineQueue] IndexedDB hydration note:', err);
  });
}

// ─── Phase A: Exponential Backoff Helper ─────────────────────────────────────
// Delays retry attempts using capped exponential backoff to prevent
// Thundering Herd when the server or network is temporarily unavailable.
// Formula: min(1000ms × 2^(retryCount-1), MAX_BACKOFF_MS)
// retryCount=1 → 1s | 2 → 2s | 3 → 4s | 4 → 8s | 5+ → capped at 30s
const MAX_BACKOFF_MS = 30_000;
const sleep = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms));
const calcBackoffMs = (retryCount: number): number =>
  Math.min(1000 * 2 ** (retryCount - 1), MAX_BACKOFF_MS);
// ─────────────────────────────────────────────────────────────────────────────

// Get current request queue with in-memory & safeStorage fallback
export function getOfflineQueue(): QueuedRequest[] {
  if (memoryQueueCache !== null) {
    return memoryQueueCache;
  }
  try {
    const raw = safeStorage.getItem(STORAGE_KEY);
    if (!raw) {
      memoryQueueCache = [];
      return [];
    }
    const parsed = JSON.parse(raw);
    memoryQueueCache = Array.isArray(parsed) ? parsed : [];
    return memoryQueueCache;
  } catch (error) {
    console.error('[OfflineQueue] Failed to parse queue from storage:', error);
    memoryQueueCache = [];
    return [];
  }
}

// Persist request queue to memory cache, safeStorage and durable IndexedDB
export function saveOfflineQueue(queue: QueuedRequest[]) {
  memoryQueueCache = [...queue];
  // 1. Synchronous fallback for immediate consistency
  try {
    safeStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch (error) {
    console.error('[OfflineQueue] Failed to write queue to safeStorage:', error);
  }
  // 2. High-capacity asynchronous IndexedDB persistence (non-blocking for UI thread)
  if (isIndexedDbSupported()) {
    setIdbItem(STORAGE_KEY, queue).catch((err) => {
      console.warn('[OfflineQueue] IndexedDB background write warning:', err);
    });
  }
}


export function addRequestToQueue(
  url: string,
  method: 'POST' | 'PUT' | 'DELETE',
  body: any,
  description: string,
  headers?: Record<string, string>
): QueuedRequest | null {
  const queue = getOfflineQueue();
  const bodyString = typeof body === 'string' ? body : JSON.stringify(body);

  let incomingClientOrderId: string | undefined;
  if (method === 'POST' && url === '/api/orders' && body && typeof body === 'object' && body.clientOrderId) {
    incomingClientOrderId = String(body.clientOrderId);
  }

  // Phase 3: Logical Duplicate Checking (Settlement Defense Barrier + clientOrderId Idempotency)
  // Prevent duplicate requests (e.g., rapid taps on "Pay" or "Complete" or duplicate clientOrderId) from piling up
  const isDuplicate = queue.some(item => {
    if (
      incomingClientOrderId &&
      item.url === '/api/orders' &&
      item.method === 'POST' &&
      item.body.includes(`"clientOrderId":"${incomingClientOrderId}"`)
    ) {
      return true;
    }
    return item.url === url &&
           item.method === method &&
           item.body === bodyString &&
           (Date.now() - item.timestamp < 5000); // within 5 seconds window
  });

  if (isDuplicate) {
    console.warn(`[OfflineQueue] Blocked duplicate request to ${url}`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('offline_queue_duplicate_blocked', {
        detail: { url, method, description }
      }));
    }
    return null;
  }

  const newItem: QueuedRequest = {
    id: `req_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    url,
    method,
    headers: headers || { 'Content-Type': 'application/json' },
    body: bodyString,
    description,
    timestamp: Date.now()
  };
  queue.push(newItem);
  saveOfflineQueue(queue);

  // Trigger a custom event so components can listen to changes dynamically
  window.dispatchEvent(new CustomEvent('offline_queue_changed', { detail: queue }));
  return newItem;
}

// Remove specific request from queue by ID
export function removeRequestFromQueue(id: string) {
  const queue = getOfflineQueue();
  const filtered = queue.filter(item => item.id !== id);
  saveOfflineQueue(filtered);
  window.dispatchEvent(new CustomEvent('offline_queue_changed', { detail: filtered }));
}

// Clear entire queue
export function clearOfflineQueue() {
  saveOfflineQueue([]);
  window.dispatchEvent(new CustomEvent('offline_queue_changed', { detail: [] }));
}

// Remove all queued requests related to a specific order ID or list of order IDs
export function removeOrderRequestsFromQueue(orderIdOrIds: string | string[]) {
  if (!orderIdOrIds) return;
  const targetIds = Array.isArray(orderIdOrIds) ? orderIdOrIds.filter(Boolean) : [orderIdOrIds];
  if (targetIds.length === 0) return;

  const queue = getOfflineQueue();
  const filtered = queue.filter(item => {
    const isTarget = targetIds.some(id => {
      const plainId = String(id).trim();
      const encodedId = encodeURIComponent(plainId);
      return (
        item.url.includes(`/api/orders/${plainId}`) ||
        item.url.includes(`/api/orders/${encodedId}`) ||
        (item.body && (item.body.includes(`"${plainId}"`) || item.body.includes(plainId)))
      );
    });
    return !isTarget;
  });

  if (filtered.length !== queue.length) {
    console.log(`[OfflineQueue] Cleared ${queue.length - filtered.length} offline queued requests for order(s):`, targetIds);
    saveOfflineQueue(filtered);
    window.dispatchEvent(new CustomEvent('offline_queue_changed', { detail: filtered }));
  }
}

// Execute a queued request with 15s hard timeout to prevent background suspension hangs
async function executeRequest(item: QueuedRequest): Promise<Response> {
  const apiAuthHeaders = await getAuthHeader();
  const sessionToken = sessionAuth.getToken();
  const authHeaders: Record<string, string> = {
    ...apiAuthHeaders,
    ...(sessionToken && !apiAuthHeaders['Authorization'] ? { Authorization: `Bearer ${sessionToken}` } : {}),
  };
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(item.url, {
      method: item.method,
      headers: {
        ...item.headers,
        ...authHeaders
      },
      body: item.body,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

let isQueuePaused = false;
let isExecutingQueue = false; // Mutex to prevent overlapping drain loops
let lastQueueLockTime = 0;
const QUEUE_LOCK_TIMEOUT_MS = 45000; // 45 seconds TTL for cross-tab lock

let queueBroadcast: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  try {
    queueBroadcast = new BroadcastChannel('sabay_queue_lock');
    queueBroadcast.onmessage = (event) => {
      if (event.data === 'queue_start') {
        isExecutingQueue = true; // Lock set by another tab
        lastQueueLockTime = Date.now();
      } else if (event.data === 'queue_end') {
        isExecutingQueue = false; // Lock released by another tab
        lastQueueLockTime = 0;
      }
    };
  } catch (err) {
    console.warn('[OfflineQueue] BroadcastChannel initialization note:', err);
  }
}

export function isOfflineQueuePaused(): boolean {
  return isQueuePaused;
}

export function resumeOfflineQueue(onProgress?: (msg: string) => void) {
  isQueuePaused = false;
  return processOfflineQueue(onProgress);
}

// Process all outstanding items in the queue in chronological order (FIFO)
// Phase A: Implements exponential backoff so a 5xx or network failure no longer
// halts the entire batch — subsequent items continue after a back-off delay.
export async function processOfflineQueue(onProgress?: (msg: string) => void): Promise<{ successCount: number; failureCount: number }> {
  if (isQueuePaused) {
    console.warn('[OfflineQueue] Queue is currently paused due to auth expiration. Call resumeOfflineQueue() after re-authenticating.');
    return { successCount: 0, failureCount: 0 };
  }

  if (isExecutingQueue) {
    // Check if cross-tab lock is stale (>45s) due to background tab termination/suspension
    if (lastQueueLockTime > 0 && Date.now() - lastQueueLockTime > QUEUE_LOCK_TIMEOUT_MS) {
      console.warn('[OfflineQueue] Stale cross-tab lock detected (>45s). Clearing lock and proceeding.');
      isExecutingQueue = false;
      lastQueueLockTime = 0;
    } else {
      console.warn('[OfflineQueue] Queue is already actively executing in another flight. Skipping concurrent invocation.');
      return { successCount: 0, failureCount: 0 };
    }
  }

  let successCount = 0;
  let failureCount = 0;

  isExecutingQueue = true;
  lastQueueLockTime = Date.now();
  if (queueBroadcast) queueBroadcast.postMessage('queue_start');
  try {
    const queue = getOfflineQueue();
    if (queue.length === 0) {
      return { successCount: 0, failureCount: 0 };
    }

    const remaining: QueuedRequest[] = [...queue];

  console.log(`[OfflineQueue] Starting sync for ${queue.length} queued offset transactions...`);

  const PROCESSED_QUEUE_KEY = 'sabay_offline_sync_processed_v1';
  let processedIds: string[] = [];
  try {
    const raw = safeStorage.getItem(PROCESSED_QUEUE_KEY);
    if (raw) processedIds = JSON.parse(raw);
  } catch (_e) {}

  for (let i = 0; i < queue.length; i++) {
    if (isQueuePaused) {
      break;
    }
    const item = queue[i];

    if (processedIds.includes(item.id)) {
      const idx = remaining.findIndex(r => r.id === item.id);
      if (idx > -1) remaining.splice(idx, 1);
      saveOfflineQueue([...remaining]);
      continue;
    }

    // Increment and PERSIST retryCount so it survives page reloads (fixes G-5)
    item.retryCount = (item.retryCount || 0) + 1;
    const remIdx = remaining.findIndex(r => r.id === item.id);
    if (remIdx > -1) remaining[remIdx] = { ...remaining[remIdx], retryCount: item.retryCount };
    saveOfflineQueue([...remaining]);

    if (onProgress) {
      onProgress(`正在同步 [${i + 1}/${queue.length}]: ${item.description}...`);
    }

    try {
      const response = await executeRequest(item);

      if (response.ok) {
        successCount++;

        processedIds.push(item.id);
        if (processedIds.length > 500) processedIds = processedIds.slice(-500);
        try { safeStorage.setItem(PROCESSED_QUEUE_KEY, JSON.stringify(processedIds)); } catch(_e) {}

        // Remove from remaining list
        const idx = remaining.findIndex(r => r.id === item.id);
        if (idx > -1) remaining.splice(idx, 1);
        saveOfflineQueue([...remaining]);
        window.dispatchEvent(new CustomEvent('offline_queue_changed', { detail: [...remaining] }));

        // If this was an order submission, inject the server-assigned order ID into local tracker
        if (item.url === '/api/orders' && item.method === 'POST') {
          try {
            const completedOrder = await response.json();
            if (completedOrder && completedOrder.id) {
              const currentOrdersRaw = safeStorage.getItem('sabay-my-submitted-order-ids') || '[]';
              const currentOrders = JSON.parse(currentOrdersRaw);
              if (!currentOrders.includes(completedOrder.id)) {
                currentOrders.push(completedOrder.id);
                safeStorage.setItem('sabay-my-submitted-order-ids', JSON.stringify(currentOrders));
              }
            }
          } catch (err) {
            console.warn('[OfflineQueue] Failed to parse offline order response ID injection:', err);
          }
        }

      } else {
        // Server rejected the request (4xx client error or 5xx server error)
        console.error(`[OfflineQueue] Server rejected request for ${item.url}:`, response.status);
        failureCount++;

        // 🛡️ 認證失效防護：僅 401 Unauthorized 視為憑證過期，絕不可丟棄店員已建立的單據與劃單
        if (response.status === 401) {
          console.warn(`[OfflineQueue] Authentication expired (status 401) on "${item.description}". Pausing queue.`);
          isQueuePaused = true;
          // Revert retryCount increment for this auth failure so it doesn't get discarded
          item.retryCount = Math.max(0, (item.retryCount || 1) - 1);
          const rIdx = remaining.findIndex(r => r.id === item.id);
          if (rIdx > -1) remaining[rIdx] = { ...remaining[rIdx], retryCount: item.retryCount };
          saveOfflineQueue([...remaining]);
          window.dispatchEvent(new CustomEvent('sabay_auth_expired', { detail: { url: item.url, status: 401 } }));
          if (onProgress) onProgress(`🔒 憑證過期，請重新驗證 PIN 碼...`);
          break; // Pause and halt the batch without discarding
        }

        if ((response.status >= 400 && response.status < 500) || item.retryCount >= 3) {
          // Terminal client error (400–499 except 401) or retry cap reached — discard to prevent deadlock
          let serverErrorMsg = '';
          try {
            const errBody = await response.clone().json();
            if (errBody && typeof errBody.error === 'string') {
              serverErrorMsg = errBody.error;
            }
          } catch { /* ignore non-JSON error body */ }
          console.warn(`[OfflineQueue] Discarding request (${item.id}) status: ${response.status}, retries: ${item.retryCount}`);
          const idx = remaining.findIndex(r => r.id === item.id);
          if (idx > -1) remaining.splice(idx, 1);
          saveOfflineQueue([...remaining]);
          window.dispatchEvent(new CustomEvent('offline_queue_changed', { detail: [...remaining] }));
          if (item.url === '/api/orders' && item.method === 'POST') {
            window.dispatchEvent(
              new CustomEvent('sabay_offline_order_failed', {
                detail: {
                  id: item.id,
                  status: response.status,
                  description: item.description,
                  error: serverErrorMsg || `離線訂單送出失敗 (HTTP ${response.status})，請重新確認後下單`,
                },
              })
            );
          }
          continue; // Proceed to next item
        }

        // Phase A — 5xx server error: apply exponential back-off then CONTINUE
        // (previously was `break` which stopped the entire batch)
        const backoffMs = calcBackoffMs(item.retryCount);
        console.warn(
          `[OfflineQueue] 5xx error on "${item.description}". ` +
          `Retry ${item.retryCount}/3 — backing off ${backoffMs}ms before continuing batch.`
        );
        if (onProgress) onProgress(`⏳ 伺服器暫時錯誤，退避 ${backoffMs / 1000}s 後繼續...`);
        await sleep(backoffMs);
        // continue to the next item — do NOT break the whole batch
        continue;
      }

    } catch (error) {
      // Network loss / CORS / AbortError — apply backoff then CONTINUE
      // (previously was `break` which stopped the entire batch)
      console.warn(`[OfflineQueue] Network request failed for "${item.description}":`, error);
      failureCount++;

      if (item.retryCount >= 3) {
        // Retry cap reached — discard this item
        console.warn(`[OfflineQueue] Discarding request (${item.id}) after ${item.retryCount} network failures.`);
        const idx = remaining.findIndex(r => r.id === item.id);
        if (idx > -1) remaining.splice(idx, 1);
        saveOfflineQueue([...remaining]);
        window.dispatchEvent(new CustomEvent('offline_queue_changed', { detail: [...remaining] }));
        continue;
      }

      const backoffMs = calcBackoffMs(item.retryCount);
      console.warn(
        `[OfflineQueue] Network failure on "${item.description}". ` +
        `Retry ${item.retryCount}/3 — backing off ${backoffMs}ms before continuing batch.`
      );
      if (onProgress) onProgress(`📡 網路中斷，退避 ${backoffMs / 1000}s 後繼續...`);
      saveOfflineQueue([...remaining]);
      await sleep(backoffMs);
      // continue to the next item — do NOT break the whole batch
      continue;
    }
  }

  } finally {
    isExecutingQueue = false;
    lastQueueLockTime = 0;
    if (queueBroadcast) queueBroadcast.postMessage('queue_end');
  }

  return { successCount, failureCount };
}
