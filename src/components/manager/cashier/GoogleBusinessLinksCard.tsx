import React from 'react';
import { Check } from 'lucide-react';
import { useDashboardStore } from '../../../stores/dashboard/useDashboardStore';
import { useShallow } from 'zustand/react/shallow';

export const GoogleBusinessLinksCard: React.FC = () => {
  const { copiedGoogleLinkNotice, setCopiedGoogleLinkNotice } = useDashboardStore(
    useShallow((s) => ({
      copiedGoogleLinkNotice: s.copiedGoogleLinkNotice,
      setCopiedGoogleLinkNotice: s.setCopiedGoogleLinkNotice,
    }))
  );

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://sabay-bbq-order.web.app';
  const reserveLink = `${origin}/reserve?source=google_business&utm_medium=organic`;
  const orderLink = `${origin}/order?source=google_business&utm_medium=organic`;

  const handleCopy = (kind: 'reserve' | 'order', url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedGoogleLinkNotice(kind);
    setTimeout(() => setCopiedGoogleLinkNotice(null), 3000);
  };

  return (
    <div className="bg-gradient-to-br from-zinc-900 via-[#161616] to-zinc-950 border border-emerald-500/30 rounded-2xl p-5 space-y-4 shadow-xl text-left font-sans">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-white/10 pb-3">
        <div>
          <h4 className="font-bold text-sm text-emerald-400 font-serif flex items-center gap-2">
            <span>🌐 Google 商家線上點餐與預約訂位「審查合格獨立連結」系統</span>
          </h4>
          <p className="text-xs text-zinc-400 mt-0.5">
            符合 Google 商家檔案 (Google Business Profile Place Actions) 審查規範，可直接將以下獨立連結貼入 Google 地圖【線上點餐】或【預約訂位】欄位中。
          </p>
        </div>
        <span className="px-3 py-1 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold rounded-full flex items-center gap-1 shrink-0">
          <Check size={13} />
          <span>Google 規範審查對應 🟢</span>
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. 線上預約訂位獨立連結 */}
        <div className="bg-black/60 border border-amber-500/30 rounded-xl p-4 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
              <span>📅【Google 商家預約訂位】專用獨立連結</span>
            </span>
            <span className="text-[10px] text-amber-300/80 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
              直達預約表單 (0秒預開)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={reserveLink}
              className="flex-1 bg-zinc-950 border border-white/15 rounded-lg px-3 py-2 text-xs text-amber-300 font-mono"
            />
            <button
              type="button"
              onClick={() => handleCopy('reserve', reserveLink)}
              className="px-3 py-2 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold text-xs rounded-lg transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              {copiedGoogleLinkNotice === 'reserve' ? '✅ 已複製！' : '📋 複製連結'}
            </button>
            <a
              href={reserveLink}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-white font-bold text-xs rounded-lg transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              🔗 預覽表單
            </a>
          </div>
          <p className="text-[10px] text-zinc-400 leading-relaxed">
            💡 貼至 Google 商家檔案【預約 (Reserve a Table)】欄位。顧客點擊後 0 秒直達預約訂位與點餐表單。
          </p>
        </div>

        {/* 2. 線上點餐與外帶獨立連結 */}
        <div className="bg-black/60 border border-cyan-500/30 rounded-xl p-4 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-cyan-400 flex items-center gap-1.5">
              <span>🛍️【Google 商家線上點餐】專用獨立連結</span>
            </span>
            <span className="text-[10px] text-cyan-300/80 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
              直達菜單與外帶
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={orderLink}
              className="flex-1 bg-zinc-950 border border-white/15 rounded-lg px-3 py-2 text-xs text-cyan-300 font-mono"
            />
            <button
              type="button"
              onClick={() => handleCopy('order', orderLink)}
              className="px-3 py-2 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 font-bold text-xs rounded-lg transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              {copiedGoogleLinkNotice === 'order' ? '✅ 已複製！' : '📋 複製連結'}
            </button>
            <a
              href={orderLink}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-white font-bold text-xs rounded-lg transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              🔗 預覽菜單
            </a>
          </div>
          <p className="text-[10px] text-zinc-400 leading-relaxed">
            💡 貼至 Google 商家檔案【線上點餐 (Order Online)】欄位。顧客點擊後直接呈現菜單與外帶購物車。
          </p>
        </div>
      </div>
    </div>
  );
};
