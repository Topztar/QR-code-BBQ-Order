import express from 'express';
import { getAuth } from 'firebase-admin/auth';
import * as crypto from 'crypto';
import { getTaipeiTimeComponents } from '@sabay/shared';
import {
  hashPin,
  safeConstantTimeEqual,
  recordActiveSessionToken,
  revokeSessionToken,
  getOrMigrateStaffPinHash,
  updateStaffPin,
  requireStaffRole,
  type StaffSessionInfo,
} from '../auth';
import { isValidStaffRole, type StaffRole } from '@sabay/shared';
import { createDualPrefixRouter, type RouteContext } from './routeHelpers';

export type { RouteContext };

export function registerStaffRoutes(app: express.Application, ctx: RouteContext) {
  const { db, requireStaffAuth, sendErrorResponse, createRateLimiter } = ctx;
  const pinRateLimiter = createRateLimiter(6, 60 * 1000, '員工 PIN 驗證');
  const takeoutScanLimiter = createRateLimiter(30, 60 * 1000, '外帶掃碼領號');
  const { get, post, put } = createDualPrefixRouter(app);

get('/push-notifications', async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
    const logsDoc = await db.collection('settings').doc('logs').get();
    res.json(logsDoc.data()?.promoNotifications || []);
  } catch (error) {
    sendErrorResponse(res, error);
  }
});

// --- POST/PUT/DELETE APIs ---

get('/staff/verify', requireStaffAuth, (req, res) => {
  const session = (req as any).staffSession as StaffSessionInfo | undefined;
  res.json({
    valid: true,
    role: session?.role || 'admin',
    deviceId: session?.deviceId || null,
    tabId: session?.tabId || null,
  });
});

post('/staff/logout', async (req, res) => {
  const authHeader = req?.headers?.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1]?.trim();
    if (token) {
      await revokeSessionToken(db, token);
    }
  }
  return res.json({ success: true });
});

post('/staff/pin/verify', pinRateLimiter, async (req, res) => {
  let body = req.body || {};
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (_) {}
  }
  const pin = body.pin;
  if (!pin || typeof pin !== 'string') {
    return res.status(400).json({ success: false, error: '請輸入有效的 6 位數金鑰' });
  }

  try {
    const { storedHash, rolePinHashes, credsRef, credsData } = await getOrMigrateStaffPinHash(db);

    // 🛡️ 檢查是否處於暴力破解鎖定狀態
    const now = Date.now();
    const lockedUntil = credsData.lockedUntil ? Number(credsData.lockedUntil) : 0;
    if (lockedUntil && now < lockedUntil) {
      const remainingMinutes = Math.ceil((lockedUntil - now) / (60 * 1000));
      return res.status(429).json({
        success: false,
        error: `連續輸入錯誤次數過多，系統已安全鎖定！請於 ${remainingMinutes} 分鐘後再試。`,
        locked: true,
        remainingMinutes
      });
    }

    // 🛡️ 鎖定過期後重置失敗次數，消除「過期後錯 1 次立刻重鎖 15 分鐘」的殭屍次數陷阱
    const currentFailedAttempts = (lockedUntil && now >= lockedUntil) ? 0 : (credsData.failedAttempts || 0);

    const inputHash = hashPin(pin);
    let resolvedRole: StaffRole | null = null;
    for (const candidateRole of ['cashier', 'kitchen', 'staff'] as const) {
      const rHash = rolePinHashes[candidateRole];
      if (rHash && safeConstantTimeEqual(inputHash, rHash)) {
        resolvedRole = candidateRole;
        break;
      }
    }
    if (!resolvedRole && safeConstantTimeEqual(inputHash, storedHash)) {
      resolvedRole = isValidStaffRole(body.role) ? body.role : 'admin';
    }

    if (resolvedRole) {
      const sessionToken = `st_${Date.now()}_${crypto.randomBytes(16).toString('hex')}`;
      const tokenExpiresAt = now + (8 * 60 * 60 * 1000); // 8 小時有效期

      const session = await recordActiveSessionToken(db, sessionToken, tokenExpiresAt, {
        deviceId: typeof body.deviceId === 'string' ? body.deviceId : undefined,
        tabId: typeof body.tabId === 'string' ? body.tabId : undefined,
        role: resolvedRole,
        stationId: typeof body.stationId === 'string' ? body.stationId : null,
      });
      await credsRef.set({
        failedAttempts: 0,
        lockedUntil: null
      }, { merge: true });

      let firebaseCustomToken = null;
      try {
        // 使用同瀏覽器穩定的 deviceId 雜湊作為 UID，避免多頁籤共用 IndexedDB Auth 時互踩
        const deviceUidHash = crypto.createHash('sha256').update(session.deviceId).digest('hex').slice(0, 16);
        firebaseCustomToken = await getAuth().createCustomToken(`staff_${deviceUidHash}`, {
          staff: true,
          deviceId: session.deviceId,
        });
      } catch (tokenErr) {
        console.warn('[Staff Auth] Failed to generate Firebase custom token:', tokenErr);
      }

      return res.json({
        success: true,
        access_token: sessionToken,
        firebase_custom_token: firebaseCustomToken,
        expires_in: 28800,
        role: resolvedRole,
        device_id: session.deviceId,
        tab_id: session.tabId,
      });
    }

    // PIN 錯誤：累計失敗次數並進行安全防護
    const failedAttempts = currentFailedAttempts + 1;
    const updateData: any = {
      failedAttempts,
      lastFailedAt: new Date().toISOString()
    };

    if (failedAttempts >= 5) {
      const lockDuration = 15 * 60 * 1000; // 鎖定 15 分鐘
      updateData.lockedUntil = now + lockDuration;
      await credsRef.set(updateData, { merge: true });
      return res.status(429).json({
        success: false,
        error: '連續 5 次輸入金鑰錯誤，系統已啟動防護鎖定 15 分鐘！',
        locked: true,
        remainingMinutes: 15
      });
    }

    // 鎖定已過期後的首次錯誤，同步清空已失效之過期時間戳
    if (lockedUntil && now >= lockedUntil) {
      updateData.lockedUntil = null;
    }

    await credsRef.set(updateData, { merge: true });
    const remainingTries = 5 - failedAttempts;
    return res.status(400).json({
      success: false,
      error: `解鎖金鑰錯誤！(剩餘重試次數: ${remainingTries} 次)`,
      remainingTries
    });
  } catch (error) {
    console.error('Error verifying PIN:', error);
    sendErrorResponse(res, error);
  }
});

// 36. Update Staff PIN (Admin only; supports optional targetRole for role-specific PINs)
put('/staff/pin', requireStaffAuth, requireStaffRole('admin'), async (req, res) => {
  const { currentPin, newPin, targetRole } = req.body;
  const session = (req as any).staffSession as StaffSessionInfo | undefined;
  try {
    const result = await updateStaffPin(db, currentPin, newPin, '目前金鑰輸入錯誤！', {
      keepTokenHash: session?.tokenHash,
      targetRole: isValidStaffRole(targetRole) ? targetRole : undefined,
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.json({ success: true, message: result.message });
  } catch (error) {
    console.error('Error updating PIN:', error);
    sendErrorResponse(res, error);
  }
});

// 37. Update Printer PIN (POST compatibility endpoint for ManagerDashboard)
post('/send-promo-push', requireStaffAuth, async (req, res) => {
  const data = req.body;
  const newNotif = {
    id: `notif-${Date.now()}`,
    timestamp: new Date().toLocaleTimeString(),
    title: data.title || '沙貝限時優惠 🇹🇭',
    message: data.message || '老闆瘋了！即刻點餐全單享特別折扣！',
    badge: data.badge || 'PROMO',
    isRead: false
  };
  try {
    const logsDoc = await db.collection('settings').doc('logs').get();
    let notifs = logsDoc.data()?.promoNotifications || [];
    notifs.push(newNotif);
    if (notifs.length > 100) notifs = notifs.slice(-100);
    await db.collection('settings').doc('logs').set({ promoNotifications: notifs }, { merge: true });
    res.status(201).json(newNotif);
  } catch (error) {
    sendErrorResponse(res, error);
  }
});

post('/takeout/scan', takeoutScanLimiter, async (_req, res) => {
  try {
    const systemRef = db.collection('settings').doc('system');
    const result = await db.runTransaction(async (t) => {
      const systemDoc = await t.get(systemRef);
      let seq = systemDoc.data()?.liveTakeoutSeq || 0;
      let lastDate = systemDoc.data()?.lastTakeoutDate || '';
      const today = getTaipeiTimeComponents().dateStr;

      if (today !== lastDate) {
        seq = 0;
        lastDate = today;
      }
      seq++;
      const assigned = `外帶 #${seq}`;

      t.set(systemRef, { liveTakeoutSeq: seq, lastTakeoutDate: lastDate }, { merge: true });
      return { tableNumber: assigned, sequence: seq };
    });
    cachedTakeoutStatus = null;
    res.json({ success: true, ...result });
  } catch (error) {
    sendErrorResponse(res, error);
  }
});

let cachedTakeoutStatus: { data: any; timestamp: number } | null = null;
const TAKEOUT_STATUS_CACHE_TTL_MS = 60 * 1000;

get('/takeout/status', async (_req, res) => {
  try {
    const now = Date.now();
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=120');
    if (cachedTakeoutStatus && (now - cachedTakeoutStatus.timestamp < TAKEOUT_STATUS_CACHE_TTL_MS)) {
      return res.json(cachedTakeoutStatus.data);
    }
    const systemDoc = await db.collection('settings').doc('system').get();
    const data = {
      sequence: systemDoc.data()?.liveTakeoutSeq || 0,
      lastResetDate: systemDoc.data()?.lastTakeoutDate || ''
    };
    cachedTakeoutStatus = { data, timestamp: now };
    res.json(data);
  } catch (error) {
    sendErrorResponse(res, error);
  }
});



// Printer Test Ticket Generator
}
