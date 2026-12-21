/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, act, cleanup, renderHook } from '@testing-library/react';
import { OrderDataProvider, useOrderActions, useOrderState, useOrderData } from '../src/context/OrderDataContext';
import { useManagerPrinterAndBridge } from '../src/hooks/manager/useManagerPrinterAndBridge';
import { useManagerPopularAndMembers } from '../src/hooks/manager/useManagerPopularAndMembers';
import { memberService } from '../src/services/memberService';

describe('Batch 3: OrderActionsContext Split & Manager Hook Lazy Scoping', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ kitchen: null, bill: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('keeps OrderActionsContext consumer from re-rendering when orders state changes', async () => {
    let actionRenders = 0;
    let stateRenders = 0;
    let placeOrderRef: any = null;
    let capturedStateCount = 0;
    let capturedDataCount = 0;

    const ActionOnly = () => {
      actionRenders++;
      const actions = useOrderActions();
      placeOrderRef = actions.handlePlaceOrder;
      return null;
    };

    const StateConsumer = () => {
      stateRenders++;
      const state = useOrderState();
      capturedStateCount = state.orders.length;
      return null;
    };

    const FacadeConsumer = () => {
      const data = useOrderData();
      capturedDataCount = data.orders.length;
      return null;
    };

    render(
      <OrderDataProvider
        activeTab="customer"
        handleUpdateTableStatus={async () => ({ success: true })}
        syncActive={false}
      >
        <ActionOnly />
        <StateConsumer />
        <FacadeConsumer />
      </OrderDataProvider>
    );

    const initialActionRenders = actionRenders;
    const initialStateRenders = stateRenders;
    const initialPlaceOrder = placeOrderRef;

    // Trigger an order creation via StorageEvent (the real listener used by orderBroadcast.ts)
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'sabay_orders_sync_event',
          newValue: JSON.stringify({
            type: 'ORDER_CREATED',
            timestamp: Date.now(),
            order: {
              id: 'ORD-B3-1',
              tableNumber: '1',
              items: [],
              total: 100,
              subtotal: 100,
              serviceCharge: 0,
              status: 'pending',
              paymentMethod: 'cash',
              createdAt: new Date().toISOString(),
            },
          }),
        })
      );
    });

    // Actions remain referentially stable (ActionOnly does NOT re-render when orders changes)
    expect(capturedStateCount).toBe(1);
    expect(capturedDataCount).toBe(1);
    expect(stateRenders).toBe(initialStateRenders + 1);
    expect(placeOrderRef).toBe(initialPlaceOrder);
    expect(actionRenders).toBe(initialActionRenders);
  });

  it('defers /api/printer/settings fetch until entering printer/cashier/eod/terminal tab and fetches once', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const { rerender } = renderHook(
      ({ activeSubTab }) => useManagerPrinterAndBridge({ activeSubTab, printLogs: [] }),
      { initialProps: { activeSubTab: 'stats' } }
    );
    await act(async () => {});
    expect(
      fetchSpy.mock.calls.filter(([url]) => String(url).includes('/api/printer/settings'))
    ).toHaveLength(0);

    rerender({ activeSubTab: 'cashier' });
    await act(async () => {});
    expect(
      fetchSpy.mock.calls.filter(([url]) => String(url).includes('/api/printer/settings'))
    ).toHaveLength(1);

    rerender({ activeSubTab: 'eod' });
    await act(async () => {});
    expect(
      fetchSpy.mock.calls.filter(([url]) => String(url).includes('/api/printer/settings'))
    ).toHaveLength(1);
  });

  it('defers memberService.getMembers() until entering members tab', async () => {
    const membersSpy = vi.spyOn(memberService, 'getMembers').mockReturnValue([]);

    const { rerender } = renderHook(
      ({ activeSubTab }) =>
        useManagerPopularAndMembers({
          activeSubTab,
          popularItemIds: [],
          setAdjustPointsModal: vi.fn(),
          setConfirmActionModal: vi.fn(),
        }),
      { initialProps: { activeSubTab: 'cashier' } }
    );
    await act(async () => {});
    expect(membersSpy).toHaveBeenCalledTimes(0);

    rerender({ activeSubTab: 'members' });
    await act(async () => {});
    expect(membersSpy).toHaveBeenCalledTimes(1);
  });
});
