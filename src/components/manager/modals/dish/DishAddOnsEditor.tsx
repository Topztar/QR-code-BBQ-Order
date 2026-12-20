import React from 'react';
import { getLocalizedText } from '../../../../utils/i18n';

export interface DishAddOnsEditorProps {
  customAddOns: any[];
  setCustomAddOns: React.Dispatch<React.SetStateAction<any[]>>;
  globalRules: any[];
}

export const DishAddOnsEditor: React.FC<DishAddOnsEditorProps> = ({
  customAddOns,
  setCustomAddOns,
  globalRules,
}) => {
  const safeGlobalRules = Array.isArray(globalRules) ? globalRules : [];

  return (
    <div className="space-y-2 border-t border-white/10 pt-3">
      <label className="text-amber-400 font-bold block text-[11px] tracking-wider uppercase">
        可自訂單品附加選項 Custom Extra Add-Ons
      </label>
      <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
        {customAddOns.length === 0 ? (
          <p className="text-[10px] text-zinc-500 italic">
            目前無自訂附加選項 (可使用下方控制列添加專屬加料或客製配件如: 加蛋, 加肉)
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-1.5">
            {customAddOns.map((opt, idx) => (
              <div
                key={opt.id || `${getLocalizedText(opt.name, 'zh')}-${opt.price}-${idx}`}
                className="flex items-center justify-between bg-white/5 px-2.5 py-2 rounded-lg border border-white/10 text-[11px]"
              >
                <span className="font-bold text-white/90">{getLocalizedText(opt.name, 'zh')}</span>
                <div className="flex items-center space-x-2.5">
                  <span className="font-mono text-[#E5B453] font-bold">+NT$ {opt.price}</span>
                  <button
                    type="button"
                    onClick={() => setCustomAddOns(customAddOns.filter((_, i) => i !== idx))}
                    className="text-rose-400 hover:text-rose-300 font-bold active:scale-90 transition cursor-pointer px-1.5 py-0.5 rounded hover:bg-rose-500/10"
                  >
                    移除
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {safeGlobalRules.length > 0 && (
        <div className="space-y-1">
          <span className="text-[10px] text-zinc-500 block">
            💡 快速點選匯入全域客製選項規則 (Quick Import Global Rules)：
          </span>
          <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto bg-[#0C0C0C] p-1.5 rounded-lg border border-white/5">
            {safeGlobalRules.map((gr) => {
              const isAdded = customAddOns.some(
                (o) => getLocalizedText(o.name, 'zh') === getLocalizedText(gr.name, 'zh')
              );
              return (
                <button
                  key={`quick-${gr.id}`}
                  type="button"
                  disabled={isAdded}
                  onClick={() => {
                    const newOption = {
                      id: `addon-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                      name: gr.name,
                      price: gr.price,
                    };
                    setCustomAddOns([...customAddOns, newOption]);
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] transition font-semibold flex items-center space-x-1 border ${
                    isAdded
                      ? 'bg-zinc-800/40 border-zinc-700/20 text-zinc-600 cursor-not-allowed'
                      : 'bg-[#E5B453]/10 hover:bg-[#E5B453]/20 border-[#E5B453]/30 text-[#E5B453] cursor-pointer'
                  }`}
                >
                  <span>
                    {gr.name} (+${gr.price})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center space-x-2 bg-black/40 p-2 rounded-xl border border-white/5 mt-1.5">
        <input
          type="text"
          id="new-opt-name"
          placeholder="例如: 加蛋 Add Egg, 加倍肉"
          className="flex-1 bg-[#222222] border border-white/10 rounded px-2.5 py-1 text-white text-[11px]"
        />
        <input
          type="number"
          id="new-opt-price"
          placeholder="金額"
          className="w-16 bg-[#222222] border border-white/10 rounded px-2 py-1 text-white font-mono text-[11px]"
          min="0"
        />
        <button
          type="button"
          onClick={() => {
            const nameInput = document.getElementById('new-opt-name') as HTMLInputElement;
            const priceInput = document.getElementById('new-opt-price') as HTMLInputElement;
            if (!nameInput || !priceInput) return;
            const name = nameInput.value.trim();
            const price = parseInt(priceInput.value, 10) || 0;
            if (!name) {
              alert('請輸入選項名稱！');
              return;
            }
            const newOption = {
              id: `addon-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              name,
              price,
            };
            setCustomAddOns([...customAddOns, newOption]);
            nameInput.value = '';
            priceInput.value = '';
          }}
          className="px-3 py-1 bg-[#E5B453] hover:bg-amber-400 text-slate-900 font-extrabold rounded text-[11px] active:scale-95 transition cursor-pointer shadow"
        >
          ➕ 新增
        </button>
      </div>
    </div>
  );
};
