import React, { useState, useEffect, useRef } from 'react';

export interface MinSpendCardProps {
  minSpend: number;
  onUpdateMinSpend?: (spend: number) => Promise<{ success: boolean; error?: string }>;
}

export const MinSpendCard: React.FC<MinSpendCardProps> = ({ minSpend, onUpdateMinSpend }) => {
  const [tempMinSpend, setTempMinSpend] = useState<number>(minSpend);
  const [minSpendSaveError, setMinSpendSaveError] = useState<string | null>(null);
  const [minSpendSaveSuccess, setMinSpendSaveSuccess] = useState<string | null>(null);
  const prevMinSpendRef = useRef<number>(minSpend);

  useEffect(() => {
    if (minSpend !== prevMinSpendRef.current) {
      setTempMinSpend(minSpend);
      prevMinSpendRef.current = minSpend;
    }
  }, [minSpend]);

  const handleSaveMinSpend = async () => {
    setMinSpendSaveError(null);
    setMinSpendSaveSuccess(null);
    if (onUpdateMinSpend) {
      const res = await onUpdateMinSpend(tempMinSpend);
      if (res.success) {
        setMinSpendSaveSuccess('低消門檻已成功更新！');
        prevMinSpendRef.current = tempMinSpend;
      } else {
        setMinSpendSaveError(res.error || '無法更新狀態');
      }
    }
  };

  return (
    <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4 font-sans">
      <div className="border-b border-white/5 pb-2">
        <span className="text-[10px] font-bold text-[#E5B453] tracking-widest block uppercase">
          內用點餐控制與消費門檻
        </span>
        <h4 className="font-bold text-sm mt-0.5">內用每人低消限制 Dine-in Min Spend Setting</h4>
      </div>
      <div className="space-y-3 text-xs">
        {minSpendSaveError && (
          <div className="p-2 bg-rose-500/10 text-rose-400 text-[11px] font-bold rounded-lg">
            ⚠️ {minSpendSaveError}
          </div>
        )}
        {minSpendSaveSuccess && (
          <div className="p-2 bg-emerald-500/10 text-emerald-400 text-[11px] font-bold rounded-lg">
            🎯 {minSpendSaveSuccess}
          </div>
        )}
        <div className="space-y-1">
          <label className="text-zinc-400 block">當前每人最低消費金額 (NT$)</label>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={tempMinSpend}
            onChange={(e) =>
              setTempMinSpend(Math.max(0, parseInt(e.target.value.replace(/\D/g, ''), 10) || 0))
            }
            className="w-full bg-black border border-white/10 rounded-lg px-2.5 py-1.5 font-mono text-center text-white tracking-wide text-sm"
            placeholder="例如: 200"
          />
        </div>
        <button
          type="button"
          onClick={handleSaveMinSpend}
          className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-lg active:scale-95 cursor-pointer text-[12px] shadow-sm tracking-wide transition"
        >
          💾 儲存低消限制門檻 Settings
        </button>
      </div>
    </div>
  );
};
