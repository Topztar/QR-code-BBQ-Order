import React, { useState } from 'react';
import { Settings, X, AlertTriangle } from 'lucide-react';
import { MenuItem, Category, Ingredient, Language } from '../../../types';
import { getLocalizedText } from '../../../utils/i18n';
import {
  isVirtualAccountingCategory,
  isVirtualAccountingMenuItem,
} from '@sabay/shared';

export interface KdsMenuInventoryCardProps {
  categories: Category[];
  menuItems: MenuItem[];
  ingredients: Ingredient[];
  currentLang: Language;
  onToggleMenuItemAvailability?: (id: string) => Promise<void>;
  onAdjustIngredientStock?: (
    ingredientId: string,
    quantityChanged: number,
    note: string
  ) => Promise<void>;
}

export const KdsMenuInventoryCard: React.FC<KdsMenuInventoryCardProps> = ({
  categories,
  menuItems,
  ingredients,
  currentLang,
  onToggleMenuItemAvailability,
  onAdjustIngredientStock,
}) => {
  const [kdsActiveTab, setKdsActiveTab] = useState<'menu' | 'ingredients'>('menu');
  const [kdsSelectedCategory, setKdsSelectedCategory] = useState('all');
  const [kdsMenuSearch, setKdsMenuSearch] = useState('');
  const [togglingMenuId, setTogglingMenuId] = useState<string | null>(null);
  const [adjustingIngredientId, setAdjustingIngredientId] = useState<string | null>(null);
  const [ingredientManualQty, setIngredientManualQty] = useState<Record<string, string>>({});

  return (
    <div
      className="bg-[#161616] border border-white/10 text-white rounded-xl p-5 shadow-lg space-y-4"
      id="kds-quick-controller-card"
    >
      <div className="border-b border-white/10 pb-3 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Settings className="text-[#E5B453] shrink-0 font-bold animate-spin-slow" size={18} />
          <div className="text-left font-sans">
            <span className="text-[10px] text-[#E5B453] font-bold block uppercase tracking-widest">
              KDS Operations
            </span>
            <span className="text-xs font-black text-white">即時營運及供應鏈控制</span>
          </div>
        </div>
        <div className="flex bg-black/45 p-0.5 rounded-lg border border-white/5 font-sans">
          <button
            type="button"
            onClick={() => setKdsActiveTab('menu')}
            className={`px-2 py-1 rounded text-[10px] font-black transition cursor-pointer select-none active:scale-95 ${
              kdsActiveTab === 'menu'
                ? 'bg-[#E5B453] text-[#0F0F0F]'
                : 'text-zinc-500 hover:text-white'
            }`}
          >
            品項沽清
          </button>
          <button
            type="button"
            onClick={() => setKdsActiveTab('ingredients')}
            className={`px-2 py-1 rounded text-[10px] font-black transition cursor-pointer select-none active:scale-95 ${
              kdsActiveTab === 'ingredients'
                ? 'bg-[#E5B453] text-[#0F0F0F]'
                : 'text-zinc-500 hover:text-white'
            }`}
          >
            即時庫存
          </button>
        </div>
      </div>

      {kdsActiveTab === 'menu' ? (
        <div className="space-y-3.5 font-sans">
          <div className="flex gap-1.5 flex-col">
            <div className="flex gap-1.5 overflow-x-auto pb-1 max-w-full">
              <button
                type="button"
                onClick={() => setKdsSelectedCategory('all')}
                className={`px-2 py-0.5 rounded text-[10px] whitespace-nowrap font-bold transition border cursor-pointer select-none active:scale-95 ${
                  kdsSelectedCategory === 'all'
                    ? 'bg-[#E5B453]/20 text-[#E5B453] border-[#E5B453]/40'
                    : 'bg-transparent text-zinc-400 border-white/10 hover:text-white'
                }`}
              >
                全部品項
              </button>
              {categories
                .filter((cat) => !isVirtualAccountingCategory(cat))
                .map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setKdsSelectedCategory(cat.id)}
                    className={`px-2 py-0.5 rounded text-[10px] whitespace-nowrap font-bold transition border cursor-pointer select-none active:scale-95 ${
                      kdsSelectedCategory === cat.id
                        ? 'bg-[#E5B453]/20 text-[#E5B453] border-[#E5B453]/40'
                        : 'bg-transparent text-zinc-400 border-white/10 hover:text-white'
                    }`}
                  >
                    {getLocalizedText(cat.name, currentLang) || cat.id}
                  </button>
                ))}
            </div>
            <div className="relative">
              <input
                type="text"
                value={kdsMenuSearch}
                onChange={(e) => setKdsMenuSearch(e.target.value)}
                placeholder="搜尋大廚備料 / 菜名..."
                className="w-full bg-black/45 border border-white/10 text-white rounded-lg px-2.5 py-1.5 text-[11px] focus:outline-none focus:border-[#E5B453]/60 pr-7"
              />
              {kdsMenuSearch && (
                <button
                  type="button"
                  onClick={() => setKdsMenuSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
            {menuItems
              .filter((item) => {
                if (isVirtualAccountingMenuItem(item, categories)) return false;
                const matchesCategory =
                  kdsSelectedCategory === 'all' || item.category === kdsSelectedCategory;
                const matchesSearch =
                  !kdsMenuSearch ||
                  getLocalizedText(item.name, 'zh')
                    .toLowerCase()
                    .includes(kdsMenuSearch.toLowerCase()) ||
                  (getLocalizedText(item.name, 'en') &&
                    getLocalizedText(item.name, 'en')
                      .toLowerCase()
                      .includes(kdsMenuSearch.toLowerCase()));
                return matchesCategory && matchesSearch;
              })
              .map((item) => (
                <div
                  key={item.id}
                  className="p-2 rounded-lg bg-black/25 hover:bg-black/45 border border-white/5 flex items-center justify-between text-xs transition"
                >
                  <div className="text-left flex-1 min-w-0 mr-2">
                    <p className="font-bold text-white truncate text-[11px]">
                      {getLocalizedText(item.name, 'zh')}
                    </p>
                    <p className="text-[9px] text-zinc-500 font-mono truncate">ID: {item.id}</p>
                  </div>
                  <div className="flex items-center space-x-1.5 shrink-0">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-black shrink-0 ${
                        item.available
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                      }`}
                    >
                      {item.available ? '販售' : '沽清'}
                    </span>
                    {onToggleMenuItemAvailability && (
                      <button
                        type="button"
                        disabled={togglingMenuId === item.id}
                        onClick={async () => {
                          try {
                            setTogglingMenuId(item.id);
                            await onToggleMenuItemAvailability(item.id);
                          } catch (err) {
                            console.error(err);
                          } finally {
                            setTogglingMenuId(null);
                          }
                        }}
                        className={`px-2 py-1 rounded text-[9px] font-bold border transition select-none active:scale-95 disabled:opacity-50 cursor-pointer ${
                          item.available
                            ? 'bg-amber-500/10 text-amber-300 border-amber-500/20 hover:bg-amber-500/25'
                            : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/25'
                        }`}
                      >
                        {item.available ? '下架' : '上架'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      ) : (
        <div className="space-y-3.5 font-sans">
          <div className="space-y-1.5 max-h-[350px] overflow-y-auto pr-1">
            {ingredients.map((ig) => {
              const isWarning = ig.stock <= ig.minThreshold;
              const manualVal = ingredientManualQty[ig.id] ?? '';
              return (
                <div
                  key={ig.id}
                  className={`p-2 rounded-lg bg-black/25 border flex flex-col space-y-2 text-xs transition ${
                    isWarning ? 'border-rose-500/20 bg-rose-500/5' : 'border-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="text-left min-w-0">
                      <p className="font-bold text-white text-[11px] flex items-center gap-1">
                        <span>{getLocalizedText(ig.name, 'zh')}</span>
                        {isWarning && (
                          <span className="text-[9px] text-rose-400 font-extrabold flex items-center gap-0.5 shrink-0 bg-rose-500/10 px-1 rounded border border-rose-500/15">
                            <AlertTriangle size={9} />
                            告警
                          </span>
                        )}
                      </p>
                      <p className="text-[9px] text-zinc-500 font-mono">
                        剩餘:{' '}
                        <b
                          className={`font-semibold ${
                            isWarning ? 'text-rose-400' : 'text-zinc-300'
                          }`}
                        >
                          {ig.stock}
                        </b>{' '}
                        {ig.unit} / 門檻: {ig.minThreshold}
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-1 items-center justify-between">
                    <div className="flex items-center space-x-1 shrink-0 font-mono">
                      {[
                        { delta: -10, label: '-10', note: 'KDS螢幕快捷調減 -10', cls: 'bg-zinc-800 hover:bg-zinc-750 text-white/90 w-7' },
                        { delta: -1, label: '-1', note: 'KDS螢幕快捷調減 -1', cls: 'bg-zinc-800 hover:bg-zinc-750 text-white/90 w-6' },
                        { delta: 1, label: '+1', note: 'KDS螢幕快捷調增 +1', cls: 'bg-zinc-850 hover:bg-zinc-800 text-[#E5B453] w-6' },
                        { delta: 10, label: '+10', note: 'KDS螢幕快捷調增 +10', cls: 'bg-zinc-850 hover:bg-zinc-800 text-[#E5B453] w-7' },
                      ].map((btn) => (
                        <button
                          key={btn.label}
                          type="button"
                          disabled={adjustingIngredientId === ig.id}
                          onClick={async () => {
                            if (onAdjustIngredientStock) {
                              setAdjustingIngredientId(ig.id);
                              await onAdjustIngredientStock(ig.id, btn.delta, btn.note);
                              setAdjustingIngredientId(null);
                            }
                          }}
                          className={`${btn.cls} text-[10px] h-6 rounded flex items-center justify-center font-bold transition select-none active:scale-90 cursor-pointer disabled:opacity-40`}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center space-x-1 flex-1 max-w-[105px]">
                      <input
                        type="text"
                        value={manualVal}
                        onChange={(e) =>
                          setIngredientManualQty({
                            ...ingredientManualQty,
                            [ig.id]: e.target.value,
                          })
                        }
                        placeholder="自訂"
                        className="bg-black/65 border border-white/10 text-white font-mono text-[10px] rounded px-1.5 py-1 w-full text-center focus:outline-none focus:border-[#E5B453]"
                      />
                      <button
                        type="button"
                        disabled={adjustingIngredientId === ig.id || !manualVal}
                        onClick={async () => {
                          const parsed = parseFloat(manualVal);
                          if (isNaN(parsed)) return;
                          if (onAdjustIngredientStock) {
                            setAdjustingIngredientId(ig.id);
                            await onAdjustIngredientStock(
                              ig.id,
                              parsed,
                              `KDS螢幕自訂異動盤庫 (${parsed > 0 ? '+' : ''}${parsed})`
                            );
                            setIngredientManualQty({ ...ingredientManualQty, [ig.id]: '' });
                            setAdjustingIngredientId(null);
                          }
                        }}
                        className="bg-[#E5B453] hover:bg-amber-400 text-black font-black text-[9px] w-7 h-6 rounded flex items-center justify-center transition active:scale-[0.85] disabled:opacity-40 cursor-pointer"
                      >
                        OK
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
