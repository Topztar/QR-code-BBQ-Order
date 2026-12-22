import { describe, it, expect, vi } from 'vitest';
import { orderCalculationService } from '@sabay/shared';
import { validateOrderPayload } from '../functions/src/validators';
import { submitOrderTransaction } from '../functions/src/routes/orders/orders.submit.service';

function createMockDb(seed: {
  menu?: Record<string, any>;
  categories?: Record<string, any>;
  tables?: Record<string, any>;
}) {
  const menu = seed.menu || {};
  const categories = seed.categories || {};
  const tables = seed.tables || {};
  const createdOrders: Record<string, any> = {};

  const makeSnap = (id: string, data: any | undefined) => ({
    id,
    exists: data !== undefined,
    data: () => data,
  });

  const db: any = {
    collection: (colName: string) => ({
      doc: (id?: string) => ({
        _col: colName,
        id: id || `auto-${Math.random().toString(36).slice(2, 8)}`,
      }),
    }),
    runTransaction: async (fn: (t: any) => Promise<any>) => {
      const tx = {
        get: async (ref: any) => {
          if (ref._col === 'menu') return makeSnap(ref.id, menu[ref.id]);
          if (ref._col === 'categories') return makeSnap(ref.id, categories[ref.id]);
          if (ref._col === 'tables') return makeSnap(ref.id, tables[ref.id]);
          return makeSnap(ref.id, undefined);
        },
        getAll: async (...refs: any[]) =>
          Promise.all(refs.map((ref) => tx.get(ref))),
        set: vi.fn((ref: any, data: any) => {
          if (ref._col === 'orders') createdOrders[ref.id] = data;
        }),
        create: vi.fn((ref: any, data: any) => {
          if (ref._col === 'orders') createdOrders[ref.id] = data;
        }),
        update: vi.fn(),
      };
      return fn(tx);
    },
    _createdOrders: createdOrders,
  };

  return db;
}

describe('P0 Order Submission Security Hardening', () => {
  const baseSeed = {
    categories: {
      'cat-svadcb': { id: 'cat-svadcb', name: { zh: '小費及折扣' }, showOnCustomerPage: false },
      'cat-7cvvkq': { id: 'cat-7cvvkq', name: { zh: '冰櫃酒水 🧊' }, showOnCustomerPage: false },
      'skewers': { id: 'skewers', name: { zh: '串燒' }, showOnCustomerPage: true },
    },
    menu: {
      'dish-grill': { id: 'dish-grill', name: { zh: '泰式烤肉' }, price: 1200, category: 'skewers', available: true },
      'dish-2507182004409': {
        id: 'dish-2507182004409',
        name: { zh: '客家幣刷卡' },
        price: -1000,
        category: 'cat-svadcb',
        available: true,
      },
      'dish-fridge-beer': {
        id: 'dish-fridge-beer',
        name: { zh: '冰櫃啤酒' },
        price: 120,
        category: 'cat-7cvvkq',
        available: true,
      },
    },
  };

  it('rejects unauthenticated customer injecting backend-only negative-price discount item (cat-svadcb)', async () => {
    const db = createMockDb(baseSeed);
    await expect(
      submitOrderTransaction(
        db,
        {
          tableNumber: '1',
          items: [
            { menuItemId: 'dish-grill', name: '泰式烤肉', qty: 1, price: 1200 },
            { menuItemId: 'dish-2507182004409', name: '客家幣刷卡', qty: 1, price: -1000 },
          ],
        },
        {},
        200,
        { isStaffRequest: false }
      )
    ).rejects.toThrow(/FORBIDDEN_ITEM:/);
  });

  it('rejects unauthenticated customer ordering positive-priced item from hidden backend-only category', async () => {
    const db = createMockDb(baseSeed);
    await expect(
      submitOrderTransaction(
        db,
        {
          tableNumber: '1',
          items: [{ menuItemId: 'dish-fridge-beer', name: '冰櫃啤酒', qty: 1, price: 120 }],
        },
        {},
        120,
        { isStaffRequest: false }
      )
    ).rejects.toThrow(/FORBIDDEN_ITEM:/);
  });

  it('rejects unauthenticated customer submitting unknown or missing menuItemId with forged negative price', async () => {
    const db = createMockDb(baseSeed);
    await expect(
      submitOrderTransaction(
        db,
        {
          tableNumber: '1',
          items: [
            { menuItemId: 'dish-grill', name: '泰式烤肉', qty: 1, price: 1200 },
            { menuItemId: 'forged-discount-id', name: 'Fake Discount', qty: 1, price: -1000 },
          ],
        },
        {},
        200,
        { isStaffRequest: false }
      )
    ).rejects.toThrow(/FORBIDDEN_ITEM:/);

    await expect(
      submitOrderTransaction(
        db,
        {
          tableNumber: '1',
          items: [{ name: 'No ID Discount', qty: 1, price: -500 }],
        },
        {},
        0,
        { isStaffRequest: false }
      )
    ).rejects.toThrow(/FORBIDDEN_ITEM:/);
  });

  it('allows authenticated staff to apply backend-only negative discount items and clamps final total >= 0', async () => {
    const db = createMockDb(baseSeed);
    const res = await submitOrderTransaction(
      db,
      {
        tableNumber: '1',
        source: 'pos',
        items: [
          { menuItemId: 'dish-grill', name: '泰式烤肉', qty: 1, price: 1200 },
          { menuItemId: 'dish-2507182004409', name: '客家幣刷卡', qty: 2, price: -1000 },
        ],
      },
      {},
      0,
      { isStaffRequest: true }
    );
    expect(res.isExisting).toBe(false);
    expect(res.data.subtotal).toBe(0);
    expect(res.data.total).toBe(0);
  });

  it('clamps negative selectedAddOns prices to 0 in both validateOrderPayload and orderCalculationService', () => {
    const validated = validateOrderPayload({
      tableNumber: '1',
      items: [
        {
          menuItemId: 'dish-grill',
          name: '泰式烤肉',
          qty: 1,
          price: 100,
          customization: {
            selectedAddOns: [{ id: 'hack', name: 'Negative Hack', price: -1100 }],
          },
        },
      ],
    });
    expect(validated.isValid).toBe(true);
    expect(validated.sanitizedData.items[0].customization.selectedAddOns[0].price).toBe(0);

    const unitPrice = orderCalculationService.computeOrderItemUnitPrice(
      {
        menuItemId: 'dish-grill',
        price: 100,
        customization: {
          selectedAddOns: [{ id: 'hack', name: 'Negative Hack', price: -1100 }],
        },
      },
      [{ id: 'dish-grill', price: 1200 }]
    );
    expect(unitPrice).toBe(1200);
  });

  it('rejects path-traversal menuItemId values in both validateOrderPayload and submitOrderTransaction', async () => {
    const valRes = validateOrderPayload({
      tableNumber: '1',
      items: [{ menuItemId: '../settings/system', name: 'Path Hack', qty: 1, price: 100 }],
    });
    expect(valRes.isValid).toBe(false);

    const db = createMockDb(baseSeed);
    await expect(
      submitOrderTransaction(
        db,
        {
          tableNumber: '1',
          items: [{ menuItemId: 'foo/bar', name: 'Path Hack', qty: 1, price: 100 }],
        },
        {},
        100,
        { isStaffRequest: false }
      )
    ).rejects.toThrow(/FORBIDDEN_ITEM:/);
  });

  it('allows legitimate unauthenticated customer order on customer-visible menu items', async () => {
    const db = createMockDb(baseSeed);
    const res = await submitOrderTransaction(
      db,
      {
        tableNumber: '1',
        items: [{ menuItemId: 'dish-grill', name: '泰式烤肉', qty: 2, price: 1200 }],
      },
      {},
      2400,
      { isStaffRequest: false }
    );
    expect(res.isExisting).toBe(false);
    expect(res.data.subtotal).toBe(2400);
    expect(res.data.total).toBe(2400);
  });

  it('rejects unauthenticated customer ordering a dish with corrupt non-finite price', async () => {
    const db = createMockDb({
      ...baseSeed,
      menu: {
        ...baseSeed.menu,
        'dish-corrupt': { id: 'dish-corrupt', name: { zh: '異常品項' }, category: 'skewers', available: true },
      },
    });
    await expect(
      submitOrderTransaction(
        db,
        {
          tableNumber: '1',
          items: [{ menuItemId: 'dish-corrupt', name: '異常品項', qty: 1, price: -500 }],
        },
        {},
        0,
        { isStaffRequest: false }
      )
    ).rejects.toThrow(/FORBIDDEN_ITEM:/);
  });
});
