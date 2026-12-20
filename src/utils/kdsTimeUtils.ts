import { Order } from '../types';

export interface KdsUrgencyInfo {
  text: string;
  style: string;
}

export interface KdsElapsedTimeInfo {
  mins: number;
  text: string;
  style: string;
}

export interface KdsTableOccupancyInfo {
  minutes: number;
  text: string;
  style: string;
  oldestOrderId: string;
  orderCount: number;
}

export interface KdsPrepLateInfo {
  isLate: boolean;
  currentWaitMins: number;
  limitMins: number;
}

export function getKdsUrgencyText(dateStr: string): KdsUrgencyInfo {
  const orderTime = new Date(dateStr).getTime();
  const diffMins = Math.floor((Date.now() - orderTime) / 60000);

  if (diffMins < 20) {
    return { text: '剛下單 (New)', style: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' };
  } else if (diffMins < 30) {
    return { text: '備餐中 (Cooking)', style: 'bg-amber-500/10 text-[#E5B453] border-amber-500/20' };
  } else {
    return { text: '嚴重超時！(Overtime)', style: 'bg-red-500/15 text-red-400 border-red-500/30 animate-pulse' };
  }
}

export function getKdsElapsedTime(dateStr: string): KdsElapsedTimeInfo {
  const orderTime = new Date(dateStr).getTime();
  const diffSecs = Math.max(0, Math.floor((Date.now() - orderTime) / 1000));
  const mins = Math.floor(diffSecs / 60);
  const secs = diffSecs % 60;

  let style = 'bg-white/5 text-zinc-300 border-white/10';
  if (mins >= 30) {
    style = 'bg-red-500/20 text-red-400 border-red-500/40 animate-pulse font-extrabold';
  } else if (mins >= 20) {
    style = 'bg-amber-500/15 text-amber-300 border-amber-500/30 font-bold';
  }

  return {
    mins,
    text: `${mins}分 ${secs.toString().padStart(2, '0')}秒`,
    style,
  };
}

export function getKdsTableOccupancyElapsedTime(
  tableNumber: string,
  orders: Order[]
): KdsTableOccupancyInfo | null {
  const tableOrders = orders.filter(
    (o) =>
      o.tableNumber === tableNumber &&
      (o.status === 'pending' || o.status === 'pending_kitchen_verification' || o.status === 'preparing')
  );
  if (tableOrders.length === 0) return null;

  const sorted = [...tableOrders].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  const oldest = sorted[0];
  const diffMins = Math.floor((Date.now() - new Date(oldest.createdAt).getTime()) / 60000);

  let style = 'text-zinc-300 border-white/10 bg-white/5';
  if (diffMins >= 45) {
    style = 'text-red-400 border-red-500/40 bg-red-500/15 animate-pulse font-extrabold';
  } else if (diffMins >= 25) {
    style = 'text-amber-300 border-amber-500/30 bg-amber-500/10 font-bold';
  }

  return {
    minutes: diffMins,
    text: `${diffMins} 分鐘`,
    style,
    oldestOrderId: oldest.id,
    orderCount: tableOrders.length,
  };
}

export function isKdsOrderLateForPrepTime(order: Order): KdsPrepLateInfo {
  const currentWaitMins = (Date.now() - new Date(order.createdAt).getTime()) / 60000;
  const limitMins = 30;
  return {
    isLate: currentWaitMins > limitMins && order.status !== 'completed' && order.status !== 'cancelled',
    currentWaitMins,
    limitMins,
  };
}
