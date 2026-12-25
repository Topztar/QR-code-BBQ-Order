/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import { createStaffAuthMiddleware, invalidateAuthCache } from '../functions/src/auth';
import { executeBatchArchiveBeforeDate } from '../functions/src/routes/orders/orders.repository';
import { registerOrdersRoutes } from '../functions/src/routes/orders';

describe('Batch 1 P0 Security & Data Integrity Regressions', () => {
  beforeEach(() => {
    invalidateAuthCache();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    invalidateAuthCache();
    vi.restoreAllMocks();
  });

  describe('P0-1: Staff auth returns 401 on expired/invalid tokens and offlineQueue pauses safely', () => {
    const makeMockAuthDb = (sessions: Array<{ token: string; expiresAt: number }>) => ({
      collection: (colName: string) => {
        if (colName === 'staff_sessions') {
          return {
            doc: (_hash: string) => ({
              get: async () => ({ exists: false, data: () => undefined }),
            }),
          };
        }
        expect(colName).toBe('secrets');
        return {
          doc: (id: string) => {
            expect(id).toBe('credentials');
            return {
              get: async () => ({
                exists: true,
                data: () => ({ activeSessions: sessions }),
              }),
            };
          },
        };
      },
    }) as any;

    const invokeMiddleware = async (mw: any, authHeader?: string) => {
      let statusCode = 200;
      let body: any = null;
      let nextCalled = false;
      const req: any = { headers: authHeader ? { authorization: authHeader } : {} };
      const res: any = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(payload: any) {
          body = payload;
          return this;
        },
      };
      await mw(req, res, () => {
        nextCalled = true;
      });
      return { statusCode, body, nextCalled };
    };

    it('returns HTTP 401 with code TOKEN_EXPIRED when token is expired', async () => {
      const db = makeMockAuthDb([
        { token: 'st_expired_123', expiresAt: Date.now() - 60_000 },
      ]);
      const mw = createStaffAuthMiddleware(db);
      const result = await invokeMiddleware(mw, 'Bearer st_expired_123');

      expect(result.nextCalled).toBe(false);
      expect(result.statusCode).toBe(401);
      expect(result.body?.code).toBe('TOKEN_EXPIRED');
    });

    it('returns HTTP 401 with code TOKEN_INVALID when token is unrecognized', async () => {
      const db = makeMockAuthDb([
        { token: 'st_valid_999', expiresAt: Date.now() + 60_000 },
      ]);
      const mw = createStaffAuthMiddleware(db);
      const result = await invokeMiddleware(mw, 'Bearer st_wrong_000');

      expect(result.nextCalled).toBe(false);
      expect(result.statusCode).toBe(401);
      expect(result.body?.code).toBe('TOKEN_INVALID');
    });

    it('pauses offlineQueue without discarding queued staff mutation on 401 from expired token', async () => {
      vi.resetModules();
      const {
        addRequestToQueue,
        clearOfflineQueue,
        getOfflineQueue,
        isOfflineQueuePaused,
        processOfflineQueue,
      } = await import('../src/lib/offlineQueue');

      clearOfflineQueue();
      addRequestToQueue(
        '/api/orders/ORD-1/status',
        'PUT',
        { status: 'preparing' },
        '變更 ORD-1 為製作中'
      );
      expect(getOfflineQueue()).toHaveLength(1);

      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
      const db = makeMockAuthDb([
        { token: 'st_expired_123', expiresAt: Date.now() - 60_000 },
      ]);
      const mw = createStaffAuthMiddleware(db);
      const mwResult = await invokeMiddleware(mw, 'Bearer st_expired_123');

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify(mwResult.body), {
          status: mwResult.statusCode,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const summary = await processOfflineQueue();
      expect(summary.successCount).toBe(0);
      expect(summary.failureCount).toBe(1);
      expect(isOfflineQueuePaused()).toBe(true);
      // Queued mutation must be preserved and retryCount reverted
      const remaining = getOfflineQueue();
      expect(remaining).toHaveLength(1);
      expect(remaining[0].retryCount).toBe(0);
      expect(dispatchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'sabay_auth_expired',
          detail: expect.objectContaining({ status: 401 }),
        })
      );
    });
  });

  describe('P0-2: executeBatchArchiveBeforeDate migrates directly to archived_orders within 500-op batch limit', () => {
    const createInMemoryArchiveDb = (initialOrders: Record<string, any>) => {
      const orders = new Map<string, any>(Object.entries(initialOrders));
      const archivedOrders = new Map<string, any>();
      const idempotencyKeys = new Map<string, any>();
      const batchOpCounts: number[] = [];

      const db: any = {
        orders,
        archivedOrders,
        idempotencyKeys,
        batchOpCounts,
        collection: (colName: string) => {
          if (colName === '_idempotency_keys') {
            return {
              doc: (id: string) => ({
                id,
                col: colName,
                get: async () => ({
                  exists: idempotencyKeys.has(id),
                  data: () => idempotencyKeys.get(id),
                }),
              }),
            };
          }
          if (colName === 'archived_orders') {
            return {
              doc: (id: string) => ({ id, col: colName }),
            };
          }
          if (colName === 'orders') {
            const buildQuery = (filters: { lt?: string; afterCreatedAt?: string; afterId?: string; lim?: number }) => ({
              where: (_field: string, op: string, val: string) =>
                buildQuery({ ...filters, lt: op === '<' ? val : filters.lt }),
              orderBy: () => buildQuery(filters),
              startAfter: (docSnap: any) =>
                buildQuery({
                  ...filters,
                  afterCreatedAt: docSnap.data().createdAt,
                  afterId: docSnap.id,
                }),
              limit: (n: number) => buildQuery({ ...filters, lim: n }),
              get: async () => {
                const matched = Array.from(orders.entries())
                  .filter(([, data]) => (filters.lt ? data.createdAt < filters.lt : true))
                  .sort(([idA, a], [idB, b]) => {
                    const cmp = b.createdAt.localeCompare(a.createdAt);
                    return cmp !== 0 ? cmp : idB.localeCompare(idA);
                  })
                  .filter(([id, data]) => {
                    if (!filters.afterCreatedAt) return true;
                    const cmp = data.createdAt.localeCompare(filters.afterCreatedAt);
                    return cmp < 0 || (cmp === 0 && id.localeCompare(filters.afterId || '') < 0);
                  })
                  .slice(0, filters.lim || 1000)
                  .map(([id, data]) => ({
                    id,
                    ref: { id, col: 'orders' },
                    data: () => ({ ...data }),
                  }));
                return {
                  empty: matched.length === 0,
                  size: matched.length,
                  docs: matched,
                  forEach: (cb: (doc: any) => void) => matched.forEach(cb),
                };
              },
            });
            return buildQuery({});
          }
          throw new Error(`Unexpected collection: ${colName}`);
        },
        batch: () => {
          const ops: Array<() => void> = [];
          return {
            set: (ref: any, data: any) => {
              ops.push(() => {
                if (ref.col === 'archived_orders') archivedOrders.set(ref.id, data);
                if (ref.col === '_idempotency_keys') idempotencyKeys.set(ref.id, data);
              });
            },
            delete: (ref: any) => {
              ops.push(() => {
                if (ref.col === 'orders') orders.delete(ref.id);
              });
            },
            commit: async () => {
              batchOpCounts.push(ops.length);
              if (ops.length > 500) {
                throw new Error(`Firestore batch limit exceeded: ${ops.length}`);
              }
              ops.forEach((op) => op());
            },
          };
        },
      };
      return db;
    };

    it('migrates paid, completed, and legacy ARCHIVED orders atomically, preserves status, and chunks under 500 ops', async () => {
      const seed: Record<string, any> = {};
      for (let i = 0; i < 205; i++) {
        const ts = new Date(Date.UTC(2025, 0, 1, 0, 0, i)).toISOString();
        seed[`ORD-OLD-${i}`] = {
          id: `ORD-OLD-${i}`,
          status: i === 0 ? 'ARCHIVED' : i % 2 === 0 ? 'paid' : 'completed',
          createdAt: ts,
          total: 100 + i,
        };
      }
      seed['ORD-RECENT'] = {
        id: 'ORD-RECENT',
        status: 'paid',
        createdAt: '2026-12-01T10:00:00.000Z',
        total: 500,
      };

      const db = createInMemoryArchiveDb(seed);
      const res = await executeBatchArchiveBeforeDate(db, '2026-01-01T00:00:00.000Z', 'idem-batch-1');

      expect(res).toEqual({ deletedCount: 205 });
      expect(db.orders.size).toBe(1);
      expect(db.orders.has('ORD-RECENT')).toBe(true);
      expect(db.archivedOrders.size).toBe(205);

      // Every write batch stayed <= 500 ops (200 * 2 = 400, 5 * 2 = 10, idempotency = 1)
      expect(Math.max(...db.batchOpCounts)).toBeLessThanOrEqual(400);

      // Original statuses preserved; legacy ARCHIVED labeled clearly
      expect(db.archivedOrders.get('ORD-OLD-0').archivedReason).toBe('legacy_archived');
      expect(db.archivedOrders.get('ORD-OLD-1').status).toBe('completed');
      expect(db.archivedOrders.get('ORD-OLD-1').archivedReason).toBe('completed');
      expect(db.archivedOrders.get('ORD-OLD-2').status).toBe('paid');
      expect(db.archivedOrders.get('ORD-OLD-2').archivedBy).toBe('admin_batch_delete');
      expect(db.archivedOrders.get('ORD-OLD-2').isDeleted).toBe(true);

      // Repeated call with same idempotency key returns cached result
      const repeat = await executeBatchArchiveBeforeDate(db, '2026-01-01T00:00:00.000Z', 'idem-batch-1');
      expect(repeat).toEqual({ deletedCount: 205, cached: true });
    });
  });

  describe('P0-3: orders.ts routes errors through sendErrorResponse without leaking raw error objects', () => {
    it('never calls res.send(error) or returns details: error on unexpected 500 errors', async () => {
      const app = express() as any;
      const sendErrorResponse = vi.fn((res: any, _err: any, ctx?: string) => {
        res.status(500).json({ error: `${ctx || '伺服器內部錯誤'}，請稍後再試`, errorId: 'err_test' });
      });

      const boom = new Error('SENSITIVE_INTERNAL_DB_TRACE');
      const failingDb: any = {
        collection: () => ({
          doc: () => ({
            get: async () => { throw boom; },
            set: async () => { throw boom; },
            update: async () => { throw boom; },
          }),
          where: () => ({
            limit: () => ({
              get: async () => { throw boom; },
            }),
          }),
        }),
        runTransaction: async () => { throw boom; },
      };

      registerOrdersRoutes(app, {
        db: failingDb,
        storageBucket: {} as any,
        requireStaffAuth: (_req, _res, next) => next(),
        requireAppCheck: (_req, _res, next) => next(),
        createRateLimiter: () => (_req, _res, next) => next(),
        sendErrorResponse,
      });

      const cases: Array<{ method: string; path: string; req: any }> = [
        { method: 'get', path: '/api/print-logs', req: {} },
        { method: 'post', path: '/api/print-logs/clear', req: {} },
        { method: 'put', path: '/api/orders/:id/status', req: { params: { id: 'o1' }, body: { status: 'preparing' } } },
        { method: 'put', path: '/api/orders/:id/table-number', req: { params: { id: 'o1' }, body: { tableNumber: '2' } } },
        { method: 'put', path: '/api/orders/:id/quick-notes', req: { params: { id: 'o1' }, body: { quickNotes: 'no onion' } } },
        { method: 'put', path: '/api/orders/:id/flag', req: { params: { id: 'o1' }, body: { isFlagged: true, flagReason: 'vip' } } },
        { method: 'put', path: '/api/orders/:id/items', req: { params: { id: 'o1' }, body: { items: [] } } },
        { method: 'put', path: '/api/orders/:id/checkout', req: { params: { id: 'o1' }, body: { paymentMethod: 'cash', total: 100 } } },
        { method: 'post', path: '/api/orders/bulk-checkout', req: { body: { orderIds: ['o1'], paymentMethod: 'cash', total: 100 } } },
        { method: 'put', path: '/api/orders/:id/complete', req: { params: { id: 'o1' } } },
        { method: 'put', path: '/api/orders/:id/items/:itemId/complete', req: { params: { id: 'o1', itemId: 'i1' }, body: { isCompleted: true } } },
        { method: 'delete', path: '/api/orders/:id', req: { params: { id: 'o1' }, body: {} } },
        { method: 'put', path: '/api/orders/:id/rate', req: { params: { id: 'o1' }, body: { rating: 5, feedback: 'good' } } },
      ];

      for (const c of cases) {
        sendErrorResponse.mockClear();
        const layer = app._router.stack.find(
          (l: any) =>
            l.route &&
            Array.isArray(l.route.path) &&
            l.route.path.includes(c.path) &&
            l.route.methods[c.method]
        );
        expect(layer, `Route ${c.method.toUpperCase()} ${c.path} not found`).toBeDefined();
        const handler = layer.route.stack[layer.route.stack.length - 1].handle;

        let rawSendCalled = false;
        let jsonBody: any = null;
        let statusCode = 200;
        const res: any = {
          setHeader: () => {},
          status(code: number) { statusCode = code; return this; },
          send() { rawSendCalled = true; return this; },
          json(data: any) { jsonBody = data; return this; },
        };

        await handler(c.req, res, () => {});
        expect(rawSendCalled, `${c.method} ${c.path} called res.send(error)`).toBe(false);
        expect(sendErrorResponse, `${c.method} ${c.path} did not call sendErrorResponse`).toHaveBeenCalledTimes(1);
        expect(statusCode).toBe(500);
        expect(JSON.stringify(jsonBody)).not.toContain('SENSITIVE_INTERNAL_DB_TRACE');
      }
    });
  });
});
