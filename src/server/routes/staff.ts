import express from 'express';
import crypto from 'crypto';
import { isValidStaffRole, type StaffRole } from '@sabay/shared';

export interface StaffRouteContext {
  getLiveStaffPin: () => string;
  setLiveStaffPin: (pin: string) => void;
  clearTestData: () => void;
  saveStateToDisk: () => void;
  pinSalt?: string;
}

interface LocalStaffSession {
  expiresAt: number;
  role: StaffRole;
  deviceId: string;
  tabId: string;
}

const localStaffSessions = new Map<string, LocalStaffSession>(); // token -> session

function safeLocalConstantTimeEqual(a: string | undefined | null, b: string | undefined | null): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function registerLocalStaffToken(
  token: string,
  meta: { role?: StaffRole; deviceId?: string; tabId?: string } = {},
  ttlMs: number = 8 * 60 * 60 * 1000
): LocalStaffSession {
  const now = Date.now();
  const deviceId = meta.deviceId || `dev_${token.slice(0, 12)}`;
  const tabId = meta.tabId || `tab_${token.slice(0, 12)}`;
  const role: StaffRole = isValidStaffRole(meta.role) ? meta.role : 'admin';

  for (const [k, s] of localStaffSessions.entries()) {
    if (s.expiresAt <= now) {
      localStaffSessions.delete(k);
    } else if (meta.deviceId && meta.tabId && s.deviceId === deviceId && s.tabId === tabId) {
      localStaffSessions.delete(k);
    }
  }
  const session: LocalStaffSession = { expiresAt: now + ttlMs, role, deviceId, tabId };
  localStaffSessions.set(token, session);
  return session;
}

function getLocalStaffSession(token: string | undefined | null): LocalStaffSession | null {
  if (!token || typeof token !== 'string') return null;
  const trimmed = token.trim();
  if (!trimmed) return null;
  const now = Date.now();
  for (const [storedToken, session] of localStaffSessions.entries()) {
    if (safeLocalConstantTimeEqual(storedToken, trimmed)) {
      if (session.expiresAt > now) return session;
      localStaffSessions.delete(storedToken);
      return null;
    }
  }
  return null;
}

function isLocalStaffTokenValid(token: string | undefined | null): boolean {
  return getLocalStaffSession(token) !== null;
}

export function isLocalStaffRequest(req: express.Request): boolean {
  const authHeader = req?.headers?.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.split('Bearer ')[1]?.trim();
  return isLocalStaffTokenValid(token);
}

export function registerStaffRoutes(app: express.Express, ctx: StaffRouteContext) {
  const PIN_SALT = ctx.pinSalt || process.env.PIN_SALT || 'sabay-bbq-secure-salt-2026';

  function hashPinLocal(pin: string, salt: string = PIN_SALT): string {
    return crypto.createHash('sha256').update(`${String(pin).trim()}:${salt}`).digest('hex');
  }

  let staffFailedAttempts = 0;
  let staffLockedUntil: number | null = null;

  // Securely verify active staff session token
  app.get('/api/staff/verify', (req, res) => {
    const authHeader = req?.headers?.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ valid: false, error: '未授權存取：缺少有效安全憑證 (Unauthorized)' });
    }
    const token = authHeader.split('Bearer ')[1]?.trim();
    const session = getLocalStaffSession(token);
    if (session) {
      return res.json({ valid: true, role: session.role, deviceId: session.deviceId, tabId: session.tabId });
    }
    return res.status(401).json({ valid: false, error: '安全憑證無效或已過期' });
  });

  app.post('/api/staff/logout', (req, res) => {
    const authHeader = req?.headers?.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split('Bearer ')[1]?.trim();
      if (token) localStaffSessions.delete(token);
    }
    return res.json({ success: true });
  });

  app.post('/api/staff/pin/verify', (req, res) => {
    const { pin, role, deviceId, tabId } = req.body;
    if (!pin || typeof pin !== 'string') {
      return res.status(400).json({ success: false, error: '請輸入有效的 6 位數金鑰' });
    }

    const now = Date.now();
    if (staffLockedUntil && now < staffLockedUntil) {
      const remainingMinutes = Math.ceil((staffLockedUntil - now) / (60 * 1000));
      return res.status(429).json({
        success: false,
        error: `連續輸入錯誤次數過多，系統已安全鎖定！請於 ${remainingMinutes} 分鐘後再試。`,
        locked: true,
        remainingMinutes
      });
    }

    if (staffLockedUntil && now >= staffLockedUntil) {
      staffFailedAttempts = 0;
      staffLockedUntil = null;
    }

    const inputHash = hashPinLocal(pin);
    const targetHash = hashPinLocal(ctx.getLiveStaffPin());

    if (safeLocalConstantTimeEqual(inputHash, targetHash)) {
      staffFailedAttempts = 0;
      staffLockedUntil = null;
      const sessionToken = `st_${Date.now()}_${crypto.randomBytes(16).toString('hex')}`;
      const session = registerLocalStaffToken(sessionToken, {
        role: isValidStaffRole(role) ? role : 'admin',
        deviceId: typeof deviceId === 'string' ? deviceId : undefined,
        tabId: typeof tabId === 'string' ? tabId : undefined,
      });
      return res.json({
        success: true,
        access_token: sessionToken,
        role: session.role,
        device_id: session.deviceId,
        tab_id: session.tabId,
      });
    }

    staffFailedAttempts++;
    if (staffFailedAttempts >= 5) {
      staffLockedUntil = now + (15 * 60 * 1000); // 鎖定 15 分鐘
      return res.status(429).json({
        success: false,
        error: '連續輸入錯誤達 5 次，系統已安全鎖定 15 分鐘！',
        locked: true,
        remainingMinutes: 15
      });
    }

    return res.status(400).json({ success: false, error: '解鎖金鑰錯誤！(請輸入正確的 6 位數金鑰)' });
  });

  // Update staff authentication PIN (with brute-force lockout protection)
  function handleStaffPinUpdate(req: express.Request, res: express.Response) {
    const { currentPin, newPin } = req.body;
    if (!currentPin || !newPin) {
      return res.status(400).json({ error: '請輸入目前金鑰與新解鎖金鑰 / Required fields missing' });
    }

    const now = Date.now();
    if (staffLockedUntil && now < staffLockedUntil) {
      const remainingMinutes = Math.ceil((staffLockedUntil - now) / (60 * 1000));
      return res.status(429).json({ error: `連續輸入錯誤次數過多，系統已安全鎖定！請於 ${remainingMinutes} 分鐘後再試。` });
    }

    const targetHash = hashPinLocal(ctx.getLiveStaffPin());
    if (!safeLocalConstantTimeEqual(hashPinLocal(currentPin), targetHash)) {
      staffFailedAttempts++;
      if (staffFailedAttempts >= 5) {
        staffLockedUntil = now + (15 * 60 * 1000);
        return res.status(429).json({ error: '連續輸入錯誤達 5 次，系統已安全鎖定 15 分鐘！' });
      }
      return res.status(400).json({ error: '目前解鎖金鑰輸入錯誤！ / Incorrect current PIN' });
    }

    staffFailedAttempts = 0;
    staffLockedUntil = null;
    if (!/^\d{6}$/.test(newPin)) {
      return res.status(400).json({ error: '新金鑰必須為 6 位半形數字！ / New PIN must be a 6-digit number' });
    }
    ctx.setLiveStaffPin(newPin);
    ctx.saveStateToDisk();
    res.json({ success: true, message: '員工解鎖金鑰已成功變更！' });
  }

  app.put('/api/staff/pin', handleStaffPinUpdate);

  // Admin Sanitize Test Data Endpoint (Parity with Cloud Functions)
  app.post(['/api/admin/clear-test-data', '/admin/clear-test-data'], (req, res) => {
    if (!isLocalStaffRequest(req)) {
      return res.status(401).json({ error: '安全憑證無效或已過期' });
    }

    const { pin } = req.body;
    if (!pin || typeof pin !== 'string') {
      return res.status(400).json({ error: '請輸入有效的員工解鎖 PIN 碼！' });
    }

    const now = Date.now();
    if (staffLockedUntil && now < staffLockedUntil) {
      const remainingMinutes = Math.ceil((staffLockedUntil - now) / (60 * 1000));
      return res.status(429).json({
        error: `連續輸入錯誤次數過多，系統已安全鎖定！請於 ${remainingMinutes} 分鐘後再試。`,
        locked: true,
        remainingMinutes
      });
    }

    const targetHash = hashPinLocal(ctx.getLiveStaffPin());
    if (!safeLocalConstantTimeEqual(hashPinLocal(pin), targetHash)) {
      staffFailedAttempts++;
      if (staffFailedAttempts >= 5) {
        staffLockedUntil = now + (15 * 60 * 1000);
        return res.status(429).json({ error: '連續輸入錯誤達 5 次，系統已安全鎖定 15 分鐘！' });
      }
      return res.status(403).json({ error: '安全校對碼 (員工解鎖 PIN 碼) 不正確，無法授權清空！' });
    }

    staffFailedAttempts = 0;
    staffLockedUntil = null;

    ctx.clearTestData();
    ctx.saveStateToDisk();
    res.json({
      success: true,
      message: '已成功清除系統內所有測試用歷史單據及暫存日誌！'
    });
  });
}
