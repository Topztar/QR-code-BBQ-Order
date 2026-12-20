import React from 'react';
import { orderCalculationService } from '@sabay/shared';
import { getLocalizedText } from '../../../utils/i18n';
import { Language, Order } from '../../../types';

export interface CashierScopeSelectorProps {
  cashierSelectedOrder: Order;
  cashierCandidateOrders: {
    sameTableOrders: Order[];
    allConnectedOrders: Order[];
    hasMergedTables: boolean;
  };
  cashierMergedOrders: Order[];
  cashierCheckoutScope: string;
  setCashierCheckoutScope: (scope: string) => void;
  cashierSelectedMergeOrderIds: string[];
  setCashierSelectedMergeOrderIds: (val: string[] | ((prev: string[]) => string[])) => void;
  menuItems: any[];
  currentLang: Language;
}

export const CashierScopeSelector: React.FC<CashierScopeSelectorProps> = ({
  cashierSelectedOrder,
  cashierCandidateOrders,
  cashierMergedOrders,
  cashierCheckoutScope,
  setCashierCheckoutScope,
  cashierSelectedMergeOrderIds,
  setCashierSelectedMergeOrderIds,
  menuItems,
  currentLang,
}) => {
  const { sameTableOrders, allConnectedOrders, hasMergedTables } = cashierCandidateOrders;
  const hasMultipleCandidates = allConnectedOrders.length > 1;
  const hasMultipleSameTable = sameTableOrders.length > 1;

  return (
    <div className="bg-[#151515] border border-amber-500/30 rounded-xl p-4 space-y-3 font-sans text-left shadow-lg">
      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-black text-[#E5B453] flex items-center gap-1.5">
            <span>🧾 結帳範圍與併桌規則 (Checkout Mode)</span>
          </span>
          {hasMultipleSameTable && (
            <span className="text-[10px] bg-amber-500/20 border border-amber-500/40 text-amber-300 px-2 py-0.5 rounded-full font-bold">
              第 {cashierSelectedOrder.tableNumber} 桌有 {sameTableOrders.length} 筆未結單
            </span>
          )}
        </div>
        <span className="text-[10px] text-zinc-400 font-mono">
          {cashierCheckoutScope === 'single' && '🔹 獨立單一訂單結帳 (不影響同桌他單)'}
          {cashierCheckoutScope === 'same_table' && `🔸 同桌合併結帳 (${cashierMergedOrders.length} 筆)`}
          {cashierCheckoutScope === 'all_merged' && `🔷 跨桌併桌全併 (${cashierMergedOrders.length} 筆)`}
          {cashierCheckoutScope === 'custom' && `⚙️ 自訂勾選結帳 (${cashierMergedOrders.length} 筆)`}
        </span>
      </div>

      {/* 同桌多單獨立 vs 合併結帳提示 */}
      {hasMultipleSameTable && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-200 flex items-start gap-2.5">
          <span className="text-base shrink-0">💡</span>
          <div className="space-y-1">
            <div className="font-extrabold text-amber-400">
              同桌多單獨立結帳說明：第 {cashierSelectedOrder.tableNumber} 桌共有 {sameTableOrders.length} 筆未結訂單
            </div>
            <div className="text-[11px] text-zinc-300 leading-relaxed">
              預設為<strong>【獨立單一訂單結帳】</strong>，僅結當前單號 <span className="font-mono text-amber-300">#{cashierSelectedOrder.id.slice(-6)}</span>，同桌其他訂單維持未結，讓顧客能<strong>分開獨立買單</strong>！若整桌要一次付清，請切換為<strong>【同桌合併結帳】</strong>或<strong>【自訂勾選合併】</strong>。
            </div>
          </div>
        </div>
      )}

      {/* Mode Option Buttons */}
      <div
        className={`grid gap-2 ${
          hasMultipleCandidates
            ? hasMergedTables && allConnectedOrders.length > sameTableOrders.length
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-3'
            : 'grid-cols-1'
        }`}
      >
        {/* 1. 獨立單一訂單結帳 */}
        <button
          type="button"
          onClick={() => {
            setCashierCheckoutScope('single');
            setCashierSelectedMergeOrderIds([cashierSelectedOrder.id]);
          }}
          className={`p-3 rounded-xl border text-left flex flex-col justify-between transition active:scale-98 cursor-pointer ${
            cashierCheckoutScope === 'single'
              ? 'bg-[#E5B453]/15 border-[#E5B453] text-white shadow-sm ring-1 ring-[#E5B453]/50'
              : 'bg-black/30 border-white/10 text-zinc-400 hover:border-white/20 hover:text-zinc-200'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="font-extrabold text-xs text-[#E5B453] flex items-center gap-1">
              <span>🔹 獨立單一結帳</span>
            </span>
            <span className="text-[9px] font-mono bg-[#E5B453]/20 text-amber-300 px-1.5 py-0.5 rounded font-bold">
              單筆 1 單 (預設)
            </span>
          </div>
          <div className="text-[10px] text-zinc-300 leading-tight">
            僅結主單 <span className="font-mono text-[#E5B453]">#{cashierSelectedOrder.id.slice(-6)}</span>
            {hasMultipleSameTable && (
              <span className="text-zinc-400 block mt-0.5">· 同桌其餘 {sameTableOrders.length - 1} 單不結算</span>
            )}
          </div>
          <div className="text-[11px] font-mono font-bold text-amber-400 mt-2 pt-1 border-t border-white/5 flex justify-between items-center">
            <span className="text-[10px] text-zinc-500 font-sans">本單金額:</span>
            <span>NT$ {orderCalculationService.calculateOrderPricing(cashierSelectedOrder, menuItems).total.toLocaleString()}</span>
          </div>
        </button>

        {/* 2. 同桌全部合併 */}
        {hasMultipleCandidates && sameTableOrders.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setCashierCheckoutScope('same_table');
              setCashierSelectedMergeOrderIds(sameTableOrders.map((o) => o.id));
            }}
            className={`p-3 rounded-xl border text-left flex flex-col justify-between transition active:scale-98 cursor-pointer ${
              cashierCheckoutScope === 'same_table'
                ? 'bg-[#E5B453]/15 border-[#E5B453] text-white shadow-sm ring-1 ring-[#E5B453]/50'
                : 'bg-black/30 border-white/10 text-zinc-400 hover:border-white/20 hover:text-zinc-200'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-extrabold text-xs text-amber-300 flex items-center gap-1">
                <span>🔸 同桌合併結帳</span>
              </span>
              <span className="text-[9px] font-mono bg-white/10 px-1.5 py-0.5 rounded text-white/80">
                {sameTableOrders.length} 筆
              </span>
            </div>
            <div className="text-[10px] text-zinc-300 leading-tight">
              合併第 <span className="font-bold text-white">{cashierSelectedOrder.tableNumber}</span> 桌所有未結單一併結算
            </div>
            <div className="text-[11px] font-mono font-bold text-amber-400 mt-2 pt-1 border-t border-white/5 flex justify-between items-center">
              <span className="text-[10px] text-zinc-500 font-sans">同桌合計:</span>
              <span>
                NT${' '}
                {sameTableOrders
                  .reduce((sum, o) => sum + orderCalculationService.calculateOrderPricing(o, menuItems).total, 0)
                  .toLocaleString()}
              </span>
            </div>
          </button>
        )}

        {/* 3. 跨桌併桌全併 */}
        {hasMultipleCandidates && hasMergedTables && allConnectedOrders.length > sameTableOrders.length && (
          <button
            type="button"
            onClick={() => {
              setCashierCheckoutScope('all_merged');
              setCashierSelectedMergeOrderIds(allConnectedOrders.map((o) => o.id));
            }}
            className={`p-3 rounded-xl border text-left flex flex-col justify-between transition active:scale-98 cursor-pointer ${
              cashierCheckoutScope === 'all_merged'
                ? 'bg-[#E5B453]/15 border-[#E5B453] text-white shadow-sm ring-1 ring-[#E5B453]/50'
                : 'bg-black/30 border-white/10 text-zinc-400 hover:border-white/20 hover:text-zinc-200'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-extrabold text-xs text-sky-300 flex items-center gap-1">
                <span>🔷 跨桌全併結帳</span>
              </span>
              <span className="text-[9px] font-mono bg-white/10 px-1.5 py-0.5 rounded text-white/80">
                {allConnectedOrders.length} 筆
              </span>
            </div>
            <div className="text-[10px] text-zinc-300 leading-tight">合併所有跨桌關聯之未結單</div>
            <div className="text-[11px] font-mono font-bold text-amber-400 mt-2 pt-1 border-t border-white/5 flex justify-between items-center">
              <span className="text-[10px] text-zinc-500 font-sans">跨桌合計:</span>
              <span>
                NT${' '}
                {allConnectedOrders
                  .reduce((sum, o) => sum + orderCalculationService.calculateOrderPricing(o, menuItems).total, 0)
                  .toLocaleString()}
              </span>
            </div>
          </button>
        )}

        {/* 4. 自訂勾選合併 */}
        {hasMultipleCandidates && (
          <button
            type="button"
            onClick={() => {
              setCashierCheckoutScope('custom');
              if (!cashierSelectedMergeOrderIds.includes(cashierSelectedOrder.id)) {
                setCashierSelectedMergeOrderIds([cashierSelectedOrder.id]);
              }
            }}
            className={`p-3 rounded-xl border text-left flex flex-col justify-between transition active:scale-98 cursor-pointer ${
              cashierCheckoutScope === 'custom'
                ? 'bg-[#E5B453]/15 border-[#E5B453] text-white shadow-sm ring-1 ring-[#E5B453]/50'
                : 'bg-black/30 border-white/10 text-zinc-400 hover:border-white/20 hover:text-zinc-200'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-extrabold text-xs text-purple-300 flex items-center gap-1">
                <span>⚙️ 自訂勾選合併</span>
              </span>
              <span className="text-[9px] font-mono bg-white/10 px-1.5 py-0.5 rounded text-white/80">自選</span>
            </div>
            <div className="text-[10px] text-zinc-300 leading-tight">
              自選指定同桌或跨桌哪幾筆訂單一同結算
            </div>
            <div className="text-[11px] font-mono font-bold text-purple-400 mt-2 pt-1 border-t border-white/5 flex justify-between items-center">
              <span className="text-[10px] text-zinc-500 font-sans">已選數量:</span>
              <span>已勾選 {cashierMergedOrders.length} 筆</span>
            </div>
          </button>
        )}
      </div>

      {/* Custom Selection Checkbox List */}
      {cashierCheckoutScope === 'custom' && hasMultipleCandidates && (
        <div className="bg-black/40 border border-white/10 rounded-xl p-3.5 space-y-2.5 mt-2">
          <div className="flex items-center justify-between text-[11px] text-zinc-400 pb-2 border-b border-white/5">
            <span className="font-bold text-zinc-200">請勾選本次要一併結算的訂單 (至少需勾選 1 筆)：</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCashierSelectedMergeOrderIds([cashierSelectedOrder.id])}
                className="text-[10px] text-zinc-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-0.5 rounded transition"
              >
                僅選當前主單
              </button>
              {sameTableOrders.length > 1 && (
                <button
                  type="button"
                  onClick={() => setCashierSelectedMergeOrderIds(sameTableOrders.map((o) => o.id))}
                  className="text-[10px] text-amber-300 hover:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 px-2 py-0.5 rounded transition font-bold"
                >
                  選取同桌所有單 ({sameTableOrders.length})
                </button>
              )}
              {hasMergedTables && allConnectedOrders.length > sameTableOrders.length && (
                <button
                  type="button"
                  onClick={() => setCashierSelectedMergeOrderIds(allConnectedOrders.map((o) => o.id))}
                  className="text-[10px] text-sky-300 hover:text-sky-200 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 px-2 py-0.5 rounded transition font-bold"
                >
                  全選所有關聯單 ({allConnectedOrders.length})
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {allConnectedOrders.map((candidate) => {
              const isChecked = cashierSelectedMergeOrderIds.includes(candidate.id);
              const isMainSelected = candidate.id === cashierSelectedOrder.id;
              const candSubtotal = orderCalculationService.calculateOrderPricing(candidate, menuItems).total;
              const isSameTable = candidate.tableNumber === cashierSelectedOrder.tableNumber;

              return (
                <label
                  key={candidate.id}
                  className={`flex items-start gap-3 p-2.5 rounded-lg border cursor-pointer transition select-none ${
                    isChecked
                      ? 'bg-[#E5B453]/10 border-[#E5B453]/50 text-white shadow-xs'
                      : 'bg-[#181818] border-white/5 text-zinc-400 hover:bg-white/5'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setCashierSelectedMergeOrderIds((prev) => Array.from(new Set([...prev, candidate.id])));
                      } else if (cashierSelectedMergeOrderIds.length > 1) {
                        setCashierSelectedMergeOrderIds((prev) => prev.filter((id) => id !== candidate.id));
                      } else {
                        alert('結帳至少需保留一筆選取的訂單！');
                      }
                    }}
                    className="mt-1 accent-[#E5B453] w-4 h-4 rounded cursor-pointer shrink-0"
                  />
                  <div className="flex-1 min-w-0 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[#E5B453] text-[11px]">
                        #{candidate.id.slice(-6)}
                        {isMainSelected && (
                          <span className="ml-1.5 text-[9px] bg-amber-500/20 text-amber-300 px-1 py-0.2 rounded font-sans">
                            當前主單
                          </span>
                        )}
                        {!isSameTable && (
                          <span className="ml-1.5 text-[9px] bg-sky-500/20 text-sky-300 px-1 py-0.2 rounded font-sans">
                            跨桌併單
                          </span>
                        )}
                      </span>
                      <span className="font-mono font-extrabold text-amber-400">
                        NT$ {candSubtotal.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-zinc-400 mt-0.5">
                      <span>第 {candidate.tableNumber} 桌</span>
                      <span>·</span>
                      <span>{new Date(candidate.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      <span>·</span>
                      <span>{candidate.items?.length || 0} 個品項</span>
                    </div>
                    <div className="text-[10px] text-zinc-400 truncate mt-1">
                      {(candidate.items || [])
                        .map((it) => {
                          const pName = it.name
                            ? typeof it.name === 'object'
                              ? getLocalizedText(it.name, currentLang) || '未命名'
                              : it.name
                            : '未命名';
                          return `${pName}x${it.qty || 0}`;
                        })
                        .join(', ')}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
