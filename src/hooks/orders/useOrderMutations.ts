import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { Order, OrderStatus, TableConfig } from '../../types';
import {
  orderCalculationService,
  computeOrderStatusUpdates,
  computeOrderCheckoutUpdates,
  computeOrderItemCompletionUpdates,
  isTakeoutTable,
} from '@sabay/shared';
import { apiFetch } from '../../lib/api';
import { removeOrCancelOrder } from '../../lib/orders';
import { getOfflineQueue, addRequestToQueue, removeOrderRequestsFromQueue, processOfflineQueue } from '../../lib/offlineQueue';
import { broadcastOrderEvent } from './orderBroadcast';
import { RecentOrderTransition, BoundedSet } from './orderReconciler';

const getIsOnline = () => typeof navigator !== 'undefined' ? navigator.onLine : true;

interface UseOrderMutationsParams {
  setOrders: Dispatch<SetStateAction<Order[]>>;
  ordersRef: MutableRefObject<Order[]>;
  runtimeCtxRef: MutableRefObject<{
    activeTab: string;
    kdsRole: 'kitchen' | 'staff';
    currentDeviceId: string;
    handleUpdateTableStatus: (id: string, updates: Partial<Omit<TableConfig, 'id' | 'qrCodeUrl'>>) => Promise<{ success: boolean }>;
  }>;
  recentStatusTransitionsRef: MutableRefObject<Map<string, RecentOrderTransition>>;
  pendingMutationsRef: MutableRefObject<Map<string, number>>;
  deletedOrderIdsRef: MutableRefObject<BoundedSet<string>>;
}

export function useOrderMutations({
  setOrders,
  ordersRef,
  runtimeCtxRef,
  recentStatusTransitionsRef,
  pendingMutationsRef,
  deletedOrderIdsRef,
}: UseOrderMutationsParams) {
  const handleUpdateOrderStatus = useCallback(async (orderId: string, status: OrderStatus) => {
    const description = `更新 離線 訂單 #${orderId.replace('offline_temp_', '臨時')} 狀態至「${status}」`;
    const isOnline = getIsOnline();
    const nowIso = new Date().toISOString();
    const currentOrder = ordersRef.current.find(o => o.id === orderId);
    const statusUpdates: Partial<Order> = computeOrderStatusUpdates(currentOrder, status, nowIso);

    broadcastOrderEvent({ type: 'ORDER_UPDATED', orderId, updates: statusUpdates });

    if (!isOnline || orderId.startsWith('offline_temp_')) {
      addRequestToQueue(`/api/orders/${orderId}/status`, 'PUT', { status }, description);
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, ...statusUpdates } : o));
      return;
    }

    removeOrderRequestsFromQueue(orderId);
    pendingMutationsRef.current.set(orderId, Date.now());
    recentStatusTransitionsRef.current.set(orderId, {
      ...recentStatusTransitionsRef.current.get(orderId),
      ...statusUpdates,
      timestamp: Date.now(),
    });

    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, ...statusUpdates } : o));

    try {
      const res = await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        console.warn(`[KDS Sync] Server returned status ${res.status}, marking syncFailed`);
        setOrders(prev => prev.map(o => o.id === orderId ? { ...o, syncFailed: true } : o));
        if (res.status >= 500 || res.status === 408 || res.status === 429) {
          addRequestToQueue(`/api/orders/${orderId}/status`, 'PUT', { status }, description);
        }
      } else {
        setOrders(prev => prev.map(o => o.id === orderId ? { ...o, syncFailed: false } : o));
      }
    } catch (err) {
      console.warn('[KDS Sync Error]', err);
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, syncFailed: true } : o));
      addRequestToQueue(`/api/orders/${orderId}/status`, 'PUT', { status }, description);
    } finally {
      pendingMutationsRef.current.delete(orderId);
    }

    if (getOfflineQueue().length > 0) {
      processOfflineQueue().catch(() => {});
    }
  }, []);

  const handleToggleOrderItemComplete = useCallback(async (orderId: string, itemId: string, isCompleted: boolean, isPrepared?: boolean) => {
    const description = `更新 離線 訂單 #${orderId.replace('offline_temp_', '臨時')} 的單一品項狀態`;
    const isOnline = getIsOnline();
    const nowIso = new Date().toISOString();
    const targetOrder = ordersRef.current.find(o => o.id === orderId);
    const expectedVersion = targetOrder?.version;

    let nextUpdates: Partial<Order> = {};
    let nextItems: any[] = [];

    setOrders(prev => prev.map(o => {
      if (o.id === orderId) {
        const completion = computeOrderItemCompletionUpdates(o, itemId, isCompleted, isPrepared, nowIso);
        if (!completion) return o;
        nextItems = completion.items;
        const { version: _omitOptimisticVersion, ...optimisticUpdates } = completion.updates;
        nextUpdates = optimisticUpdates;
        return { ...o, ...optimisticUpdates };
      }
      return o;
    }));

    broadcastOrderEvent({ type: 'ORDER_UPDATED', orderId, updates: nextUpdates });

    if (!isOnline || orderId.startsWith('offline_temp_')) {
      addRequestToQueue(`/api/orders/${orderId}/items/${itemId}/complete`, 'PUT', { isCompleted, isPrepared }, description);
      return;
    }

    removeOrderRequestsFromQueue(orderId);
    pendingMutationsRef.current.set(orderId, Date.now());
    recentStatusTransitionsRef.current.set(orderId, {
      ...recentStatusTransitionsRef.current.get(orderId),
      ...nextUpdates,
      items: nextItems,
      timestamp: Date.now(),
    });

    const modifier = {
      role: (runtimeCtxRef.current.activeTab === 'kitchen' && runtimeCtxRef.current.kdsRole === 'kitchen'
        ? 'kitchen'
        : 'staff') as 'kitchen' | 'staff',
      deviceId: runtimeCtxRef.current.currentDeviceId,
      timestamp: nowIso,
    };

    try {
      const res = await apiFetch(`/api/orders/${orderId}/items/${itemId}/complete`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isCompleted, isPrepared, expectedVersion, modifier }),
      });
      if (res.ok) {
        const updatedOrder = await res.json();
        setOrders(prev => prev.map(o => o.id === orderId ? { ...updatedOrder } : o));
      } else if (res.status === 409) {
        const errData = await res.json().catch(() => ({}));
        recentStatusTransitionsRef.current.delete(orderId);
        if (errData.currentOrder) {
          setOrders(prev => prev.map(o => o.id === orderId ? { ...errData.currentOrder } : o));
        }
      } else {
        addRequestToQueue(`/api/orders/${orderId}/items/${itemId}/complete`, 'PUT', { isCompleted, isPrepared, expectedVersion, modifier }, description);
      }
    } catch (_err) {
      addRequestToQueue(`/api/orders/${orderId}/items/${itemId}/complete`, 'PUT', { isCompleted, isPrepared, expectedVersion, modifier }, description);
    } finally {
      pendingMutationsRef.current.delete(orderId);
    }

    if (getOfflineQueue().length > 0) {
      processOfflineQueue().catch(() => {});
    }
  }, []);

  const handleUpdateTableNumber = useCallback(async (orderId: string, tableNumber: string) => {
    const description = `修改 離線 訂單 #${orderId.replace('offline_temp_', '臨時')} 桌號變更至 ${tableNumber} 桌`;
    const isOnline = getIsOnline();
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, tableNumber } : o));

    broadcastOrderEvent({ type: 'ORDER_UPDATED', orderId, updates: { tableNumber } });

    if (!isOnline || orderId.startsWith('offline_temp_')) {
      addRequestToQueue(`/api/orders/${orderId}/table-number`, 'PUT', { tableNumber }, description);
      return { success: true };
    }

    removeOrderRequestsFromQueue(orderId);
    recentStatusTransitionsRef.current.set(orderId, {
      ...recentStatusTransitionsRef.current.get(orderId),
      tableNumber,
      timestamp: Date.now(),
    });

    try {
      const res = await apiFetch(`/api/orders/${orderId}/table-number`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableNumber }),
      });
      if (res.ok) return { success: true };
      addRequestToQueue(`/api/orders/${orderId}/table-number`, 'PUT', { tableNumber }, description);
      return { success: true };
    } catch (_err: any) {
      addRequestToQueue(`/api/orders/${orderId}/table-number`, 'PUT', { tableNumber }, description);
      return { success: true };
    }
  }, []);

  const handleUpdateQuickNotes = useCallback(async (orderId: string, quickNotes: string) => {
    const description = `更新 離線 訂單 #${orderId.replace('offline_temp_', '臨時')} 備註: "${quickNotes}"`;
    const isOnline = getIsOnline();
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, quickNotes } : o));

    broadcastOrderEvent({ type: 'ORDER_UPDATED', orderId, updates: { quickNotes } });

    if (!isOnline || orderId.startsWith('offline_temp_')) {
      addRequestToQueue(`/api/orders/${orderId}/quick-notes`, 'PUT', { quickNotes }, description);
      return { success: true };
    }

    removeOrderRequestsFromQueue(orderId);
    recentStatusTransitionsRef.current.set(orderId, {
      ...recentStatusTransitionsRef.current.get(orderId),
      quickNotes,
      timestamp: Date.now(),
    });

    try {
      const res = await apiFetch(`/api/orders/${orderId}/quick-notes`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quickNotes }),
      });
      if (res.ok) return { success: true };
      addRequestToQueue(`/api/orders/${orderId}/quick-notes`, 'PUT', { quickNotes }, description);
      return { success: true };
    } catch (_err: any) {
      addRequestToQueue(`/api/orders/${orderId}/quick-notes`, 'PUT', { quickNotes }, description);
      return { success: true };
    }
  }, []);

  const handleToggleOrderFlag = useCallback(async (orderId: string, isFlagged: boolean, flagReason: string) => {
    const description = `設定 離線 訂單 #${orderId.replace('offline_temp_', '臨時')} 關注標記 ${isFlagged ? 'ON' : 'OFF'}`;
    const isOnline = getIsOnline();
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, isFlagged, flagReason } : o));

    broadcastOrderEvent({ type: 'ORDER_UPDATED', orderId, updates: { isFlagged, flagReason } });

    if (!isOnline || orderId.startsWith('offline_temp_')) {
      addRequestToQueue(`/api/orders/${orderId}/flag`, 'PUT', { isFlagged, flagReason }, description);
      return { success: true };
    }

    removeOrderRequestsFromQueue(orderId);
    recentStatusTransitionsRef.current.set(orderId, {
      ...recentStatusTransitionsRef.current.get(orderId),
      isFlagged,
      flagReason,
      timestamp: Date.now(),
    });

    try {
      const res = await apiFetch(`/api/orders/${orderId}/flag`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isFlagged, flagReason }),
      });
      if (res.ok) return { success: true };
      addRequestToQueue(`/api/orders/${orderId}/flag`, 'PUT', { isFlagged, flagReason }, description);
      return { success: true };
    } catch (_err: any) {
      addRequestToQueue(`/api/orders/${orderId}/flag`, 'PUT', { isFlagged, flagReason }, description);
      return { success: true };
    }
  }, []);

  const handleUpdateOrderItems = useCallback(async (orderId: string, items: any[], refundLogs?: any[]) => {
    const description = `調整 離線 訂單 #${orderId.replace('offline_temp_', '臨時')} 餐點明細`;
    const isOnline = getIsOnline();
    let computedPricing = { subtotal: 0, serviceCharge: 0, discount: 0, total: 0 };
    setOrders(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      computedPricing = orderCalculationService.calculateOrderPricing({ ...o, items });
      return { ...o, items, ...computedPricing };
    }));

    broadcastOrderEvent({ type: 'ORDER_UPDATED', orderId, updates: { items, ...computedPricing } });

    if (!isOnline || orderId.startsWith('offline_temp_')) {
      addRequestToQueue(`/api/orders/${orderId}/items`, 'PUT', { items, refundLogs }, description);
      return;
    }

    removeOrderRequestsFromQueue(orderId);
    recentStatusTransitionsRef.current.set(orderId, {
      ...recentStatusTransitionsRef.current.get(orderId),
      items,
      timestamp: Date.now(),
    });

    try {
      const res = await apiFetch(`/api/orders/${orderId}/items`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, refundLogs }),
      });
      if (!res.ok) {
        addRequestToQueue(`/api/orders/${orderId}/items`, 'PUT', { items, refundLogs }, description);
      }
    } catch (_err) {
      addRequestToQueue(`/api/orders/${orderId}/items`, 'PUT', { items, refundLogs }, description);
    }
  }, []);

  const handlePayOrder = useCallback(async (
    orderId: string,
    checkoutData?: {
      paymentMethod?: string;
      subtotal?: number;
      serviceCharge?: number;
      total?: number;
      discount?: number;
      cashTendered?: number;
      changeAmount?: number;
      checkoutRecord?: any;
      isPaid?: boolean;
    },
  ) => {
    const isOnline = getIsOnline();
    const description = `結帳 離線 訂單 #${orderId.replace('offline_temp_', '臨時')}`;
    const nowIso = new Date().toISOString();
    const targetOrder = ordersRef.current.find(o => o.id === orderId);
    const { updates: computedPayUpdates } = computeOrderCheckoutUpdates(
      targetOrder,
      {
        paymentMethod: checkoutData?.paymentMethod,
        cashTendered: checkoutData?.cashTendered,
        changeAmount: checkoutData?.changeAmount,
        isPaid: checkoutData?.isPaid ?? true,
      },
      nowIso
    );
    const payUpdates: Partial<Order> = computedPayUpdates;

    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, ...payUpdates } : o));
    broadcastOrderEvent({ type: 'ORDER_UPDATED', orderId, updates: { ...payUpdates, ...(checkoutData || {}) } });

    if (targetOrder?.tableNumber && !isTakeoutTable(targetOrder.tableNumber)) {
      const remainingUnpaid = ordersRef.current.filter(o => o.tableNumber === targetOrder.tableNumber && o.id !== orderId && !o.isPaid && o.status !== 'cancelled');
      if (remainingUnpaid.length === 0) {
        runtimeCtxRef.current.handleUpdateTableStatus(targetOrder.tableNumber, {
          status: 'cleaning',
          cleaningStartedAt: new Date().toISOString(),
        });
      }
    }

    if (!isOnline || orderId.startsWith('offline_temp_')) {
      addRequestToQueue(`/api/orders/${orderId}/checkout`, 'PUT', checkoutData || { isPaid: true }, description);
      return;
    }

    removeOrderRequestsFromQueue(orderId);
    recentStatusTransitionsRef.current.set(orderId, {
      ...recentStatusTransitionsRef.current.get(orderId),
      ...payUpdates,
      timestamp: Date.now(),
    });

    try {
      const res = await apiFetch(`/api/orders/${orderId}/checkout`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(checkoutData || { isPaid: true }),
      });
      if (!res.ok) {
        addRequestToQueue(`/api/orders/${orderId}/checkout`, 'PUT', checkoutData || { isPaid: true }, description);
      }
    } catch (_err) {
      addRequestToQueue(`/api/orders/${orderId}/checkout`, 'PUT', checkoutData || { isPaid: true }, description);
    }
  }, []);

  const handleBulkPayOrders = useCallback(async (
    orderIds: string[],
    checkoutData: {
      paymentMethod?: string;
      subtotal?: number;
      serviceCharge?: number;
      total?: number;
      discount?: number;
      cashTendered?: number;
      changeAmount?: number;
      tableNumbers?: string[];
      checkoutRecord?: any;
    }
  ): Promise<{ success: boolean }> => {
    if (!orderIds || orderIds.length === 0) return { success: false };
    const isOnline = getIsOnline();
    const description = `批次結帳 共 ${orderIds.length} 筆訂單`;
    const bulkNowIso = new Date().toISOString();

    const resolveOrderPayUpdates = (o: Order): Partial<Order> =>
      computeOrderCheckoutUpdates(
        o,
        {
          paymentMethod: checkoutData.paymentMethod,
          cashTendered: checkoutData.cashTendered,
          changeAmount: checkoutData.changeAmount,
          isPaid: true,
        },
        bulkNowIso
      ).updates;

    setOrders(prev => prev.map(o => (orderIds.includes(o.id) ? { ...o, ...resolveOrderPayUpdates(o) } : o)));

    orderIds.forEach(orderId => {
      const targetOrder = ordersRef.current.find(o => o.id === orderId);
      const updates = targetOrder
        ? resolveOrderPayUpdates(targetOrder)
        : { isPaid: true, paymentStatus: 'paid' as const, paidAt: bulkNowIso, status: 'paid' as OrderStatus };

      broadcastOrderEvent({ type: 'ORDER_UPDATED', orderId, updates });
      recentStatusTransitionsRef.current.set(orderId, {
        ...recentStatusTransitionsRef.current.get(orderId),
        ...updates,
        timestamp: Date.now(),
      });
      removeOrderRequestsFromQueue(orderId);
    });

    const candidateTableNumbers = new Set<string>();
    if (checkoutData.tableNumbers) checkoutData.tableNumbers.forEach(t => candidateTableNumbers.add(t));
    orderIds.forEach(id => {
      const ord = ordersRef.current.find(o => o.id === id);
      if (ord?.tableNumber) candidateTableNumbers.add(ord.tableNumber);
    });

    candidateTableNumbers.forEach(tblId => {
      if (tblId && !isTakeoutTable(tblId)) {
        const remainingUnpaid = ordersRef.current.filter(
          o => o.tableNumber === tblId && !orderIds.includes(o.id) && !o.isPaid && o.status !== 'cancelled'
        );
        if (remainingUnpaid.length === 0) {
          runtimeCtxRef.current.handleUpdateTableStatus(tblId, {
            status: 'cleaning',
            preservedFor: '',
            mergedWith: '',
            cleaningStartedAt: new Date().toISOString(),
          });
        }
      }
    });

    const payload = {
      orderIds,
      tableNumbers: Array.from(candidateTableNumbers),
      paymentMethod: checkoutData.paymentMethod || 'cash',
      cashTendered: checkoutData.cashTendered || 0,
      changeAmount: checkoutData.changeAmount || 0,
      checkoutRecord: checkoutData.checkoutRecord,
    };

    if (!isOnline) {
      addRequestToQueue('/api/orders/bulk-checkout', 'POST', payload, description);
      return { success: true };
    }

    try {
      const res = await apiFetch('/api/orders/bulk-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) return { success: true };
      addRequestToQueue('/api/orders/bulk-checkout', 'POST', payload, description);
      return { success: false };
    } catch (_err) {
      addRequestToQueue('/api/orders/bulk-checkout', 'POST', payload, description);
      return { success: false };
    }
  }, []);

  const handleDeleteOrder = useCallback(async (orderId: string) => {
    const description = `刪除 離線 訂單 #${orderId.replace('offline_temp_', '臨時')}`;
    const isOnline = getIsOnline();

    deletedOrderIdsRef.current.add(orderId);
    removeOrderRequestsFromQueue(orderId);
    recentStatusTransitionsRef.current.delete(orderId);

    const targetOrder = ordersRef.current.find(o => o.id === orderId);
    if (targetOrder?.tableNumber && !isTakeoutTable(targetOrder.tableNumber)) {
      const remainingUnpaid = ordersRef.current.filter(
        o => o.id !== orderId && o.tableNumber === targetOrder.tableNumber && !o.isPaid && o.status !== 'cancelled' && !o.isDeleted
      );
      if (remainingUnpaid.length === 0) {
        runtimeCtxRef.current.handleUpdateTableStatus(targetOrder.tableNumber, {
          status: 'available',
          preservedFor: '',
          mergedWith: '',
        }).catch(() => {});
      }
    }

    setOrders(prev => prev.filter(o => o.id !== orderId));
    broadcastOrderEvent({ type: 'ORDER_DELETED', orderId });

    if (!isOnline || orderId.startsWith('offline_temp_')) {
      const offlineDesc = `Delete offline order #${orderId.replace('offline_temp_', '')}`;
      addRequestToQueue(`/api/orders/${orderId}`, 'DELETE', {}, offlineDesc);
      return { success: true };
    }

    try {
      const res = await removeOrCancelOrder(orderId, { hardDelete: false });
      if (res && res.success === false) {
        return { success: false, error: res.error || '伺服器拒絕刪除 (Server rejected deletion)' };
      }
      return { success: true };
    } catch (err: any) {
      console.error('[handleDeleteOrder] Failed to remove/cancel order:', err);
      addRequestToQueue(`/api/orders/${orderId}`, 'DELETE', {}, description);
      return { success: false, error: err?.message || '刪除訂單失敗 (Failed to delete order)' };
    }
  }, []);

  return {
    handleUpdateOrderStatus,
    handleToggleOrderItemComplete,
    handleUpdateTableNumber,
    handleUpdateQuickNotes,
    handleToggleOrderFlag,
    handleUpdateOrderItems,
    handlePayOrder,
    handleBulkPayOrders,
    handleDeleteOrder,
  };
}
