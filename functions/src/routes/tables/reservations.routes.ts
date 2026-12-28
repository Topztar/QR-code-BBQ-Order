import * as crypto from 'crypto';
import {
  parseTableIds,
  parseTimeToMinutes,
  getTaipeiTimeComponents,
  validateReservationConflicts,
} from '@sabay/shared';
import {
  sanitizeString,
  validateReservationPayload,
  validateReservationCapacityAndHoarding,
} from '../../validators';
import { verifyStaffToken } from '../../auth';
import { invalidateTablesOnlyCache } from '../../helpers';
import {
  ACTIVE_VERIFY_STATUSES,
  VALID_RESERVATION_STATUSES,
  getTaiwanDateString,
  type RouteRegister,
  type TablesRouteContext,
} from './tables.validator';

let cachedReservationsData: { data: any[]; dateStr: string; timestamp: number } | null = null;
const RESERVATIONS_CACHE_TTL_MS = 120 * 1000;

export function invalidateReservationsCache() {
  cachedReservationsData = null;
}

export function registerReservationsRoutes(
  helpers: { get: RouteRegister; post: RouteRegister; put: RouteRegister; del: RouteRegister },
  ctx: TablesRouteContext
) {
  const { db, requireStaffAuth, createRateLimiter, sendErrorResponse } = ctx;
  const { get, post, put, del } = helpers;
  const reservationRateLimiter = createRateLimiter(15, 60 * 1000, '預約提交');
  const verifyReservationLimiter = createRateLimiter(30, 60 * 1000, '訂位單號驗證');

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

  // Get Reservations (Staff Protected)
  get('/reservations', requireStaffAuth, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      const nowMs = Date.now();
      const wantsFresh = req.query.fresh === '1' || req.query.fresh === 'true';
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

  // Create Reservation (with Atomic Firestore Transaction Conflict Prevention via @sabay/shared SSOT)
  post('/reservations', reservationRateLimiter, async (req, res) => {
    const validation = validateReservationPayload(req.body);
    if (!validation.isValid || !validation.sanitizedData) {
      return res.status(400).json({ error: validation.error || '無效的預約資料格式' });
    }
    const data = validation.sanitizedData;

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

    // Pre-check date horizon & 4-hour advance rule via SSOT before opening transaction
    const preCheck = validateReservationConflicts(
      {
        date: data.date,
        time: data.time,
        guestCount: Number(data.guestCount) || 1,
        tableNumber: data.tableNumber || '',
        isStaffOverride: validStaffOverride,
      },
      [],
      [],
      { enforceDateAndAdvanceRules: true }
    );
    if (!preCheck.isValid) {
      return res.status(preCheck.statusCode || 400).json({ error: preCheck.error });
    }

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
        // 1. READS FIRST
        const dateReservationsQuery = db.collection('reservations').where('date', '==', data.date.trim());
        const dateReservationsSnap = await transaction.get(dateReservationsQuery);
        const tablesSnap = await transaction.get(db.collection('tables'));

        const allTables = tablesSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));
        const dateReservations = dateReservationsSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));

        // 2. SSOT IN-MEMORY CONFLICT VALIDATION
        const conflictCheck = validateReservationConflicts(
          {
            date: data.date,
            time: data.time,
            guestCount: parseInt(String(data.guestCount), 10) || 1,
            tableNumber: data.tableNumber || '',
            isStaffOverride: validStaffOverride,
            allowMonopoly: false,
          },
          dateReservations,
          allTables
        );
        if (!conflictCheck.isValid) {
          const err: any = new Error(conflictCheck.error || '預約時段或客席衝突');
          err.statusCode = conflictCheck.statusCode || 400;
          throw err;
        }

        const requestedTables = parseTableIds(data.tableNumber);

        // 3. WRITES AFTER ALL READS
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

      invalidateTablesOnlyCache();
      invalidateReservationsCache();

      res.status(201).json(newReservation);
    } catch (error: any) {
      if (error?.statusCode === 409 || error?.statusCode === 400) {
        return res.status(error.statusCode).json({ error: error.message });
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

        if (scheduleOrSeatsChanged) {
          const recheck = validateReservationPayload(merged);
          if (!recheck.isValid) {
            throw new Error(`INVALID:${recheck.error || '無效的預約資料'}`);
          }

          const dateReservationsSnap = await transaction.get(
            db.collection('reservations').where('date', '==', String(merged.date).trim())
          );
          const tablesSnap = await transaction.get(db.collection('tables'));
          const allTables = tablesSnap.docs.map((d) => ({ id: d.id, ...d.data() } as any));
          const requestedTables = parseTableIds(merged.tableNumber);

          if (allTables.length > 0 && requestedTables.length > 0) {
            const targetMins = parseTimeToMinutes(merged.time) ?? 0;
            const overlapping = dateReservationsSnap.docs
              .map((d) => ({ id: d.id, ...d.data() } as any))
              .filter((r) => {
                if (r.id === id) return false;
                if (['cancelled', 'rejected', 'completed', 'checked_out'].includes(r.status)) return false;
                const rMins = parseTimeToMinutes(r.time) ?? 0;
                return Math.abs(rMins - targetMins) < 180;
              });

            const requestedTableObjs = allTables.filter((t) => requestedTables.includes(String(t.id).trim()));
            const newGuestCount = parseInt(String(merged.guestCount), 10) || 1;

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
