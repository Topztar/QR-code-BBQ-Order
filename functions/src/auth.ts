import express from 'express';
import * as crypto from 'crypto';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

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

// 🛡️ Token 記憶體快取 (支援多終端同時登入，避免收銀台與 KDS 互相踢下線)
const MAX_ACTIVE_SESSIONS = 12;
const AUTH_CACHE_TTL_MS = 30 * 1000; // 30 秒記憶體快取
const MISS_REFRESH_COOLDOWN_MS = 3 * 1000; // 避免未授權請求對 Firestore 造成讀取風暴
let cachedAuthSessions: { sessions: StoredStaffSession[]; cachedAt: number } | null = null;
let lastMissRefreshAt = 0;

function parseExpiresAt(raw: any, fallbackNow: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = new Date(raw).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackNow + 8 * 60 * 60 * 1000;
}

async function loadActiveSessionsFromDb(
  db: ReturnType<typeof getFirestore>,
  forceRefresh: boolean = false
): Promise<StoredStaffSession[]> {
  const now = Date.now();
  if (!forceRefresh && cachedAuthSessions && now - cachedAuthSessions.cachedAt < AUTH_CACHE_TTL_MS) {
    return cachedAuthSessions.sessions;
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

  cachedAuthSessions = { sessions, cachedAt: now };
  return sessions;
}

export interface StaffPinHashLookupResult {
  storedHash: string;
  credsRef: FirebaseFirestore.DocumentReference;
  credsData: Record<string, any>;
}

/**
 * Retrieves `staffPinHash` from `secrets/credentials`, migrating legacy `settings/system.liveStaffPin`
 * (default `'070718'`) into `secrets/credentials` if `staffPinHash` is not yet stored.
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
  return { storedHash, credsRef, credsData };
}

export async function verifyStaffToken(
  db: ReturnType<typeof getFirestore>,
  token: string | undefined | null
): Promise<{ valid: boolean; expired?: boolean }> {
  if (!token || typeof token !== 'string') return { valid: false };
  const trimmed = token.trim();
  if (!trimmed) return { valid: false };

  const matchIn = (sessions: StoredStaffSession[]) => {
    const now = Date.now();
    let matchedExpired = false;
    for (const s of sessions) {
      if (safeConstantTimeEqual(s.token, trimmed)) {
        if (!s.expiresAt || now <= s.expiresAt) {
          return { valid: true as const, expired: false };
        }
        matchedExpired = true;
      }
    }
    return { valid: false as const, expired: matchedExpired };
  };

  const cachedSessions = await loadActiveSessionsFromDb(db, false);
  const firstCheck = matchIn(cachedSessions);
  if (firstCheck.valid) return { valid: true };
  if (firstCheck.expired) {
    invalidateAuthCache();
    return { valid: false, expired: true };
  }

  // Cross-instance cache-miss fallback (throttled to prevent Firestore read storms)
  const now = Date.now();
  if (now - lastMissRefreshAt >= MISS_REFRESH_COOLDOWN_MS) {
    lastMissRefreshAt = now;
    const freshSessions = await loadActiveSessionsFromDb(db, true);
    const secondCheck = matchIn(freshSessions);
    if (secondCheck.valid) return { valid: true };
    if (secondCheck.expired) {
      invalidateAuthCache();
      return { valid: false, expired: true };
    }
  }

  return { valid: false };
}

export async function recordActiveSessionToken(
  db: ReturnType<typeof getFirestore>,
  token: string,
  expiresAt: number
): Promise<void> {
  const now = Date.now();
  const existing = await loadActiveSessionsFromDb(db, true);
  const active = existing
    .filter((s) => s.expiresAt > now && !safeConstantTimeEqual(s.token, token))
    .slice(-(MAX_ACTIVE_SESSIONS - 1));
  active.push({ token, expiresAt });

  await db.collection('secrets').doc('credentials').set(
    {
      activeSessionToken: token,
      tokenExpiresAt: expiresAt,
      activeSessions: active,
      lastLoginAt: new Date(now).toISOString(),
    },
    { merge: true }
  );
  cachedAuthSessions = { sessions: active, cachedAt: now };
}

export function invalidateAuthCache() {
  cachedAuthSessions = null;
}

export interface UpdateStaffPinResult {
  ok: boolean;
  message?: string;
  status?: number;
  error?: string;
}

/**
 * Shared staff PIN rotation logic (reused across `/staff/pin` and `/printer/pin`).
 * Verifies current PIN against `secrets/credentials.staffPinHash`, updates hash,
 * resets brute-force lockout counters, invalidates auth cache, and removes any legacy plaintext PIN.
 */
export async function updateStaffPin(
  db: ReturnType<typeof getFirestore>,
  currentPin: unknown,
  newPin: unknown,
  wrongCurrentError: string = '目前金鑰輸入錯誤！'
): Promise<UpdateStaffPinResult> {
  if (!currentPin || !newPin) {
    return { ok: false, status: 400, error: '請輸入目前金鑰與新解鎖金鑰' };
  }
  if (typeof newPin !== 'string' || !/^\d{6}$/.test(newPin)) {
    return { ok: false, status: 400, error: '新金鑰必須為 6 位數字！' };
  }

  const { storedHash, credsRef } = await getOrMigrateStaffPinHash(db, { persistMigration: false });
  if (!safeConstantTimeEqual(hashPin(String(currentPin)), storedHash)) {
    return { ok: false, status: 400, error: wrongCurrentError };
  }

  const newHash = hashPin(newPin);
  await credsRef.set(
    {
      staffPinHash: newHash,
      updatedAt: new Date().toISOString(),
      failedAttempts: 0,
      lockedUntil: null,
    },
    { merge: true }
  );
  invalidateAuthCache();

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
