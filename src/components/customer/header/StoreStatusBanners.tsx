import React from 'react';
import { formatOperatingHourSlotLabel } from '@sabay/shared';
import { BellRing, AlertTriangle, X } from 'lucide-react';

export interface StoreStatusBannersProps {
  toasts: any[];
  setToasts: React.Dispatch<React.SetStateAction<any[]>>;
  customerNotice?: string;
  isStoreCurrentlyOpen: boolean;
  isTakeoutMode: boolean;
  isStaffAuthenticated: boolean;
  staffTestOrderingMode: boolean;
  onToggleStaffTestOrderingMode?: () => void;
  isTaiwanRestDay: boolean;
  isCurrentSlotReservableOnly: boolean;
  isHasReservation: boolean;
  operatingHours: any[];
  servicePaused: boolean;
  validUrlReservationParams?: any;
  isOrderRoute: boolean;
}

export const StoreStatusBanners: React.FC<StoreStatusBannersProps> = ({
  toasts,
  setToasts,
  customerNotice,
  isStoreCurrentlyOpen,
  isTakeoutMode,
  isStaffAuthenticated,
  staffTestOrderingMode,
  onToggleStaffTestOrderingMode,
  isTaiwanRestDay,
  isCurrentSlotReservableOnly,
  isHasReservation,
  operatingHours,
  servicePaused,
  validUrlReservationParams,
  isOrderRoute,
}) => {
  return (
    <>
      {/* Real-Time Toast Notification Corner */}
      {toasts.length > 0 && (
        <div
          className="fixed top-20 right-4 sm:right-6 z-[99999] pointer-events-none flex flex-col gap-3.5 max-w-sm w-full font-sans"
          id="customer-rt-toast-container"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto bg-[#161616]/95 border border-[#E5B453] rounded-2xl p-4 shadow-[0_10px_35px_rgba(229,180,83,0.18)] flex gap-3 text-left transition-all relative overflow-hidden backdrop-blur-md"
              id={`toast-id-${toast.id}`}
            >
              <div className="absolute top-0 left-0 bottom-0 w-1.5 bg-[#E5B453] shadow-[0_0_12px_#E5B453]" />

              <div className="bg-[#E5B453]/10 text-[#E5B453] p-2.5 rounded-xl self-start shrink-0 flex items-center justify-center animate-pulse">
                <BellRing size={16} className="text-[#E5B453]" />
              </div>

              <div className="flex-1 min-w-0 pr-4 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-white text-xs font-black tracking-wider uppercase font-sans">
                    餐點完成通知 Order Ready!
                  </span>
                  <span className="bg-[#E5B453] text-[#0F0F0F] font-mono font-black text-[9px] px-1.5 py-0.5 rounded shadow">
                    #{toast.orderId}
                  </span>
                </div>

                <p className="text-xs text-zinc-200 font-bold leading-relaxed pr-1 font-sans">
                  {toast.message}
                </p>

                <div className="flex items-center gap-1.5 text-[10px] text-zinc-400 font-mono">
                  <span>
                    桌號 / 號碼: <strong>{toast.tableNumber}</strong>
                  </span>
                  <span>•</span>
                  <span>剛剛 Just Now</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setToasts((prev) => prev.filter((t) => t.id !== toast.id));
                }}
                className="absolute top-3.5 right-3.5 text-zinc-400 hover:text-white p-1 hover:bg-white/5 rounded-lg transition-all cursor-pointer"
                title="關閉通知 Close"
              >
                <X size={12} className="stroke-[2.5]" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Customer Scrolling Notice */}
      {customerNotice && (
        <div className="w-full bg-thai-gold/10 border border-thai-gold/20 rounded-full overflow-hidden py-1.5 px-4 shadow-sm flex items-center space-x-2 text-thai-gold text-xs font-sans">
          <span className="shrink-0 font-extrabold bg-[#E5B453] text-[#0F0F0F] rounded-full px-2.5 py-0.5 text-[10px] tracking-wide flex items-center gap-1">
            📢 公告 Notice
          </span>
          <div className="flex-1 overflow-hidden relative">
            <div className="animate-marquee whitespace-nowrap py-0.5 hover:[animation-play-state:paused] flex gap-8">
              <span className="font-extrabold pr-4">{customerNotice}</span>
              <span className="font-extrabold pr-4">{customerNotice}</span>
              <span className="font-extrabold pr-4">{customerNotice}</span>
            </div>
          </div>
        </div>
      )}

      {/* Store Closed Warning Board */}
      {!isStoreCurrentlyOpen && !isTakeoutMode && !servicePaused && !validUrlReservationParams?.reservationNo && (
        <div className="bg-rose-950/20 border border-rose-500/30 text-rose-300 rounded-3xl p-4 sm:p-5 flex flex-col md:flex-row items-center gap-3.5 shadow-lg select-none font-sans">
          <div className="w-12 h-12 bg-rose-500/15 border border-rose-500/25 rounded-2xl flex items-center justify-center text-rose-400 shrink-0">
            <AlertTriangle size={24} className="animate-bounce" />
          </div>
          <div className="text-left flex-1 space-y-1">
            <h5 className="font-extrabold text-sm sm:text-base text-rose-300">
              {isTaiwanRestDay
                ? '● 今日公休店休中 Rest Day / Holiday - Browsing Only'
                : isCurrentSlotReservableOnly && !isHasReservation
                  ? '🔒 目前為【預約專用時段】 (Reservable Slot Only)'
                  : '● 非廚房接單時段 (僅供瀏覽菜單) Kitchen Order Acceptance Closed - Browsing Only'}
            </h5>
            <p className="text-[11px] sm:text-xs text-rose-400/80 leading-relaxed">
              {isTaiwanRestDay
                ? '今日為設定的特殊休假公休日，全天不提供購物車點餐服務。系統已鎖定點餐與加點功能，您可以自由瀏覽菜單與菜色內容！'
                : isCurrentSlotReservableOnly && !isHasReservation
                  ? '當前時段為餐廳「可預約專用時段」，僅開放給已預約桌席之顧客進場點餐。若您已完成預約，請點選上方【預約訂位點餐專區】進行預約或驗證！'
                  : '目前非廚房接單供餐時段（門市實體營業時間請參閱上方公告）。系統已鎖定購物車加點與點餐結帳功能，您可以自由瀏覽菜單餐點與價格。'}
              {!isTaiwanRestDay && operatingHours && operatingHours.length > 0 && (
                <span className="block mt-1 text-rose-400 font-mono font-bold text-[10px] sm:text-[11px]">
                  🍳 廚房接單時段 Kitchen Order Acceptance Hours:{' '}
                  {operatingHours
                    .filter((s: any) => s.isActive)
                    .map((s: any) => formatOperatingHourSlotLabel(s))
                    .join('、')}
                </span>
              )}
            </p>
            {isStaffAuthenticated && onToggleStaffTestOrderingMode && (
              <div className="pt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  id="staff-test-order-toggle"
                  onClick={onToggleStaffTestOrderingMode}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition cursor-pointer active:scale-95 ${
                    staffTestOrderingMode
                      ? 'bg-amber-500 text-black border-amber-400 shadow-md shadow-amber-500/20'
                      : 'bg-white/10 hover:bg-white/15 text-amber-300 border-amber-400/40'
                  }`}
                >
                  {staffTestOrderingMode
                    ? '🧪 員工測試點餐模式：已開啟 (點擊恢復顧客鎖定視角)'
                    : '🧪 開啟員工測試點餐模式 (僅前端介面預覽)'}
                </button>
                {staffTestOrderingMode && (
                  <span className="text-[10px] text-amber-300/90 font-semibold">
                    僅解鎖前端購物車預覽；後端仍嚴格執行非接單時段阻擋驗證。
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Off-hours Takeout Pre-order Notice Board */}
      {!isStoreCurrentlyOpen && isTakeoutMode && !servicePaused && (
        <div className="bg-blue-950/30 border border-blue-500/40 text-blue-200 rounded-3xl p-4 sm:p-5 flex flex-col md:flex-row items-center gap-3.5 shadow-lg select-none font-sans my-2">
          <div className="w-12 h-12 bg-blue-500/15 border border-blue-500/25 rounded-2xl flex items-center justify-center text-blue-400 shrink-0">
            <span className="text-2xl">🥡</span>
          </div>
          <div className="text-left flex-1 space-y-1">
            <h5 className="font-extrabold text-sm sm:text-base text-blue-300">
              {isTaiwanRestDay
                ? '● 今日店休 - 線上預約自取開放中 (Rest Day Takeout Order)'
                : '● 非營業時段 - 線上預訂自取開放中 (Off-Hours Takeout Order)'}
            </h5>
            <p className="text-[11px] sm:text-xs text-blue-300/80 leading-relaxed">
              {isOrderRoute ? (
                <>
                  您目前處於線上外帶自取通道，可自由將餐點加入購物車並結帳。送單時請務必選擇
                  <strong>餐廳營業時段內</strong>
                  的預計取餐日期與時間，廚房將準時為您現點現做！
                </>
              ) : (
                <>
                  您目前處於現場外帶自取通道，可自由將餐點加入購物車並直接送出訂單，免填額外表單以加速現場點餐流程。
                </>
              )}
              {operatingHours && operatingHours.length > 0 && (
                <span className="block mt-1 text-cyan-300 font-mono font-bold text-[10px] sm:text-[11px]">
                  ⏰ 可供取餐之營業時段 Operating Hours:{' '}
                  {operatingHours
                    .filter((s: any) => s.isActive && !s.isReservableOnly)
                    .map((s: any) => `${s.name} (${s.start} - ${s.end})`)
                    .join('、') || '請洽現場公告'}
                </span>
              )}
            </p>
          </div>
        </div>
      )}

      {/* Kitchen Service Paused Warning Board */}
      {servicePaused && (
        <div className="bg-amber-950/30 border border-amber-500/45 text-amber-300 rounded-3xl p-4 sm:p-5 flex flex-col md:flex-row items-center gap-3.5 shadow-lg select-none font-sans animate-pulse">
          <div className="w-12 h-12 bg-amber-500/20 border border-amber-500/35 rounded-2xl flex items-center justify-center text-amber-400 shrink-0">
            <AlertTriangle size={24} className="animate-bounce" />
          </div>
          <div className="text-left flex-1 space-y-1">
            <h5 className="font-extrabold text-sm sm:text-base text-amber-300">
              ● 廚房暫停接單機制啟動中 (Kitchen Operations Temporarily Paused)
            </h5>
            <p className="text-[11px] sm:text-xs text-amber-400/90 leading-relaxed font-semibold">
              親愛的顧客：由於「目前訂單量過大/現場極度繁忙」，為確保每份餐點的精緻度與口味，主廚已臨時啟用「暫停接單」消化機制。
              <span className="block mt-1 text-[#E5B453] font-extrabold">
                🛒 暫停說明：您現在依然可以自由瀏覽餐點，但直到主廚消化完畢解鎖前，暫停「送出訂單」功能。造成您的不便，敬請見諒！
              </span>
            </p>
            {isStaffAuthenticated && onToggleStaffTestOrderingMode && (
              <div className="pt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  id="staff-test-order-toggle"
                  onClick={onToggleStaffTestOrderingMode}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition cursor-pointer active:scale-95 ${
                    staffTestOrderingMode
                      ? 'bg-amber-500 text-black border-amber-400 shadow-md shadow-amber-500/20'
                      : 'bg-white/10 hover:bg-white/15 text-amber-300 border-amber-400/40'
                  }`}
                >
                  {staffTestOrderingMode
                    ? '🧪 員工測試點餐模式：已開啟 (點擊恢復顧客鎖定視角)'
                    : '🧪 開啟員工測試點餐模式 (僅前端介面預覽)'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};