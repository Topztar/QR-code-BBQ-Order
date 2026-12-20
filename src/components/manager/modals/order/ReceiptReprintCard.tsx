import React from 'react';
import { Order, Language } from '../../../../types';
import { buildKitchenReceipt, buildCustomerReceipt } from '../../../../utils/receiptBuilder';

export interface ReceiptReprintCardProps {
  order: Order;
  currentLang: Language;
  printerIp: string;
  setPrintConfirmData: (data: any) => void;
}

export const ReceiptReprintCard: React.FC<ReceiptReprintCardProps> = ({
  order,
  currentLang,
  printerIp,
  setPrintConfirmData,
}) => {
  return (
    <div className="bg-black/30 border border-white/5 rounded-xl p-4 space-y-3 text-xs">
      <span className="text-[10px] font-black tracking-widest text-[#E5B453] uppercase block">
        店鋪出餐熱感存票模擬
      </span>
      <p className="text-[10px] text-white/40">
        可將顧客結賬明細或廚房交代工作票重寄發送列印隊列備用明細單：
      </p>
      <div className="flex space-x-2">
        <button
          type="button"
          onClick={() => {
            const kitchenStr = buildKitchenReceipt(order, currentLang, printerIp, true);
            setPrintConfirmData({
              title: '重印工作廚房票 Kitchen Ticket',
              ip: printerIp,
              receiptType: 'kitchen',
              receiptBody: kitchenStr,
              onConfirm: import.meta.env.DEV
                ? () => alert('🖨️ 模擬重行印列【防爆/防油熱感廚房交代票】成功！')
                : undefined,
            });
          }}
          className="flex-1 py-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-[10.5px] border border-white/10 font-bold active:scale-95 transition cursor-pointer"
        >
          🧾 再印工作廚房票
        </button>
        <button
          type="button"
          onClick={() => {
            const customerStr = buildCustomerReceipt(order, currentLang, printerIp, true);
            setPrintConfirmData({
              title: '重印顧客結算收據 Customer Receipt',
              ip: printerIp,
              receiptType: 'customer',
              receiptBody: customerStr,
              onConfirm: import.meta.env.DEV
                ? () => alert('🖨️ 模擬重行印列【顧客結賬發票與消點收據】成功！')
                : undefined,
            });
          }}
          className="flex-1 py-1.5 bg-[#E5B453]/15 hover:bg-[#E5B453]/25 text-[#E5B453] rounded-lg text-[10.5px] border border-[#E5B453]/25 font-bold active:scale-95 transition cursor-pointer"
        >
          💵 再印顧客結算收據
        </button>
      </div>
    </div>
  );
};
