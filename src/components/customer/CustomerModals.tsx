import React, { useEffect, useMemo, useState } from 'react';
import {
  getAvailableTakeoutPickupOptions,
  validateTakeoutPickupTime,
  type TakeoutPickupDayOption,
} from '@sabay/shared';
import { sanitizePhoneDigits, isValidTaiwanPhone, TAIWAN_PHONE_ERROR_MSG } from '../../utils/phoneValidator';
import { useModalEscape } from '../../hooks/useModalEscape';
import { ModalErrorBoundary } from '../common/ModalErrorBoundary';

const WEEKDAY_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

const formatPickupDateLabel = (day: TakeoutPickupDayOption): string => {
  const shortDate = day.date.slice(5).replace('-', '/');
  const weekday = WEEKDAY_ZH[day.dayOfWeek] || '';
  if (day.isToday) return `今日 ${shortDate} (${weekday})`;
  if (day.isTomorrow) return `明日 ${shortDate} (${weekday})`;
  return `${shortDate} (${weekday})`;
};
export interface CustomerLightboxModalProps {
  activeLightboxImg: string | null;
  setActiveLightboxImg: (img: string | null) => void;
}

export const CustomerLightboxModal: React.FC<CustomerLightboxModalProps> = ({
  activeLightboxImg,
  setActiveLightboxImg,
}) => {
  useModalEscape(!!activeLightboxImg, () => setActiveLightboxImg(null));
  const [failedImgUrl, setFailedImgUrl] = useState<string | null>(null);

  if (!activeLightboxImg) return null;

  const isImageBroken = Boolean(activeLightboxImg && failedImgUrl === activeLightboxImg);

  return (
    <ModalErrorBoundary onClose={() => setActiveLightboxImg(null)}>
      <div
        role="dialog" aria-modal="true"
        className="fixed inset-0 bg-black/95 z-[100] flex flex-col items-center justify-center p-4 transition-all duration-300 animate-fade-in"
        onClick={() => setActiveLightboxImg(null)}
        style={{ contentVisibility: 'auto' }}
      >
      {/* Top Info Bar */}
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between z-50 text-white font-sans pointer-events-none">
        <div className="bg-black/60 px-3.5 py-1.5 rounded-full text-xs font-bold backdrop-blur-md flex items-center gap-1.5 border border-white/5 shadow-lg">
          <span>🖼️ 智能自適應視窗縮放 (Auto-Scaled View)</span>
        </div>
        <button
          onClick={() => setActiveLightboxImg(null)}
          className="pointer-events-auto bg-amber-500 hover:bg-amber-400 text-slate-900 px-4 py-1.5 rounded-full text-xs font-black shadow-lg hover:scale-105 active:scale-95 transition cursor-pointer"
        >
          ✕ 關閉 Close
        </button>
      </div>

      {/* Centered Image Container */}
      <div className="relative max-w-full max-h-[85vh] flex items-center justify-center">
        {isImageBroken ? (
          <div className="bg-zinc-900 border border-white/10 rounded-2xl px-10 py-14 flex flex-col items-center justify-center text-zinc-300 shadow-2xl">
            <span className="text-5xl mb-3">🍲</span>
            <span className="text-sm font-bold">圖片載入失敗 / Image unavailable</span>
          </div>
        ) : (
          <img
            src={activeLightboxImg}
            alt="Dish Auto Scaled View"
            className="max-w-full max-h-[80vh] md:max-h-[85vh] object-contain rounded-2xl shadow-2xl border-4 border-white/10"
            referrerPolicy="no-referrer"
            onError={() => setFailedImgUrl(activeLightboxImg)}
          />
        )}
      </div>

      {/* Bottom Info text */}
      <p className="text-zinc-400 text-[11px] font-sans mt-4 text-center select-none bg-black/40 px-3 py-1 rounded-full backdrop-blur-xs border border-white/5">
        💡 本照片已自動進行向量與點陣雙重高畫質等比例縮放，完美適應您目前的螢幕尺寸及視窗解析度。
      </p>
      </div>
    </ModalErrorBoundary>
  );
};

export interface TakeoutCheckoutOverride {
  customerName: string;
  phone: string;
  pickupDate: string;
  pickupTime: string;
}

export interface CustomerTakeoutModalProps {
  showTakeoutFormModal: boolean;
  setShowTakeoutFormModal: (val: boolean) => void;
  takeoutCustomerName: string;
  setTakeoutCustomerName: (val: string) => void;
  takeoutPhone: string;
  setTakeoutPhone: (val: string) => void;
  takeoutPickupDate: string;
  setTakeoutPickupDate: (val: string) => void;
  takeoutPickupTime: string;
  setTakeoutPickupTime: (val: string) => void;
  takeoutTimeError: string | null;
  setTakeoutTimeError: (val: string | null) => void;
  operatingHours?: any[];
  restDays?: string[];
  servicePaused?: boolean;
  isCheckoutSubmitting: boolean;
  handleCheckout: (skipTakeoutCheck?: boolean, takeoutOverride?: TakeoutCheckoutOverride) => Promise<void>;
  setIsCartOpen?: (val: boolean) => void;
}

export const CustomerTakeoutModal: React.FC<CustomerTakeoutModalProps> = ({
  showTakeoutFormModal,
  setShowTakeoutFormModal,
  takeoutCustomerName,
  setTakeoutCustomerName,
  takeoutPhone,
  setTakeoutPhone,
  takeoutPickupDate,
  setTakeoutPickupDate,
  takeoutPickupTime,
  setTakeoutPickupTime,
  takeoutTimeError,
  setTakeoutTimeError,
  operatingHours = [],
  restDays = [],
  servicePaused = false,
  isCheckoutSubmitting,
  handleCheckout,
  setIsCartOpen,
}) => {
  useModalEscape(showTakeoutFormModal, () => {
    setShowTakeoutFormModal(false);
    if (setIsCartOpen) setIsCartOpen(true);
  });

  // SSOT pickup date & slot options in Asia/Taipei (UTC+8):
  // Handles 7-day rollover, restDays, overnight spillover, and 20-min prep buffer.
  const pickupOptions = useMemo(() => {
    if (!showTakeoutFormModal) return null;
    return getAvailableTakeoutPickupOptions(
      { operatingHours, restDays, servicePaused },
      Date.now(),
      { prepBufferMinutes: 20, stepMinutes: 15, maxLookaheadDays: 7 }
    );
  }, [showTakeoutFormModal, operatingHours, restDays, servicePaused]);

  const availableDays = pickupOptions?.days ?? [];
  const selectedDayOption = useMemo(() => {
    if (availableDays.length === 0) return null;
    return availableDays.find((d) => d.date === takeoutPickupDate) || availableDays[0];
  }, [availableDays, takeoutPickupDate]);

  useEffect(() => {
    if (!showTakeoutFormModal || !pickupOptions) return;
    if (pickupOptions.days.length === 0) {
      if (takeoutPickupDate) setTakeoutPickupDate('');
      if (takeoutPickupTime) setTakeoutPickupTime('');
      return;
    }

    const matchedDay = pickupOptions.days.find((d) => d.date === takeoutPickupDate) || pickupOptions.days[0];
    if (matchedDay.date !== takeoutPickupDate) {
      setTakeoutPickupDate(matchedDay.date);
    }
    if (!matchedDay.times.includes(takeoutPickupTime)) {
      setTakeoutPickupTime(matchedDay.times[0] || '');
    }
  }, [
    showTakeoutFormModal,
    pickupOptions,
    takeoutPickupDate,
    takeoutPickupTime,
    setTakeoutPickupDate,
    setTakeoutPickupTime,
  ]);

  if (!showTakeoutFormModal || !pickupOptions) return null;

  const hasAvailableSlots = availableDays.length > 0 && Boolean(selectedDayOption && selectedDayOption.slots.length > 0);
  const rolledOverFromToday = hasAvailableSlots && !availableDays[0].isToday;

  return (
    <ModalErrorBoundary onClose={() => setShowTakeoutFormModal(false)}>
      <div 
        role="dialog" aria-modal="true"
        className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[60] flex items-center justify-center p-4 overflow-y-auto animate-fadeIn"
      >
      <div className="bg-[#121824] border border-blue-500/25 rounded-2xl w-full max-w-md shadow-2xl relative overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-4 border-b border-blue-500/20 bg-black/20 shrink-0">
          <h3 className="text-base font-black text-white flex items-center gap-2">
            <span className="text-xl">🥡</span> 外帶訂單資料填寫
          </h3>
          <p className="text-zinc-400 text-xs mt-1">
            為了提供您最好的餐點品質，請留下聯絡資訊與營業時間內之預計取餐日期與時間。
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmedName = takeoutCustomerName.trim();
            if (!trimmedName) {
              setTakeoutTimeError('請輸入有效的顧客姓名 (Customer Name)');
              return;
            }
            if (trimmedName !== takeoutCustomerName) {
              setTakeoutCustomerName(trimmedName);
            }

            const cleanPhone = sanitizePhoneDigits(takeoutPhone, 10);
            if (!isValidTaiwanPhone(cleanPhone)) {
              setTakeoutTimeError(TAIWAN_PHONE_ERROR_MSG);
              return;
            }

            if (!hasAvailableSlots || !selectedDayOption) {
              setTakeoutTimeError('目前暫無可預約取餐之營業時段，請稍後再試或洽詢現場人員');
              return;
            }

            const effectiveDate = selectedDayOption.date;
            const effectiveTime = selectedDayOption.times.includes(takeoutPickupTime)
              ? takeoutPickupTime
              : selectedDayOption.times[0] || '';

            const validation = validateTakeoutPickupTime(
              { operatingHours, restDays, servicePaused },
              effectiveTime,
              {
                pickupDate: effectiveDate,
                prepBufferMinutes: 20,
                graceMinutes: 0,
                maxLookaheadDays: 7,
              }
            );

            if (!validation.isValid) {
              setTakeoutTimeError(validation.error || '取餐時間必須對齊餐廳一般營業時間');
              return;
            }

            const resolvedDate = validation.resolvedDate || effectiveDate;
            const resolvedTime = validation.resolvedTime || effectiveTime;
            setTakeoutPickupDate(resolvedDate);
            setTakeoutPickupTime(resolvedTime);
            setTakeoutTimeError(null);
            setShowTakeoutFormModal(false);
            handleCheckout(true, {
              customerName: trimmedName,
              phone: cleanPhone,
              pickupDate: resolvedDate,
              pickupTime: resolvedTime,
            });
          }}
          className="flex flex-col flex-1 min-h-0"
        >
          <div className="p-4 space-y-4 overflow-y-auto flex-1">
            {/* 顧客姓名 */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-blue-300 block">
                顧客姓名 Customer Name <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                value={takeoutCustomerName}
                onChange={(e) => {
                  setTakeoutCustomerName(e.target.value);
                  setTakeoutTimeError(null);
                }}
                placeholder="請輸入您的姓名 (Name)"
                className="w-full bg-black/40 border border-blue-500/20 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500/50 transition-colors"
              />
            </div>

            {/* 聯絡電話 */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-blue-300 block">
                聯絡電話 Phone Number <span className="text-rose-400">*</span>
              </label>
              <input
                type="tel"
                required
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={10}
                value={takeoutPhone}
                onChange={(e) => {
                  const clean = sanitizePhoneDigits(e.target.value, 10);
                  setTakeoutPhone(clean);
                  setTakeoutTimeError(null);
                }}
                placeholder="例如: 0912345678 或 0223456789"
                className="w-full bg-black/40 border border-blue-500/20 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500/50 transition-colors font-mono"
              />
              <p className="text-[10px] text-zinc-400">
                僅限輸入阿拉伯數字：手機需 10 碼 (09開頭) / 市話需 9~10 碼 (02~08開頭)
              </p>
            </div>

            {/* 預計取餐日期與時間（SSOT 對齊餐廳營業時間） */}
            {hasAvailableSlots && selectedDayOption ? (
              <div className="space-y-3">
                {rolledOverFromToday && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
                    {pickupOptions.isTodayRestDay
                      ? '📅 今日為店家特休日，已自動為您順延至最近可取餐營業日。'
                      : '⏰ 目前已過今日可點餐取餐時段，已自動為您順延至最近營業日。'}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="takeout-pickup-date-select"
                    className="text-[11px] font-bold text-blue-300 block"
                  >
                    預計取餐日期 Pickup Date <span className="text-rose-400">*</span>
                  </label>
                  <select
                    id="takeout-pickup-date-select"
                    required
                    value={selectedDayOption.date}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setTakeoutPickupDate(nextDate);
                      const nextDay = availableDays.find((d) => d.date === nextDate);
                      if (nextDay && !nextDay.times.includes(takeoutPickupTime)) {
                        setTakeoutPickupTime(nextDay.times[0] || '');
                      }
                      setTakeoutTimeError(null);
                    }}
                    className="w-full bg-black/40 border border-blue-500/20 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500/50 transition-colors font-mono"
                  >
                    {availableDays.map((day) => (
                      <option key={day.date} value={day.date} className="bg-zinc-900 text-white">
                        {formatPickupDateLabel(day)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="takeout-pickup-time-select"
                    className="text-[11px] font-bold text-blue-300 block"
                  >
                    預計取餐時間 Pickup Time <span className="text-rose-400">*</span>
                  </label>
                  <select
                    id="takeout-pickup-time-select"
                    required
                    value={
                      selectedDayOption.times.includes(takeoutPickupTime)
                        ? takeoutPickupTime
                        : selectedDayOption.times[0] || ''
                    }
                    onChange={(e) => {
                      setTakeoutPickupTime(e.target.value);
                      setTakeoutTimeError(null);
                    }}
                    className="w-full bg-black/40 border border-blue-500/20 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500/50 transition-colors font-mono"
                  >
                    {selectedDayOption.slots.map((slot) => (
                      <option key={slot.time} value={slot.time} className="bg-zinc-900 text-white">
                        {slot.isOvernightSpillover ? `${slot.time} (凌晨營業)` : slot.time}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3 text-xs text-rose-200 leading-relaxed">
                {pickupOptions.isServicePaused
                  ? '⚠️ 目前店家暫停接單中，暫時無法預約外帶取餐，請稍後再試。'
                  : '⚠️ 未來 7 日內暫無開放一般外帶取餐之營業時段，請洽詢現場工作人員。'}
              </div>
            )}

            {takeoutTimeError && (
              <p className="text-[11px] text-rose-400 font-bold mt-1 animate-pulse">
                {takeoutTimeError}
              </p>
            )}
            <p className="text-[10px] text-amber-300/80 italic mt-1">
              ※ 餐點皆為現點現做，約需 20~30 分鐘備餐，取餐時段已自動對齊餐廳營業時間。
            </p>
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-white/10 bg-zinc-950 flex justify-end items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowTakeoutFormModal(false);
                if (setIsCartOpen) setIsCartOpen(true);
              }}
              className="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold rounded-xl transition cursor-pointer text-xs"
            >
              返回修改訂單
            </button>
            <button
              type="submit"
              disabled={isCheckoutSubmitting || !hasAvailableSlots}
              className={`px-6 py-2.5 font-black rounded-xl transition flex items-center gap-2 text-xs ${
                isCheckoutSubmitting || !hasAvailableSlots
                  ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed opacity-60'
                  : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white cursor-pointer shadow-lg shadow-blue-500/20 active:scale-95'
              }`}
            >
              {isCheckoutSubmitting ? '傳送中...' : '確認並送出訂單'}
            </button>
          </div>
        </form>
      </div>
      </div>
    </ModalErrorBoundary>
  );
};
