import { Order } from '../../types';
import { safeStorage } from '../../lib/safeStorage';

let ordersBroadcastChannel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  try {
    ordersBroadcastChannel = new BroadcastChannel('sabay_orders_sync');
  } catch (e) {
    console.warn('[BroadcastChannel] Initialization failed, using storage fallback:', e);
  }
}

export interface OrderBroadcastPayload {
  type: 'ORDER_CREATED' | 'ORDER_UPDATED' | 'ORDER_DELETED';
  order?: Order;
  orderId?: string;
  updates?: Partial<Order>;
  timestamp: number;
}

export const broadcastOrderEvent = (payload: Omit<OrderBroadcastPayload, 'timestamp'>) => {
  const fullPayload: OrderBroadcastPayload = { ...payload, timestamp: Date.now() };
  if (ordersBroadcastChannel) {
    try {
      ordersBroadcastChannel.postMessage(fullPayload);
    } catch (_) {}
  }
  try {
    safeStorage.setItem('sabay_orders_sync_event', JSON.stringify(fullPayload));
  } catch (_) {}
};

export const subscribeToOrderBroadcasts = (
  onEvent: (data: OrderBroadcastPayload) => void
): (() => void) => {
  if (typeof window === 'undefined') return () => {};

  try {
    safeStorage.removeItem('sabay_orders_sync_event');
  } catch (_) {}

  const handleBroadcastMessage = (event: MessageEvent<OrderBroadcastPayload>) => {
    const data = event.data;
    if (!data || !data.type) return;
    onEvent(data);
  };

  const handleStorageEvent = (e: StorageEvent) => {
    if (e.key === 'sabay_orders_sync_event' && e.newValue) {
      try {
        const data: OrderBroadcastPayload = JSON.parse(e.newValue);
        onEvent(data);
      } catch (_) {}
    }
  };

  if (ordersBroadcastChannel) {
    ordersBroadcastChannel.addEventListener('message', handleBroadcastMessage);
  }
  window.addEventListener('storage', handleStorageEvent);

  return () => {
    if (ordersBroadcastChannel) {
      ordersBroadcastChannel.removeEventListener('message', handleBroadcastMessage);
    }
    window.removeEventListener('storage', handleStorageEvent);
  };
};
