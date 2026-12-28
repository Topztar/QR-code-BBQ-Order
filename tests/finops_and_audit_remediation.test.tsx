// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, renderHook, act, waitFor } from '@testing-library/react';
import express from 'express';
import { isMenuItemAvailable } from '@sabay/shared';
import { evaluateDishAvailability } from '../src/utils/menuAvailability';
import {
  processMenuItemSoldOut,
  createHandleSavePrinterIp,
  setCachedStaffBootstrap,
  cachedStaffBootstrap,
} from '../functions/src/helpers';
import { registerPrinterRoutes } from '../functions/src/routes/printer';
import { BulkDeleteOrdersModal } from '../src/components/manager/modals/BulkDeleteOrdersModal';
import { PrinterDataProvider } from '../src/context/PrinterDataContext';

const apiFetchMock = vi.fn();

vi.mock('../src/lib/api', () => ({
  apiFetch: (...args: any[]) => apiFetchMock(...args),
}));

import { useManagerInventoryAndRules } from '../src/hooks/manager/useManagerInventoryAndRules';

describe('FinOps & Architecture Audit Remediation Regressions (Items 1-11)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiFetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ logs: [{ id: 'log-1', timestamp: '2026-12-29T00:00:00Z', ingredientName: '豬五花', type: 'incoming', quantityChanged: 10, remainingStock: 25, note: '進貨' }], lastDocId: 'log-1', hasMore: false }),
    });
  });

  it('Item 1: BulkDeleteOrdersModal requires Staff PIN and forwards (thresholdDate, staffPin)', async () => {
    const onConfirmDelete = vi.fn();
    const { container, getByPlaceholderText, getByText } = render(
      <BulkDeleteOrdersModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirmDelete={onConfirmDelete}
        onExportReport={vi.fn()}
        isBulkDeleting={false}
      />
    );

    const dateInput = container.querySelector('input[type="date"]') as HTMLInputElement;
    const confirmInput = getByPlaceholderText('DELETE') as HTMLInputElement;
    const pinInput = getByPlaceholderText('請輸入 6 位數員工 PIN 碼') as HTMLInputElement;
    const submitBtn = getByText('確認刪除資料').closest('button') as HTMLButtonElement;

    fireEvent.change(dateInput, { target: { value: '2026-06-01' } });
    fireEvent.change(confirmInput, { target: { value: 'DELETE' } });
    expect(submitBtn.disabled).toBe(true);

    fireEvent.change(pinInput, { target: { value: '070718' } });
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(onConfirmDelete).toHaveBeenCalledWith('2026-06-01', '070718');
    });
  });

  it('Item 2: useManagerInventoryAndRules does not auto-fetch on EOD tab and normalizes { logs } payload to array', async () => {
    const { result, rerender } = renderHook(
      ({ activeSubTab }) =>
        useManagerInventoryAndRules({
          activeSubTab,
          ingredients: [],
          onRestock: vi.fn(),
        }),
      { initialProps: { activeSubTab: 'eod' } }
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(apiFetchMock).not.toHaveBeenCalled();

    rerender({ activeSubTab: 'inventory' });
    await act(async () => {
      await result.current.fetchInventoryLogs();
    });

    expect(Array.isArray(result.current.dbInventoryLogs)).toBe(true);
    expect(result.current.dbInventoryLogs).toHaveLength(1);
    expect(result.current.dbInventoryLogs[0].ingredientName).toBe('豬五花');
  });

  it('Item 3: Printer routes remove legacy /printer/pin and invalidate staff bootstrap cache with sanitized 500 errors', async () => {
    const app = express();
    registerPrinterRoutes(app as any, {
      db: {} as any,
      storageBucket: {} as any,
      requireStaffAuth: (_req, _res, next) => next(),
      createRateLimiter: () => (_req, _res, next) => next(),
      sendErrorResponse: (res, _err, msg) => res.status(500).json({ error: msg }),
    });

    const registeredPaths = ((app as any)._router?.stack || [])
      .filter((l: any) => l.route)
      .map((l: any) => l.route.path);
    expect(registeredPaths).not.toContain('/printer/pin');
    expect(registeredPaths).not.toContain('/api/printer/pin');

    // Verify cache invalidation on success
    setCachedStaffBootstrap({
      payload: { printerConfig: { ip: '192.168.123.100' } },
      etag: 'W/"abc"',
      timestamp: Date.now(),
      isOpen: true,
      isRestDay: false,
      isReservableOnlyNow: false,
      nextTransitionAtMs: null,
    });
    const fakeDbOk = {
      collection: () => ({
        doc: () => ({
          get: async () => ({ data: () => ({}) }),
          set: async () => {},
        }),
      }),
    } as any;

    let resStatus = 200;
    let resBody: any;
    await createHandleSavePrinterIp(fakeDbOk)(
      { body: { ip: '192.168.123.105' } } as any,
      {
        status(c: number) { resStatus = c; return this; },
        json(d: any) { resBody = d; return this; },
        send(d: any) { resBody = d; return this; },
      } as any,
      vi.fn()
    );
    expect(resStatus).toBe(200);
    expect(resBody.ip).toBe('192.168.123.105');
    expect(cachedStaffBootstrap).toBeNull();

    // Verify 500 error does not leak raw Error object
    const fakeDbFail = {
      collection: () => ({
        doc: () => ({
          get: async () => { throw new Error('INTERNAL_DB_SECRET_DETAIL'); },
        }),
      }),
    } as any;
    resStatus = 200;
    resBody = null;
    await createHandleSavePrinterIp(fakeDbFail)(
      { body: { ip: '192.168.123.105' } } as any,
      {
        status(c: number) { resStatus = c; return this; },
        json(d: any) { resBody = d; return this; },
        send(d: any) { resBody = d; return this; },
      } as any,
      vi.fn()
    );
    expect(resStatus).toBe(500);
    expect(JSON.stringify(resBody)).not.toContain('INTERNAL_DB_SECRET_DETAIL');
    expect(resBody.errorId).toBeTruthy();
  });

  it('Item 5: PrinterDataProvider fetches config and print-logs once across admin/cashier/kitchen switches', async () => {
    apiFetchMock.mockImplementation(async (url: string) => {
      if (url === '/api/printer/config') {
        return { ok: true, status: 200, json: async () => ({ ip: '192.168.123.100' }) };
      }
      if (url === '/api/print-logs') {
        return { ok: true, status: 200, json: async () => [] };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });

    const { rerender } = render(
      <PrinterDataProvider activeTab="admin">
        <div>staff</div>
      </PrinterDataProvider>
    );

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledTimes(2);
    });

    rerender(
      <PrinterDataProvider activeTab="cashier">
        <div>staff</div>
      </PrinterDataProvider>
    );
    rerender(
      <PrinterDataProvider activeTab="kitchen">
        <div>staff</div>
      </PrinterDataProvider>
    );
    rerender(
      <PrinterDataProvider activeTab="admin">
        <div>staff</div>
      </PrinterDataProvider>
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(apiFetchMock).toHaveBeenCalledTimes(2);
  });

  it('Item 9: Sold-out evaluation is 100% consistent across @sabay/shared, frontend, and Cloud Functions', () => {
    const today = '2026-12-29';
    const now = new Date('2026-12-29T10:00:00+08:00');

    const cases = [
      { id: 'd1', available: true, soldOutType: 'daily', soldOutDate: '2026-12-29' },
      { id: 'd2', available: true, soldOutType: 'daily', soldOutDate: '2026-12-30' },
      { id: 'd3', available: false, soldOutType: 'daily', soldOutDate: '2026-12-28' },
      { id: 'd4', available: false, soldOutType: 'daily', soldOutAt: '2026-12-28T15:00:00+08:00', soldOutDate: null },
      { id: 'd5', available: false, soldOutType: 'daily', soldOutAt: '2026-12-29T08:00:00+08:00', soldOutDate: null },
      { id: 'd6', available: true, trackInventory: true, inventoryCount: 0, soldOutType: null },
    ];

    for (const c of cases) {
      const sharedRes = isMenuItemAvailable({ ...c }, today);
      const feRes = evaluateDishAvailability({ ...c } as any, today);
      const beRes = processMenuItemSoldOut({ ...c }, now);

      expect(feRes.isAvailable).toBe(sharedRes.available);
      expect(beRes.available).toBe(sharedRes.available);
    }
  });
});
