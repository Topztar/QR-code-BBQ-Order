/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import { registerMenuRoutes } from '../functions/src/routes/menu';
import { registerMembersRoutes } from '../functions/src/routes/members';
import { validateCheckoutPayload } from '../functions/src/validators';
import { OrderDetailDrilldownModal } from '../src/components/manager/modals/OrderDetailDrilldownModal';
import type { Order } from '../src/types';

function sendJsonRequest(
  server: http.Server,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const addr = server.address() as AddressInfo;
    const payload = body !== undefined ? JSON.stringify(body) : '';
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          ...headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          let parsed: any = raw;
          try {
            parsed = raw ? JSON.parse(raw) : null;
          } catch {
            // keep raw text
          }
          resolve({ status: res.statusCode || 0, body: parsed });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function createInMemoryFirestore(initial: Record<string, Record<string, any>> = {}) {
  const store: Record<string, Record<string, any>> = {};
  for (const [col, docs] of Object.entries(initial)) {
    store[col] = {};
    for (const [id, data] of Object.entries(docs)) {
      store[col][id] = { ...data };
    }
  }
  const ensureCol = (col: string) => {
    if (!store[col]) store[col] = {};
    return store[col];
  };

  const makeDocRef = (col: string, id: string) => ({
    id,
    path: `${col}/${id}`,
    _col: col,
    async get() {
      const data = ensureCol(col)[id];
      return {
        id,
        exists: data !== undefined,
        data: () => (data ? { ...data } : undefined),
        ref: makeDocRef(col, id),
      };
    },
    async set(data: any, opts?: { merge?: boolean }) {
      const c = ensureCol(col);
      c[id] = opts?.merge && c[id] ? { ...c[id], ...data } : { ...data };
    },
    async update(data: any) {
      const c = ensureCol(col);
      if (!c[id]) throw new Error(`Document ${col}/${id} not found`);
      c[id] = { ...c[id], ...data };
    },
    async delete() {
      delete ensureCol(col)[id];
    },
  });

  const makeCollection = (col: string) => {
    const getDocs = async () => {
      const c = ensureCol(col);
      return {
        docs: Object.entries(c).map(([id, data]) => ({
          id,
          exists: true,
          data: () => ({ ...data }),
          ref: makeDocRef(col, id),
        })),
      };
    };
    return {
      doc: (id: string) => makeDocRef(col, id),
      select: (..._fields: string[]) => ({ get: getDocs }),
      limit: (_n: number) => ({ get: getDocs }),
      get: getDocs,
    };
  };

  const db: any = {
    collection: (col: string) => makeCollection(col),
    batch: () => {
      const ops: Array<() => Promise<void>> = [];
      return {
        update(ref: any, data: any) {
          ops.push(() => ref.update(data));
        },
        set(ref: any, data: any, opts?: { merge?: boolean }) {
          ops.push(() => ref.set(data, opts));
        },
        async commit() {
          for (const op of ops) await op();
        },
      };
    },
    runTransaction: async (fn: (t: any) => Promise<any>) => {
      const tx = {
        get: (ref: any) => ref.get(),
        create: (ref: any, data: any) => {
          const c = ensureCol(ref._col);
          if (c[ref.id] !== undefined) throw new Error('ALREADY_EXISTS');
          c[ref.id] = { ...data };
        },
        set: (ref: any, data: any, opts?: { merge?: boolean }) => {
          const c = ensureCol(ref._col);
          c[ref.id] = opts?.merge && c[ref.id] ? { ...c[ref.id], ...data } : { ...data };
        },
        update: (ref: any, data: any) => {
          const c = ensureCol(ref._col);
          if (!c[ref.id]) throw new Error('NOT_FOUND');
          c[ref.id] = { ...c[ref.id], ...data };
        },
      };
      return fn(tx);
    },
  };

  return { db, store };
}

describe('AI Code Cleanup Regressions (P0/P1 Fixes)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('PUT /api/categories/reorder route precedence & bounds', () => {
    it('returns 200 (not shadowed by PUT /api/categories/:id), persists orderIndex, and rejects order.length > 200', async () => {
      const { db, store } = createInMemoryFirestore({
        categories: {
          skewers: { id: 'skewers', name: { zh: '烤串' }, orderIndex: 0 },
          drinks: { id: 'drinks', name: { zh: '飲品' }, orderIndex: 1 },
        },
      });

      const app = express();
      app.use(express.json());
      registerMenuRoutes(app as any, {
        db,
        storageBucket: {} as any,
        requireStaffAuth: (_req, _res, next) => next(),
        createRateLimiter: () => (_req, _res, next) => next(),
        sendErrorResponse: (res, err) => res.status(500).json({ error: String(err) }),
      });

      const server = await new Promise<http.Server>((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });

      try {
        const res = await sendJsonRequest(server, 'PUT', '/api/categories/reorder', {
          order: ['drinks', 'skewers'],
        });
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true, count: 2 });
        expect(store.categories.drinks.orderIndex).toBe(0);
        expect(store.categories.skewers.orderIndex).toBe(1);

        const oversizedOrder = Array.from({ length: 201 }, (_, i) => `cat-${i}`);
        const badRes = await sendJsonRequest(server, 'PUT', '/api/categories/reorder', {
          order: oversizedOrder,
        });
        expect(badRes.status).toBe(400);
        expect(badRes.body.error).toContain('Invalid order parameter');
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });

  describe('POST /api/members auth & create-if-absent immutability', () => {
    it('requires staff auth, creates new member (201), and refuses to overwrite existing balance/points (200 created: false)', async () => {
      const { db, store } = createInMemoryFirestore({ members: {} });
      const app = express();
      app.use(express.json());
      registerMembersRoutes(app as any, {
        db,
        requireStaffAuth: (req: express.Request, res: express.Response, next: express.NextFunction) => {
          if (req.headers['x-staff-token'] !== 'valid-staff-token') {
            return res.status(401).json({ error: 'Unauthorized' });
          }
          next();
        },
        sendErrorResponse: (res: express.Response, err: any) =>
          res.status(500).json({ error: String(err) }),
      });

      const server = await new Promise<http.Server>((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });

      try {
        // 1. Unauthenticated -> 401
        const unauthRes = await sendJsonRequest(server, 'POST', '/api/members', {
          email: 'vip@example.com',
          name: 'VIP Guest',
          balance: 500,
          points: 20,
        });
        expect(unauthRes.status).toBe(401);

        // 2. First authenticated create -> 201
        const createRes = await sendJsonRequest(
          server,
          'POST',
          '/api/members',
          { email: 'VIP@Example.com', name: 'VIP Guest', balance: 500, points: 20 },
          { 'x-staff-token': 'valid-staff-token' }
        );
        expect(createRes.status).toBe(201);
        expect(createRes.body.success).toBe(true);
        expect(createRes.body.created).toBe(true);
        expect(createRes.body.member.email).toBe('vip@example.com');
        expect(createRes.body.member.balance).toBe(500);
        expect(createRes.body.member.points).toBe(20);

        // 3. Repeat POST attempting to overwrite balance/points -> 200 created: false, server values preserved
        const repeatRes = await sendJsonRequest(
          server,
          'POST',
          '/api/members',
          { email: 'vip@example.com', name: 'Attacker', balance: 999999, points: 888888 },
          { 'x-staff-token': 'valid-staff-token' }
        );
        expect(repeatRes.status).toBe(200);
        expect(repeatRes.body.success).toBe(true);
        expect(repeatRes.body.created).toBe(false);
        expect(repeatRes.body.member.balance).toBe(500);
        expect(repeatRes.body.member.points).toBe(20);
        expect(store.members['vip@example.com'].balance).toBe(500);
        expect(store.members['vip@example.com'].points).toBe(20);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });

  describe('validateCheckoutPayload checkoutRecord whitelist', () => {
    it('whitelists allowed checkoutRecord fields and strips staffPin & unknown injected keys', () => {
      const result = validateCheckoutPayload({
        paymentMethod: 'cash',
        cashTendered: 1000,
        changeAmount: 250,
        checkoutRecord: {
          id: 'TX-001',
          orderId: 'ORD-001',
          tableNumber: 'A1',
          mergedTableNumbers: ['A1', 'A2'],
          mergedOrderIds: ['ORD-001', 'ORD-002'],
          subtotal: 800,
          discount: 50,
          serviceCharge: 0,
          total: 750,
          amountPaid: 1000,
          changeProvided: 250,
          paymentMethod: 'cash',
          checkoutTime: '2026-12-20T12:00:00.000Z',
          // Forbidden / injected keys
          staffPin: '070718',
          isAdmin: true,
          injectedPayload: '<script>alert(1)</script>',
          role: 'superuser',
        },
      });

      expect(result.isValid).toBe(true);
      const record = result.sanitizedData?.checkoutRecord;
      expect(record).toEqual({
        id: 'TX-001',
        orderId: 'ORD-001',
        tableNumber: 'A1',
        mergedTableNumbers: ['A1', 'A2'],
        mergedOrderIds: ['ORD-001', 'ORD-002'],
        subtotal: 800,
        discount: 50,
        serviceCharge: 0,
        total: 750,
        amountPaid: 1000,
        changeProvided: 250,
        paymentMethod: 'cash',
        checkoutTime: '2026-12-20T12:00:00.000Z',
      });
      expect(record).not.toHaveProperty('staffPin');
      expect(record).not.toHaveProperty('isAdmin');
      expect(record).not.toHaveProperty('injectedPayload');
      expect(record).not.toHaveProperty('role');
    });
  });

  describe('OrderDetailDrilldownModal React Rules of Hooks (#310) regression', () => {
    it('renders cleanly across selectedOrder: null -> Order -> null transitions without hook errors', () => {
      const sampleOrder: Order = {
        id: 'ORD-HOOK-310',
        tableNumber: '1',
        items: [
          {
            id: 'item-1',
            menuItemId: 'sk-01',
            name: { zh: '炭烤豬肉串', en: 'Pork Skewer' },
            price: 60,
            qty: 2,
            customization: { spiciness: 0, notes: '' },
          },
        ],
        subtotal: 120,
        serviceCharge: 0,
        total: 120,
        status: 'pending',
        createdAt: new Date().toISOString(),
        customerAvatar: '',
        paymentMethod: 'cash',
        isMember: false,
        isPaid: false,
      };

      const baseProps = {
        setSelectedOrder: vi.fn(),
        tables: [{ id: '1', qrCodeUrl: '', status: 'in_use' as const, maxCapacity: 4 }],
        menuItems: [],
        currentLang: 'zh' as const,
        editingOrderTableId: null,
        setEditingOrderTableId: vi.fn(),
        editingOrderTableValue: '',
        setEditingOrderTableValue: vi.fn(),
        cashReceivedInput: 0,
        setCashReceivedInput: vi.fn(),
        setConfirmActionModal: vi.fn(),
        setPaidModDetails: vi.fn(),
        setPrintConfirmData: vi.fn(),
        handleLocalQtyChange: vi.fn(),
        handleAddLocalItem: vi.fn(),
        handleProcessCheckout: vi.fn(),
      };

      const { rerender } = render(
        <OrderDetailDrilldownModal {...baseProps} selectedOrder={null} />
      );
      expect(screen.queryByRole('dialog')).toBeNull();

      rerender(<OrderDetailDrilldownModal {...baseProps} selectedOrder={sampleOrder} />);
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(screen.getByText(/ORD-HOOK-310/)).toBeTruthy();

      rerender(<OrderDetailDrilldownModal {...baseProps} selectedOrder={null} />);
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
