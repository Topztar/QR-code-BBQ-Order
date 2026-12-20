import { maskPreservedForPublic } from '@sabay/shared';
import { sanitizeString } from '../../validators';
import { verifyStaffToken } from '../../auth';
import { invalidateTablesOnlyCache } from '../bootstrap';
import { invalidateReservationsCache } from './reservations.routes';
import {
  SAFE_TABLE_ID_REGEX,
  sanitizeTableWritePayload,
  type RouteRegister,
  type TablesRouteContext,
} from './tables.validator';

let cachedTablesData: { data: any; timestamp: number } | null = null;
const TABLES_CACHE_TTL_MS = 10 * 1000;

export function invalidateTablesCache() {
  cachedTablesData = null;
}

export function registerTableCrudRoutes(
  helpers: { get: RouteRegister; post: RouteRegister; put: RouteRegister; del: RouteRegister },
  ctx: TablesRouteContext
) {
  const { db, requireStaffAuth, sendErrorResponse } = ctx;
  const { get, post, put, del } = helpers;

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
}
