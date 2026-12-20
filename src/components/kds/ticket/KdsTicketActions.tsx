import React from 'react';
import { Check, X, RefreshCw, Ban } from 'lucide-react';
import { Order } from '../../../types';

export interface KdsTicketActionsProps {
  order: Order;
  t: (key: string) => string;
  handleStatusChange: (orderId: string, newStatus: Order['status']) => void;
  processingOrderIds: Set<string>;
}

export const KdsTicketActions: React.FC<KdsTicketActionsProps> = ({
  order,
  t,
  handleStatusChange,
  processingOrderIds,
}) => {
  return (
    <div className="p-4 bg-black/20 border-t border-white/5 flex items-center justify-between shrink-0">
      <div className="flex flex-col gap-0.5 text-left">
        <span className="text-white/40 text-[10px] font-bold uppercase font-mono flex items-center gap-1">
          <span>付費: {order.paymentMethod.toUpperCase()}</span>
          {order.isPaid && (
            <span className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[9px] font-black px-1.5 py-0.2 rounded">
              💳 已結帳
            </span>
          )}
        </span>
        <span className="text-[9px] text-[#00C300]/75 font-black tracking-wide animate-pulse select-none hidden sm:inline-block">
          🤝 支援右滑直接出餐 Complete
        </span>
      </div>

      <div className="flex space-x-1.5">
        {['pending', 'pending_kitchen_verification'].includes(order.status) && (
          <>
            <button
              id={`kds-accept-btn-${order.id}`}
              onClick={() => handleStatusChange(order.id, 'preparing')}
              disabled={processingOrderIds.has(order.id)}
              className={`bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3.5 py-1.5 rounded-lg font-black text-xs flex items-center space-x-1 transition cursor-pointer ring-2 ring-emerald-400/60 shadow-lg shadow-emerald-500/20 ${
                processingOrderIds.has(order.id)
                  ? 'opacity-60 cursor-not-allowed'
                  : 'animate-pulse'
              }`}
            >
              {processingOrderIds.has(order.id) ? (
                <>
                  <RefreshCw size={13} className="animate-spin stroke-[3]" />
                  <span>同步中...</span>
                </>
              ) : (
                <>
                  <Check size={13} className="stroke-[3]" />
                  <span>{t('acceptOrderBtn')}</span>
                </>
              )}
            </button>

            <button
              id={`kds-decline-btn-${order.id}`}
              onClick={() => handleStatusChange(order.id, 'cancelled')}
              disabled={processingOrderIds.has(order.id)}
              className={`bg-rose-500/10 hover:bg-rose-500/25 text-rose-500 border border-rose-500/20 px-3.5 py-1.5 rounded-lg font-black text-xs flex items-center space-x-1 transition cursor-pointer ${
                processingOrderIds.has(order.id) ? 'opacity-50 cursor-not-allowed' : ''
              }`}
            >
              <X size={13} className="stroke-[3]" />
              <span>{t('declineOrderBtn')}</span>
            </button>
          </>
        )}

        {order.status === 'preparing' && (
          <>
            <button
              id={`kds-complete-btn-${order.id}`}
              onClick={() => handleStatusChange(order.id, 'completed')}
              className="bg-[#00C300] hover:bg-emerald-500 text-[#0F0F0F] px-4 py-1.5 rounded-lg font-black text-xs flex items-center space-x-1 transition cursor-pointer animate-pulse"
            >
              <Check size={13} />
              <span>出餐完成</span>
            </button>

            <button
              id={`kds-cancel-btn-${order.id}`}
              onClick={() => handleStatusChange(order.id, 'cancelled')}
              className="bg-[#FF4D4D]/10 hover:bg-[#FF4D4D]/25 text-[#FF4D4D] border border-rose-500/20 px-2.5 py-1.5 rounded-lg font-bold text-xs flex items-center space-x-1 transition cursor-pointer"
              title="取消此單"
            >
              <Ban size={12} />
              <span>刪除</span>
            </button>
          </>
        )}

        {order.status === 'paid' && (
          <button
            id={`kds-paid-complete-btn-${order.id}`}
            onClick={() => handleStatusChange(order.id, 'completed')}
            className="bg-[#00C300] hover:bg-emerald-500 text-[#0F0F0F] px-4 py-1.5 rounded-lg font-black text-xs flex items-center space-x-1.5 transition cursor-pointer animate-pulse ring-2 ring-emerald-400/60 shadow-lg shadow-emerald-500/20"
          >
            <Check size={13} className="stroke-[3]" />
            <span>出餐完成</span>
          </button>
        )}

        {order.status === 'completed' && (
          <span className="text-[#00C300] text-xs font-bold flex items-center space-x-0.5">
            <Check size={14} />
            <span>已順利出餐 Done</span>
          </span>
        )}

        {order.status === 'cancelled' && (
          <span className="text-white/30 text-xs font-bold line-through">已廢棄 Cancel</span>
        )}
      </div>
    </div>
  );
};
