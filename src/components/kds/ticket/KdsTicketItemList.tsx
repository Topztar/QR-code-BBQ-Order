import React from 'react';
import { Check, ChefHat } from 'lucide-react';
import { Order, MenuItem, Language } from '../../../types';
import { getLocalizedText } from '../../../utils/i18n';

export interface KdsTicketItemListProps {
  order: Order;
  menuItems: MenuItem[];
  currentLang: Language;
  t: (key: string) => string;
  selectedCategory: string;
  handleItemStatusToggle: (
    orderId: string,
    itemId: string,
    isCompleted: boolean,
    isPrepared: boolean
  ) => void;
}

export const KdsTicketItemList: React.FC<KdsTicketItemListProps> = ({
  order,
  menuItems,
  currentLang,
  t,
  selectedCategory,
  handleItemStatusToggle,
}) => {
  return (
    <div className="space-y-3.5">
      {order.items.map((it, idx) => {
        const menuItem = menuItems.find((mi) => mi.id === it.menuItemId);
        const isMatch =
          selectedCategory === 'all' || (menuItem && menuItem.category === selectedCategory);
        return (
          <div
            key={it.id || `${order.id}-${it.menuItemId}-${idx}`}
            className={`flex items-center justify-between border-b border-dashed border-white/5 pb-2.5 transition-all duration-200 gap-3 ${
              isMatch ? 'opacity-100' : 'opacity-20 scale-[0.98]'
            } ${
              it.isCompleted
                ? 'bg-emerald-950/15 px-2.5 py-1.5 rounded-lg border border-emerald-500/20'
                : it.isPrepared
                  ? 'bg-amber-950/20 px-2.5 py-1.5 rounded-lg border border-amber-500/25'
                  : ''
            }`}
          >
            <div className={`text-left flex-1 min-w-0 ${it.isCompleted ? 'opacity-40' : ''}`}>
              <span
                className={`font-bold text-white text-sm block ${
                  it.isCompleted ? 'line-through text-zinc-400' : ''
                }`}
              >
                {getLocalizedText(it.name, currentLang)}{' '}
                <strong className="text-[#E5B453] font-mono text-base">x {it.qty}</strong>{' '}
                {t('qtyPortion')}
                {!isMatch && (
                  <span className="ml-1.5 inline-block text-[9px] bg-zinc-800 text-zinc-500 font-medium px-1 rounded select-none">
                    非選定分區
                  </span>
                )}
              </span>

              <div className="flex flex-wrap gap-1 mt-1.5">
                <span
                  className={`text-[10px] font-semibold px-1 rounded font-mono border ${
                    it.customization?.spiciness === 1
                      ? 'bg-[#FF4D4D]/10 text-[#FF4D4D] border-[#FF4D4D]/20'
                      : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                  }`}
                >
                  {t('spicyPrefix')}:{' '}
                  {it.customization?.spiciness === 1 ? t('spicy') : t('notSpicy')}
                </span>
                {it.customization?.noodleType && (
                  <span className="bg-[#E5B453]/10 text-[#E5B453] border border-[#E5B453]/20 text-[10px] font-semibold px-1 rounded font-sans">
                    {t('noodlePrefix')}:{' '}
                    {it.customization.noodleType === 'rice-noodle'
                      ? t('riceNoodle')
                      : it.customization.noodleType === 'vermicelli'
                        ? t('vermicelli')
                        : t('noNoodle')}
                  </span>
                )}
                {it.customization?.soupBase === 'coconut-milk' && (
                  <span className="bg-amber-500/10 text-amber-500 border border-amber-500/20 text-[10px] font-semibold px-1 rounded font-mono">
                    {t('coconutMilkAdd')}
                  </span>
                )}
                {it.customization?.selectedAddOns?.map((addOn) => (
                  <span
                    key={addOn.id}
                    className="bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[10px] font-semibold px-1.5 py-0.5 rounded font-sans"
                  >
                    +{getLocalizedText(addOn.name, 'zh')}
                    {currentLang !== 'zh' ? ` / ${getLocalizedText(addOn.name, currentLang)}` : ''}
                  </span>
                ))}
              </div>

              {it.customization?.notes && (
                <p className="text-xs text-[#FF4D4D] bg-[#FF4D4D]/5 border border-[#FF4D4D]/15 p-2.5 rounded-xl font-sans mt-2.5">
                  📌 {t('notesLabel')}：{it.customization.notes}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!it.isCompleted && !it.isPrepared && (
                <button
                  type="button"
                  onClick={() => handleItemStatusToggle(order.id, it.id, false, true)}
                  className="h-10 px-3 rounded-xl text-xs font-black transition-all duration-200 shadow-sm flex items-center justify-center gap-1 border cursor-pointer bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-400 shadow-amber-500/10"
                  title="標示為已備餐 (Mark as Prepared)"
                >
                  <ChefHat size={14} />
                  <span>{t('itemPreparedBtn')}</span>
                </button>
              )}

              {!it.isCompleted && it.isPrepared && (
                <>
                  <button
                    type="button"
                    onClick={() => handleItemStatusToggle(order.id, it.id, false, false)}
                    className="h-10 px-2 rounded-xl text-[11px] font-bold transition-all duration-200 flex items-center justify-center gap-1 border cursor-pointer bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30"
                    title="點擊可取消已備餐狀態"
                  >
                    <ChefHat size={12} />
                    <span>{t('itemPreparedBtn')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleItemStatusToggle(order.id, it.id, true, true)}
                    className="h-10 px-3.5 rounded-xl text-xs font-black transition-all duration-200 shadow-sm flex items-center justify-center gap-1 border cursor-pointer bg-[#1e1e1e] hover:bg-[#252525] text-emerald-400 hover:text-emerald-300 border-emerald-500/35 hover:border-emerald-500 shadow-black/20"
                    title="標示為製作完成 (Mark as Completed)"
                  >
                    <span>{t('itemMakeCompleteBtn')}</span>
                  </button>
                </>
              )}

              {it.isCompleted && (
                <button
                  type="button"
                  onClick={() => handleItemStatusToggle(order.id, it.id, false, false)}
                  className="h-10 px-4 rounded-xl text-xs font-black transition-all duration-200 shadow-sm flex items-center justify-center gap-1 border cursor-pointer bg-emerald-500 hover:bg-emerald-600 text-[#0F0F0F] border-emerald-400 shadow-emerald-500/10"
                  title="標示為未完成 (Mark as Pending)"
                >
                  <Check size={14} className="stroke-[3]" />
                  <span>{t('itemCompletedBtn')}</span>
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
