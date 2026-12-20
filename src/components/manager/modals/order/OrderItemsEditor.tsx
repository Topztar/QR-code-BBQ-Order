import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { Order, PaidModDetails } from '../../../../types';
import { getLocalizedText } from '../../../../utils/i18n';
import { formatItemCustomizationSummary } from '../../../../utils/orderFormatting';
import { orderCalculationService } from '@sabay/shared';
import { OrderRefundAuditRail } from './OrderRefundAuditRail';

export interface OrderItemsEditorProps {
  order: Order;
  menuItems: any[];
  isPaid: boolean;
  handleLocalQtyChange: (itemId: string, delta: number) => Promise<void> | void;
  handleAddLocalItem: (menuItemId: string) => Promise<void> | void;
  setPaidModDetails: (details: PaidModDetails | null) => void;
}

export const OrderItemsEditor: React.FC<OrderItemsEditorProps> = ({
  order,
  menuItems,
  isPaid,
  handleLocalQtyChange,
  handleAddLocalItem,
  setPaidModDetails,
}) => {
  const selectId = isPaid ? 'paid-modal-append-item-select' : 'modal-append-item-select';

  return (
    <div className="bg-black/30 border border-white/5 rounded-xl p-5 space-y-4">
      <div className="border-b border-white/5 pb-2">
        <span className="text-[10px] font-black tracking-widest text-[#E5B453] uppercase block">
          {isPaid ? '餐點規格與特配耗用 (已結帳)' : '餐點規格與特配耗用'}
        </span>
        <h4 className="text-white text-xs mt-0.5">
          {isPaid
            ? '本單餐點品項與客製需求（變更項目需配合退貨稽核簽核）：'
            : '本單餐點品項與客製需求：'}
        </h4>
      </div>

      <div className="divide-y divide-white/5 space-y-3">
        {order.items.map((it: any) => {
          const spec = formatItemCustomizationSummary(it, { style: 'inline', lang: 'zh' });
          const effectiveUnitPrice = orderCalculationService.computeOrderItemUnitPrice(it, menuItems);
          const itemRowTotal = effectiveUnitPrice * (it.qty || 0);

          return (
            <div key={it.id} className="pt-3 first:pt-0 flex justify-between items-center text-xs font-sans">
              <div className="space-y-1 pr-4">
                <p className="font-bold text-white text-[13px]">{it.name?.zh || it.name}</p>
                {spec && <p className="text-[10px] text-amber-400 font-sans">{spec}</p>}
                <p className="text-[10px] text-zinc-500 font-mono">計費單價: NT$ {effectiveUnitPrice}</p>
              </div>

              <div className="flex items-center space-x-3">
                <div className="flex items-center border border-white/10 rounded-lg bg-black/40 overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      isPaid
                        ? setPaidModDetails({ item: it, delta: -1, isAddingNew: false })
                        : handleLocalQtyChange(it.id, -1)
                    }
                    className={`p-1 px-2 hover:bg-white/5 transition cursor-pointer ${
                      isPaid ? 'text-rose-400' : 'text-zinc-400 hover:text-white'
                    }`}
                    title={isPaid ? '欲進行已結帳退貨，請點擊以發起核銷簽核' : '減少數量'}
                  >
                    <Minus size={10} />
                  </button>
                  <span className="px-2 font-mono text-xs font-bold text-white select-none">{it.qty}</span>
                  <button
                    type="button"
                    onClick={() =>
                      isPaid
                        ? setPaidModDetails({ item: it, delta: 1, isAddingNew: false })
                        : handleLocalQtyChange(it.id, 1)
                    }
                    className={`p-1 px-2 hover:bg-white/5 transition cursor-pointer ${
                      isPaid ? 'text-emerald-400' : 'text-zinc-400 hover:text-white'
                    }`}
                    title={isPaid ? '欲進行已結帳加點，請點擊以發起補收簽核' : '增加數量'}
                  >
                    <Plus size={10} />
                  </button>
                </div>

                <div className="text-right whitespace-nowrap min-w-[70px]">
                  <p className="font-mono text-white font-bold text-[13px]">
                    NT$ {itemRowTotal.toLocaleString()}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-3 border-t border-white/5 space-y-2">
        <span
          className={`text-[10px] block mb-1 ${
            isPaid ? 'text-amber-500 font-extrabold' : 'text-white/40 font-bold'
          }`}
        >
          {isPaid
            ? '➕ 連動退貨或追加異動（點擊下方以追加商品）：'
            : '➕ 後台手動新增餐點到此單：'}
        </span>
        <div className="flex gap-2">
          <select
            id={selectId}
            className="bg-[#1e1e1e] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white flex-1 cursor-pointer outline-none"
          >
            {menuItems.map((item: any) => (
              <option key={item.id} value={item.id}>
                {getLocalizedText(item.name, 'zh') || item.name} (NT$ {item.price})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              const selectEl = document.getElementById(selectId) as HTMLSelectElement;
              if (!selectEl || !selectEl.value) return;
              if (isPaid) {
                const dish = menuItems.find((m: any) => m.id === selectEl.value);
                if (dish) {
                  setPaidModDetails({
                    menuItemId: dish.id,
                    item: { name: dish.name, price: dish.price },
                    delta: 1,
                    isAddingNew: true,
                  });
                }
              } else {
                handleAddLocalItem(selectEl.value);
              }
            }}
            className={
              isPaid
                ? 'bg-amber-600 hover:bg-amber-500 text-white px-4 py-1.5 font-bold rounded-lg text-xs transition cursor-pointer active:scale-95 shadow-sm shadow-amber-500/10 whitespace-nowrap'
                : 'bg-[#E5B453] hover:bg-[#ebd594] text-black px-4 py-1.5 font-bold rounded-lg text-xs transition cursor-pointer active:scale-95'
            }
          >
            {isPaid ? '確認追加餐點' : '確認加點'}
          </button>
        </div>
      </div>

      <div className="border-t border-white/10 pt-4 space-y-2.5 text-xs font-sans">
        <div className="flex justify-between text-zinc-400">
          <span>{isPaid ? '餐點實收金額小計 Subtotal' : '餐點客用金額小計 Subtotal'}</span>
          <span className="font-mono text-white">
            NT${' '}
            {(isPaid
              ? order.subtotal || 0
              : orderCalculationService.computeOrderItemsSubtotal(order.items || [], menuItems)
            ).toLocaleString()}
          </span>
        </div>
        <div className="flex justify-between text-zinc-400">
          <span>刷卡等計10%客用服務費 Charge</span>
          <span className="font-mono text-white">NT$ {(order.serviceCharge || 0).toLocaleString()}</span>
        </div>
        {order.isMember && (
          <div className="flex justify-between text-emerald-400">
            <span>⭐ 貴賓會員尊享</span>
            <span>已認證會員</span>
          </div>
        )}
        <div className="flex justify-between border-t border-white/5 pt-3.5 text-sm font-extrabold text-white">
          <span className="text-[#E5B453]">
            {isPaid ? '已結帳核實總金額 Total' : '親享解算總金額 Total'}
          </span>
          <span className="font-mono text-xl text-[#E5B453]">
            NT$ {(order.total || 0).toLocaleString()}
          </span>
        </div>
      </div>

      {isPaid && <OrderRefundAuditRail refundLogs={order.refundLogs} />}
    </div>
  );
};
