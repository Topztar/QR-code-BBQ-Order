import React from 'react';
import { Order } from '../../../types';
import { orderCalculationService } from '@sabay/shared';

export interface EodUnpaidOrdersColumnProps {
  unpaidOrders: Order[];
  menuItems: any[];
  dateLabel: string;
  onPayOrder?: (
    orderId: string,
    checkoutData?: { paymentMethod?: string; isPaid?: boolean }
  ) => Promise<void>;
}

const PAYMENT_LABELS = { cash: '現結', credit: '刷卡', twqr: 'TWQR' } as const;
const PAYMENT_FULL_LABELS = { cash: '現金', credit: '信用卡', twqr: 'TWQR' } as const;

export const EodUnpaidOrdersColumn: React.FC<EodUnpaidOrdersColumnProps> = ({
  unpaidOrders,
  menuItems,
  dateLabel,
  onPayOrder,
}) => {
  return (
    <div className="bg-black/20 border border-white/5 rounded-xl p-4 space-y-4">
      <div className="space-y-0.5 border-b border-white/5 pb-2">
        <h5 className="font-bold text-xs text-white uppercase tracking-wider flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping"></span>
          ⏱️ 待核銷未收細單明細 ({unpaidOrders.length})
        </h5>
        <p className="text-[10px] text-zinc-500">
          此為 {dateLabel} 仍維持未結帳狀態之點單，關帳前可一鍵變更支付方式或進行收銀狀態流轉。
        </p>
      </div>

      <div className="space-y-2 max-h-96 overflow-y-auto">
        {unpaidOrders.length === 0 ? (
          <div className="text-center py-8 text-xs text-zinc-500 italic">
            🎉 太棒了！{dateLabel} 已無任何未結帳點單。
          </div>
        ) : (
          unpaidOrders.map((ord) => {
            const ordTot = orderCalculationService.calculateOrderPricing(ord, menuItems).total;
            return (
              <div
                key={ord.id}
                className="p-3 bg-zinc-900/80 rounded-lg border border-white/5 text-xs text-zinc-300 space-y-2"
              >
                <div className="flex justify-between items-center">
                  <span className="font-mono font-bold text-white">
                    {ord.id.slice(-6).toUpperCase()} ({ord.tableNumber} 桌)
                  </span>
                  <span className="font-mono text-[#E5B453] font-black">NT$ {ordTot}</span>
                </div>

                <div className="flex gap-1.5 pt-1 border-t border-white/5">
                  {(['cash', 'credit', 'twqr'] as const).map((pm) => (
                    <button
                      key={pm}
                      type="button"
                      onClick={async () => {
                        if (onPayOrder) {
                          await onPayOrder(ord.id, { paymentMethod: pm, isPaid: true });
                          alert(
                            `💸 已將點單 ${ord.id.slice(-6).toUpperCase()} 修改為【已結款 (${PAYMENT_FULL_LABELS[pm]})】`
                          );
                        }
                      }}
                      className="flex-1 py-1 rounded bg-zinc-800 hover:bg-[#E5B453] hover:text-black transition-colors text-[9px] font-black cursor-pointer"
                    >
                      {PAYMENT_LABELS[pm]}
                    </button>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
