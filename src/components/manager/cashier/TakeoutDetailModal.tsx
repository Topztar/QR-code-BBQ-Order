import React from 'react';
import { Check, Clock, Copy, Phone, User } from 'lucide-react';
import { orderCalculationService } from '@sabay/shared';
import { getLocalizedText } from '../../../utils/i18n';
import { useDashboardStore } from '../../../stores/dashboard/useDashboardStore';
import { useShallow } from 'zustand/react/shallow';
import { Language } from '../../../types';

export interface TakeoutDetailModalProps {
  menuItems: any[];
  currentLang: Language;
}

export const TakeoutDetailModal: React.FC<TakeoutDetailModalProps> = ({
  menuItems,
  currentLang,
}) => {
  const {
    takeoutDetailModalOrder,
    setTakeoutDetailModalOrder,
    copiedTakeoutPhone,
    setCopiedTakeoutPhone,
    setSelectedCashierOrderId,
  } = useDashboardStore(
    useShallow((s) => ({
      takeoutDetailModalOrder: s.takeoutDetailModalOrder,
      setTakeoutDetailModalOrder: s.setTakeoutDetailModalOrder,
      copiedTakeoutPhone: s.copiedTakeoutPhone,
      setCopiedTakeoutPhone: s.setCopiedTakeoutPhone,
      setSelectedCashierOrderId: s.setSelectedCashierOrderId,
    }))
  );

  if (!takeoutDetailModalOrder) return null;

  const calculated = orderCalculationService.calculateOrderPricing(
    takeoutDetailModalOrder,
    menuItems
  );
  const total = calculated.total;

  return (
    <div
      id="cashier-takeout-detail-modal"
      className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 overflow-y-auto animate-fadeIn"
      onClick={() => setTakeoutDetailModalOrder(null)}
    >
      <div
        className="bg-[#121212] border border-purple-500/40 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 text-left relative overflow-hidden font-sans my-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between border-b border-purple-500/20 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-2xl">🥡</span>
              <h3 className="text-lg font-black text-white flex items-center gap-2">
                <span>外帶顧客資料與餐點明細</span>
              </h3>
            </div>
            <div className="flex items-center gap-2 font-mono text-xs text-purple-300">
              <span className="bg-purple-500/20 border border-purple-500/40 px-2 py-0.5 rounded font-bold">
                🛍️ 單號: #{takeoutDetailModalOrder.id}
              </span>
              <span className="text-zinc-400">訂單編號: #{takeoutDetailModalOrder.id}</span>
            </div>
          </div>
          <button
            type="button"
            id="btn-close-takeout-modal"
            onClick={() => setTakeoutDetailModalOrder(null)}
            className="text-zinc-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-full p-2 transition cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Customer Contact & Pickup Info Card */}
        <div className="bg-gradient-to-br from-purple-950/40 to-zinc-900/60 border border-purple-500/30 rounded-xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-purple-500/20 border border-purple-500/30 flex items-center justify-center text-purple-300 shrink-0">
                <User size={16} />
              </div>
              <div>
                <div className="text-[11px] text-zinc-400 font-medium">顧客姓名 / 稱謂</div>
                <div className="font-extrabold text-white text-base">
                  {takeoutDetailModalOrder.takeoutInfo?.customerName ||
                    takeoutDetailModalOrder.customerName ||
                    '外帶顧客 (未填)'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-purple-500/20 border border-purple-500/30 flex items-center justify-center text-purple-300 shrink-0">
                <Clock size={16} />
              </div>
              <div>
                <div className="text-[11px] text-zinc-400 font-medium">
                  預約取餐時間 (Pickup Time)
                </div>
                <div className="font-black text-[#E5B453] font-mono text-base">
                  {(() => {
                    const pDate =
                      takeoutDetailModalOrder.takeoutInfo?.pickupDate ||
                      takeoutDetailModalOrder.pickupDate;
                    const pTime =
                      takeoutDetailModalOrder.takeoutInfo?.pickupTime ||
                      takeoutDetailModalOrder.pickupTime;
                    if (pDate && pTime) return `${pDate} ${pTime}`;
                    if (pTime) return pTime;
                    return '即刻取餐 (隨到隨取)';
                  })()}
                </div>
              </div>
            </div>
          </div>

          {/* Phone action bar */}
          <div className="pt-2.5 border-t border-purple-500/20 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Phone size={14} className="text-purple-400" />
              <span className="text-xs text-zinc-400 font-medium">聯絡電話:</span>
              <span className="font-mono text-sm font-black text-amber-300 tracking-wider">
                {takeoutDetailModalOrder.takeoutInfo?.phone || '未填寫電話'}
              </span>
            </div>

            {takeoutDetailModalOrder.takeoutInfo?.phone && (
              <div className="flex items-center gap-2">
                <a
                  href={`tel:${takeoutDetailModalOrder.takeoutInfo.phone}`}
                  className="px-2.5 py-1 bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <Phone size={12} />
                  <span>撥打電話</span>
                </a>
                <button
                  type="button"
                  id="btn-copy-takeout-phone"
                  onClick={() => {
                    if (takeoutDetailModalOrder.takeoutInfo?.phone) {
                      navigator.clipboard.writeText(takeoutDetailModalOrder.takeoutInfo.phone);
                      setCopiedTakeoutPhone(true);
                      setTimeout(() => setCopiedTakeoutPhone(false), 2000);
                    }
                  }}
                  className="px-2.5 py-1 bg-purple-600/20 hover:bg-purple-600/40 text-purple-200 border border-purple-500/30 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  {copiedTakeoutPhone ? (
                    <Check size={12} className="text-emerald-400" />
                  ) : (
                    <Copy size={12} />
                  )}
                  <span>{copiedTakeoutPhone ? '已複製電話！' : '一鍵複製'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Fulfillment Status Banner */}
          <div className="pt-2 border-t border-purple-500/20 flex items-center justify-between text-xs">
            <span className="text-zinc-400">目前廚房製作進度:</span>
            <span
              className={`px-2.5 py-0.5 rounded-full font-bold border font-mono ${
                takeoutDetailModalOrder.status === 'completed'
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                  : takeoutDetailModalOrder.status === 'preparing'
                    ? 'bg-blue-500/20 text-blue-400 border-blue-500/40'
                    : 'bg-amber-500/20 text-amber-400 border-amber-500/40'
              }`}
            >
              {takeoutDetailModalOrder.status === 'completed'
                ? '✨ 廚房已備妥 (可通知顧客取餐)'
                : takeoutDetailModalOrder.status === 'preparing'
                  ? '👨‍🍳 備餐製作中'
                  : '⏳ 待廚房接單製作'}
            </span>
          </div>
          {(takeoutDetailModalOrder.quickNotes || (takeoutDetailModalOrder as any).feedback) && (
            <div className="p-2.5 bg-black/40 rounded-lg border border-white/5 text-xs text-zinc-300">
              <span className="text-amber-400 font-bold">📝 備註事項: </span>
              <span>
                {takeoutDetailModalOrder.quickNotes || (takeoutDetailModalOrder as any).feedback}
              </span>
            </div>
          )}
        </div>

        {/* Itemized Order List */}
        <div className="space-y-2">
          <h4 className="text-xs font-black text-zinc-300 uppercase tracking-wider flex items-center justify-between">
            <span>餐點商品清單 ({takeoutDetailModalOrder.items?.length || 0} 品項)</span>
            <span className="font-mono text-zinc-400">
              共 {(takeoutDetailModalOrder.items || []).reduce((acc, it) => acc + (it.qty || 1), 0)} 份
            </span>
          </h4>

          <div className="bg-zinc-950 rounded-xl border border-white/10 divide-y divide-white/5 max-h-56 overflow-y-auto pr-1">
            {(takeoutDetailModalOrder.items || []).map((item, idx) => {
              const itemName =
                typeof item.name === 'object'
                  ? getLocalizedText(item.name, currentLang) || '餐點'
                  : item.name || '餐點';
              const itemSubtotal = (item.price || 0) * (item.qty || 1);

              return (
                <div
                  key={item.id || `${takeoutDetailModalOrder?.id || 'takeout'}-${idx}`}
                  className="p-3 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="font-bold text-white text-sm flex items-center gap-2">
                      <span>{itemName}</span>
                      <span className="font-mono text-xs font-black text-purple-300 bg-purple-500/20 px-1.5 py-0.2 rounded">
                        x{item.qty || 1}
                      </span>
                    </div>
                    {(() => {
                      const cust: any = item.customization || (item as any).customizations;
                      if (!cust) return null;
                      const hasContent =
                        cust.spiciness ||
                        cust.soupBase ||
                        cust.noodleType ||
                        cust.notes ||
                        (Array.isArray(cust.selectedAddOns) && cust.selectedAddOns.length > 0);
                      if (!hasContent) return null;
                      return (
                        <div className="text-[11px] text-zinc-400 space-x-2">
                          {cust.spiciness ? <span>🌶️ {cust.spiciness}</span> : null}
                          {cust.soupBase ? <span>🥣 {cust.soupBase}</span> : null}
                          {cust.noodleType ? <span>🍜 {cust.noodleType}</span> : null}
                          {Array.isArray(cust.selectedAddOns) && cust.selectedAddOns.length > 0 && (
                            <span>
                              ➕{' '}
                              {cust.selectedAddOns
                                .map((a: any) => (typeof a === 'string' ? a : a.name?.zh || a.name || ''))
                                .filter(Boolean)
                                .join(', ')}
                            </span>
                          )}
                          {cust.notes ? <span className="text-amber-300">({cust.notes})</span> : null}
                        </div>
                      );
                    })()}
                  </div>
                  <div className="text-right shrink-0 font-mono">
                    <div className="font-bold text-white">NT$ {itemSubtotal.toLocaleString()}</div>
                    <div className="text-[10px] text-zinc-500">NT$ {item.price || 0} /份</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Financial Summary & Actions */}
        <div className="space-y-4 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between bg-white/5 p-3.5 rounded-xl border border-white/5">
            <span className="font-black text-zinc-300 text-sm">訂單結帳應收總金額:</span>
            <span className="font-mono font-black text-2xl text-[#E5B453]">
              NT$ {total.toLocaleString()}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5">
            <button
              type="button"
              id="btn-close-takeout-modal-secondary"
              onClick={() => setTakeoutDetailModalOrder(null)}
              className="w-full sm:w-auto px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold rounded-xl text-xs transition cursor-pointer"
            >
              關閉 (Close)
            </button>
            <button
              type="button"
              id="btn-proceed-cashier-from-modal"
              onClick={() => {
                setSelectedCashierOrderId(takeoutDetailModalOrder.id);
                setTakeoutDetailModalOrder(null);
              }}
              className="w-full sm:w-auto px-6 py-2.5 bg-gradient-to-r from-amber-500 to-[#E5B453] hover:from-amber-400 hover:to-amber-300 text-zinc-950 font-black rounded-xl text-xs transition shadow-lg flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
            >
              <span>⚡ 前往收銀台結帳 (Proceed to Checkout)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
