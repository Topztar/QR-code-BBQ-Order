/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  recordActiveSessionToken,
  verifyStaffToken,
  revokeSessionToken,
  invalidateAuthCache,
  requireStaffRole,
} from '../functions/src/auth';
import { checkItemCompleteConcurrency, canStaffRoleAccessTab } from '@sabay/shared';
import { apiFetch } from '../src/lib/api';
import { sessionAuth } from '../src/lib/sessionAuth';

function createInMemorySessionDb() {
  const store = new Map<string, Record<string, any>>();
  const db: any = {
    _store: store,
    collection: (colName: string) => {
      if (colName === 'staff_sessions') {
        return {
          doc: (id: string) => ({
            id,
            get: async () => ({
              exists: store.has(id),
              data: () => store.get(id),
            }),
            set: async (data: Record<string, any>) => {
              store.set(id, { ...data });
            },
            delete: async () => {
              store.delete(id);
            },
          }),
          where: (field: string, _op: string, value: any) => {
            const filters: Array<{ field: string; value: any }> = [{ field, value }];
            const queryObj: any = {
              where: (f2: string, _op2: string, v2: any) => {
                filters.push({ field: f2, value: v2 });
                return queryObj;
              },
              limit: () => queryObj,
              get: async () => {
                const docs = Array.from(store.entries())
                  .filter(([, v]) => filters.every((f) => v[f.field] === f.value))
                  .map(([id, v]) => ({
                    id,
                    ref: { id },
                    data: () => v,
                  }));
                return { empty: docs.length === 0, docs, size: docs.length };
              },
            };
            return queryObj;
          },
        };
      }
      return {
        doc: () => ({
          get: async () => ({ exists: false, data: () => ({}) }),
          set: async () => {},
        }),
      };
    },
    batch: () => {
      const ops: Array<() => void> = [];
      return {
        delete: (ref: { id: string }) => {
          ops.push(() => store.delete(ref.id));
        },
        commit: async () => {
          ops.forEach((fn) => fn());
        },
      };
    },
  };
  return db;
}

describe('Multi-Device Simultaneous Login, Multi-Role RBAC & Item-Level OCC', () => {
  beforeEach(() => {
    invalidateAuthCache();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    invalidateAuthCache();
    vi.restoreAllMocks();
  });

  it('supports 15 concurrent device logins with 0 lost updates and 0 eviction of earliest tablet', async () => {
    const db = createInMemorySessionDb();
    const expiresAt = Date.now() + 8 * 60 * 60 * 1000;
    const roles = ['admin', 'cashier', 'kitchen', 'staff'] as const;

    const logins = Array.from({ length: 15 }, (_, idx) => {
      const token = `st_${Date.now()}_${String(idx).padStart(32, 'a')}`;
      return recordActiveSessionToken(db, token, expiresAt, {
        deviceId: `tablet_${idx}`,
        tabId: `tab_${idx}`,
        role: roles[idx % roles.length],
      }).then(() => ({ token, role: roles[idx % roles.length], deviceId: `tablet_${idx}` }));
    });

    const results = await Promise.all(logins);
    expect(db._store.size).toBe(15);

    // Simulate a cold Cloud Function instance (#2) verifying all 15 tokens back-to-back with no 3s cooldown failure
    invalidateAuthCache();
    for (const item of results) {
      const check = await verifyStaffToken(db, item.token);
      expect(check.valid).toBe(true);
      expect(check.session?.role).toBe(item.role);
      expect(check.session?.deviceId).toBe(item.deviceId);
    }
  });

  it('keeps Tab 1 valid when Tab 2 logs in on the same browser, and revokes only single device on logout', async () => {
    const db = createInMemorySessionDb();
    const expiresAt = Date.now() + 8 * 60 * 60 * 1000;

    const tab1Token = `st_${Date.now()}_${'1'.repeat(32)}`;
    const tab2Token = `st_${Date.now()}_${'2'.repeat(32)}`;
    const tab2ReloginToken = `st_${Date.now()}_${'3'.repeat(32)}`;

    await recordActiveSessionToken(db, tab1Token, expiresAt, {
      deviceId: 'dev_manager_pc',
      tabId: 'tab_admin_1',
      role: 'admin',
    });
    await recordActiveSessionToken(db, tab2Token, expiresAt, {
      deviceId: 'dev_manager_pc',
      tabId: 'tab_kds_2',
      role: 'kitchen',
    });

    // Both tabs on the same PC are valid with independent roles
    expect((await verifyStaffToken(db, tab1Token)).session?.role).toBe('admin');
    expect((await verifyStaffToken(db, tab2Token)).session?.role).toBe('kitchen');

    // Re-logging in on Tab 2 replaces only Tab 2, NOT Tab 1
    await recordActiveSessionToken(db, tab2ReloginToken, expiresAt, {
      deviceId: 'dev_manager_pc',
      tabId: 'tab_kds_2',
      role: 'kitchen',
    });
    expect((await verifyStaffToken(db, tab1Token)).valid).toBe(true);
    expect((await verifyStaffToken(db, tab2Token)).valid).toBe(false);
    expect((await verifyStaffToken(db, tab2ReloginToken)).valid).toBe(true);

    // Logging out Tab 2 does not affect Tab 1
    await revokeSessionToken(db, tab2ReloginToken);
    expect((await verifyStaffToken(db, tab2ReloginToken)).valid).toBe(false);
    expect((await verifyStaffToken(db, tab1Token)).valid).toBe(true);
  });

  it('enforces requireStaffRole returning 403 without triggering logout', () => {
    const mw = requireStaffRole('admin');
    let statusCode = 200;
    let body: any = null;
    let nextCalled = false;

    const reqKitchen: any = { staffSession: { role: 'kitchen', deviceId: 'k1', tabId: 't1', tokenHash: 'h1', expiresAt: Date.now() + 1000 } };
    const res: any = {
      status(c: number) { statusCode = c; return this; },
      json(p: any) { body = p; return this; },
    };

    mw(reqKitchen, res, () => { nextCalled = true; });
    expect(statusCode).toBe(403);
    expect(body?.code).toBe('FORBIDDEN_ROLE');
    expect(nextCalled).toBe(false);

    expect(canStaffRoleAccessTab('kitchen', 'kitchen')).toBe(true);
    expect(canStaffRoleAccessTab('kitchen', 'admin')).toBe(false);
    expect(canStaffRoleAccessTab('cashier', 'cashier')).toBe(true);
    expect(canStaffRoleAccessTab('admin', 'admin')).toBe(true);
  });

  it('prevents a stale late 401 response from wiping a newly logged-in session token', async () => {
    sessionAuth.setToken('old-token-before-relogin', 'kitchen');

    let resolveFetch!: (val: Response) => void;
    vi.spyOn(global, 'fetch').mockImplementationOnce(
      () => new Promise<Response>((resolve) => { resolveFetch = resolve; })
    );

    const pendingReq = apiFetch('/api/orders');
    // Wait for getAuthHeader() microtask so fetch() is invoked with the old token
    await vi.waitFor(() => {
      expect(typeof resolveFetch).toBe('function');
    });
    // Before the old request resolves with 401, user completes fresh login with a new token
    sessionAuth.setToken('fresh-new-token', 'kitchen');

    resolveFetch(new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    }));
    await pendingReq;

    // Fresh token must remain intact!
    expect(sessionAuth.getToken()).toBe('fresh-new-token');
    expect(sessionAuth.isAuthenticated()).toBe(true);
  });

  it('allows concurrent item completions on DIFFERENT items of the same order without false 409', () => {
    // Item B was NOT modified by kitchen (itemLastUpdatedByRole === null), even though order version bumped
    const diffItemCheck = checkItemCompleteConcurrency(1, 2, 'kitchen', 'staff', null);
    expect(diffItemCheck.hasConflict).toBe(false);

    // Same item WAS modified by kitchen -> staff gets 409 to align with kitchen
    const sameItemCheck = checkItemCompleteConcurrency(1, 2, 'kitchen', 'staff', 'kitchen');
    expect(sameItemCheck.hasConflict).toBe(true);
  });
});
