import React, { useState, useEffect, useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';

export interface OperatingHoursCardProps {
  operatingHours: any[];
  restDays: string[];
  onUpdateOperatingHours?: (
    hours: any[],
    days: string[]
  ) => Promise<{ success: boolean; error?: string }>;
}

const DAYS_OF_WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

export const OperatingHoursCard: React.FC<OperatingHoursCardProps> = ({
  operatingHours,
  restDays,
  onUpdateOperatingHours,
}) => {
  const [tempOperatingHours, setTempOperatingHours] = useState<any[]>(operatingHours);
  const [tempRestDays, setTempRestDays] = useState<string[]>(restDays);
  const [opHoursError, setOpHoursError] = useState<string | null>(null);
  const [opHoursSuccess, setOpHoursSuccess] = useState<string | null>(null);
  const prevOperatingHoursRef = useRef<string>(JSON.stringify(operatingHours));
  const prevRestDaysRef = useRef<string>(JSON.stringify(restDays));

  useEffect(() => {
    const currentStr = JSON.stringify(operatingHours);
    if (currentStr !== prevOperatingHoursRef.current) {
      setTempOperatingHours(operatingHours);
      prevOperatingHoursRef.current = currentStr;
    }
  }, [operatingHours]);

  useEffect(() => {
    const currentStr = JSON.stringify(restDays);
    if (currentStr !== prevRestDaysRef.current) {
      setTempRestDays(restDays);
      prevRestDaysRef.current = currentStr;
    }
  }, [restDays]);

  const handleSaveOperatingHoursLocal = async (updatedSlots: any[], updatedRestDays: string[]) => {
    setOpHoursError(null);
    setOpHoursSuccess(null);
    if (onUpdateOperatingHours) {
      const res = await onUpdateOperatingHours(updatedSlots, updatedRestDays);
      if (res.success) {
        setOpHoursSuccess('營業時間與公休日排程配置已成功儲存！');
        prevOperatingHoursRef.current = JSON.stringify(updatedSlots);
        prevRestDaysRef.current = JSON.stringify(updatedRestDays);
      } else {
        setOpHoursError(res.error || '儲存營業時間及公休設定失敗');
      }
    }
  };

  return (
    <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4 font-sans text-left md:col-span-2">
      <div className="border-b border-white/5 pb-2">
        <span className="text-[10px] font-bold text-[#E5B453] tracking-widest block uppercase">
          廚房供餐與點餐時間鎖定
        </span>
        <h4 className="font-bold text-sm mt-0.5">
          廚房接單時段設定 Kitchen Order Acceptance Hours (精確到分鐘)
        </h4>
      </div>
      <div className="space-y-4 text-xs select-none">
        {opHoursError && (
          <div className="p-2 bg-rose-500/10 text-rose-400 text-[11px] font-bold rounded-lg border border-rose-500/20">
            ⚠️ {opHoursError}
          </div>
        )}
        {opHoursSuccess && (
          <div className="p-2 bg-emerald-500/10 text-emerald-400 text-[11px] font-bold rounded-lg border border-emerald-500/20">
            🎯 {opHoursSuccess}
          </div>
        )}

        <p className="text-[11px] text-zinc-400 leading-normal">
          此設定控制「廚房接受顧客下單與供餐的時段」（例如 17:30 - 23:30，23:30 為最後點單 Last Call）。在接單時段內系統自動解鎖「顧客購物車」點餐權限；非接單時段顧客僅能「瀏覽菜單」。門市實體營業時間（例如 17:00 - 00:30）請於上方「顧客跑馬燈公告」填寫展示。
        </p>

        <div className="space-y-4">
          {tempOperatingHours.map((slot, idx) => (
            <div
              key={slot.id || `slot-${slot.name || idx}`}
              className="p-3 bg-black/40 border border-[#E5B453]/10 rounded-xl space-y-3 relative"
            >
              <div className="flex items-center justify-between">
                <input
                  type="text"
                  value={slot.name}
                  onChange={(e) => {
                    const updated = [...tempOperatingHours];
                    updated[idx] = { ...updated[idx], name: e.target.value };
                    setTempOperatingHours(updated);
                  }}
                  className="bg-transparent border-b border-white/10 hover:border-white/30 focus:border-[#E5B453] text-[12px] font-bold text-white focus:outline-none pb-0.5 w-[160px] truncate"
                />
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      const updated = [...tempOperatingHours];
                      updated[idx] = { ...updated[idx], isActive: !updated[idx].isActive };
                      setTempOperatingHours(updated);
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold transition ${
                      slot.isActive
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        : 'bg-zinc-800 text-zinc-500 border border-zinc-700/50'
                    }`}
                  >
                    {slot.isActive ? '● 啟用中 Open' : '○ 已關閉 Closed'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTempOperatingHours(tempOperatingHours.filter((_, sIdx) => sIdx !== idx))
                    }
                    className="p-1 hover:bg-rose-500/10 rounded text-rose-400"
                    title="刪除此時段"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-1 font-semibold">
                    開始時間 (HH:MM)
                  </label>
                  <input
                    type="time"
                    value={slot.start}
                    onChange={(e) => {
                      const updated = [...tempOperatingHours];
                      updated[idx] = { ...updated[idx], start: e.target.value };
                      setTempOperatingHours(updated);
                    }}
                    className="w-full bg-black/60 border border-white/10 rounded-lg px-2 py-1 font-mono text-center text-white focus:ring-1 focus:ring-[#E5B453] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-1 font-semibold">
                    結束時間 (HH:MM)
                  </label>
                  <input
                    type="time"
                    value={slot.end}
                    onChange={(e) => {
                      const updated = [...tempOperatingHours];
                      updated[idx] = { ...updated[idx], end: e.target.value };
                      setTempOperatingHours(updated);
                    }}
                    className="w-full bg-black/60 border border-white/10 rounded-lg px-2 py-1 font-mono text-center text-white focus:ring-1 focus:ring-[#E5B453] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] text-zinc-400 block font-semibold">星期重複設定</span>
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {DAYS_OF_WEEK_LABELS.map((label, dayNum) => {
                    const isSelected = slot.days ? slot.days.includes(dayNum) : false;
                    return (
                      <button
                        type="button"
                        key={dayNum}
                        onClick={() => {
                          const updated = [...tempOperatingHours];
                          let currentDays = slot.days ? [...slot.days] : [];
                          if (currentDays.includes(dayNum)) {
                            currentDays = currentDays.filter((d) => d !== dayNum);
                          } else {
                            currentDays.push(dayNum);
                            currentDays.sort((a, b) => a - b);
                          }
                          updated[idx] = { ...updated[idx], days: currentDays };
                          setTempOperatingHours(updated);
                        }}
                        className={`w-6 h-6 rounded-md text-[10px] font-bold flex items-center justify-center transition border ${
                          isSelected
                            ? 'bg-[#E5B453]/20 text-[#E5B453] border-[#E5B453]/40'
                            : 'bg-black/40 text-zinc-500 border-white/5 hover:border-white/10'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-white/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold text-zinc-300 block">時段模式與權限</span>
                  <span className="text-[10px] text-zinc-400 block leading-tight">
                    {slot.isReservableOnly
                      ? '🎟️【僅限預約】：營業時間外開放預約桌席，僅對已預約顧客開放點餐進場。'
                      : '🌐【一般營業】：開放現場與所有顧客自由進場與點餐。'}
                  </span>
                </div>
                <div className="inline-flex bg-black/60 p-1 rounded-xl border border-white/10 shrink-0 select-none">
                  <button
                    type="button"
                    onClick={() => {
                      const updated = [...tempOperatingHours];
                      updated[idx] = { ...updated[idx], isReservableOnly: false };
                      setTempOperatingHours(updated);
                    }}
                    className={`px-3 py-1 rounded-lg text-[10px] font-extrabold transition flex items-center gap-1 cursor-pointer ${
                      !slot.isReservableOnly
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                    title="切換為開放現場所有顧客之一般營業時段"
                  >
                    <span>🌐 一般營業</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const updated = [...tempOperatingHours];
                      updated[idx] = { ...updated[idx], isReservableOnly: true };
                      setTempOperatingHours(updated);
                    }}
                    className={`px-3 py-1 rounded-lg text-[10px] font-extrabold transition flex items-center gap-1 cursor-pointer ${
                      slot.isReservableOnly
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                    title="切換為僅供已預約顧客進場與點餐之預約專用時段"
                  >
                    <span>🎟️ 僅限預約</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-1 font-sans">
          <button
            type="button"
            onClick={() => {
              const newSlot = {
                id: `oh-manual-${Date.now()}`,
                name: `營業時段 ${tempOperatingHours.length + 1}`,
                start: '11:00',
                end: '14:30',
                days: [0, 1, 2, 3, 4, 5, 6],
                isActive: true,
                isReservableOnly: false,
              };
              setTempOperatingHours([...tempOperatingHours, newSlot]);
            }}
            className="flex-1 py-2 bg-zinc-800 hover:bg-zinc-750 text-white font-extrabold rounded-lg active:scale-95 cursor-pointer text-[11px] shadow-sm tracking-wide border border-white/10 flex items-center justify-center gap-1 transition"
          >
            <Plus size={13} />
            <span>新增一般營業時段</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const newSlot = {
                id: `oh-res-${Date.now()}`,
                name: `預約專用時段 ${tempOperatingHours.length + 1}`,
                start: '14:30',
                end: '17:30',
                days: [0, 1, 2, 3, 4, 5, 6],
                isActive: true,
                isReservableOnly: true,
              };
              setTempOperatingHours([...tempOperatingHours, newSlot]);
            }}
            className="flex-1 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-extrabold rounded-lg active:scale-95 cursor-pointer text-[11px] shadow-sm tracking-wide border border-amber-500/30 flex items-center justify-center gap-1 transition"
          >
            <Plus size={13} />
            <span>新增可預約時段 (營業時間外預約專用)</span>
          </button>
        </div>

        <div className="border-t border-white/5 pt-4 mt-2">
          <span className="text-[10px] font-bold text-[#E5B453] tracking-widest block uppercase mb-1">
            公休日 / 特殊店休設定 (Rest Days)
          </span>
          <p className="text-[11px] text-zinc-400 mb-2 leading-relaxed">
            在下方指定的日期，系統將會自動處於全天公休店休狀態 (鎖定點餐購物車)。您可以自訂任何日期，格式為 YYYY-MM-DD。
          </p>

          <div className="flex flex-wrap gap-1.5 mb-3">
            {tempRestDays.length === 0 ? (
              <span className="text-[11px] text-zinc-500 italic">
                目前無設定公休日 No scheduled rest days.
              </span>
            ) : (
              tempRestDays.map((dateStr, dIdx) => (
                <div
                  key={dateStr}
                  className="flex items-center gap-1.5 px-2 py-0.5 bg-rose-500/10 text-rose-400 border border-rose-500/25 rounded-md text-[11px] font-mono font-bold"
                >
                  <span>📅 {dateStr}</span>
                  <button
                    type="button"
                    onClick={() => setTempRestDays(tempRestDays.filter((_, idx) => idx !== dIdx))}
                    className="bg-transparent text-rose-400 hover:text-rose-200 ml-1 font-bold focus:outline-none cursor-pointer text-xs"
                  >
                    ×
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              id="new-rest-day-input"
              className="bg-[#121212] border border-white/15 rounded-lg px-2.5 py-1 text-xs text-white focus:ring-1 focus:ring-[#E5B453] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const el = document.getElementById('new-rest-day-input') as HTMLInputElement;
                if (el && el.value) {
                  const val = el.value.trim();
                  if (tempRestDays.includes(val)) {
                    alert('該公休日期已經存在於列表中！');
                    return;
                  }
                  setTempRestDays([...tempRestDays, val].sort());
                  el.value = '';
                } else {
                  alert('請先選擇有效的日期！');
                }
              }}
              className="bg-zinc-800 hover:bg-zinc-750 text-white font-extrabold px-3 py-1 rounded-lg text-xs tracking-wider transition active:scale-95 cursor-pointer border border-white/10"
            >
              + 新增此公休日期
            </button>
          </div>
        </div>

        <div className="pt-2 font-sans border-t border-white/5 mt-4">
          <button
            type="button"
            onClick={() => handleSaveOperatingHoursLocal(tempOperatingHours, tempRestDays)}
            className="w-full py-2.5 bg-[#E5B453] hover:bg-amber-400 text-[#0F0F0F] font-black rounded-lg active:scale-95 cursor-pointer text-[12px] shadow-md tracking-widest transition flex items-center justify-center gap-1 uppercase"
          >
            <span>💾 儲存營業時間與公休日配置</span>
          </button>
        </div>
      </div>
    </div>
  );
};
