import React from 'react';

export interface KdsEmergencyPauseCardProps {
  servicePaused: boolean;
  onToggleServicePause?: (paused: boolean) => Promise<void> | void;
}

export const KdsEmergencyPauseCard: React.FC<KdsEmergencyPauseCardProps> = ({
  servicePaused,
  onToggleServicePause,
}) => {
  return (
    <div
      className="bg-[#161616] border border-orange-500/20 rounded-xl p-5 space-y-4 font-sans text-left"
      id="kds-emergency-control"
    >
      <div className="border-b border-orange-500/10 pb-2 flex items-center justify-between">
        <div>
          <span className="text-[10px] font-bold text-orange-400 tracking-widest block uppercase font-sans">
            緊急狀態與客流量控制 Emergency Control
          </span>
          <h4 className="font-bold text-sm mt-0.5 text-white font-serif">
            廚房「暫停接單」機制 Service Pause Toggle
          </h4>
        </div>
        <div
          className={`p-1 px-2.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
            servicePaused
              ? 'bg-rose-500/15 text-rose-400 border border-rose-500/20 animate-pulse'
              : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
          }`}
        >
          {servicePaused ? '🔴 暫停服務中 (Paused)' : '🟢 正常接單中 (Normal)'}
        </div>
      </div>

      <div className="space-y-3.5 text-xs font-sans">
        <p className="text-[11px] text-zinc-400 leading-normal">
          當店內排隊或現場單量過大、廚房人力飽和時，一鍵啟用暫停接單機制。啟用後：
        </p>
        <ul className="list-disc pl-4 text-[10.5px] text-zinc-400 space-y-1.5 leading-relaxed">
          <li>
            顧客點餐首頁將<strong>即時彈出橙紅色警示橫幅</strong>，通知廚房正在全力消化訂單中。
          </li>
          <li>
            <strong>鎖定「送出訂單」功能</strong>，但顧客仍可自由流覽餐點與加點歷史。
          </li>
          <li>
            系統會自動將狀態<strong>推播至前台通知欄</strong>。
          </li>
        </ul>

        <div className="pt-2">
          <button
            type="button"
            onClick={() => onToggleServicePause && onToggleServicePause(!servicePaused)}
            className={`w-full py-2.5 rounded-lg font-extrabold text-[12px] shadow-md tracking-wider transition duration-200 active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 ${
              servicePaused
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-emerald-950/20'
                : 'bg-gradient-to-r from-rose-600 to-orange-600 hover:from-rose-500 hover:to-orange-500 text-white shadow-rose-950/20'
            }`}
          >
            <span>
              {servicePaused
                ? '⚡ 恢復正常營運接單 (Resume Service)'
                : '🛑 啟動廚房「暫停接單」 (Pause Service)'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
