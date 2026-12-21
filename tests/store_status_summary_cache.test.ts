import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getTaipeiTimeComponents } from '@sabay/shared';
import {
  STORE_STATUS_SUMMARY_DOC,
  invalidatePublicBootstrapCache,
  markStoreStatusSummaryDirty,
  setCachedTablesData,
  setCachedStoreStatusMenu,
  setCachedSettings,
  setCachedMenu,
  setCachedCategories,
  setCachedPublicBootstrap,
  setCachedStaffBootstrap,
} from '../functions/src/helpers';
import { registerBootstrapRoutes } from '../functions/src/routes/bootstrap';

type MockHandler = (req: any, res: any) => any;

function createMockApp() {
  const routes = new Map<string, MockHandler>();
  return {
    get(paths: string | string[], ...handlers: MockHandler[]) {
      const list = Array.isArray(paths) ? paths : [paths];
      const handler = handlers[handlers.length - 1];
      for (const p of list) routes.set(p, handler);
    },
    routes,
  };
}

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: any = null;
  return {
    headers,
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = String(v);
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: any) {
      body = payload;
      return this;
    },
    end() {
      return this;
    },
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

describe('P0 & P3 Cost Guard: store_status_summary & bootstrap tables cache', () => {
  const todayStr = getTaipeiTimeComponents(Date.now()).dateStr;
  let counters: { menuGet: number; tablesGet: number; summaryGet: number; summarySet: number; settingsGet: number };
  let summaryDocData: any;
  let menuDocsData: any[];
  let tablesDocsData: any[];

  function createMockDb() {
    const makeCollection = (name: string) => ({
      select: () => makeCollection(name),
      where: () => makeCollection(name),
      limit: () => makeCollection(name),
      get: async () => {
        if (name === 'menu') {
          counters.menuGet++;
          return { docs: menuDocsData.map((d) => ({ id: d.id, data: () => d })) };
        }
        if (name === 'tables') {
          counters.tablesGet++;
          return { docs: tablesDocsData.map((d) => ({ id: d.id, data: () => d })) };
        }
        if (name === 'categories') {
          return { docs: [{ id: 'cat-1', data: () => ({ id: 'cat-1', name: { zh: '燒烤' }, orderIndex: 0 }) }] };
        }
        return { docs: [] };
      },
      doc: (id: string) => ({
        get: async () => {
          if (name === 'settings' && id === STORE_STATUS_SUMMARY_DOC) {
            counters.summaryGet++;
            return { exists: Boolean(summaryDocData), data: () => summaryDocData };
          }
          if (name === 'settings' && id === 'system') {
            counters.settingsGet++;
            return {
              exists: true,
              data: () => ({
                liveOperatingHours: [],
                liveRestDays: [],
                liveServicePaused: false,
              }),
            };
          }
          return { exists: false, data: () => ({}) };
        },
        set: async (payload: any) => {
          if (name === 'settings' && id === STORE_STATUS_SUMMARY_DOC) {
            counters.summarySet++;
            summaryDocData = { ...(summaryDocData || {}), ...payload };
          }
        },
      }),
    });

    return { collection: (name: string) => makeCollection(name) } as any;
  }

  beforeEach(() => {
    invalidatePublicBootstrapCache();
    setCachedTablesData(null);
    setCachedStoreStatusMenu(null);
    setCachedSettings(null);
    setCachedMenu(null);
    setCachedCategories(null);
    setCachedPublicBootstrap(null);
    setCachedStaffBootstrap(null);

    counters = { menuGet: 0, tablesGet: 0, summaryGet: 0, summarySet: 0, settingsGet: 0 };
    summaryDocData = {
      soldOutItemIds: ['dish-soldout-1'],
      dateStr: todayStr,
      version: 1,
    };
    menuDocsData = [
      { id: 'dish-ok-1', available: true, soldOutType: 'none', trackInventory: false },
      { id: 'dish-soldout-1', available: false, soldOutType: 'daily', soldOutDate: todayStr, trackInventory: false },
    ];
    tablesDocsData = [
      { id: '1', status: 'preserved', preservedFor: '王小明 (18:30)', preservedSource: 'reservation' },
    ];
  });

  it('P0: /api/store-status reads 1 summary doc instead of scanning menu, then hits 15s memory cache', async () => {
    const app = createMockApp();
    registerBootstrapRoutes(app as any, {
      db: createMockDb(),
      storageBucket: {} as any,
      requireStaffAuth: (_req, _res, next) => next(),
      createRateLimiter: () => (_req, _res, next) => next(),
      sendErrorResponse: (res, err) => res.status(500).json({ error: String(err) }),
    });

    const handler = app.routes.get('/api/store-status')!;

    // First call (cold instance): reads settings/store_status_summary (1 read), 0 menu scans
    const res1 = createMockRes();
    await handler({ query: {}, headers: {} }, res1);
    expect(res1.getStatus()).toBe(200);
    expect(res1.getBody().soldOutItemIds).toEqual(['dish-soldout-1']);
    expect(counters.summaryGet).toBe(1);
    expect(counters.menuGet).toBe(0);

    // Second call (within 15s TTL): served from memory (0 extra Firestore reads)
    const res2 = createMockRes();
    await handler({ query: {}, headers: {} }, res2);
    expect(res2.getStatus()).toBe(200);
    expect(res2.getBody().soldOutItemIds).toEqual(['dish-soldout-1']);
    expect(counters.summaryGet).toBe(1);
    expect(counters.menuGet).toBe(0);
  });

  it('P0: /api/store-status self-heals when summary doc is missing or dateStr rolled over', async () => {
    summaryDocData = { soldOutItemIds: ['stale-dish'], dateStr: '2020-01-01', version: 1 };

    const app = createMockApp();
    registerBootstrapRoutes(app as any, {
      db: createMockDb(),
      storageBucket: {} as any,
      requireStaffAuth: (_req, _res, next) => next(),
      createRateLimiter: () => (_req, _res, next) => next(),
      sendErrorResponse: (res, err) => res.status(500).json({ error: String(err) }),
    });

    const handler = app.routes.get('/api/store-status')!;
    const res = createMockRes();
    await handler({ query: {}, headers: {} }, res);

    expect(res.getStatus()).toBe(200);
    expect(res.getBody().soldOutItemIds).toEqual(['dish-soldout-1']);
    expect(counters.menuGet).toBe(1);
    expect(counters.summarySet).toBe(1);
    expect(summaryDocData.dateStr).toBe(todayStr);
    expect(summaryDocData.soldOutItemIds).toEqual(['dish-soldout-1']);
  });

  it('P3: /api/bootstrap reuses cachedTablesData within 20s and masks preservedFor for public callers', async () => {
    const app = createMockApp();
    registerBootstrapRoutes(app as any, {
      db: createMockDb(),
      storageBucket: {} as any,
      requireStaffAuth: (_req, _res, next) => next(),
      createRateLimiter: () => (_req, _res, next) => next(),
      sendErrorResponse: (res, err) => res.status(500).json({ error: String(err) }),
    });

    const handler = app.routes.get('/api/bootstrap')!;

    // First public bootstrap call populates cachedTablesData
    const res1 = createMockRes();
    await handler({ query: {}, headers: {} }, res1);
    expect(res1.getStatus()).toBe(200);
    expect(counters.tablesGet).toBe(1);
    expect(res1.getBody().tables[0].preservedFor).not.toContain('王小明');

    // Clear ONLY bootstrap entry (simulating cache invalidation after unrelated update or different auth tier)
    setCachedPublicBootstrap(null);
    const res2 = createMockRes();
    await handler({ query: {}, headers: {} }, res2);
    expect(res2.getStatus()).toBe(200);
    // Reused cachedTablesData -> still only 1 Firestore tables read!
    expect(counters.tablesGet).toBe(1);
    expect(res2.getBody().tables[0].preservedFor).not.toContain('王小明');
  });

  it('P0 Read-Your-Writes: markStoreStatusSummaryDirty forces immediate cross-instance self-healing without race', async () => {
    const db = createMockDb();
    const app = createMockApp();
    registerBootstrapRoutes(app as any, {
      db,
      storageBucket: {} as any,
      requireStaffAuth: (_req, _res, next) => next(),
      createRateLimiter: () => (_req, _res, next) => next(),
      sendErrorResponse: (res, err) => res.status(500).json({ error: String(err) }),
    });

    const handler = app.routes.get('/api/store-status')!;

    // Warm cache first
    const res1 = createMockRes();
    await handler({ query: {}, headers: {} }, res1);
    expect(res1.getBody().soldOutItemIds).toEqual(['dish-soldout-1']);

    // Simulate staff toggling a second item sold out + synchronous markStoreStatusSummaryDirty
    menuDocsData.push({
      id: 'dish-soldout-2',
      available: false,
      soldOutType: 'permanent',
      trackInventory: false,
    });
    await markStoreStatusSummaryDirty(db);

    // Immediate next /api/store-status (even on a separate instance with cold memory cache) sees dirty summary & rebuilds
    setCachedStoreStatusMenu(null);
    const res2 = createMockRes();
    await handler({ query: {}, headers: {} }, res2);
    expect(res2.getBody().soldOutItemIds).toEqual(['dish-soldout-1', 'dish-soldout-2']);
    expect(summaryDocData.dateStr).toBe(todayStr);
  });
});
