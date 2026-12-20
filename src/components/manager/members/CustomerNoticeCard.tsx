import React, { useState, useEffect, useRef } from 'react';

export interface CustomerNoticeCardProps {
  customerNotice: string;
  onUpdateCustomerNotice?: (notice: string) => Promise<{ success: boolean; error?: string }>;
}

export const CustomerNoticeCard: React.FC<CustomerNoticeCardProps> = ({
  customerNotice,
  onUpdateCustomerNotice,
}) => {
  const [tempCustomerNotice, setTempCustomerNotice] = useState<string>(customerNotice);
  const [noticeError, setNoticeError] = useState<string | null>(null);
  const [noticeSuccess, setNoticeSuccess] = useState<string | null>(null);
  const prevCustomerNoticeRef = useRef<string>(customerNotice);

  useEffect(() => {
    if (customerNotice !== prevCustomerNoticeRef.current) {
      setTempCustomerNotice(customerNotice);
      prevCustomerNoticeRef.current = customerNotice;
    }
  }, [customerNotice]);

  const handleSaveCustomerNotice = async () => {
    setNoticeError(null);
    setNoticeSuccess(null);
    if (onUpdateCustomerNotice) {
      const res = await onUpdateCustomerNotice(tempCustomerNotice);
      if (res.success) {
        setNoticeSuccess('顧客注意事項已成功更新！');
        prevCustomerNoticeRef.current = tempCustomerNotice;
      } else {
        setNoticeError(res.error || '更新注意事項失敗');
      }
    }
  };

  return (
    <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4 font-sans text-left">
      <div className="border-b border-white/5 pb-2">
        <span className="text-[10px] font-bold text-[#E5B453] tracking-widest block uppercase">
          客席資訊與跑馬燈公告
        </span>
        <h4 className="font-bold text-sm mt-0.5">滾動式客席注意事項公告 Customer Scrolling Notice</h4>
      </div>
      <div className="space-y-3.5 text-xs">
        {noticeError && (
          <div className="p-2 bg-rose-500/10 text-rose-400 text-[11px] font-bold rounded-lg border border-rose-500/20">
            ⚠️ {noticeError}
          </div>
        )}
        {noticeSuccess && (
          <div className="p-2 bg-emerald-500/10 text-emerald-400 text-[11px] font-bold rounded-lg border border-emerald-500/20">
            🎯 {noticeSuccess}
          </div>
        )}

        <p className="text-[11px] text-zinc-400 leading-normal">
          此訊息會以「滾動式跑馬燈」在所有顧客桌別的點餐頁面最上方即時輪播，適合填寫：最新優惠、滿額贈禮、低消或限時說明。
        </p>

        <div className="space-y-1">
          <label className="text-zinc-500 block font-semibold">
            公告內容 (字數不限，支援英文及多語系跑馬輪播)
          </label>
          <textarea
            rows={3}
            value={tempCustomerNotice}
            onChange={(e) => setTempCustomerNotice(e.target.value)}
            className="w-full bg-black border border-white/10 rounded-lg px-3 py-2 text-white leading-relaxed text-xs focus:ring-1 focus:ring-[#E5B453] focus:outline-none focus:border-[#E5B453]"
            placeholder="輸入你要在頂部跑馬燈輪播的消息..."
          />
        </div>

        <button
          type="button"
          onClick={handleSaveCustomerNotice}
          className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-lg active:scale-95 cursor-pointer text-[12px] shadow-sm tracking-wide transition flex items-center justify-center gap-1"
        >
          <span>💾 儲存並即時推播公告</span>
        </button>
      </div>
    </div>
  );
};
