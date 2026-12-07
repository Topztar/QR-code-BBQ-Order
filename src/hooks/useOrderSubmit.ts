import { useRef, useEffect, useCallback } from 'react';
import { Order, OrderItem, MenuItem } from '../types';
import { apiFetch } from '../lib/api';
import { addRequestToQueue } from '../lib/offlineQueue';
import { safeStorage } from '../lib/safeStorage';
import { broadcastOrderEvent } from './useLiveOrders';
import { orderCalculationService } from '@sabay/shared';

export interface OrderDataPayload {
  tableNumber: string;
  items: OrderItem[];
  paymentMethod: 'cash' | 'credit' | 'member' | 'twqr';
  guestCount?: number;
  clientOrderId?: string;
  reservationNo?: string;
  reservationDate?: string;
  reservationTime?: string;
  customerName?: string;
  customerAvatar?: string;
  isMember?: boolean;
  customerPhone?: string;
  pickupTime?: string;
  pickupDate?: string;
  takeoutInfo?: {
    customerName?: string;
    phone?: string;
    pickupTime?: string;
    pickupDate?: string;
  };
  source?: string;
  utm_medium?: string;
  notificationSent?: boolean;
}

export function useOrderSubmit(
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>,
  menuItems: MenuItem[] = []
) {
  const addLocalOrderId = (id: string) => {
    try {
      const stored = safeStorage.getItem('sabay-my-submitted-order-ids');
      const list = stored ? JSON.parse(stored) : [];
      list.push(id);
      safeStorage.setItem('sabay-my-submitted-order-ids', JSON.stringify(list));
    } catch (e) {
      console.error('Failed to save local order id', e);
    }
  };
  const activeOrderSubmissionsRef = useRef<Set<string>>(new Set());
  const menuItemsRef = useRef<MenuItem[]>(menuItems);
  useEffect(() => {
    menuItemsRef.current = menuItems;
  }, [menuItems]);

  const handlePlaceOrder = useCallback(async (orderData: OrderDataPayload) => {
    const clientOrderId = orderData.clientOrderId || `client_ord_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    
    if (activeOrderSubmissionsRef.current.has(clientOrderId)) {
      console.log(`[Sabay App] Already submitting order with clientOrderId: ${clientOrderId}. Blocking duplicate call.`);
      return null;
    }
    activeOrderSubmissionsRef.current.add(clientOrderId);

    const resolvedPickupTime = orderData.pickupTime || orderData.takeoutInfo?.pickupTime || undefined;
    const resolvedPickupDate = orderData.pickupDate || orderData.takeoutInfo?.pickupDate || undefined;
    const normalizedTakeoutInfo = orderData.takeoutInfo
      ? {
          ...orderData.takeoutInfo,
          ...(resolvedPickupTime ? { pickupTime: resolvedPickupTime } : {}),
          ...(resolvedPickupDate ? { pickupDate: resolvedPickupDate } : {}),
        }
      : undefined;

    const orderPayload = {
      ...orderData,
      clientOrderId,
      pickupTime: resolvedPickupTime,
      pickupDate: resolvedPickupDate,
      takeoutInfo: normalizedTakeoutInfo,
      isDeleted: false,
      source: orderData.source || 'direct',
      utm_medium: orderData.utm_medium,
      notificationSent: false,
    };
    const pricing = orderCalculationService.calculateOrderPricing({
      items: orderData.items,
      paymentMethod: orderData.paymentMethod,
      isPaid: false
    }, menuItemsRef.current);
    const tempId = `ord_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const description = `桌號 🥢 ${orderData.tableNumber || '外帶'} • 點購 ${orderData.items.length} 份餐點 (金額: $${pricing.total})`;

    const baseOrder: Order = {
      id: tempId,
      tableNumber: orderData.tableNumber,
      items: orderData.items,
      paymentMethod: orderData.paymentMethod,
      status: orderPayload.source === 'pos' ? 'pending_kitchen_verification' : 'pending',
      createdAt: new Date().toISOString(),
      subtotal: pricing.subtotal,
      serviceCharge: pricing.serviceCharge,
      discount: pricing.discount,
      total: pricing.total,
      customerName: orderPayload.customerName || '',
      customerAvatar: orderPayload.customerAvatar || '',
      isMember: orderPayload.isMember || false,
      guestCount: orderPayload.guestCount,
      clientOrderId: clientOrderId,
      reservationNo: orderPayload.reservationNo,
      reservationDate: orderPayload.reservationDate,
      reservationTime: orderPayload.reservationTime,
      customerPhone: orderPayload.customerPhone,
      pickupTime: resolvedPickupTime,
      pickupDate: resolvedPickupDate,
      takeoutInfo: normalizedTakeoutInfo,
      isDeleted: false,
      source: orderPayload.source || 'direct',
      utm_medium: orderPayload.utm_medium,
      notificationSent: false,
    };

    // 🚀 本地跨分頁 0 成本廣播 (同設備 KDS / 收銀立即 0ms 更新)
    broadcastOrderEvent({ type: 'ORDER_CREATED', order: baseOrder });

    if (!navigator.onLine) {
      console.log('[Sabay Offline] Intercepting order submission offline...');
      addRequestToQueue('/api/orders', 'POST', orderPayload, description);
      
      const offlineOrder = { ...baseOrder };
      setOrders((prev) => [offlineOrder, ...prev]);
      addLocalOrderId(tempId);
      activeOrderSubmissionsRef.current.delete(clientOrderId);
      return offlineOrder;
    }

    try {
      const res = await apiFetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.error || `點餐提交失敗 (HTTP ${res.status})`);
      }

      let completedOrder = baseOrder;
      const serverData = await res.json();
      if (serverData && serverData.id) {
        if (serverData.total !== undefined && typeof baseOrder.total === 'number') {
          const delta = Math.abs(serverData.total - baseOrder.total);
          if (delta > 0.01) {
            console.warn(`[OrderSubmit Price Discrepancy] Client calculated total ($${baseOrder.total}) differs from server authoritative total ($${serverData.total}). Difference: $${delta}`);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('order_price_reconciliation_warning', {
                detail: {
                  clientOrderId,
                  clientTotal: baseOrder.total,
                  serverTotal: serverData.total,
                  delta
                }
              }));
            }
          }
        }
        completedOrder = { ...baseOrder, ...serverData };
      }

      setOrders((prev) => [completedOrder, ...prev.filter(o => o.id !== completedOrder.id && o.id !== baseOrder.id)]);
      addLocalOrderId(completedOrder.id);

      // 🧹 若伺服器指派了新的正式單號 (例如 LM-1001)，先廣播刪除臨時單以防止其他分頁 (KDS / 收銀) 重複顯示
      if (completedOrder.id !== baseOrder.id) {
        broadcastOrderEvent({ type: 'ORDER_DELETED', orderId: baseOrder.id });
      }

      // 再次廣播確認後的訂單物件
      broadcastOrderEvent({ type: 'ORDER_CREATED', order: completedOrder });

      // 🛡️ 顧客下單後無需重新下載完整 bootstrap (菜單/分類未改變，桌位狀態已樂觀更新)，
      // 消除每次點餐產生 106 次 Firestore 讀取的嚴重浪費。
      activeOrderSubmissionsRef.current.delete(clientOrderId);
      return completedOrder;
    } catch (err: any) {
      console.error('[Sabay Ordering API Error]:', err);
      activeOrderSubmissionsRef.current.delete(clientOrderId);
      if (!navigator.onLine || err?.name === 'AbortError' || err?.message?.includes('Failed to fetch')) {
        addRequestToQueue('/api/orders', 'POST', orderPayload, description);
        setOrders((prev) => [baseOrder, ...prev.filter(o => o.id !== baseOrder.id)]);
        addLocalOrderId(tempId);
        return baseOrder;
      }
      throw err;
    }
  }, [setOrders]);

  return { handlePlaceOrder, activeOrderSubmissionsRef };
}
