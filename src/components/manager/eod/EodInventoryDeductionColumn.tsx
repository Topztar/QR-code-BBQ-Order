import React from 'react';
import { Ingredient } from '../../../types';
import { getLocalizedText } from '../../../utils/i18n';

export interface EodInventoryDeductionColumnProps {
  ingredients: Ingredient[];
  calculatedDeductions: Record<string, number>;
  isToday: boolean;
  eodSelectedDate: string;
  isDeducting: boolean;
  isEodDeductedForDate: boolean;
  onPerformDeduction: () => void;
}

export const EodInventoryDeductionColumn: React.FC<EodInventoryDeductionColumnProps> = ({
  ingredients,
  calculatedDeductions,
  isToday,
  eodSelectedDate,
  isDeducting,
  isEodDeductedForDate,
  onPerformDeduction,
}) => {
  const dateLabel = isToday ? '今日' : eodSelectedDate;
  return (
    <div className="bg-black/20 border border-white/5 rounded-xl p-4 space-y-4">
      <div className="space-y-0.5 border-b border-white/5 pb-2">
        <h5 className="font-bold text-xs text-white uppercase tracking-wider">
          📦 連動「數據庫存」{dateLabel} 配餐配銷扣減
        </h5>
        <p className="text-[10px] text-zinc-500">
          系統即時比對 {dateLabel} 已收款餐品之食材配方，模擬計算當日營業流失的理論庫存量。
        </p>
      </div>

      <div className="space-y-2.5 text-xs text-zinc-300">
        <div className="bg-zinc-900/60 p-3 rounded-lg border border-white/5 space-y-1.5 max-h-72 overflow-y-auto">
          {ingredients.map((ig) => {
            const consumption = calculatedDeductions[ig.id] || 0;
            const isWarning = ig.stock - consumption <= ig.minThreshold;
            return (
              <div key={ig.id} className="flex justify-between items-center border-b border-white/5 pb-1">
                <span>{getLocalizedText(ig.name, 'zh')}</span>
                <div className="text-right font-mono text-[11px]">
                  <span className="text-zinc-500">{isToday ? '今日' : '當日'}應扣: </span>
                  <span className="text-amber-400 font-bold pr-2">
                    {consumption} {ig.unit}
                  </span>
                  <span className="text-zinc-500">預估剩餘: </span>
                  <span className={isWarning ? 'text-rose-400 font-black' : 'text-zinc-300'}>
                    {Math.max(0, Math.round((ig.stock - consumption) * 100) / 100)} {ig.unit}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          disabled={isDeducting || isEodDeductedForDate}
          onClick={onPerformDeduction}
          className={`w-full py-2.5 font-black rounded-lg text-xs tracking-wider transition uppercase text-center shadow-lg ${
            isEodDeductedForDate
              ? 'bg-emerald-900/40 border border-emerald-500/30 text-emerald-300 cursor-not-allowed'
              : 'bg-amber-500 hover:bg-amber-400 text-black active:scale-95 cursor-pointer'
          }`}
        >
          {isEodDeductedForDate
            ? `✅ 當日配銷庫存已核銷完畢 (${eodSelectedDate})`
            : isDeducting
              ? '⏳ 正在同步核銷配方庫存...'
              : '📊 連動扣減：一鍵對應「數據庫存」扣位'}
        </button>
      </div>
    </div>
  );
};
