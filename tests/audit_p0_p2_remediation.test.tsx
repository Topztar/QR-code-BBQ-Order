/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { isPrintLogFailure } from '@sabay/shared';
import { createPrinterStateManager } from '../src/server/seedData';
import { render, cleanup } from '@testing-library/react';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { updateOrderItemsTransaction } from '../functions/src/routes/orders/orders.service';
import { fetchHistoricalOrdersExport } from '../functions/src/routes/orders/orders.repository';
import { registerPrinterRoutes } from '../functions/src/routes/printer';
import { registerOrdersRoutes as registerLocalOrdersRoutes } from '../src/server/routes/orders';
import { CustomerCategoryTabs } from '../src/components/customer/CustomerCategoryTabs';

function createMockFirestoreForAudit(seed: Record<string, Record<string, any>>) {
  const store: Record<string, Record<string, any>> = JSON.parse(JSON.stringify(seed));
  const ensureCol = (col: string) => {
    if (!store[col]) store[col] = {};
    return store[col];
  };

  const makeDocRef = (col: string, id: string) => ({
    id,
    path: `${col}/${id}`,
    get: async () => {
      const data = ensureCol(col)[id];
      return { exists: data !== undefined, id, data: () => (data ? JSON.parse(JSON.stringify(data)) : undefined) };
    },
    update: async (updates: Record<string, any>) => {
      ensureCol(col)[id] = { ...(ensureCol(col)[id] || {}), ...updates };
    },
    set: async (data: Record<string, any>, opts?: { merge?: boolean }) => {
      ensureCol(col)[id] = opts?.merge ? { ...(ensureCol(col)[id] || {}), ...data } : { ...data };
    },
  });

  const makeQuery = (col: string, filters: Array<{ field: string; op: string; val: any }> = []) => ({
    where: (field: string, op: string, val: any) => makeQuery(col, [...filters, { field, op, val }]),
    limit: (_n: number) => makeQuery(col, filters),
    get: async () => {
      const docs = Object.entries(ensureCol(col))
        .filter(([, d]) =>
          filters.every(({ field, op, val }) => {
            if (op === '==') return d[field] === val;
            if (op === '>=') return String(d[field] || '') >= String(val);
            return true;
          })
        )
        .map(([id, d]) => ({
          id,
          data: () => JSON.parse(JSON.stringify(d)),
        }));
      return { empty: docs.length === 0, size: docs.length, docs };
    },
  });

  const db: any = {
    collection: (col: string) => ({
      doc: (id: string) => makeDocRef(col, id),
      where: (field: string, op: string, val: any) => makeQuery(col, [{ field, op, val }]),
    }),
    runTransaction: async (fn: (t: any) => Promise<any>) => {
      const t = {
        get: async (ref: any) => ref.get(),
        getAll: async (...refs: any[]) => Promise.all(refs.map((r) => r.get())),
        update: (ref: any, updates: Record<string, any>) => {
          const [col, id] = ref.path.split('/');
          ensureCol(col)[id] = { ...(ensureCol(col)[id] || {}), ...updates };
        },
        set: (ref: any, data: Record<string, any>, opts?: { merge?: boolean }) => {
          const [col, id] = ref.path.split('/');
          ensureCol(col)[id] = opts?.merge ? { ...(ensureCol(col)[id] || {}), ...data } : { ...data };
        },
      };
      return fn(t);
    },
  };

  return { db, store };
}

describe('Architectural Audit P0-P2 Remediation Regression Suite', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
  });

  it('P0-1: useManagerCheckout routes member deduct/topup through authenticated apiFetch (no raw fetch)', () => {
    const code = fs.readFileSync(
      path.join(__dirname, '../src/hooks/manager/useManagerCheckout.ts'),
      'utf-8'
    );
    expect(code).not.toMatch(/\bfetch\([`'"]\/api\/members\//);
    expect(code).toContain('apiFetch(`/api/members/${encodeURIComponent(member.email)}/deduct`');
    expect(code).toContain('apiFetch(`/api/members/${encodeURIComponent(memberDeductedEmail)}/topup`');
  });

  it('P0-2: updateOrderItemsTransaction recomputes promo combo discount and paid-order refund totals', async () => {
    const { db } = createMockFirestoreForAudit({
      orders: {
        'ORD-COMBO': {
          id: 'ORD-COMBO',
          tableNumber: '2',
          status: 'paid',
          isPaid: true,
          paymentMethod: 'cash',
          subtotal: 1000,
          discount: 20,
          serviceCharge: 0,
          total: 980,
          version: 1,
          items: [{ id: 'oi-1', menuItemId: 'sk-01', price: 100, qty: 10 }],
        },
      },
      menu: {
        'sk-01': { id: 'sk-01', category: 'skewers', price: 100 },
      },
    });

    const sysData = {
      livePromoCombo: { enabled: true, requiredQty: 10, discountAmount: 20, eligibleItemIds: [] },
    };

    // Cashier refunds 2 skewers (qty 10 -> 8): drops below requiredQty=10 so combo discount must become 0, total 800
    const updated = await updateOrderItemsTransaction(
      db,
      'ORD-COMBO',
      {
        expectedVersion: 1,
        items: [{ id: 'oi-1', menuItemId: 'sk-01', price: 100, qty: 8 }],
        refundLogs: [{ id: 'ref-1', timestamp: new Date().toISOString(), type: 'refund', totalDiff: -180 }],
      },
      sysData
    );

    expect(updated.subtotal).toBe(800);
    expect(updated.discount).toBe(0);
    expect(updated.total).toBe(800);
  });

  it('P0-3: fetchHistoricalOrdersExport includes BOTH completed and paid orders across active & archived collections', async () => {
    const recentIso = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const olderIso = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();

    const { db } = createMockFirestoreForAudit({
      orders: {
        'ORD-PAID-ACTIVE': { id: 'ORD-PAID-ACTIVE', status: 'paid', createdAt: recentIso, total: 500 },
        'ORD-COMP-ACTIVE': { id: 'ORD-COMP-ACTIVE', status: 'completed', createdAt: recentIso, total: 400 },
        'ORD-PENDING': { id: 'ORD-PENDING', status: 'pending', createdAt: recentIso, total: 300 },
      },
      archived_orders: {
        'ORD-PAID-ARCH': { id: 'ORD-PAID-ARCH', status: 'paid', createdAt: olderIso, total: 650 },
        'ORD-CANCEL-ARCH': { id: 'ORD-CANCEL-ARCH', status: 'cancelled', createdAt: olderIso, total: 0 },
      },
    });

    const result = await fetchHistoricalOrdersExport(db, 30);
    const ids = result.orders.map((o: any) => o.id);
    expect(ids).toContain('ORD-PAID-ACTIVE');
    expect(ids).toContain('ORD-COMP-ACTIVE');
    expect(ids).toContain('ORD-PAID-ARCH');
    expect(ids).not.toContain('ORD-PENDING');
    expect(ids).not.toContain('ORD-CANCEL-ARCH');
    expect(result.count).toBe(3);
  });

  it('P1-1: CustomerCategoryTabs hides Merchant Setup button from unauthenticated visitors and shows it for staff or ?merchant=1', () => {
    const categories = [{ id: 'skewers', name: { zh: '炭烤串燒', en: 'Skewers' }, showOnCustomerPage: true }];

    const publicRender = render(
      <CustomerCategoryTabs
        categories={categories}
        selectedCategory="skewers"
        setSelectedCategory={() => {}}
        currentLang="zh"
        isMerchantMode={false}
        isStaffAuthenticated={false}
        setIsMerchantMode={() => {}}
        setShowPasscodeModal={() => {}}
      />
    );
    expect(publicRender.container.textContent).not.toContain('Merchant Setup');
    cleanup();

    const staffRender = render(
      <CustomerCategoryTabs
        categories={categories}
        selectedCategory="skewers"
        setSelectedCategory={() => {}}
        currentLang="zh"
        isMerchantMode={false}
        isStaffAuthenticated={true}
        setIsMerchantMode={() => {}}
        setShowPasscodeModal={() => {}}
      />
    );
    expect(staffRender.container.textContent).toContain('Merchant Setup');
    cleanup();

    window.history.pushState({}, '', '/?merchant=1');
    const queryRender = render(
      <CustomerCategoryTabs
        categories={categories}
        selectedCategory="skewers"
        setSelectedCategory={() => {}}
        currentLang="zh"
        isMerchantMode={false}
        isStaffAuthenticated={false}
        setIsMerchantMode={() => {}}
        setShowPasscodeModal={() => {}}
      />
    );
    expect(queryRender.container.textContent).toContain('Merchant Setup');
  });

  it('P1-2: Cloud Functions /printer/settings default & merge eliminate Taipei placeholders and include Taoyuan printAddress', async () => {
    const { db } = createMockFirestoreForAudit({
      settings: {
        system: {
          livePrinterIp: '192.168.123.100',
          livePrinterSettings: { kitchen: { ip: '192.168.123.100' } },
        },
      },
    });

    const app = express() as any;
    registerPrinterRoutes(app, {
      db,
      storageBucket: {} as any,
      requireStaffAuth: (_req, _res, next) => next(),
      createRateLimiter: () => (_req, _res, next) => next(),
      sendErrorResponse: (res, err) => res.status(500).json({ error: String(err) }),
    });

    const layer = app._router.stack.find(
      (l: any) => l.route && Array.isArray(l.route.path) && l.route.path.includes('/api/printer/settings') && l.route.methods.get
    );
    expect(layer).toBeDefined();

    let jsonBody: any;
    await layer.route.stack[0].handle(
      { headers: {} },
      {
        status: () => ({ json: (b: any) => { jsonBody = b; } }),
        json: (b: any) => { jsonBody = b; },
      }
    );

    expect(jsonBody.kitchen.printAddress).toBe('桃園市大園區高鐵北路二段198號1樓');
    expect(jsonBody.kitchen.printTelephone).toBe('0966626408');
    expect(jsonBody.bill.printAddress).toBe('桃園市大園區高鐵北路二段198號1樓');
    expect(JSON.stringify(jsonBody)).not.toContain('台北市信義區');
    expect(JSON.stringify(jsonBody)).not.toContain('02-1234-5678');
  });

  it('P2-1: Local Express registers /api/admin/orders/batch-delete with PIN & idempotency parity and /api/orders/export includes paid orders', () => {
    let orders: any[] = [
      { id: 'LM-1', status: 'paid', createdAt: '2026-01-01T10:00:00.000Z', items: [] },
      { id: 'LM-2', status: 'paid', createdAt: new Date().toISOString(), items: [] },
    ];
    const testApp = express();
    registerLocalOrdersRoutes(testApp, {
      getLiveOrders: () => orders,
      setLiveOrders: (next) => { orders = next; },
      getLiveTables: () => [],
      getLiveMenu: () => [],
      getLiveReservations: () => [],
      getLivePrinterIp: () => '127.0.0.1',
      getLivePrinterSettings: () => ({}),
      getPrintLogs: () => [],
      getFirestoreDb: () => null,
      isStoreOpen: () => true,
      getTaiwanDateString: () => '2026-12-07',
      calculatePromoDiscount: () => 0,
      triggerCashDrawerOpen: async () => ({ success: true, log: '' }),
      saveStateToDisk: () => {},
      getLiveStaffPin: () => '070718',
    });

    const exportLayer = (testApp as any)._router.stack.find(
      (l: any) => l.route && l.route.path === '/api/orders/export' && l.route.methods.get
    );
    expect(exportLayer).toBeDefined();
    let exportData: any;
    exportLayer.route.stack[0].handle(
      { query: { days: '30' } },
      { setHeader: () => {}, json: (d: any) => { exportData = d; } }
    );
    expect(exportData.orders.map((o: any) => o.id)).toContain('LM-2');

    const batchDeleteLayer = (testApp as any)._router.stack.find(
      (l: any) => l.route && l.route.path === '/api/admin/orders/batch-delete' && l.route.methods.post
    );
    expect(batchDeleteLayer).toBeDefined();

    // Wrong PIN -> 401
    let statusCode = 200;
    let body: any;
    const makeRes = () => ({
      status(c: number) { statusCode = c; return this; },
      json(d: any) { body = d; return this; },
    });
    batchDeleteLayer.route.stack[0].handle(
      { body: { targetDate: '2026-06-01T00:00:00.000Z', idempotencyKey: 'k-1' }, headers: { 'x-staff-pin': '000000' } },
      makeRes()
    );
    expect(statusCode).toBe(401);

    // Valid PIN -> deletes LM-1, keeps LM-2
    statusCode = 200;
    batchDeleteLayer.route.stack[0].handle(
      { body: { targetDate: '2026-06-01T00:00:00.000Z', idempotencyKey: 'k-1' }, headers: { 'x-staff-pin': '070718' } },
      makeRes()
    );
    expect(statusCode).toBe(200);
    expect(body.deletedCount).toBe(1);
    expect(orders.map((o) => o.id)).toEqual(['LM-2']);

    // Idempotent retry -> cached: true
    batchDeleteLayer.route.stack[0].handle(
      { body: { targetDate: '2026-06-01T00:00:00.000Z', idempotencyKey: 'k-1' }, headers: { 'x-staff-pin': '070718' } },
      makeRes()
    );
    expect(body.cached).toBe(true);
    expect(body.deletedCount).toBe(1);
  });

  it('P2-2: Anti-over-pruning preservation — activeUtterance in kdsAudio.ts and all 11 ManagerDashboard subtabs have ErrorBoundary', () => {
    const kdsAudioCode = fs.readFileSync(path.join(__dirname, '../src/utils/kdsAudio.ts'), 'utf-8');
    expect(kdsAudioCode).toContain('let activeUtterance: SpeechSynthesisUtterance | null = null;');

    const dashboardCode = fs.readFileSync(
      path.join(__dirname, '../src/components/ManagerDashboard.tsx'),
      'utf-8'
    );
    const boundaryCount = (dashboardCode.match(/<ErrorBoundary\b/g) || []).length;
    // 11 subtabs + 1 ManagerModalContainer = 12 ErrorBoundary instances
    expect(boundaryCount).toBeGreaterThanOrEqual(12);
  });

  it('KDS Printer Audit: Cloud Functions /printer/open-drawer and /printer/test fast-fail on private LAN/LPT without 4s timeout, /printer/settings syncs livePrinterIp, and seedData uses .123.102', async () => {
    const seededManager = createPrinterStateManager();
    expect(seededManager.getBillSettings().ip).toBe('192.168.123.102');

    const { db, store } = createMockFirestoreForAudit({
      settings: {
        system: {
          livePrinterIp: '192.168.123.100',
          livePrinterSettings: {
            kitchen: { ip: '192.168.123.100', connectionType: 'IP' },
            bill: { ip: '192.168.123.102', connectionType: 'LPT', usbPort: 'LPT1:' },
          },
        },
        logs: { printLogs: [] },
      },
    });

    const app = express() as any;
    app.use(express.json());
    registerPrinterRoutes(app, {
      db,
      storageBucket: {} as any,
      requireStaffAuth: (_req, _res, next) => next(),
      createRateLimiter: () => (_req, _res, next) => next(),
      sendErrorResponse: (res, err) => res.status(500).json({ error: String(err) }),
    });

    const findLayer = (routePath: string, method: 'post' | 'put' | 'get') =>
      app._router.stack.find(
        (l: any) => l.route && Array.isArray(l.route.path) && l.route.path.includes(routePath) && l.route.methods[method]
      );

    const invoke = async (routePath: string, method: 'post' | 'put', reqBody: any = {}) => {
      const layer = findLayer(routePath, method);
      expect(layer).toBeDefined();
      let statusCode = 200;
      let jsonBody: any;
      const req: any = { body: reqBody, headers: {}, ip: '127.0.0.1' };
      const res: any = {
        status(c: number) { statusCode = c; return this; },
        json(b: any) { jsonBody = b; return this; },
        send(b: any) { jsonBody = b; return this; },
      };
      for (const s of layer.route.stack) {
        let nextCalled = false;
        await s.handle(req, res, () => { nextCalled = true; });
        if (!nextCalled && jsonBody !== undefined) break;
      }
      return { statusCode, jsonBody };
    };

    const prevKService = process.env.K_SERVICE;
    const prevEmu = process.env.FUNCTIONS_EMULATOR;
    process.env.K_SERVICE = 'sabay-api';
    delete process.env.FUNCTIONS_EMULATOR;

    try {
      const t0 = Date.now();
      const drawerRes = await invoke('/api/printer/open-drawer', 'post', {
        settings: { ip: '8.8.8.8', connectionType: 'IP' }, // Attempted SSRF override must be ignored
      });
      const testRes = await invoke('/api/printer/test', 'post', { target: 'kitchen' });
      const elapsedMs = Date.now() - t0;

      expect(elapsedMs).toBeLessThan(500);
      expect(drawerRes.statusCode).toBe(200);
      expect(drawerRes.jsonBody.success).toBe(false);
      expect(drawerRes.jsonBody.log).toContain('失敗');

      expect(testRes.statusCode).toBe(200);
      expect(testRes.jsonBody.success).toBe(false);
      expect(testRes.jsonBody.error).toContain('失敗');

      const logs = store.settings.logs.printLogs;
      expect(logs).toHaveLength(2);
      expect(isPrintLogFailure(logs[0])).toBe(true);
      expect(isPrintLogFailure(logs[1])).toBe(true);
    } finally {
      if (prevKService === undefined) delete process.env.K_SERVICE;
      else process.env.K_SERVICE = prevKService;
      if (prevEmu === undefined) delete process.env.FUNCTIONS_EMULATOR;
      else process.env.FUNCTIONS_EMULATOR = prevEmu;
    }

    // PUT /api/printer/settings syncs livePrinterIp when kitchen.ip is updated
    const putRes = await invoke('/api/printer/settings', 'put', {
      kitchen: { ip: '192.168.123.150', connectionType: 'IP' },
    });
    expect(putRes.jsonBody.success).toBe(true);
    expect(store.settings.system.livePrinterIp).toBe('192.168.123.150');
  });
});
