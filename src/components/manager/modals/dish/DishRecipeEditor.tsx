import React from 'react';
import { Ingredient } from '../../../../types';
import { getLocalizedText } from '../../../../utils/i18n';

export interface DishRecipeEditorProps {
  ingredients: Ingredient[];
  itemRecipe: { ingredientId: string; amount: number }[];
  setItemRecipe: React.Dispatch<React.SetStateAction<{ ingredientId: string; amount: number }[]>>;
  newRecipeIngId: string;
  setNewRecipeIngId: (id: string) => void;
  newRecipeAmount: string;
  setNewRecipeAmount: (amt: string) => void;
}

export const DishRecipeEditor: React.FC<DishRecipeEditorProps> = ({
  ingredients,
  itemRecipe,
  setItemRecipe,
  newRecipeIngId,
  setNewRecipeIngId,
  newRecipeAmount,
  setNewRecipeAmount,
}) => {
  return (
    <div className="space-y-2 border-t border-white/10 pt-3">
      <label className="text-amber-400 font-bold block text-[11px] tracking-wider uppercase">
        🍱 餐點原料扣減配比設定 (Ingredient Recipe Link Ratios)
      </label>
      <p className="text-[10px] text-zinc-500 italic">
        當此餐點被點購時，系統將依據此處設定的比例自動精準扣減原料庫存。不設定則使用系統依品名/特徵自動推算规则。
      </p>

      <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
        {itemRecipe.length === 0 ? (
          <div className="text-[10px] text-zinc-400 bg-amber-500/5 p-2 rounded-lg border border-amber-500/10">
            ⚠️ 目前未額外指定配比（點餐時，系統將自動以品類名、辣度、海鮮或牛肉等常規規則進行扣減）。
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-1.5">
            {itemRecipe.map((rec, idx) => {
              const ing = ingredients.find((i) => i.id === rec.ingredientId);
              return (
                <div
                  key={rec.ingredientId}
                  className="flex items-center justify-between bg-white/5 px-2.5 py-1.5 rounded-lg border border-white/10 text-[11px]"
                >
                  <span className="font-bold text-white/90">
                    {ing ? `${getLocalizedText(ing.name, 'zh')} (${ing.id})` : `未知材料 (${rec.ingredientId})`}
                  </span>
                  <div className="flex items-center space-x-2.5">
                    <span className="font-mono text-emerald-400 font-bold">
                      {rec.amount} {ing?.unit || '單位'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setItemRecipe(itemRecipe.filter((_, i) => i !== idx))}
                      className="text-rose-400 hover:text-rose-300 font-bold active:scale-90 transition cursor-pointer px-1.5 py-0.5 rounded hover:bg-rose-500/10"
                    >
                      移除
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center space-x-2 bg-black/40 p-2 rounded-xl border border-white/5 mt-1.5">
        <div className="flex-1">
          <select
            value={newRecipeIngId}
            onChange={(e) => setNewRecipeIngId(e.target.value)}
            className="w-full bg-[#222222] border border-white/10 rounded px-2.5 py-1 text-white text-[11px]"
          >
            <option value="">選擇要連動的原料...</option>
            {ingredients.map((ing) => (
              <option key={ing.id} value={ing.id}>
                {getLocalizedText(ing.name, 'zh')} (目前庫存: {ing.stock} {ing.unit})
              </option>
            ))}
          </select>
        </div>
        <div className="w-20 relative">
          <input
            type="number"
            step="any"
            placeholder="份數"
            value={newRecipeAmount}
            onChange={(e) => setNewRecipeAmount(e.target.value)}
            className="w-full bg-[#222222] border border-white/10 rounded px-2 py-1 text-white font-mono text-[11px]"
            min="0.001"
          />
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] text-zinc-500">
            {ingredients.find((i) => i.id === newRecipeIngId)?.unit || ''}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!newRecipeIngId) {
              alert('請選擇原料項目！');
              return;
            }
            const amount = parseFloat(newRecipeAmount);
            if (isNaN(amount) || amount <= 0) {
              alert('量值必須大於 0 ！');
              return;
            }
            if (itemRecipe.some((ir) => ir.ingredientId === newRecipeIngId)) {
              alert('此原料已在配比列表中！如需調整，請先移除後再新增。');
              return;
            }
            setItemRecipe([...itemRecipe, { ingredientId: newRecipeIngId, amount }]);
            setNewRecipeIngId('');
            setNewRecipeAmount('1');
          }}
          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded text-[11px] active:scale-95 transition cursor-pointer shadow"
        >
          ➕ 連動
        </button>
      </div>
    </div>
  );
};
