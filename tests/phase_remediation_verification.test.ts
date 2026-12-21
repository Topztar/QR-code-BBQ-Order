import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import {
  TAIPEI_UTC_OFFSET_MS,
  getAvailableTakeoutPickupOptions,
  validateTakeoutPickupTime,
  validateReservationCapacityAndHoarding,
  deriveTableStatuses,
  parseTableIds,
  isTakeoutTable,
  formatTableDisplayLabel,
  normalizePromoCombos,
} from '@sabay/shared';
import {
  validateOrderPayload,
  validateReservationPayload,
} from '../functions/src/validators';
import { registerOrdersRoutes } from '../functions/src/routes/orders';
import { registerTablesRoutes } from '../functions/src/routes/tables';
import { registerBootstrapRoutes } from '../functions/src/routes/bootstrap';

/**
 * Helper: Converts an Asia/Taipei wall-clock date/time ("YYYY-MM-DD", "HH:mm")
 * into exact UTC epoch milliseconds, completely immune to host OS timezone.
 */
function taipeiMs(dateStr: string, timeStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return Date.UTC(y, m - 1, d, hh, mm, 0, 0) - TAIPEI_UTC_OFFSET_MS;
}

describe('Phase Remediation Verification Suite (Flows 1–5, Security & State Machine)', () => {
  describe('1. @sabay/shared Takeout Pickup SSOT (getAvailableTakeoutPickupOptions & validateTakeoutPickupTime)', () => {
    // 2026-12-07 is Monday (dayOfWeek = 1), 2026-12-08 is Tuesday (2), ..., 2026-12-11 is Friday (5), 2026-12-12 is Saturday (6)
    const dinnerSchedule = {
      liveOperatingHours: [
        {
          id: 'dinner',
          name: '晚餐時段',
          start: '17:30',
          end: '23:30',
          days: [2, 3, 4, 5, 6, 0], // Closed Mondays (1)
          isActive: true,
          isReservableOnly: false,
        },
        {
          id: 'vip-lunch',
          name: '午間預約專用',
          start: '12:00',
          end: '15:00',
          days: [0, 1, 2, 3, 4, 5, 6],
          isActive: true,
          isReservableOnly: true, // Must be excluded from general takeout
        },
      ],
      liveRestDays: [] as string[],
      liveServicePaused: false,
    };

    it('rolls forward to today opening time when ordering before open on a business day', () => {
      // Tuesday 2026-12-08 14:00 Taipei
      const nowMs = taipeiMs('2026-12-08', '14:00');
      const opts = getAvailableTakeoutPickupOptions(dinnerSchedule, nowMs);

      expect(opts.defaultDate).toBe('2026-12-08');
      expect(opts.defaultTime).toBe('17:30');
      // Must NOT include reservable-only 12:00-15:00 slots
      expect(opts.days[0].times).not.toContain('14:30');
      expect(opts.days[0].times).toContain('17:30');
      expect(opts.days[0].times).toContain('23:15');
      expect(opts.days[0].times).not.toContain('23:30');
    });

    it('rolls over to next business day when ordering after close (23:50) or within 20m prep buffer before close (23:15)', () => {
      // After close: Tuesday 2026-12-08 23:50 -> Wednesday 2026-12-09 17:30
      const afterCloseOpts = getAvailableTakeoutPickupOptions(
        dinnerSchedule,
        taipeiMs('2026-12-08', '23:50')
      );
      expect(afterCloseOpts.defaultDate).toBe('2026-12-09');
      expect(afterCloseOpts.defaultTime).toBe('17:30');
      expect(afterCloseOpts.days.some((d) => d.date === '2026-12-08')).toBe(false);

      // 15m before close (23:15 + 20m buffer = 23:35 >= 23:30 close) -> rolls over to Wednesday 2026-12-09 17:30
      const nearCloseOpts = getAvailableTakeoutPickupOptions(
        dinnerSchedule,
        taipeiMs('2026-12-08', '23:15')
      );
      expect(nearCloseOpts.defaultDate).toBe('2026-12-09');
      expect(nearCloseOpts.defaultTime).toBe('17:30');
    });

    it('rolls over weekly closed days (Monday) and explicit restDays, and rejects restDays in validateTakeoutPickupTime', () => {
      const scheduleWithRestDays = {
        ...dinnerSchedule,
        liveRestDays: ['2026-12-08', '2026-12-09'], // Tuesday & Wednesday special rest days
      };

      // Ordering on weekly closed Monday 2026-12-07 15:00 when Tue & Wed are restDays -> lands on Thursday 2026-12-10 17:30
      const nowMs = taipeiMs('2026-12-07', '15:00');
      const opts = getAvailableTakeoutPickupOptions(scheduleWithRestDays, nowMs);
      expect(opts.defaultDate).toBe('2026-12-10');
      expect(opts.defaultTime).toBe('17:30');

      // Validator MUST reject explicit restDay date even for valid dinner clock time 18:00 (#26 Correction #1)
      const restDayValidation = validateTakeoutPickupTime(scheduleWithRestDays, '18:00', {
        pickupDate: '2026-12-08',
        nowMs,
      });
      expect(restDayValidation.isValid).toBe(false);
      expect(restDayValidation.reason).toBe('rest_day');
    });

    it('handles overnight shift spillover across midnight (Friday 23:50 -> Saturday 00:15 & 00:05 validation)', () => {
      const overnightSchedule = {
        liveOperatingHours: [
          {
            id: 'late-night',
            name: '宵夜跨夜場',
            start: '17:00',
            end: '00:30',
            days: [5], // Friday shift Only (spills into Saturday 00:00 - 00:30)
            isActive: true,
          },
        ],
        liveRestDays: [] as string[],
      };

      // Friday 2026-12-11 23:50 + 20m prep = Saturday 2026-12-12 00:10 -> earliest 15m slot is 00:15 on 2026-12-12
      const fri2350 = taipeiMs('2026-12-11', '23:50');
      const opts = getAvailableTakeoutPickupOptions(overnightSchedule, fri2350);
      expect(opts.defaultDate).toBe('2026-12-12');
      expect(opts.defaultTime).toBe('00:15');
      expect(opts.days[0].slots[0].isOvernightSpillover).toBe(true);

      // Validate 00:05 spillover on Saturday morning when ordered at Friday 23:45 (20m - 5m grace = 15m -> minAllowed 00:00)
      const fri2345 = taipeiMs('2026-12-11', '23:45');
      const spillCheck = validateTakeoutPickupTime(overnightSchedule, '00:05', {
        pickupDate: '2026-12-12',
        nowMs: fri2345,
      });
      expect(spillCheck.isValid).toBe(true);
      expect(spillCheck.resolvedDate).toBe('2026-12-12');
      expect(spillCheck.resolvedTime).toBe('00:05');
    });

    it('rejects "03:00" (outside_hours), "99:99" (invalid_format), reservable-only slots, and supports legacy omitted pickupDate', () => {
      const nowMs = taipeiMs('2026-12-07', '15:00'); // Monday (closed), Tuesday open 17:30-23:30

      const invalidFormat = validateTakeoutPickupTime(dinnerSchedule, '99:99', { nowMs });
      expect(invalidFormat.isValid).toBe(false);
      expect(invalidFormat.reason).toBe('invalid_format');
      expect(invalidFormat.error).toContain('預計取餐時間格式不正確');

      const offHours = validateTakeoutPickupTime(dinnerSchedule, '03:00', { nowMs });
      expect(offHours.isValid).toBe(false);
      expect(offHours.reason).toBe('outside_hours');

      const reservableOnly = validateTakeoutPickupTime(dinnerSchedule, '13:00', {
        pickupDate: '2026-12-08',
        nowMs,
      });
      expect(reservableOnly.isValid).toBe(false);
      expect(reservableOnly.reason).toBe('outside_hours');

      // Legacy omitted pickupDate on closed Monday automatically resolves to Tuesday 2026-12-08 18:30
      const legacyOmittedDate = validateTakeoutPickupTime(dinnerSchedule, '18:30', { nowMs });
      expect(legacyOmittedDate.isValid).toBe(true);
      expect(legacyOmittedDate.resolvedDate).toBe('2026-12-08');
      expect(legacyOmittedDate.resolvedTime).toBe('18:30');
    });
  });

  describe('2. Validators & Endpoint Security Hardening (IDOR, Ghost Tables, reservationNo, ?source=pos, Bootstrap PII)', () => {
    const validItem = {
      id: 'item-1',
      menuItemId: 'sk-01',
      name: { zh: '泰式烤豬肉串' },
      price: 55,
      qty: 2,
    };

    it('validateOrderPayload rejects "99:99", requires trimmed name & valid phone on takeoutInfo, and allows QR takeout without takeoutInfo', () => {
      // 1. In-store QR ?table=takeout without takeoutInfo passes
      const qrTakeout = validateOrderPayload({
        tableNumber: 'takeout',
        items: [validItem],
      });
      expect(qrTakeout.isValid).toBe(true);
      expect(qrTakeout.sanitizedData?.takeoutInfo).toBeUndefined();
      expect(qrTakeout.sanitizedData?.isDeleted).toBe(false);

      // 2. Rejects "99:99"
      const badClock = validateOrderPayload({
        tableNumber: '外帶 101',
        items: [validItem],
        takeoutInfo: { customerName: '王小明', phone: '0912345678', pickupTime: '99:99' },
      });
      expect(badClock.isValid).toBe(false);
      expect(badClock.error).toContain('預計取餐時間格式不正確');

      // 3. Rejects whitespace-only customerName on takeoutInfo
      const blankName = validateOrderPayload({
        tableNumber: '外帶 101',
        items: [validItem],
        takeoutInfo: { customerName: '   ', phone: '0912345678', pickupTime: '18:30' },
      });
      expect(blankName.isValid).toBe(false);

      // 4. Rejects invalid phone on takeoutInfo
      const badPhone = validateOrderPayload({
        tableNumber: '外帶 101',
        items: [validItem],
        takeoutInfo: { customerName: '王小明', phone: '12345', pickupTime: '18:30' },
      });
      expect(badPhone.isValid).toBe(false);

      // 5. Mirrors pickupTime & pickupDate top-level and inside takeoutInfo
      const validOnline = validateOrderPayload({
        tableNumber: '外帶 101',
        items: [validItem],
        takeoutInfo: {
          customerName: '  王小明  ',
          phone: '0912345678',
          pickupDate: '2026-12-08',
          pickupTime: '18:30',
        },
      });
      expect(validOnline.isValid).toBe(true);
      expect(validOnline.sanitizedData?.pickupDate).toBe('2026-12-08');
      expect(validOnline.sanitizedData?.pickupTime).toBe('18:30');
      expect(validOnline.sanitizedData?.takeoutInfo).toEqual({
        customerName: '王小明',
        phone: '0912345678',
        pickupDate: '2026-12-08',
        pickupTime: '18:30',
      });
    });

    it('validateReservationPayload strips injected id, status, createdAt, isStaffOverride, and notifiedAt', () => {
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000 + TAIPEI_UTC_OFFSET_MS);
      const dateStr = `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrow.getUTCDate()).padStart(2, '0')}`;

      const result = validateReservationPayload({
        id: 'res-victim-id',
        status: 'seated',
        createdAt: '2020-01-01T00:00:00.000Z',
        isStaffOverride: true,
        notifiedAt: '2026-01-01T00:00:00.000Z',
        isAdmin: true,
        customerName: '林小姐',
        phone: '0912345678',
        guestCount: 4,
        date: dateStr,
        time: '18:30',
        tableNumber: '2',
      });

      expect(result.isValid).toBe(true);
      expect(result.sanitizedData.id).toBeUndefined();
      expect(result.sanitizedData.status).toBeUndefined();
      expect(result.sanitizedData.createdAt).toBeUndefined();
      expect(result.sanitizedData.isStaffOverride).toBeUndefined();
      expect(result.sanitizedData.notifiedAt).toBeUndefined();
      expect(result.sanitizedData.isAdmin).toBeUndefined();
      expect(result.sanitizedData.customerName).toBe('林小姐');
    });

    it('validateReservationCapacityAndHoarding blocks ghost "FAKE" table bypass and empty table selections', () => {
      const realTables = [
        { id: '1', maxCapacity: 4 },
        { id: '2', maxCapacity: 4 },
      ];

      // Ghost table "FAKE" -> requestedTableObjs = [], requestedTableIds = ['FAKE']
      const ghostAttempt = validateReservationCapacityAndHoarding([], 4, realTables, ['FAKE']);
      expect(ghostAttempt.isValid).toBe(false);
      expect(ghostAttempt.error).toContain('FAKE');

      // Empty requestedTableObjs without IDs also fails (no longer vacuously passes selectedTablesCapacity > 0)
      const emptyAttempt = validateReservationCapacityAndHoarding([], 4, realTables);
      expect(emptyAttempt.isValid).toBe(false);
    });

    it('Cloud Functions POST /api/orders blocks unverified reservationNo closed-hours bypass, unauthenticated source="pos", and 03:00 pickupTime', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-22T06:00:00+08:00'));
      try {
      const app = express() as any;
      const mockDb: any = {
        collection: (col: string) => ({
          doc: (id: string) => ({
            id,
            get: async () => {
              if (col === 'settings' && id === 'system') {
                return {
                  exists: true,
                  data: () => ({
                    liveServicePaused: false,
                    liveOperatingHours: [
                      {
                        id: 'closed-slot',
                        name: '打烊測試',
                        start: '00:00',
                        end: '00:01',
                        days: [0, 1, 2, 3, 4, 5, 6],
                        isActive: true,
                      },
                    ],
                  }),
                };
              }
              return { exists: false, data: () => undefined };
            },
          }),
          where: () => ({
            limit: () => ({
              get: async () => ({ empty: true, docs: [] }),
            }),
          }),
        }),
      };

      registerOrdersRoutes(app, {
        db: mockDb,
        storageBucket: {} as any,
        requireStaffAuth: (_req, _res, next) => next(),
        requireAppCheck: (_req, _res, next) => next(),
        createRateLimiter: () => (_req, _res, next) => next(),
        sendErrorResponse: (res, err) => res.status(500).json({ error: String(err) }),
      } as any);

      const postOrderLayer = app._router.stack.find(
        (l: any) =>
          l.route &&
          Array.isArray(l.route.path) &&
          l.route.path.includes('/api/orders') &&
          l.route.methods.post
      );
      expect(postOrderLayer).toBeDefined();
      const postHandler = postOrderLayer.route.stack[postOrderLayer.route.stack.length - 1].handle;

      const invokePost = async (body: any) => {
        let status = 200;
        let json: any;
        await postHandler(
          { body, headers: {} },
          {
            status(c: number) {
              status = c;
              return this;
            },
            json(d: any) {
              json = d;
              return this;
            },
          }
        );
        return { status, json };
      };

      // 1. Unauthenticated source: 'pos' -> 403
      const posSpoof = await invokePost({
        tableNumber: '1',
        source: 'pos',
        items: [validItem],
      });
      expect(posSpoof.status).toBe(403);

      // 2. Unverified reservationNo: 'FAKE-RES' on closed dine-in store -> 400 CLOSED (not bypassed!)
      const fakeResBypass = await invokePost({
        tableNumber: '1',
        reservationNo: 'FAKE-RES-999',
        items: [validItem],
      });
      expect(fakeResBypass.status).toBe(400);
      expect(String(fakeResBypass.json?.error || '')).toContain('CLOSED:');

      // 3. Out-of-hours takeout pickupTime: '03:00' -> 400
      const invalidTakeoutHour = await invokePost({
        tableNumber: '外帶 555',
        items: [validItem],
        takeoutInfo: {
          customerName: '陳先生',
          phone: '0912345678',
          pickupTime: '03:00',
        },
      });
      expect(invalidTakeoutHour.status).toBe(400);
      } finally {
        vi.useRealTimers();
      }
    });

    it('Cloud Functions POST /api/reservations blocks ghost table "FAKE" & ignores victim id overwrite, and GET /api/bootstrap masks PII & sets private cache on Auth header', async () => {
      const app = express() as any;
      const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000 + TAIPEI_UTC_OFFSET_MS);
      const futureDate = `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrow.getUTCDate()).padStart(2, '0')}`;

      const savedReservations: Record<string, any> = {
        'res-existing': {
          id: 'res-existing',
          customerName: '原訂位客',
          phone: '0911111111',
          guestCount: 2,
          tableNumber: '1',
          date: futureDate,
          time: '18:00',
          status: 'confirmed',
        },
      };

      const mockDb: any = {
        collection: (col: string) => ({
          doc: (id: string) => ({
            id,
            path: `${col}/${id}`,
            get: async () => {
              if (col === 'settings' && id === 'system') {
                return {
                  exists: true,
                  data: () => ({ livePrinterIp: '192.168.50.88', liveOperatingHours: [] }),
                };
              }
              return { exists: false, data: () => undefined };
            },
          }),
          select: () => ({
            get: async () => {
              if (col === 'tables') {
                return {
                  docs: [
                    {
                      id: '1',
                      data: () => ({
                        id: '1',
                        status: 'preserved',
                        preservedFor: '林大明 (18:00)',
                        maxCapacity: 4,
                      }),
                    },
                    {
                      id: '2',
                      data: () => ({
                        id: '2',
                        status: 'available',
                        preservedFor: '',
                        maxCapacity: 4,
                      }),
                    },
                  ],
                };
              }
              return { docs: [] };
            },
            where: () => ({
              limit: () => ({ get: async () => ({ docs: [] }) }),
            }),
          }),
          where: (_field: string, _op: string, val: any) => ({
            get: async () => ({
              docs: Object.values(savedReservations)
                .filter((r) => !val || r.date === val)
                .map((r) => ({ id: r.id, data: () => r })),
            }),
          }),
          get: async () => ({
            docs: [
              { id: '1', data: () => ({ id: '1', status: 'available', maxCapacity: 4 }) },
              { id: '2', data: () => ({ id: '2', status: 'available', maxCapacity: 4 }) },
            ],
          }),
        }),
        runTransaction: async (fn: any) => {
          const tx = {
            get: async (q: any) => q.get(),
            set: (ref: any, data: any) => {
              savedReservations[ref.id] = data;
            },
            update: () => {},
          };
          return fn(tx);
        },
      };

      const ctx: any = {
        db: mockDb,
        storageBucket: {} as any,
        requireStaffAuth: (_req: any, _res: any, next: any) => next(),
        requireAppCheck: (_req: any, _res: any, next: any) => next(),
        createRateLimiter: () => (_req: any, _res: any, next: any) => next(),
        sendErrorResponse: (res: any, err: any) => res.status(500).json({ error: String(err) }),
      };

      registerTablesRoutes(app, ctx);
      registerBootstrapRoutes(app, ctx);

      // A. POST /api/reservations with ghost table "FAKE" -> 400 (instead of bypassing capacity check)
      const postResLayer = app._router.stack.find(
        (l: any) =>
          l.route &&
          Array.isArray(l.route.path) &&
          l.route.path.includes('/api/reservations') &&
          l.route.methods.post
      );
      const postResHandler = postResLayer.route.stack[postResLayer.route.stack.length - 1].handle;

      let fakeStatus = 200;
      await postResHandler(
        {
          body: {
            id: 'res-existing',
            status: 'seated',
            customerName: '攻擊者',
            phone: '0922333444',
            guestCount: 2,
            date: futureDate,
            time: '18:00',
            tableNumber: 'FAKE',
          },
          headers: {},
        },
        {
          status(c: number) {
            fakeStatus = c;
            return this;
          },
          json() {
            return this;
          },
        }
      );
      expect(fakeStatus).toBe(400);
      expect(savedReservations['res-existing'].customerName).toBe('原訂位客');

      // A2. Attacker sending victim id='res-existing' on occupied table '1' hits 409 CONFLICT (no self-conflict skip!)
      let hijackConflictStatus = 200;
      await postResHandler(
        {
          body: {
            id: 'res-existing',
            status: 'seated',
            customerName: '覆寫攻擊者',
            phone: '0922333444',
            guestCount: 2,
            date: futureDate,
            time: '18:00',
            tableNumber: '1',
          },
          headers: {},
        },
        {
          status(c: number) {
            hijackConflictStatus = c;
            return this;
          },
          json() {
            return this;
          },
        }
      );
      expect(hijackConflictStatus).toBe(409);
      expect(savedReservations['res-existing'].customerName).toBe('原訂位客');

      // B. Valid POST /api/reservations on free table '2' generates a new server ID and forces status='pending'
      let createdStatus = 200;
      let createdBody: any;
      await postResHandler(
        {
          body: {
            id: 'res-existing',
            status: 'seated',
            customerName: '正常顧客',
            phone: '0922333444',
            guestCount: 2,
            date: futureDate,
            time: '18:00',
            tableNumber: '2',
          },
          headers: {},
        },
        {
          status(c: number) {
            createdStatus = c;
            return this;
          },
          json(d: any) {
            createdBody = d;
            return this;
          },
        }
      );
      expect(createdStatus).toBe(201);
      expect(createdBody.id).not.toBe('res-existing');
      expect(createdBody.status).toBe('pending');
      expect(savedReservations['res-existing'].customerName).toBe('原訂位客');

      // C. Unauthenticated GET /api/bootstrap masks preservedFor customer name & omits printerConfig,
      // and sets private, no-store immediately when Authorization header is supplied
      const bootLayer = app._router.stack.find(
        (l: any) =>
          l.route &&
          Array.isArray(l.route.path) &&
          l.route.path.includes('/api/bootstrap') &&
          l.route.methods.get
      );
      const bootHandler = bootLayer.route.stack[bootLayer.route.stack.length - 1].handle;

      const publicHeaders: Record<string, string> = {};
      let publicPayload: any;
      await bootHandler(
        { query: { fresh: '1' }, headers: {} },
        {
          setHeader(k: string, v: string) {
            publicHeaders[k.toLowerCase()] = v;
          },
          status() {
            return { end: () => {} };
          },
          json(d: any) {
            publicPayload = d;
          },
        }
      );
      expect(JSON.stringify(publicPayload.tables)).not.toContain('林大明');
      expect(publicPayload.tables[0].preservedFor).toContain('18:00');
      expect(publicPayload.printerConfig).toBeUndefined();

      const authAttemptHeaders: Record<string, string> = {};
      await bootHandler(
        { query: {}, headers: { authorization: 'Bearer stale-or-invalid-token' } },
        {
          setHeader(k: string, v: string) {
            authAttemptHeaders[k.toLowerCase()] = v;
          },
          status() {
            return { end: () => {} };
          },
          json() {},
        }
      );
      expect(authAttemptHeaders['cache-control']).toContain('private');
      expect(authAttemptHeaders['cache-control']).toContain('no-store');
    });
  });

  describe('3. deriveTableStatuses State Machine & @sabay/shared Helpers', () => {
    const todayStr = '2026-12-07';
    const baseNowMs = taipeiMs('2026-12-07', '18:30');

    it('holds ALL tables for multi-table "4, 8" reservations and protects preservedSource="manual" holds', () => {
      const tables = [
        { id: '4', status: 'available', maxCapacity: 4 },
        { id: '8', status: 'available', maxCapacity: 4 },
        {
          id: '9',
          status: 'preserved',
          preservedFor: 'VIP 現場留桌',
          preservedSource: 'manual',
          maxCapacity: 4,
        },
        {
          id: '10',
          status: 'preserved',
          preservedFor: '舊預約殘留 (17:00)',
          preservedSource: 'reservation',
          maxCapacity: 4,
        },
      ];
      const reservations = [
        {
          id: 'res-multi',
          customerName: '張先生',
          tableNumber: '4, 8',
          date: todayStr,
          time: '19:00',
          status: 'confirmed',
        },
      ];

      const { tables: derived } = deriveTableStatuses(tables, [], reservations, baseNowMs, todayStr);
      const t4 = derived.find((t) => t.id === '4');
      const t8 = derived.find((t) => t.id === '8');
      const t9 = derived.find((t) => t.id === '9');
      const t10 = derived.find((t) => t.id === '10');

      expect(t4.status).toBe('preserved');
      expect(t4.preservedSource).toBe('reservation');
      expect(t8.status).toBe('preserved');
      expect(t8.preservedSource).toBe('reservation');
      // Manual hold must NOT be wiped!
      expect(t9.status).toBe('preserved');
      expect(t9.preservedFor).toBe('VIP 現場留桌');
      // Stale reservation hold with no active reservation is cleared
      expect(t10.status).toBe('available');
    });

    it('keeps seated 0-order table and unpaid KDS-completed table in "in_use", then transitions to "cleaning" after post-seating paid order', () => {
      const seatedAtIso = new Date(taipeiMs('2026-12-07', '18:10')).toISOString();
      const baseTable = [{ id: '2', status: 'in_use', maxCapacity: 4 }];
      const seatedRes = [
        {
          id: 'res-seated',
          customerName: '李小姐',
          tableNumber: '2',
          date: todayStr,
          time: '18:00',
          status: 'seated',
          seatedAt: seatedAtIso,
        },
      ];

      // Case A: Just seated, 0 orders -> MUST stay 'in_use' (NOT flip to 'cleaning')
      const zeroOrderState = deriveTableStatuses(baseTable, [], seatedRes, baseNowMs, todayStr);
      expect(zeroOrderState.tables[0].status).toBe('in_use');

      // Case B: KDS finished cooking (status: 'completed', isPaid: false) -> guests still eating unpaid meal -> MUST stay 'in_use' (#26 Correction #3)
      const unpaidCompletedOrder = [
        {
          id: 'ORD-SERVED',
          tableNumber: '2',
          status: 'completed',
          isPaid: false,
          paymentStatus: 'unpaid',
          createdAt: new Date(taipeiMs('2026-12-07', '18:15')).toISOString(),
        },
      ];
      const eatingState = deriveTableStatuses(
        baseTable,
        unpaidCompletedOrder,
        seatedRes,
        baseNowMs,
        todayStr
      );
      expect(eatingState.tables[0].status).toBe('in_use');

      // Case C: Order checked out & paid after seatedAt -> MUST transition 'in_use' -> 'cleaning'
      const paidOrder = [
        {
          id: 'ORD-SERVED',
          tableNumber: '2',
          status: 'paid',
          isPaid: true,
          paymentStatus: 'paid',
          createdAt: new Date(taipeiMs('2026-12-07', '18:15')).toISOString(),
          paidAt: new Date(taipeiMs('2026-12-07', '18:45')).toISOString(),
        },
      ];
      const afterPayMs = taipeiMs('2026-12-07', '18:46');
      const cleaningState = deriveTableStatuses(baseTable, paidOrder, seatedRes, afterPayMs, todayStr);
      expect(cleaningState.tables[0].status).toBe('cleaning');

      // Case D: 16 minutes after cleaningStartedAt -> transitions 'cleaning' -> 'available'
      const after16mMs = afterPayMs + 16 * 60 * 1000;
      const availableState = deriveTableStatuses(
        cleaningState.tables,
        paidOrder,
        [],
        after16mMs,
        todayStr
      );
      expect(availableState.tables[0].status).toBe('available');
    });

    it('verifies parseTableIds, isTakeoutTable, formatTableDisplayLabel, and normalizePromoCombos SSOT helpers', () => {
      expect(parseTableIds('4, 8 , ')).toEqual(['4', '8']);
      expect(isTakeoutTable('takeout')).toBe(true);
      expect(isTakeoutTable('take-out')).toBe(true);
      expect(isTakeoutTable('外帶 764')).toBe(true);
      expect(formatTableDisplayLabel('takeout')).toBe('外帶');
      expect(formatTableDisplayLabel('take-out')).toBe('外帶');
      expect(formatTableDisplayLabel('外帶 764')).toBe('外帶 764');

      // Single livePromoCombo object is wrapped instead of dropped (#26 Bonus Bug fix)
      const combos = normalizePromoCombos({
        livePromoCombo: { enabled: true, requiredQty: 10, discountAmount: 20 },
      });
      expect(combos).toHaveLength(1);
      expect(combos[0].discountAmount).toBe(20);
    });
  });
});
