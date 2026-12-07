import express from 'express';
import * as crypto from 'crypto';
import { Firestore } from 'firebase-admin/firestore';
import { Bucket } from '@google-cloud/storage';
import {
  parseTableIds,
  parseTimeToMinutes,
  getTaipeiTimeComponents,
} from '@sabay/shared';
import {
  sanitizeString,
  validateReservationPayload,
  validateReservationCapacityAndHoarding,
} from '../validators';
import { invalidateTablesOnlyCache } from './bootstrap';
import { verifyStaffToken } from '../auth';

type RouteRegister = (path: string, ...handlers: express.RequestHandler[]) => void;

export interface RouteContext {
  db: Firestore;
  storageBucket: Bucket;
  requireStaffAuth: express.RequestHandler;
  createRateLimiter: (max: number, windowMs: number, name: string) => express.RequestHandler;
  sendErrorResponse: (res: express.Response, error: any, ctx?: string) => void;
}

const VALID_TABLE_STATUSES = new Set(['available', 'preserved', 'in_use', 'pending_checkout', 'cleaning']);
const VALID_PRESERVED_SOURCES = new Set(['reservation', 'manual']);
const VALID_RESERVATION_STATUSES = new Set([
  'pending',
  'confirmed',
  'upcoming',
  'seated',
  'completed',
  'checked_out',
  'cancelled',
]);
const ACTIVE_VERIFY_STATUSES = new Set(['pending', 'confirmed', 'upcoming', 'seated']);
const SAFE_TABLE_ID_REGEX = /^[a-zA-Z0-9_-]{1,32}$/;

let cachedTablesData: { data: any; timestamp: number } | null = null;
const TABLES_CACHE_TTL_MS = 10 * 1000;

let cachedReservationsData: { data: any[]; dateStr: string; timestamp: number } | null = null;
const RESERVATIONS_CACHE_TTL_MS = 30 * 1000;

export function invalidateTablesCache() {
  cachedTablesData = null;
}

export function invalidateReservationsCache() {
  cachedReservationsData = null;
}

/**
 * Masks customer name PII from table `preservedFor` on unauthenticated/public responses
 * while keeping the reservation time informative (e.g. "林大明 (18:00)" -> "已預約 (18:00)").
 */
export function maskPreservedForPublic(preservedFor: unknown): string {
  if (typeof preservedFor !== 'string') return '';
  const trimmed = preservedFor.trim();
  if (!trimmed) return '';
  const timeMatch = trimmed.match(/\((\d{1,2}:\d{2})\)/);
  return timeMatch ? `已預約 (${timeMatch[1]})` : '已預約';
}

function getTaiwanDateString(nowMs: number = Date.now()): string {
  return getTaipeiTimeComponents(nowMs).dateStr;
}

function getTaiwanMaxDateString(monthsAhead: number = 3): string {
  const tw = getTaipeiTimeComponents();
  const maxUtc = new Date(Date.UTC(tw.year, tw.month - 1, tw.date));
  maxUtc.setUTCMonth(maxUtc.getUTCMonth() + monthsAhead);
  return `${maxUtc.getUTCFullYear()}-${String(maxUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(maxUtc.getUTCDate()).padStart(2, '0')}`;
}

function sanitizeTableWritePayload(body: any, isCreate: boolean): { isValid: boolean; data?: Record<string, any>; error?: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, error: '無效的桌位資料格式' };
  }
  const out: Record<string, any> = {};

  if (isCreate) {
    const id = sanitizeString(body.id, 32);
    if (!id || !SAFE_TABLE_ID_REGEX.test(id)) {
      return { isValid: false, error: '無效的桌號 ID 格式（僅允許英數、底線與連字號，1-32字元）' };
    }
    out.id = id;
  }

  if (body.qrCodeUrl !== undefined) {
    out.qrCodeUrl = sanitizeString(body.qrCodeUrl, 500);
  } else if (isCreate) {
    out.qrCodeUrl = '';
  }

  if (body.status !== undefined) {
    const status = sanitizeString(body.status, 30);
    if (!VALID_TABLE_STATUSES.has(status)) {
      return { isValid: false, error: `無效的桌位狀態: ${status}` };
    }
    out.status = status;
  } else if (isCreate) {
    out.status = 'available';
  }

  if (body.preservedFor !== undefined) {
    out.preservedFor = sanitizeString(body.preservedFor, 100);
  } else if (isCreate) {
    out.preservedFor = '';
  }

  if (body.preservedSource !== undefined) {
    if (body.preservedSource === null || body.preservedSource === '') {
      out.preservedSource = null;
    } else {
      const src = sanitizeString(body.preservedSource, 30);
      if (!VALID_PRESERVED_SOURCES.has(src)) {
        return { isValid: false, error: `無效的保留來源: ${src}` };
      }
      out.preservedSource = src;
    }
  }

  if (body.mergedWith !== undefined) {
    out.mergedWith = sanitizeString(body.mergedWith, 50);
  }

  if (body.maxCapacity !== undefined) {
    const cap = Number(body.maxCapacity);
    if (!Number.isFinite(cap) || !Number.isInteger(cap) || cap < 1 || cap > 100) {
      return { isValid: false, error: '桌位人數上限必須為 1 至 100 的整數' };
    }
    out.maxCapacity = cap;
  } else if (isCreate) {
    out.maxCapacity = 4;
  }

  if (body.positionX !== undefined) {
    const px = Number(body.positionX);
    if (!Number.isFinite(px) || px < -1000 || px > 10000) {
      return { isValid: false, error: '無效的 X 座標值' };
    }
    out.positionX = px;
  }

  if (body.positionY !== undefined) {
    const py = Number(body.positionY);
    if (!Number.isFinite(py) || py < -1000 || py > 10000) {
      return { isValid: false, error: '無效的 Y 座標值' };
    }
    out.positionY = py;
  }

  if (body.cleaningStartedAt !== undefined) {
    out.cleaningStartedAt = body.cleaningStartedAt === null ? null : sanitizeString(body.cleaningStartedAt, 50);
  }

  if (!isCreate && Object.keys(out).length === 0) {
    return { isValid: false, error: '未提供有效的桌位更新欄位' };
  }

  return { isValid: true, data: out };
}

export function registerTablesRoutes(app: express.Application, ctx: RouteContext) {
  const { db, requireStaffAuth, createRateLimiter, sendErrorResponse } = ctx;
  const reservationRateLimiter = createRateLimiter(15, 60 * 1000, '預約提交');
  const verifyReservationLimiter = createRateLimiter(30, 60 * 1000, '訂位單號驗證');

  // 雙路徑路由包裝器
  const get: RouteRegister = (routePath, ...handlers) => app.get([`/api${routePath}`, routePath], ...handlers);
  const post: RouteRegister = (routePath, ...handlers) => app.post([`/api${routePath}`, routePath], ...handlers);
  const put: RouteRegister = (routePath, ...handlers) => app.put([`/api${routePath}`, routePath], ...handlers);
  const del: RouteRegister = (routePath, ...handlers) => app.delete([`/api${routePath}`, routePath], ...handlers);

  get('/tables', async (req, res) => {
    try {
      const nowMs = Date.now();
      let isStaffRequest = false;
      const authHeader = req?.headers?.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.split('Bearer ')[1]?.trim();
        if (token) {
          const check = await verifyStaffToken(db, token);
          if (check.valid) isStaffRequest = true;
        }
      }

      if (isStaffRequest || Boolean(authHeader)) {
        res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=5, s-maxage=10, stale-while-revalidate=15');
      }
      res.setHeader('Vary', 'Authorization');

      const formatForCaller = (list: any[]) =>
        isStaffRequest
          ? list
          : list.map((tb) => ({
              ...tb,
              preservedFor: maskPreservedForPublic(tb.preservedFor),
            }));

      if (cachedTablesData && (nowMs - cachedTablesData.timestamp < TABLES_CACHE_TTL_MS)) {
        return res.json(formatForCaller(cachedTablesData.data));
      }
      const snapshot = await db
        .collection('tables')
        .select('id', 'qrCodeUrl', 'status', 'cleaningStartedAt', 'maxCapacity', 'positionX', 'positionY', 'preservedFor', 'preservedSource', 'mergedWith')
        .get();
      const tables = snapshot.docs.map(doc => {
        const tb = doc.data() as any;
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
        return tb;
      });

      cachedTablesData = { data: tables, timestamp: nowMs };
      res.json(formatForCaller(tables));
    } catch (error) {
      console.error('Error fetching tables:', error);
      sendErrorResponse(res, error);
    }
  });

  // Public non-PII reservation verification endpoint for customer `?reservationNo=` banner
  get('/reservations/verify', verifyReservationLimiter, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const no = sanitizeString(req.query.no, 50);
      if (!no) {
        return res.json({ valid: false });
      }

      let resData: any = null;
      const byField = await db
        .collection('reservations')
        .where('reservationNo', '==', no)
        .limit(1)
        .get();
      if (!byField.empty) {
        resData = byField.docs[0].data();
      } else {
        const directDoc = await db.collection('reservations').doc(no).get();
        if (directDoc.exists) {
          resData = directDoc.data();
        }
      }

      if (!resData) {
        return res.json({ valid: false });
      }

      const todayStr = getTaiwanDateString();
      const isActiveStatus = ACTIVE_VERIFY_STATUSES.has(String(resData.status || ''));
      const isNotExpiredDate = !resData.date || String(resData.date).trim() >= todayStr;
      if (!isActiveStatus || !isNotExpiredDate) {
        return res.json({ valid: false });
      }

      return res.json({
        valid: true,
        reservationDate: resData.date || '',
        reservationTime: resData.time || '',
        tableNumber: resData.tableNumber || '',
      });
    } catch (error) {
      console.error('Error verifying reservation:', error);
      return sendErrorResponse(res, error);
    }
  });

  // 5. Get Reservations (Staff Protected)
  get('/reservations', requireStaffAuth, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      const nowMs = Date.now();
      const wantsFresh = req.query.fresh === '1' || req.query.fresh === 'true';
      // ⚡ 修正：強制使用台灣時區取得今日日期查詢
      const todayStr = getTaiwanDateString(nowMs);
      if (
        !wantsFresh &&
        cachedReservationsData &&
        cachedReservationsData.dateStr === todayStr &&
        nowMs - cachedReservationsData.timestamp < RESERVATIONS_CACHE_TTL_MS
      ) {
        return res.json(cachedReservationsData.data);
      }
      const snapshot = await db.collection('reservations')
        .select('id', 'customerName', 'phone', 'guestCount', 'tableNumber', 'date', 'time', 'status', 'notes', 'createdAt', 'seatedAt', 'reservationNo')
        .where('date', '>=', todayStr)
        .limit(100)
        .get();
      const reservations = snapshot.docs.map(doc => doc.data());
      cachedReservationsData = { data: reservations, dateStr: todayStr, timestamp: nowMs };
      res.json(reservations);
    } catch (error) {
      console.error('Error fetching reservations:', error);
      sendErrorResponse(res, error);
    }
  });

  post('/tables', requireStaffAuth, async (req, res) => {
    const validated = sanitizeTableWritePayload(req.body, true);
    if (!validated.isValid || !validated.data) {
      return res.status(400).json({ error: validated.error || '無效的桌位資料' });
    }
    const data = validated.data;
    try {
      await db.collection('tables').doc(data.id).set(data);
      invalidateTablesOnlyCache();
      res.status(201).json(data);
    } catch (error) {
      sendErrorResponse(res, error);
    }
  });

  put('/tables/:id', requireStaffAuth, async (req, res) => {
    const id = sanitizeString(req.params.id, 32);
    if (!id || !SAFE_TABLE_ID_REGEX.test(id)) {
      return res.status(400).json({ error: '無效的桌號 ID' });
    }
    const validated = sanitizeTableWritePayload(req.body, false);
    if (!validated.isValid || !validated.data) {
      return res.status(400).json({ error: validated.error || '無效的桌位更新資料' });
    }
    const updates = validated.data;
    try {
      if (updates.status === 'cleaning' && updates.cleaningStartedAt === undefined) {
        updates.cleaningStartedAt = new Date().toISOString();
      } else if (updates.status && updates.status !== 'cleaning') {
        updates.cleaningStartedAt = null;
      }
      if (updates.status && updates.status !== 'preserved' && updates.preservedSource === undefined) {
        updates.preservedSource = null;
      }
      await db.collection('tables').doc(id).update(updates);
      invalidateTablesOnlyCache();
      invalidateReservationsCache();
      res.json({ success: true });
    } catch (error) {
      sendErrorResponse(res, error);
    }
  });

  del('/tables/:id', requireStaffAuth, async (req, res) => {
    const id = sanitizeString(req.params.id, 32);
    if (!id || !SAFE_TABLE_ID_REGEX.test(id)) {
      return res.status(400).json({ error: '無效的桌號 ID' });
    }
    try {
      await db.collection('tables').doc(id).delete();
      invalidateTablesOnlyCache();
      invalidateReservationsCache();
      res.json({ success: true });
    } catch (error) {
      sendErrorResponse(res, error);
    }
  });

  // --- Reservations APIs (with Atomic Firestore Transaction Conflict Prevention) ---
  post('/reservations', reservationRateLimiter, async (req, res) => {
    const validation = validateReservationPayload(req.body);
    if (!validation.isValid || !validation.sanitizedData) {
      return res.status(400).json({ error: validation.error || '無效的預約資料格式' });
    }
    const data = validation.sanitizedData;

    // Check 3 months reservation limit (Asia/Taipei)
    const maxDateStr = getTaiwanMaxDateString(3);
    if (data.date && data.date.trim() > maxDateStr) {
      return res.status(400).json({ error: `預約日期最多只能提前 3 個月 (最晚至 ${maxDateStr})！` });
    }

    // ⚡ 修正：使用台灣時區計算「當日預約須提前 4 小時」規則，並使用安全 Token 驗證 isStaffOverride
    const twNow = getTaipeiTimeComponents();
    const todayDateStr = twNow.dateStr;
    let validStaffOverride = false;
    if ((req.body as any)?.isStaffOverride) {
      const authHeader = req?.headers?.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.split('Bearer ')[1]?.trim();
        if (token) {
          const check = await verifyStaffToken(db, token);
          if (check.valid) {
            validStaffOverride = true;
          }
        }
      }
    }

    if (data.date && data.date.trim() === todayDateStr && !validStaffOverride) {
      const targetMins = parseTimeToMinutes(data.time) ?? 0;
      const currentMins = twNow.totalMinutes;
      if (targetMins < currentMins + 240) {
        return res.status(400).json({ error: '預約時間必須為現在時間 4 小時之後，避免與現場顧客發生桌席衝突！' });
      }
    }

    // Server ALWAYS generates ID (prevents unauthenticated IDOR overwrite of existing reservations)
    const serverId = `res-${crypto.randomBytes(6).toString('hex')}`;
    const rawRequestedStatus = sanitizeString((req.body as any)?.status || '', 30);
    const resolvedStatus =
      validStaffOverride && VALID_RESERVATION_STATUSES.has(rawRequestedStatus) && rawRequestedStatus !== 'cancelled'
        ? rawRequestedStatus
        : 'pending';
    const nowIso = new Date().toISOString();

    const newReservation: Record<string, any> = {
      ...data,
      id: serverId,
      status: resolvedStatus,
      createdAt: nowIso,
      ...(resolvedStatus === 'seated' ? { seatedAt: nowIso } : {}),
    };

    try {
      await db.runTransaction(async (transaction) => {
        // 1. READS FIRST: Query existing reservations for the same date & all table configs
        const dateReservationsQuery = db.collection('reservations').where('date', '==', data.date.trim());
        const dateReservationsSnap = await transaction.get(dateReservationsQuery);
        const tablesSnap = await transaction.get(db.collection('tables'));

        const allTables = tablesSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));
        const targetMins = parseTimeToMinutes(data.time) ?? 0;

        // 2. IN-MEMORY CONFLICT VALIDATION (3-Hour Window)
        const overlapping = dateReservationsSnap.docs
          .map(d => ({ id: d.id, ...d.data() } as any))
          .filter(r => {
            if (r.status === 'cancelled' || r.status === 'rejected' || r.status === 'completed' || r.status === 'checked_out') return false;
            const rMins = parseTimeToMinutes(r.time) ?? 0;
            return Math.abs(rMins - targetMins) < 180;
          });

        const newGuestCount = parseInt(String(data.guestCount), 10) || 1;

        // 2.1 Total Store Window Capacity Check
        const unavailableTableIds = new Set<string>();
        for (const r of overlapping) {
          parseTableIds(r.tableNumber).forEach(tId => unavailableTableIds.add(tId));
        }
        const availableTables = allTables.filter(t => !unavailableTableIds.has(String(t.id).trim()));
        const availableWindowCapacity = availableTables.reduce((sum, t) => sum + (t.maxCapacity || 4), 0);

        if (allTables.length > 0 && (availableTables.length === 0 || availableWindowCapacity <= 0)) {
          throw new Error('CONFLICT:該時段已額滿！全店客席在前後3小時內皆已有預約。');
        }

        if (allTables.length > 0 && newGuestCount > availableWindowCapacity && availableWindowCapacity > 0) {
          throw new Error(`CONFLICT:用餐人數 (${newGuestCount}人) 超過該時段（含3小時用餐時段）可容納之剩餘客席上限 (${availableWindowCapacity}人)！`);
        }

        // 2.2 Selected Tables Existence, Capacity, Anti-Monopoly & Anti-Hoarding Check (blocks ghost tables!)
        const requestedTables = parseTableIds(data.tableNumber);
        if (allTables.length > 0 && requestedTables.length === 0) {
          throw new Error('HOARDING:請指定有效的預約桌號！');
        }
        const requestedTableObjs = allTables.filter(t => requestedTables.includes(String(t.id).trim()));
        if (allTables.length > 0 && requestedTableObjs.length !== requestedTables.length) {
          const validIdSet = new Set(requestedTableObjs.map(t => String(t.id).trim()));
          const unknownIds = requestedTables.filter(id => !validIdSet.has(id));
          throw new Error(`HOARDING:指定的預約桌號不存在：【${unknownIds.join(', ')}】！`);
        }
        const selectedTablesCapacity = requestedTableObjs.reduce((sum, t) => sum + (t.maxCapacity || 4), 0);

        if (allTables.length > 0 && selectedTablesCapacity < newGuestCount) {
          throw new Error(`CONFLICT:指定桌號加總人數上限 (${selectedTablesCapacity}人) 不足：不可低於用餐人數 (${newGuestCount}人)！`);
        }

        // 2.2.1 Anti-monopoly Check
        if (requestedTables.length > 1 && requestedTableObjs.length > 1) {
          for (const tbl of requestedTableObjs) {
            if (selectedTablesCapacity - (tbl.maxCapacity || 4) >= newGuestCount) {
              throw new Error(`CONFLICT:過度佔用桌席：用餐人數 (${newGuestCount}人) 無需佔用多張桌位，請精簡指定桌號以釋放客席！`);
            }
          }
        }

        // 2.2.2 Anti-hoarding Check
        if (allTables.length > 0) {
          const hoardingValidation = validateReservationCapacityAndHoarding(
            requestedTableObjs,
            newGuestCount,
            availableTables,
            requestedTables
          );
          if (!hoardingValidation.isValid) {
            throw new Error(`HOARDING:${hoardingValidation.error}`);
          }
        }

        // 2.3 Table Conflict Check
        for (const r of overlapping) {
          const rTables = parseTableIds(r.tableNumber);
          const conflictingTable = requestedTables.find(t => rTables.includes(t));
          if (conflictingTable) {
            throw new Error(`CONFLICT:預約時段衝突：【${conflictingTable} 桌】在 ${data.date} ${data.time} 前後 3 小時內已有預約 (${r.time} ${r.customerName})`);
          }
        }

        // 3. WRITES: Atomically save reservation and sync ALL assigned tables for today
        transaction.set(db.collection('reservations').doc(newReservation.id), newReservation);

        if (newReservation.date === todayDateStr && requestedTables.length > 0) {
          if (['pending', 'confirmed', 'upcoming'].includes(newReservation.status)) {
            for (const tId of requestedTables) {
              const tableDoc = allTables.find(t => String(t.id).trim() === tId);
              if (tableDoc) {
                transaction.update(db.collection('tables').doc(tId), {
                  status: 'preserved',
                  preservedFor: `${newReservation.customerName} (${newReservation.time})`,
                  preservedSource: 'reservation',
                });
              }
            }
          } else if (newReservation.status === 'seated') {
            for (const tId of requestedTables) {
              const tableDoc = allTables.find(t => String(t.id).trim() === tId);
              if (tableDoc) {
                transaction.update(db.collection('tables').doc(tId), {
                  status: 'in_use',
                  preservedFor: '',
                  preservedSource: null,
                  cleaningStartedAt: null,
                });
              }
            }
          }
        }
      });

      // ⚡ 快取即時失效
      invalidateTablesOnlyCache();
      invalidateReservationsCache();

      res.status(201).json(newReservation);
    } catch (error: any) {
      if (error instanceof Error && error.message.startsWith('CONFLICT:')) {
        return res.status(409).json({ error: error.message.replace('CONFLICT:', '') });
      }
      if (error instanceof Error && error.message.startsWith('HOARDING:')) {
        return res.status(400).json({ error: error.message.replace('HOARDING:', '') });
      }
      console.error('Error creating reservation in transaction:', error);
      sendErrorResponse(res, error);
    }
  });

  put('/reservations/:id', requireStaffAuth, async (req, res) => {
    const id = sanitizeString(req.params.id, 64);
    const body = req.body;
    if (!id || !body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: '無效的預約更新請求' });
    }

    // Explicit field whitelist (blocks mass assignment of id/notifiedAt/etc.)
    const updates: Record<string, any> = {};
    if (body.customerName !== undefined) updates.customerName = sanitizeString(body.customerName, 50);
    if (body.phone !== undefined) updates.phone = sanitizeString(body.phone, 30);
    if (body.guestCount !== undefined) updates.guestCount = Number(body.guestCount);
    if (body.tableNumber !== undefined) updates.tableNumber = sanitizeString(body.tableNumber, 100);
    if (body.date !== undefined) updates.date = sanitizeString(body.date, 10);
    if (body.time !== undefined) updates.time = sanitizeString(body.time, 10);
    if (body.notes !== undefined) updates.notes = sanitizeString(body.notes, 300);
    if (body.reservationNo !== undefined) updates.reservationNo = sanitizeString(body.reservationNo, 50);
    if (body.seatedAt !== undefined) updates.seatedAt = body.seatedAt ? sanitizeString(body.seatedAt, 50) : null;
    if (body.status !== undefined) {
      const nextStatus = sanitizeString(body.status, 30);
      if (!VALID_RESERVATION_STATUSES.has(nextStatus)) {
        return res.status(400).json({ error: `無效的預約狀態: ${nextStatus}` });
      }
      updates.status = nextStatus;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: '未提供有效的預約更新欄位' });
    }

    const todayDateStr = getTaiwanDateString();
    const nowIso = new Date().toISOString();

    try {
      let wasCancelled = false;

      await db.runTransaction(async (transaction) => {
        const resRef = db.collection('reservations').doc(id);
        const existingSnap = await transaction.get(resRef);
        if (!existingSnap.exists) {
          throw new Error('NOT_FOUND:找不到該預約紀錄');
        }
        const existing = existingSnap.data() as any;

        if (updates.status === 'cancelled') {
          const tablesToRelease = parseTableIds(existing.tableNumber);
          const tableSnaps = await Promise.all(
            tablesToRelease.map((tId) => transaction.get(db.collection('tables').doc(tId)))
          );
          for (const tSnap of tableSnaps) {
            if (tSnap.exists) {
              transaction.update(tSnap.ref, { status: 'available', preservedFor: '', preservedSource: null });
            }
          }
          transaction.delete(resRef);
          wasCancelled = true;
          return;
        }

        const merged = { ...existing, ...updates };
        const scheduleOrSeatsChanged =
          updates.customerName !== undefined ||
          updates.phone !== undefined ||
          updates.guestCount !== undefined ||
          updates.date !== undefined ||
          updates.time !== undefined ||
          updates.tableNumber !== undefined;

        let allTables: any[] = [];
        if (scheduleOrSeatsChanged) {
          const recheck = validateReservationPayload(merged);
          if (!recheck.isValid) {
            throw new Error(`INVALID:${recheck.error || '無效的預約資料'}`);
          }

          const dateReservationsSnap = await transaction.get(
            db.collection('reservations').where('date', '==', String(merged.date).trim())
          );
          const tablesSnap = await transaction.get(db.collection('tables'));
          allTables = tablesSnap.docs.map((d) => ({ id: d.id, ...d.data() } as any));

          const targetMins = parseTimeToMinutes(merged.time) ?? 0;
          const overlapping = dateReservationsSnap.docs
            .map((d) => ({ id: d.id, ...d.data() } as any))
            .filter((r) => {
              if (r.id === id) return false;
              if (['cancelled', 'rejected', 'completed', 'checked_out'].includes(r.status)) return false;
              const rMins = parseTimeToMinutes(r.time) ?? 0;
              return Math.abs(rMins - targetMins) < 180;
            });

          const requestedTables = parseTableIds(merged.tableNumber);
          const requestedTableObjs = allTables.filter((t) => requestedTables.includes(String(t.id).trim()));
          const newGuestCount = parseInt(String(merged.guestCount), 10) || 1;

          if (allTables.length > 0 && requestedTables.length > 0) {
            const unavailableTableIds = new Set<string>();
            for (const r of overlapping) {
              parseTableIds(r.tableNumber).forEach((tId) => unavailableTableIds.add(tId));
            }
            const availableTables = allTables.filter((t) => !unavailableTableIds.has(String(t.id).trim()));

            const hoardingValidation = validateReservationCapacityAndHoarding(
              requestedTableObjs,
              newGuestCount,
              availableTables,
              requestedTables
            );
            if (!hoardingValidation.isValid) {
              throw new Error(`HOARDING:${hoardingValidation.error}`);
            }

            for (const r of overlapping) {
              const rTables = parseTableIds(r.tableNumber);
              const conflict = requestedTables.find((t) => rTables.includes(t));
              if (conflict) {
                throw new Error(`CONFLICT:預約時段衝突：【${conflict} 桌】在 ${merged.date} ${merged.time} 前後 3 小時內已有預約 (${r.time} ${r.customerName})`);
              }
            }
          }
        }

        // Collect all tables to read before writing
        const oldTables = parseTableIds(existing.tableNumber);
        const newTables = parseTableIds(merged.tableNumber);
        const allAffectedTableIds = Array.from(new Set([...oldTables, ...newTables]));
        const tableSnapMap = new Map<string, FirebaseFirestore.DocumentSnapshot>();
        if (allAffectedTableIds.length > 0) {
          const snaps = await Promise.all(
            allAffectedTableIds.map((tId) => transaction.get(db.collection('tables').doc(tId)))
          );
          snaps.forEach((s) => tableSnapMap.set(s.id, s));
        }

        if (updates.status === 'seated' && !existing.seatedAt && !updates.seatedAt) {
          updates.seatedAt = nowIso;
        }

        // WRITES AFTER ALL READS
        transaction.update(resRef, updates);

        // Release tables removed during table reassignment
        const removedTables = oldTables.filter((tId) => !newTables.includes(tId));
        for (const tId of removedTables) {
          const tSnap = tableSnapMap.get(tId);
          if (tSnap?.exists) {
            transaction.update(tSnap.ref, { status: 'available', preservedFor: '', preservedSource: null });
          }
        }

        const effectiveStatus = merged.status;
        const isToday = String(merged.date || '').trim() === todayDateStr;
        if (newTables.length > 0 && (updates.status || scheduleOrSeatsChanged)) {
          for (const tId of newTables) {
            const tSnap = tableSnapMap.get(tId);
            if (!tSnap?.exists) continue;
            if (effectiveStatus === 'seated') {
              transaction.update(tSnap.ref, {
                status: 'in_use',
                preservedFor: '',
                preservedSource: null,
                cleaningStartedAt: null,
              });
            } else if (['pending', 'confirmed', 'upcoming'].includes(effectiveStatus) && isToday) {
              transaction.update(tSnap.ref, {
                status: 'preserved',
                preservedFor: `${merged.customerName} (${merged.time})`,
                preservedSource: 'reservation',
              });
            } else if (effectiveStatus === 'completed' || effectiveStatus === 'checked_out') {
              transaction.update(tSnap.ref, {
                status: 'available',
                preservedFor: '',
                preservedSource: null,
              });
            }
          }
        }
      });

      invalidateTablesOnlyCache();
      invalidateReservationsCache();
      return res.json(wasCancelled ? { success: true, message: 'Reservation cancelled and deleted' } : { success: true });
    } catch (error: any) {
      if (error instanceof Error && error.message.startsWith('NOT_FOUND:')) {
        return res.status(404).json({ error: error.message.replace('NOT_FOUND:', '') });
      }
      if (error instanceof Error && error.message.startsWith('CONFLICT:')) {
        return res.status(409).json({ error: error.message.replace('CONFLICT:', '') });
      }
      if (error instanceof Error && (error.message.startsWith('HOARDING:') || error.message.startsWith('INVALID:'))) {
        return res.status(400).json({ error: error.message.replace(/^(HOARDING|INVALID):/, '') });
      }
      console.error('Error updating reservation:', error);
      sendErrorResponse(res, error);
    }
  });

  del('/reservations/:id', requireStaffAuth, async (req, res) => {
    const id = sanitizeString(req.params.id, 64);
    if (!id) {
      return res.status(400).json({ error: '無效的預約 ID' });
    }
    try {
      await db.runTransaction(async (transaction) => {
        const resRef = db.collection('reservations').doc(id);
        const resSnap = await transaction.get(resRef);
        const resData = resSnap.exists ? resSnap.data() : null;
        const tablesToRelease = parseTableIds(resData?.tableNumber);
        const tableSnaps = await Promise.all(
          tablesToRelease.map((tId) => transaction.get(db.collection('tables').doc(tId)))
        );

        for (const tSnap of tableSnaps) {
          if (tSnap.exists) {
            transaction.update(tSnap.ref, { status: 'available', preservedFor: '', preservedSource: null });
          }
        }
        if (resSnap.exists) {
          transaction.delete(resRef);
        }
      });
      invalidateTablesOnlyCache();
      invalidateReservationsCache();
      res.json({ success: true });
    } catch (error) {
      sendErrorResponse(res, error);
    }
  });
}
