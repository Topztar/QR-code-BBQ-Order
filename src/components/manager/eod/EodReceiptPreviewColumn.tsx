import React from 'react';
import { EodItemQuantity } from './buildEodReceiptText';

export interface EodReceiptPreviewColumnProps {
  eodSelectedDate: string;
  isToday: boolean;
  printerWidth: string;
  totalRev: number;
  paidCount: number;
  unpaidCount: number;
  cashSum: number;
  creditSum: number;
  twqrSum: number;
  memberSum: number;
  itemQuants: Record<string, EodItemQuantity>;
  onRequestPrint: () => void;
}

export const EodReceiptPreviewColumn: React.FC<EodReceiptPreviewColumnProps> = ({
  eodSelectedDate,
  isToday,
  printerWidth,
  totalRev,
  paidCount,
  unpaidCount,
  cashSum,
  creditSum,
  twqrSum,
  memberSum,
  itemQuants,
  onRequestPrint,
}) => {
  const itemEntries = Object.entries(itemQuants);
  return (
    <div className="bg-black/20 border border-white/5 rounded-xl p-4 space-y-4">
      <div className="space-y-0.5 border-b border-white/5 pb-2">
        <h5 className="font-bold text-xs text-white uppercase tracking-wider">
          🖨️ 每日營業關帳日報表列印預覽
        </h5>
        <p className="text-[10px] text-zinc-500">
          根據當前設定之熱感式出單硬體寬度（目前：{printerWidth}），模擬產生實體對帳聯（含原料變動紀錄）。
        </p>
      </div>

      <div className="bg-zinc-950 border border-white/15 p-4 rounded-xl text-[10px] font-mono text-zinc-300 pointer-events-none select-none max-h-64 overflow-y-auto space-y-1 leading-tight">
        <p className="text-center font-bold text-white">沙貝燒烤 每日營業日報表</p>
        <p className="text-[9px] text-[#E5B453] text-center font-bold">
          結算日期: {eodSelectedDate} {isToday ? '(今日)' : ''}
        </p>
        <p className="text-[9px] text-zinc-500 text-center">
          列印時間: {new Date().toLocaleDateString()} {new Date().toLocaleTimeString()}
        </p>
        <div className="border-t border-dashed border-zinc-700 my-1"></div>
        <div className="flex justify-between">
          <span>{isToday ? '今日' : '當日'}實收總額 (Net):</span>
          <span className="font-bold text-[#E5B453]">NT$ {totalRev}</span>
        </div>
        <div className="flex justify-between">
          <span>成功收款單數:</span>
          <span>{paidCount} 筆</span>
        </div>
        <div className="flex justify-between">
          <span>未收細單單數:</span>
          <span>{unpaidCount} 筆</span>
        </div>
        <div className="border-t border-dashed border-zinc-700 my-1"></div>
        <p className="text-[9px] text-[#E5B453] uppercase font-bold">付款方式細點明細:</p>
        <p>  💵 現金收銀 (Cash):   NT$ {cashSum}元</p>
        <p>  💳 信用卡結 (Credit): NT$ {creditSum}元</p>
        <p>  🖥️ 行動支付 (TWQR):   NT$ {twqrSum}元</p>
        <p>  👤 会員帳抵 (Member): NT$ {memberSum}元</p>
        <div className="border-t border-dashed border-zinc-700 my-1"></div>
        <p className="text-[9px] text-[#E5B453] uppercase font-bold">
          {isToday ? '今日' : '當日'}餐點熱售排行:
        </p>
        {itemEntries.length === 0 ? (
          <p className="italic text-zinc-650">
            {'  '}({isToday ? '今日' : eodSelectedDate} 尚無完成結帳商品)
          </p>
        ) : (
          itemEntries.map(([lbl, val]) => (
            <p key={lbl}>
              {'  '}• {lbl.slice(0, 10).padEnd(12)} x{val.qty}
            </p>
          ))
        )}
      </div>

      <button
        type="button"
        onClick={onRequestPrint}
        className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-white font-bold rounded-lg text-xs transition active:scale-95 cursor-pointer uppercase text-center"
      >
        🖨️ 列印預覽並傳送至熱感印表機 (Print)
      </button>
    </div>
  );
};
