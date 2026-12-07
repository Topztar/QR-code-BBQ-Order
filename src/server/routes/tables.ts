import express from 'express';
import crypto from 'crypto';
import { parseTableIds, getTaipeiTimeComponents } from '@sabay/shared';
import { TableConfig, Reservation } from '../../types';
import { validateReservationPayload, sanitizeString } from '../../../functions/src/validators';
import { isLocalStaffRequest } from './staff';

function maskPreservedForPublic(preservedFor: unknown): string {
  if (typeof preservedFor !== 'string') return '';
  const trimmed = preservedFor.trim();
  if (!trimmed) return '';
  const timeMatch = trimmed.match(/\((\d{1,2}:\d{2})\)/);
  return timeMatch ? `已預約 (${timeMatch[1]})` : '已預約';
}

const VALID_RES_STATUSES = new Set([
  'pending',
  'confirmed',
  'upcoming',
  'seated',
  'completed',
  'checked_out',
  'cancelled',
]);
const ACTIVE_VERIFY_STATUSES = new Set(['pending', 'confirmed', 'upcoming', 'seated']);

export interface TablesRouteContext {
  getLiveTables: () => TableConfig[];
  setLiveTables: (tables: TableConfig[]) => void;
  getLiveReservations: () => Reservation[];
  setLiveReservations: (reservations: Reservation[]) => void;
  getLiveOrders: () => any[];
  setLiveOrders: (orders: any[]) => void;
  getLiveNotificationSettings: () => any;
  getFirestoreDb: () => any;
  getTableCheckoutTimeouts: () => Map<string, NodeJS.Timeout>;
  getLiveTakeoutSeq: () => number;
  setLiveTakeoutSeq: (seq: number) => void;
  getLastTakeoutDate: () => string;
  setLastTakeoutDate: (date: string) => void;
  syncTableStatusesWithTodayReservations: () => void;
  cleanupUnlistedReservationData: () => void;
  validateReservationBooking: (date: string, time: string, guestCount: number, tableNumber: string, isStaffOverride: boolean, currentId?: string) => { error?: string };
  sendReservationNotifications: (reservation: any, options: any) => Promise<any>;
  saveStateToDisk: () => void;
  reservationRateLimiter?: express.RequestHandler;
  setDoc: any;
  doc: any;
  deleteDoc: any;
}

export function registerTablesRoutes(app: express.Express, ctx: TablesRouteContext) {
  const {
    getLiveTables,
    getLiveReservations,
    getLiveOrders,
    setLiveOrders,
    getLiveNotificationSettings,
    getFirestoreDb,
    getTableCheckoutTimeouts,
    getLiveTakeoutSeq,
    setLiveTakeoutSeq,
    getLastTakeoutDate,
    setLastTakeoutDate,
    syncTableStatusesWithTodayReservations,
    cleanupUnlistedReservationData,
    validateReservationBooking,
    sendReservationNotifications,
    saveStateToDisk,
    reservationRateLimiter = ((_req, _res, next) => next()),
    setDoc,
    doc,
    deleteDoc
  } = ctx;

  // Tables Management Endpoints
  app.get('/api/tables', (req, res) => {
    syncTableStatusesWithTodayReservations();
    const isStaff = isLocalStaffRequest(req);
    res.setHeader('Vary', 'Authorization');
    res.setHeader('Cache-Control', isStaff || Boolean(req?.headers?.authorization) ? 'private, no-cache, no-store, must-revalidate' : 'public, max-age=5');
    const tables = getLiveTables();
    res.json(
      isStaff
        ? tables
        : tables.map((tb) => ({
            ...tb,
            preservedFor: maskPreservedForPublic(tb.preservedFor),
          }))
    );
  });

  app.post('/api/tables', (req, res) => {
    const { id, qrCodeUrl, status, preservedFor, preservedSource, mergedWith, positionX, positionY, maxCapacity } = req.body;
    if (!id) {
      return res.status(400).json({ error: 'Missing required field: id / 缺少桌號 ID' });
    }
    const cleanId = id.toString().trim();
    if (!cleanId) {
      return res.status(400).json({ error: 'Invalid Table ID / 無效桌號' });
    }
    const liveTables = getLiveTables();
    if (liveTables.some(t => t.id === cleanId)) {
      return res.status(400).json({ error: 'Table ID already exists / 桌號已存在' });
    }
    const newTable: TableConfig = {
      id: cleanId,
      qrCodeUrl: qrCodeUrl || `/?table=${cleanId}`,
      status: status || 'available',
      preservedFor: preservedFor || '',
      ...(preservedSource === 'manual' || preservedSource === 'reservation' ? { preservedSource } : {}),
      mergedWith: mergedWith || '',
      positionX: positionX !== undefined ? parseFloat(positionX) : 10,
      positionY: positionY !== undefined ? parseFloat(positionY) : 10,
      maxCapacity: maxCapacity !== undefined ? parseInt(maxCapacity, 10) : undefined
    };
    liveTables.push(newTable);
    liveTables.sort((a, b) => {
      const numA = parseInt(a.id, 10);
      const numB = parseInt(b.id, 10);
      if (!isNaN(numA) && !isNaN(numB)) {
        return numA - numB;
      }
      return a.id.localeCompare(b.id);
    });
    syncTableStatusesWithTodayReservations();
    saveStateToDisk();
    res.status(201).json(newTable);
  });

  app.put('/api/tables/:id', (req, res) => {
    const { id } = req.params;
    const { qrCodeUrl, status, preservedFor, preservedSource, mergedWith, positionX, positionY, maxCapacity, cleaningStartedAt } = req.body;
    const decodedId = decodeURIComponent(id).trim();
    const liveTables = getLiveTables();
    const tableCheckoutTimeouts = getTableCheckoutTimeouts();
    const tableIndex = liveTables.findIndex(t => t.id.toString().trim() === decodedId);
    if (tableIndex > -1) {
      if (qrCodeUrl !== undefined) {
        liveTables[tableIndex].qrCodeUrl = qrCodeUrl;
      }
      if (status !== undefined) {
        liveTables[tableIndex].status = status;
        if (status === 'cleaning' && cleaningStartedAt === undefined && !liveTables[tableIndex].cleaningStartedAt) {
          liveTables[tableIndex].cleaningStartedAt = new Date().toISOString();
        } else if (status !== 'cleaning') {
          liveTables[tableIndex].cleaningStartedAt = null;
          if (tableCheckoutTimeouts.has(decodedId)) {
            clearTimeout(tableCheckoutTimeouts.get(decodedId)!);
            tableCheckoutTimeouts.delete(decodedId);
          }
        }
        if (status !== 'preserved' && preservedSource === undefined) {
          liveTables[tableIndex].preservedSource = undefined;
        }
      }
      if (cleaningStartedAt !== undefined) {
        liveTables[tableIndex].cleaningStartedAt = cleaningStartedAt;
      }
      if (preservedFor !== undefined) {
        liveTables[tableIndex].preservedFor = preservedFor;
      }
      if (preservedSource !== undefined) {
        liveTables[tableIndex].preservedSource =
          preservedSource === 'manual' || preservedSource === 'reservation' ? preservedSource : undefined;
      }
      if (mergedWith !== undefined) {
        liveTables[tableIndex].mergedWith = mergedWith;
      }
      if (positionX !== undefined) {
        liveTables[tableIndex].positionX = parseFloat(positionX);
      }
      if (positionY !== undefined) {
        liveTables[tableIndex].positionY = parseFloat(positionY);
      }
      if (maxCapacity !== undefined) {
        liveTables[tableIndex].maxCapacity = parseInt(maxCapacity, 10);
      }
      saveStateToDisk();
      return res.json({ success: true, table: liveTables[tableIndex] });
    }
    res.status(404).json({ error: 'Table not found / 找不到此桌號' });
  });

  app.delete('/api/tables/:id', (req, res) => {
    const { id } = req.params;
    const decodedId = decodeURIComponent(id).trim();
    const liveTables = getLiveTables();
    const tableIndex = liveTables.findIndex(t => t.id.toString().trim() === decodedId);
    if (tableIndex > -1) {
      const deleted = liveTables.splice(tableIndex, 1);
      saveStateToDisk();
      return res.json({ success: true, deleted });
    }
    res.status(404).json({ error: 'Table not found / 找不到此桌號' });
  });

  // Public non-PII reservation verification endpoint (parity with Cloud Functions)
  app.get('/api/reservations/verify', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const no = sanitizeString(req.query.no, 50);
    if (!no) return res.json({ valid: false });

    const todayStr = getTaipeiTimeComponents().dateStr;
    const matched = getLiveReservations().find(
      (r) =>
        (r.id === no || r.reservationNo === no) &&
        ACTIVE_VERIFY_STATUSES.has(String(r.status || '')) &&
        (!r.date || String(r.date).trim() >= todayStr)
    );
    if (!matched) return res.json({ valid: false });

    return res.json({
      valid: true,
      reservationDate: matched.date || '',
      reservationTime: matched.time || '',
      tableNumber: matched.tableNumber || '',
    });
  });

  // Reservations Management Endpoints
  app.get('/api/reservations', (req, res) => {
    const authHeader = req?.headers?.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: '未授權存取：憑證格式不正確' });
    }
    if (!isLocalStaffRequest(req)) {
      return res.status(403).json({ error: '安全憑證無效或已過期，請確認管理員權限' });
    }
    res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
    cleanupUnlistedReservationData();
    syncTableStatusesWithTodayReservations();
    res.json(getLiveReservations());
  });

  app.post('/api/reservations', reservationRateLimiter, (req, res) => {
    const payloadCheck = validateReservationPayload(req.body);
    if (!payloadCheck.isValid || !payloadCheck.sanitizedData) {
      return res.status(400).json({ error: payloadCheck.error || '無效的預約資料格式' });
    }
    const data = payloadCheck.sanitizedData;
    if (!data.tableNumber) {
      return res.status(400).json({ error: 'Missing required field: tableNumber / 請指定預約桌號' });
    }

    const validStaffOverride = Boolean(req.body?.isStaffOverride) && isLocalStaffRequest(req);
    const validation = validateReservationBooking(
      data.date,
      data.time,
      data.guestCount,
      data.tableNumber,
      validStaffOverride
    );
    if (validation.error) {
      return res.status(400).json({ error: validation.error });
    }

    const rawStatus = sanitizeString(req.body?.status || '', 30);
    const resolvedStatus = (
      validStaffOverride && VALID_RES_STATUSES.has(rawStatus) && rawStatus !== 'cancelled'
        ? rawStatus
        : 'pending'
    ) as Reservation['status'];
    const nowIso = new Date().toISOString();

    const newReservation: Reservation = {
      id: `res-${crypto.randomBytes(6).toString('hex')}`,
      customerName: data.customerName,
      phone: data.phone,
      guestCount: data.guestCount,
      tableNumber: data.tableNumber,
      date: data.date,
      time: data.time,
      notes: data.notes || '',
      status: resolvedStatus,
      createdAt: nowIso,
      ...(resolvedStatus === 'seated' ? { seatedAt: nowIso } : {}),
      ...(data.reservationNo ? { reservationNo: data.reservationNo } : {}),
      source: data.source || 'direct',
      utm_medium: data.utm_medium || '',
    };
    const liveReservations = getLiveReservations();
    liveReservations.push(newReservation);

    // Sync table status with reservation (only for today's reservations)
    syncTableStatusesWithTodayReservations();

    const firestoreDb = getFirestoreDb();
    if (firestoreDb && setDoc && doc) {
      setDoc(doc(firestoreDb, 'reservations', newReservation.id), newReservation)
        .catch((err: any) => console.error('[Firebase] Failed to sync new reservation to firestore:', err));
    }

    saveStateToDisk();

    // Real-time Admin Notifications (LINE & Gmail) - non-blocking background dispatch
    sendReservationNotifications(newReservation, { notificationConfig: getLiveNotificationSettings() }).catch((err: any) => {
      console.error('[Notification] Background dispatch error:', err);
    });

    res.status(201).json(newReservation);
  });

  app.put('/api/reservations/:id', (req, res) => {
    const { id } = req.params;
    const { customerName, phone, guestCount, tableNumber, date, time, notes, status, reservationNo, seatedAt } = req.body;
    const decodedId = decodeURIComponent(id).trim();
    const liveReservations = getLiveReservations();
    const liveTables = getLiveTables();
    const firestoreDb = getFirestoreDb();
    const index = liveReservations.findIndex(r => r.id === decodedId || (r as any).reservationNo === decodedId);
    if (index > -1) {
      const existing = liveReservations[index];
      const newDate = date !== undefined ? String(date).trim() : existing.date;
      const newTime = time !== undefined ? String(time).trim() : existing.time;
      const newTable = tableNumber !== undefined ? String(tableNumber).trim() : existing.tableNumber;
      const newStatus = status !== undefined ? status : existing.status;

      if (status !== undefined && !VALID_RES_STATUSES.has(String(status))) {
        return res.status(400).json({ error: `無效的預約狀態: ${status}` });
      }

      const twNow = getTaipeiTimeComponents();
      const maxDateUtc = new Date(Date.UTC(twNow.year, twNow.month - 1, twNow.date));
      maxDateUtc.setUTCMonth(maxDateUtc.getUTCMonth() + 3);
      const maxDateStr = `${maxDateUtc.getUTCFullYear()}-${String(maxDateUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(maxDateUtc.getUTCDate()).padStart(2, '0')}`;
      if (newDate && newDate > maxDateStr) {
        return res.status(400).json({ error: `預約日期最多只能提前 3 個月 (最晚至 ${maxDateStr})！` });
      }

      // 預約若被取消，一併刪除該預約紀錄與專屬點餐通道並釋放所有關聯桌位
      if (newStatus === 'cancelled') {
        const [deleted] = liveReservations.splice(index, 1);
        for (const tId of parseTableIds(deleted.tableNumber)) {
          const tb = liveTables.find(t => t.id.toString().trim() === tId);
          if (tb) {
            tb.status = 'available';
            tb.preservedFor = '';
            tb.preservedSource = undefined;
          }
        }
        cleanupUnlistedReservationData();
        syncTableStatusesWithTodayReservations();
        saveStateToDisk();
        if (firestoreDb && deleteDoc && doc) {
          deleteDoc(doc(firestoreDb, 'reservations', deleted.id)).catch((err: any) => console.error('[Firebase] Failed to delete cancelled reservation:', err));
        }
        return res.json({ success: true, message: 'Reservation cancelled and deleted / 預約已取消並刪除', reservation: deleted });
      }

      if (newStatus !== 'cancelled' && (date !== undefined || time !== undefined || tableNumber !== undefined || guestCount !== undefined)) {
        const validStaffOverride = Boolean(req.body?.isStaffOverride) && isLocalStaffRequest(req);
        const validation = validateReservationBooking(
          newDate,
          newTime,
          guestCount !== undefined ? parseInt(guestCount as any, 10) || 1 : existing.guestCount,
          newTable,
          validStaffOverride,
          existing.id
        );
        if (validation.error) {
          return res.status(400).json({ error: validation.error });
        }
      }
      const oldTableIds = parseTableIds(existing.tableNumber);
      if (customerName !== undefined) liveReservations[index].customerName = sanitizeString(customerName, 50);
      if (phone !== undefined) liveReservations[index].phone = sanitizeString(phone, 30);
      if (guestCount !== undefined) liveReservations[index].guestCount = parseInt(guestCount, 10) || 1;
      if (tableNumber !== undefined) liveReservations[index].tableNumber = sanitizeString(tableNumber, 100);
      if (date !== undefined) liveReservations[index].date = newDate;
      if (time !== undefined) liveReservations[index].time = newTime;
      if (notes !== undefined) liveReservations[index].notes = sanitizeString(notes, 300);
      if (reservationNo !== undefined) liveReservations[index].reservationNo = sanitizeString(reservationNo, 50);
      if (seatedAt !== undefined) liveReservations[index].seatedAt = seatedAt ? sanitizeString(seatedAt, 50) : undefined;
      if (status !== undefined) {
        liveReservations[index].status = status;
        if (status === 'seated' && !liveReservations[index].seatedAt) {
          liveReservations[index].seatedAt = new Date().toISOString();
        }
      }

      const updatedRes = liveReservations[index];
      const newTableIds = parseTableIds(updatedRes.tableNumber);
      // Release tables removed during reassignment
      for (const removedId of oldTableIds.filter(tId => !newTableIds.includes(tId))) {
        const tb = liveTables.find(t => t.id.toString().trim() === removedId);
        if (tb) {
          tb.status = 'available';
          tb.preservedFor = '';
          tb.preservedSource = undefined;
        }
      }

      if (updatedRes.status === 'seated') {
        for (const tId of newTableIds) {
          const tb = liveTables.find(t => t.id.toString().trim() === tId);
          if (tb) {
            tb.status = 'in_use';
            tb.preservedFor = '';
            tb.preservedSource = undefined;
            tb.cleaningStartedAt = null;
          }
        }
      } else if (updatedRes.status === 'completed' || updatedRes.status === 'checked_out') {
        for (const tId of newTableIds) {
          const tb = liveTables.find(t => t.id.toString().trim() === tId);
          if (tb) {
            tb.status = 'available';
            tb.preservedFor = '';
            tb.preservedSource = undefined;
          }
        }
      } else {
        syncTableStatusesWithTodayReservations();
      }

      saveStateToDisk();
      return res.json({ success: true, reservation: liveReservations[index] });
    }
    res.status(404).json({ error: 'Reservation not found / 找不到此預約' });
  });

  app.delete('/api/reservations/:id', async (req, res) => {
    const { id } = req.params;
    const decodedId = decodeURIComponent(id).trim();
    const liveReservations = getLiveReservations();
    const liveTables = getLiveTables();
    const firestoreDb = getFirestoreDb();
    const index = liveReservations.findIndex(r => r.id === decodedId || (r as any).reservationNo === decodedId);
    if (index > -1) {
      const [deleted] = liveReservations.splice(index, 1);

      for (const tId of parseTableIds(deleted.tableNumber)) {
        const tb = liveTables.find(t => t.id.toString().trim() === tId);
        if (tb) {
          tb.status = 'available';
          tb.preservedFor = '';
          tb.preservedSource = undefined;
        }
      }

      // 手動刪除訂位資料時，暫存的訂位點餐資料也一併刪除
      let liveOrders = getLiveOrders();
      if (Array.isArray(liveOrders)) {
        const deletedTables = parseTableIds(deleted.tableNumber);
        liveOrders = liveOrders.filter(order => {
          if (!order.reservationNo && !order.reservationDate) return true;
          const isMatchingResNo = order.reservationNo && (
            order.reservationNo === deleted.id ||
            order.reservationNo === (deleted as any).reservationNo ||
            order.reservationNo === decodedId
          );
          const isMatchingTableAndDate = order.reservationDate &&
            order.reservationDate === deleted.date &&
            deletedTables.includes(String(order.tableNumber).trim());
          return !(isMatchingResNo || isMatchingTableAndDate);
        });
        setLiveOrders(liveOrders);
      }

      cleanupUnlistedReservationData();
      syncTableStatusesWithTodayReservations();
      saveStateToDisk();

      if (firestoreDb && deleteDoc && doc) {
        try {
          await deleteDoc(doc(firestoreDb, 'reservations', deleted.id));
        } catch (err) {
          console.error('[Firebase] Failed to delete reservation:', err);
        }
      }

      return res.json({ success: true, deleted });
    }
    res.status(404).json({ error: 'Reservation not found / 找不到此預約' });
  });

  // Takeout scan auto-increment & daily Asia/Taipei midnight-reset endpoint
  app.post('/api/takeout/scan', (_req, res) => {
    const today = getTaipeiTimeComponents().dateStr;
    let liveTakeoutSeq = getLiveTakeoutSeq();
    if (today !== getLastTakeoutDate()) {
      liveTakeoutSeq = 0;
      setLastTakeoutDate(today);
    }
    liveTakeoutSeq++;
    setLiveTakeoutSeq(liveTakeoutSeq);
    const assigned = `外帶 #${liveTakeoutSeq}`;
    saveStateToDisk();
    res.json({ success: true, tableNumber: assigned, sequence: liveTakeoutSeq });
  });

  app.get('/api/takeout/status', (_req, res) => {
    const today = getTaipeiTimeComponents().dateStr;
    let liveTakeoutSeq = getLiveTakeoutSeq();
    if (today !== getLastTakeoutDate()) {
      liveTakeoutSeq = 0;
      setLastTakeoutDate(today);
      setLiveTakeoutSeq(0);
    }
    res.json({ sequence: liveTakeoutSeq, lastResetDate: getLastTakeoutDate() });
  });
}
