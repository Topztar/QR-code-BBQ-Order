import express from 'express';
import * as crypto from 'crypto';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { isValidStaffRole, type StaffRole } from '@sabay/shared';

// 🔐 安全雜湊輔助函式 (PIN Hash with Salt)
export const PIN_SALT = process.env.PIN_SALT || 'sabay-bbq-secure-salt-2026';

if (!process.env.PIN_SALT && process.env.FUNCTIONS_EMULATOR !== 'true' && process.env.NODE_ENV === 'production') {
  console.warn('\n[SECURITY WARNING] 🚨 PIN_SALT environment variable is NOT explicitly defined!');
  console.warn('[SECURITY WARNING] 🚨 Falling back to default salt. This is highly discouraged in production.');
  console.warn('[SECURITY WARNING] 🚨 Please configure PIN_SALT via Firebase Secrets or Env Vars.\n');
}

export function hashPin(pin: string, salt: string = PIN_SALT): string {
  return crypto.createHash('sha256').update(`${String(pin).trim()}:${salt}`).digest('hex');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(String(token).trim()).digest('hex');
}

export function safeConstantTimeEqual(a: string | undefined | null, b: string | undefined | null): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface StoredStaffSession {
  token: string;
  expiresAt: number;
}

export interface StaffSessionInfo {
  tokenHash: string;
  role: StaffRole;
  deviceId: string;
  tabId: string;
  stationId?: string | null;
  expiresAt: number;
}

export interface RecordSessionMeta {
  deviceId?: string;
  tabId?: string;
  role?: StaffRole;
  stationId?: string | null;
}

interface CachedTokenEntry {
  valid: boolean;
  expired?: boolean;
  session?: StaffSessionInfo;
  cachedAt: number;
}

// 🛡️ Per-Token 記憶體快取（移除全域 MISS_REFRESH_COOLDOWN_MS，徹底解決多實例誤殺 401）
const STAFF_SESSIONS_COLLECTION = 'staff_sessions';
const AUTH_CACHE_TTL_MS = 30 * 1000; // 有效 Token 快取 30 秒
const NEGATIVE_CACHE_TTL_MS = 5 * 1000; // 無效 Token 負向快取 5 秒，防隨機掃描讀取風暴
const MAX_TOKEN_CACHE_ENTRIES = 500;
const tokenVerificationCache = new Map<string, CachedTokenEntry>();

// 過渡期唯讀 fallback 快取（僅供滾動部署期間相容舊 secrets/credentials.activeSessions）
let cachedLegacySessions: { sessions: StoredStaffSession[]; cachedAt: number } | null = null;

function parseExpiresAt(raw: any, fallbackNow: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = new Date(raw).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackNow + 8 * 60 * 60 * 1000;
}

function setTokenCache(tokenHash: string, entry: CachedTokenEntry): void {
  if (tokenVerificationCache.size >= MAX_TOKEN_CACHE_ENTRIES) {
    const oldestKey = tokenVerificationCache.keys().next().value;
    if (oldestKey) tokenVerificationCache.delete(oldestKey);
  }
  tokenVerificationCache.set(tokenHash, entry);
}

async function loadLegacyActiveSessionsFromDb(
  db: ReturnType<typeof getFirestore>,
  forceRefresh: boolean = false
): Promise<StoredStaffSession[]> {
  const now = Date.now();
  if (!forceRefresh && cachedLegacySessions && now - cachedLegacySessions.cachedAt < AUTH_CACHE_TTL_MS) {
    return cachedLegacySessions.sessions;
  }
  const credsDoc = await db.collection('secrets').doc('credentials').get();
  const data = credsDoc.data();
  const sessions: StoredStaffSession[] = [];
  const seen = new Set<string>();

  if (Array.isArray(data?.activeSessions)) {
    for (const entry of data.activeSessions) {
      if (entry && typeof entry.token === 'string' && entry.token.trim() && !seen.has(entry.token)) {
        seen.add(entry.token);
        sessions.push({
          token: entry.token,
          expiresAt: parseExpiresAt(entry.expiresAt, now),
        });
      }
    }
  }

  if (typeof data?.activeSessionToken === 'string' && data.activeSessionToken.trim() && !seen.has(data.activeSessionToken)) {
    seen.add(data.activeSessionToken);
    sessions.push({
      token: data.activeSessionToken,
      expiresAt: parseExpiresAt(data.tokenExpiresAt, now),
    });
  }

  cachedLegacySessions = { sessions, cachedAt: now };
  return sessions;
}

export interface StaffPinHashLookupResult {
  storedHash: string;
  rolePinHashes: Partial<Record<StaffRole, string>>;
  credsRef: FirebaseFirestore.DocumentReference;
  credsData: Record<string, any>;
}

/**
 * Retrieves `staffPinHash` (and optional `rolePinHashes`) from `secrets/credentials`,
 * migrating legacy `settings/system.liveStaffPin` (default `'070718'`) if not yet stored.
 */
export async function getOrMigrateStaffPinHash(
  db: ReturnType<typeof getFirestore>,
  opts?: { persistMigration?: boolean }
): Promise<StaffPinHashLookupResult> {
  const credsRef = db.collection('secrets').doc('credentials');
  const credsDoc = await credsRef.get();
  const credsData = credsDoc.data() || {};
  let storedHash = credsData.staffPinHash;
  if (!storedHash) {
    const systemDoc = await db.collection('settings').doc('system').get();
    const legacyPin = systemDoc.data()?.liveStaffPin || '070718';
    storedHash = hashPin(legacyPin);
    if (opts?.persistMigration !== false) {
      await credsRef.set({ staffPinHash: storedHash }, { merge: true });
    }
  }
  const rawRoleHashes = credsData.rolePinHashes && typeof credsData.rolePinHashes === 'object'
    ? credsData.rolePinHashes
    : {};
  const rolePinHashes: Partial<Record<StaffRole, string>> = {};
  for (const r of ['admin', 'cashier', 'kitchen', 'staff'] as const) {
    if (typeof rawRoleHashes[r] === 'string' && rawRoleHashes[r].trim()) {
      rolePinHashes[r] = rawRoleHashes[r].trim();
    }
  }
  return { storedHash, rolePinHashes, credsRef, credsData };
}

export async function verifyStaffToken(
  db: ReturnType<typeof getFirestore>,
  token: string | undefined | null
): Promise<{ valid: boolean; expired?: boolean; session?: StaffSessionInfo }> {
  if (!token || typeof token !== 'string') return { valid: false };
  const trimmed = token.trim();
  if (!trimmed) return { valid: false };

  const now = Date.now();
  const tokenHash = hashSessionToken(trimmed);
  const cached = tokenVerificationCache.get(tokenHash);
  if (cached) {
    const ttl = cached.valid ? AUTH_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;
    if (now - cached.cachedAt < ttl) {
      if (cached.valid && cached.session && cached.session.expiresAt > now) {
        return { valid: true, session: cached.session };
      }
      if (cached.valid && cached.session && cached.session.expiresAt <= now) {
        tokenVerificationCache.delete(tokenHash);
        return { valid: false, expired: true };
      }
      if (!cached.valid) {
        return { valid: false, expired: cached.expired };
      }
    }
    tokenVerificationCache.delete(tokenHash);
  }

  // 1. 主查詢：O(1) 單點讀取 staff_sessions/{tokenHash}（無全域冷卻鎖，支援多實例零延遲）
  try {
    const sessionDoc = await db.collection(STAFF_SESSIONS_COLLECTION).doc(tokenHash).get();
    if (sessionDoc && sessionDoc.exists) {
      const data = sessionDoc.data() || {};
      const expiresAt = parseExpiresAt(data.expiresAt, now);
      if (data.revoked === true) {
        setTokenCache(tokenHash, { valid: false, cachedAt: now });
        return { valid: false };
      }
      if (expiresAt <= now) {
        setTokenCache(tokenHash, { valid: false, expired: true, cachedAt: now });
        return { valid: false, expired: true };
      }
      const role: StaffRole = isValidStaffRole(data.role) ? data.role : 'admin';
      const session: StaffSessionInfo = {
        tokenHash,
        role,
        deviceId: typeof data.deviceId === 'string' && data.deviceId ? data.deviceId : 'legacy-device',
        tabId: typeof data.tabId === 'string' && data.tabId ? data.tabId : 'legacy-tab',
        stationId: typeof data.stationId === 'string' ? data.stationId : null,
        expiresAt,
      };
      setTokenCache(tokenHash, { valid: true, session, cachedAt: now });
      return { valid: true, session };
    }
  } catch (err) {
    // Allow graceful fallback to legacy secrets/credentials if staff_sessions lookup fails
    console.warn('[Auth] staff_sessions lookup failed, falling back to legacy secrets/credentials:', err);
  }

  // 2. 過渡期唯讀 Fallback：滾動部署期間相容已登入之 secrets/credentials.activeSessions 舊憑證
  try {
    const matchIn = (sessions: StoredStaffSession[]) => {
      let matchedExpired = false;
      for (const s of sessions) {
        if (safeConstantTimeEqual(s.token, trimmed)) {
          if (!s.expiresAt || now <= s.expiresAt) {
            return { valid: true as const, expired: false, expiresAt: s.expiresAt || now + 8 * 60 * 60 * 1000 };
          }
          matchedExpired = true;
        }
      }
      return { valid: false as const, expired: matchedExpired, expiresAt: 0 };
    };

    const legacySessions = await loadLegacyActiveSessionsFromDb(db, false);
    const legacyMatch = matchIn(legacySessions);
    if (legacyMatch.valid) {
      const session: StaffSessionInfo = {
        tokenHash,
        role: 'admin',
        deviceId: 'legacy-device',
        tabId: 'legacy-tab',
        stationId: null,
        expiresAt: legacyMatch.expiresAt,
      };
      setTokenCache(tokenHash, { valid: true, session, cachedAt: now });
      return { valid: true, session };
    }
    if (legacyMatch.expired) {
      setTokenCache(tokenHash, { valid: false, expired: true, cachedAt: now });
      return { valid: false, expired: true };
    }
  } catch {
    // Ignore legacy fallback failure when secrets/credentials is unavailable
  }

  setTokenCache(tokenHash, { valid: false, cachedAt: now });
  return { valid: false };
}

export async function recordActiveSessionToken(
  db: ReturnType<typeof getFirestore>,
  token: string,
  expiresAt: number,
  meta: RecordSessionMeta = {}
): Promise<StaffSessionInfo> {
  const now = Date.now();
  const tokenHash = hashSessionToken(token);
  const role: StaffRole = isValidStaffRole(meta.role) ? meta.role : 'admin';
  const deviceId = (meta.deviceId && String(meta.deviceId).trim().slice(0, 80)) || `dev_${tokenHash.slice(0, 12)}`;
  const tabId = (meta.tabId && String(meta.tabId).trim().slice(0, 80)) || `tab_${tokenHash.slice(0, 12)}`;
  const stationId = meta.stationId ? String(meta.stationId).trim().slice(0, 64) : null;

  const sessionDocRef = db.collection(STAFF_SESSIONS_COLLECTION).doc(tokenHash);
  await sessionDocRef.set({
    tokenHash,
    deviceId,
    tabId,
    role,
    stationId,
    createdAt: new Date(now).toISOString(),
    expiresAt,
    revoked: false,
  });

  // 同瀏覽器「同一分頁」重新登入時，僅清理該 (deviceId, tabId) 先前的舊 Session，絕不影響其他分頁或其他設備
  if (meta.deviceId && meta.tabId) {
    try {
      const prevSnap = await db
        .collection(STAFF_SESSIONS_COLLECTION)
        .where('deviceId', '==', deviceId)
        .where('tabId', '==', tabId)
        .limit(10)
        .get();
      if (prevSnap && !prevSnap.empty) {
        const batch = db.batch();
        let deleteCount = 0;
        for (const doc of prevSnap.docs) {
          if (doc.id !== tokenHash) {
            batch.delete(doc.ref);
            tokenVerificationCache.delete(doc.id);
            deleteCount++;
          }
        }
        if (deleteCount > 0) {
          await batch.commit();
        }
      }
    } catch (cleanupErr) {
      // Non-fatal: new session is already persisted
      console.warn('[Auth] Same-tab previous session cleanup skipped:', cleanupErr);
    }
  }

  const session: StaffSessionInfo = {
    tokenHash,
    role,
    deviceId,
    tabId,
    stationId,
    expiresAt,
  };
  setTokenCache(tokenHash, { valid: true, session, cachedAt: now });
  return session;
}

export async function revokeSessionToken(
  db: ReturnType<typeof getFirestore>,
  token: string | undefined | null
): Promise<void> {
  if (!token || typeof token !== 'string' || !token.trim()) return;
  const tokenHash = hashSessionToken(token);
  tokenVerificationCache.delete(tokenHash);
  try {
    await db.collection(STAFF_SESSIONS_COLLECTION).doc(tokenHash).delete();
  } catch (err) {
    console.warn('[Auth] Failed to delete session doc on logout:', err);
  }
}

export async function revokeAllStaffSessions(
  db: ReturnType<typeof getFirestore>,
  opts?: { keepTokenHash?: string; role?: StaffRole }
): Promise<number> {
  let revokedCount = 0;
  try {
    let query: FirebaseFirestore.Query = db.collection(STAFF_SESSIONS_COLLECTION);
    if (opts?.role) {
      query = query.where('role', '==', opts.role);
    }
    const snap = await query.limit(500).get();
    if (snap && !snap.empty) {
      const batch = db.batch();
      for (const doc of snap.docs) {
        if (opts?.keepTokenHash && doc.id === opts.keepTokenHash) continue;
        batch.delete(doc.ref);
        tokenVerificationCache.delete(doc.id);
        revokedCount++;
      }
      if (revokedCount > 0) {
        await batch.commit();
      }
    }
  } catch (err) {
    console.warn('[Auth] Failed to batch-revoke staff_sessions:', err);
  }

  // Clear legacy single/array fields so rotated PINs cannot survive via fallback
  if (!opts?.role || opts.role === 'admin') {
    try {
      await db.collection('secrets').doc('credentials').set(
        {
          activeSessionToken: FieldValue.delete(),
          tokenExpiresAt: FieldValue.delete(),
          activeSessions: FieldValue.delete(),
        },
        { merge: true }
      );
    } catch {
      // Ignore if credentials doc does not support merge delete in unit mocks
    }
  }
  invalidateAuthCache();
  return revokedCount;
}

export function invalidateAuthCache() {
  tokenVerificationCache.clear();
  cachedLegacySessions = null;
}

export interface UpdateStaffPinResult {
  ok: boolean;
  message?: string;
  status?: number;
  error?: string;
}

/**
 * Shared staff PIN rotation logic (reused across `/staff/pin` and `/printer/pin`).
 * Verifies current PIN against `secrets/credentials.staffPinHash`, updates hash
 * (or optional role-specific PIN hash), resets brute-force lockout counters,
 * revokes existing sessions for the rotated PIN, and removes any legacy plaintext PIN.
 */
export async function updateStaffPin(
  db: ReturnType<typeof getFirestore>,
  currentPin: unknown,
  newPin: unknown,
  wrongCurrentError: string = '目前金鑰輸入錯誤！',
  opts?: { keepTokenHash?: string; targetRole?: StaffRole }
): Promise<UpdateStaffPinResult> {
  if (!currentPin || !newPin) {
    return { ok: false, status: 400, error: '請輸入目前金鑰與新解鎖金鑰' };
  }
  if (typeof newPin !== 'string' || !/^\d{6}$/.test(newPin)) {
    return { ok: false, status: 400, error: '新金鑰必須為 6 位數字！' };
  }

  const { storedHash, rolePinHashes, credsRef } = await getOrMigrateStaffPinHash(db, { persistMigration: false });
  if (!safeConstantTimeEqual(hashPin(String(currentPin)), storedHash)) {
    return { ok: false, status: 400, error: wrongCurrentError };
  }

  const newHash = hashPin(newPin);
  if (opts?.targetRole && opts.targetRole !== 'admin') {
    const nextRoleHashes = { ...rolePinHashes, [opts.targetRole]: newHash };
    await credsRef.set(
      {
        rolePinHashes: nextRoleHashes,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    await revokeAllStaffSessions(db, { keepTokenHash: opts.keepTokenHash, role: opts.targetRole });
    return { ok: true, message: `${opts.targetRole} 角色專屬金鑰已更新，舊工作階段已安全撤銷！` };
  }

  await credsRef.set(
    {
      staffPinHash: newHash,
      updatedAt: new Date().toISOString(),
      failedAttempts: 0,
      lockedUntil: null,
    },
    { merge: true }
  );
  await revokeAllStaffSessions(db, { keepTokenHash: opts?.keepTokenHash });

  // Remove plaintext pin from system settings if exists
  await db.collection('settings').doc('system').update({ liveStaffPin: FieldValue.delete() }).catch(() => {});

  return { ok: true, message: '員工解鎖金鑰已成功變更並安全儲存！' };
}

/**
 * 員工授權驗證 Middleware 工廠函式
 */
export function createStaffAuthMiddleware(db: ReturnType<typeof getFirestore>): express.RequestHandler {
  return async (req, res, next) => {
    const authHeader = req?.headers?.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: '未授權存取：缺少有效安全憑證 (Unauthorized)' });
    }

    const token = authHeader.split('Bearer ')[1]?.trim();
    if (!token) {
      return res.status(401).json({ error: '未授權存取：Token 為空 (Unauthorized)' });
    }

    try {
      const verification = await verifyStaffToken(db, token);
      if (verification.valid) {
        (req as any).staffSession = verification.session;
        return next();
      }
      if (verification.expired) {
        return res.status(401).json({
          error: '安全憑證已過期，請重新輸入 PIN 碼 (Token Expired)',
          code: 'TOKEN_EXPIRED',
        });
      }
      return res.status(401).json({
        error: '安全憑證無效或已過期，請重新輸入 PIN 碼',
        code: 'TOKEN_INVALID',
      });
    } catch (error) {
      console.error('[Auth Error] Token verification failed:', error);
      return res.status(500).json({ error: '認證服務暫時無法使用，請稍後重試' });
    }
  };
}

/**
 * 角色權限檢查 Middleware（權限不足一律回傳 403，絕不觸發前端登出）
 */
export function requireStaffRole(...allowedRoles: StaffRole[]): express.RequestHandler {
  return (req, res, next) => {
    const session = (req as any).staffSession as StaffSessionInfo | undefined;
    if (!session) {
      return res.status(401).json({ error: '未授權存取：缺少有效工作階段', code: 'TOKEN_INVALID' });
    }
    if (!allowedRoles.includes(session.role)) {
      return res.status(403).json({
        error: `權限不足：目前角色 (${session.role}) 無法執行此操作`,
        code: 'FORBIDDEN_ROLE',
        role: session.role,
      });
    }
    return next();
  };
}
