import { describe, it, expect, beforeEach } from 'vitest';
import {
  registerBootstrapRoutes,
  invalidatePublicBootstrapCache,
} from '../functions/src/routes/bootstrap';
import {
  TRANSLATION_DICTIONARY,
  ensureDishTranslationDictionary,
  getLocalizedText,
} from '../src/utils/i18n';
import * as authMod from '../functions/src/auth';
import { vi } from 'vitest';

function makeMockApp() {
  const getHandlers = new Map<string, any>();
  const register = (paths: string | string[], ...handlers: any[]) => {
    const arr = Array.isArray(paths) ? paths : [paths];
    const fn = handlers[handlers.length - 1];
    for (const p of arr) getHandlers.set(p, fn);
  };
  return {
    get: register,
    post: () => {},
    put: () => {},
    patch: () => {},
    delete: () => {},
    handlers: getHandlers,
  };
}

function makeMockRes() {
  let statusCode = 200;
  let body: any = null;
  const headers: Record<string, string> = {};
  return {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
    },
    status(c: number) {
      statusCode = c;
      return {
        end() {
          return this;
        },
        json(d: any) {
          body = d;
          return this;
        },
      };
    },
    json(d: any) {
      body = d;
      return this;
    },
    getStatus: () => statusCode,
    getBody: () => body,
    getHeaders: () => headers,
  };
}

function makeDoc(id: string, data: Record<string, any>) {
  return { id, exists: true, data: () => ({ ...data }) };
}

describe('Customer load isolation & lazy i18n dictionary', () => {
  beforeEach(() => {
    invalidatePublicBootstrapCache();
    vi.restoreAllMocks();
  });

  it('strips hidden categories, negative-price internal items, and backend-only fields from public /api/bootstrap while preserving them for staff', async () => {
    vi.spyOn(authMod, 'verifyStaffToken').mockImplementation(async (_db: any, token: string) =>
      token === 'valid-staff-token' ? { valid: true, role: 'admin' as const } : { valid: false }
    );

    const categoriesDocs = [
      makeDoc('cat-main', { id: 'cat-main', name: { zh: '主食' }, showOnCustomerPage: true, orderIndex: 1 }),
      makeDoc('cat-svadcb', { id: 'cat-svadcb', name: { zh: '小費及折扣' }, showOnCustomerPage: false, orderIndex: 99 }),
    ];
    const menuDocs = [
      makeDoc('dish-public', {
        id: 'dish-public',
        category: 'cat-main',
        name: { zh: '冬蔭功湯', en: 'Tom Yum Soup' },
        price: 260,
        image: 'https://firebasestorage.googleapis.com/v0/b/x/o/d.webp?alt=media',
        thumbnailUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/d-thumb.webp?alt=media',
        avifUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/d.avif?alt=media',
        avifThumbnailUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/d-thumb.avif?alt=media',
        available: true,
        trackInventory: true,
        inventoryCount: 3,
        recipe: [{ ingredientId: 'ig-01', amount: 2 }],
        soldOutAt: '2026-12-20T00:00:00Z',
        soldOutDate: '2026-12-20',
        stockStatus: 'AVAILABLE',
        orderIndex: 1,
      }),
      makeDoc('dish-hidden-discount', {
        id: 'dish-hidden-discount',
        category: 'cat-svadcb',
        name: { zh: '客家幣刷卡' },
        price: -1000,
        available: true,
        orderIndex: 2,
      }),
    ];
    const tableDocs = [
      makeDoc('1', {
        id: '1',
        status: 'available',
        maxCapacity: 4,
        positionX: 120,
        positionY: 240,
        cleaningStartedAt: '2026-12-10T15:36:33.061Z',
        qrCodeUrl: 'https://sabay-bbq-order.web.app/?table=1',
        preservedFor: '林大明 18:00',
        preservedSource: 'google',
        mergedWith: ['2'],
      }),
    ];

    const db: any = {
      collection(name: string) {
        const docs =
          name === 'categories'
            ? categoriesDocs
            : name === 'menu'
              ? menuDocs
              : name === 'tables'
                ? tableDocs
                : name === 'ingredients'
                  ? [makeDoc('ig-01', { id: 'ig-01', stock: 10 })]
                  : name === 'reservations'
                    ? [makeDoc('res-1', { id: 'res-1', customerName: '王小明', date: '2026-12-30' })]
                    : [];
        const queryObj: any = {
          select: () => queryObj,
          where: () => queryObj,
          limit: () => queryObj,
          get: async () => ({ docs }),
          doc: () => ({
            get: async () => ({
              exists: true,
              data: () => ({
                liveSystemVersion: '6.8.8',
                liveMemberRewards: [
                  { id: 'r-disabled', enabled: false, cost: 100 },
                  { id: 'r-enabled', enabled: true, cost: 200 },
                ],
                liveOperatingHours: [],
                liveRestDays: [],
              }),
            }),
          }),
        };
        return queryObj;
      },
    };

    const app = makeMockApp();
    registerBootstrapRoutes(app as any, {
      db,
      storageBucket: {} as any,
      requireStaffAuth: (_req, _res, next) => next(),
      createRateLimiter: () => (_req, _res, next) => next(),
      sendErrorResponse: (res, err) => res.status(500).json({ error: String(err) }),
    });

    const handler = app.handlers.get('/api/bootstrap');

    // Public caller
    const pubRes = makeMockRes();
    await handler({ query: { fresh: '1' }, headers: {} }, pubRes);
    const pub = pubRes.getBody();
    expect(pub.categories.map((c: any) => c.id)).toEqual(['cat-main']);
    expect(pub.menu.map((m: any) => m.id)).toEqual(['dish-public']);
    expect(pub.menu[0]).not.toHaveProperty('recipe');
    expect(pub.menu[0]).not.toHaveProperty('trackInventory');
    expect(pub.menu[0]).not.toHaveProperty('inventoryCount');
    expect(pub.menu[0]).not.toHaveProperty('soldOutAt');
    expect(pub.menu[0]).not.toHaveProperty('soldOutDate');
    expect(pub.menu[0]).not.toHaveProperty('stockStatus');
    expect(pub.tables[0]).not.toHaveProperty('positionX');
    expect(pub.tables[0]).not.toHaveProperty('positionY');
    expect(pub.tables[0]).not.toHaveProperty('cleaningStartedAt');
    expect(pub.tables[0]).not.toHaveProperty('qrCodeUrl');
    expect(pub.tables[0]).not.toHaveProperty('preservedSource');
    expect(pub.tables[0]).not.toHaveProperty('mergedWith');
    expect(pub.tables[0].preservedFor).not.toContain('林大明');
    expect(pub).not.toHaveProperty('ingredients');
    expect(pub).not.toHaveProperty('reservations');
    expect(pub).not.toHaveProperty('printerConfig');
    expect(pub.membersConfig.rewards.map((r: any) => r.id)).toEqual(['r-enabled']);

    // Authenticated staff caller
    const staffRes = makeMockRes();
    await handler(
      { query: { fresh: '1' }, headers: { authorization: 'Bearer valid-staff-token' } },
      staffRes
    );
    const staff = staffRes.getBody();
    expect(staff.categories.map((c: any) => c.id)).toEqual(['cat-main', 'cat-svadcb']);
    expect(staff.menu.map((m: any) => m.id)).toEqual(['dish-public', 'dish-hidden-discount']);
    expect(staff.menu[0].inventoryCount).toBe(3);
    expect(staff.menu[0].trackInventory).toBe(true);
    expect(staff.menu[0].recipe).toEqual([{ ingredientId: 'ig-01', amount: 2 }]);
    expect(staff.tables[0].positionX).toBe(120);
    expect(staff.ingredients).toHaveLength(1);
    expect(staff.reservations).toHaveLength(1);
    expect(staff.printerConfig).toBeDefined();
    expect(staff.membersConfig.rewards).toHaveLength(2);
  });

  it('dynamically populates TRANSLATION_DICTIONARY via ensureDishTranslationDictionary()', async () => {
    await ensureDishTranslationDictionary();
    expect(TRANSLATION_DICTIONARY['Vitamilk豆奶']?.en).toBe('Vitamilk Soy Milk');
    expect(getLocalizedText('Vitamilk豆奶', 'en')).toBe('Vitamilk Soy Milk');
  });
});
