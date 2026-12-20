import React from 'react';
import { MenuItem, Category, Language } from '../../../types';
import { getLocalizedText } from '../../../utils/i18n';
import { Clock, Flame } from 'lucide-react';

export interface BestsellersGridProps {
  variant: 'compact' | 'full';
  categories: Category[];
  displayedMenuItems: MenuItem[];
  popularItemIds: string[];
  currentLang: Language;
  isSimplifiedMode: boolean;
  isStoreCurrentlyOpen: boolean;
  setSelectedDetailItem: (item: MenuItem | null) => void;
  handleQuickAddToCart: (item: MenuItem) => void;
  t: (key: string) => string;
}

export const BestsellersGrid: React.FC<BestsellersGridProps> = ({
  variant,
  categories,
  displayedMenuItems,
  popularItemIds,
  currentLang,
  isSimplifiedMode,
  isStoreCurrentlyOpen,
  setSelectedDetailItem,
  handleQuickAddToCart,
  t,
}) => {
  const isVisibleItem = (item: MenuItem) => {
    const cat = categories.find((c) => c.id === item.category);
    return !cat || cat.showOnCustomerPage !== false;
  };
  let popularItems = popularItemIds
    .map((id) => displayedMenuItems.find((item) => item.id === id))
    .filter((item): item is MenuItem => !!item && isVisibleItem(item));
  if (popularItems.length === 0) {
    popularItems = displayedMenuItems.filter(isVisibleItem).slice(0, 4);
  }

  const badges: Record<string, string[]> =
    variant === 'compact'
      ? {
                    zh: ['🔥 點食率最高', '🌟 鎮店招牌', '👍 大受好評', '🍺 宵夜首選'],
                    en: ['🔥 Top Choice', '🌟 Chef Special', '👍 Highly Rated', '🍺 Midnight Best'],
                    ja: ['🔥 一番人気', '🌟 看板メニュー', '👍 大好評', '🍺 夜食定番'],
                    ko: ['🔥 최고 인기', '🌟 시그니처', '👍 극찬 요리', '🍺 야식 추천'],
                    th: ['🔥 เมนูฮิต', '🌟 จานเด็ด', '👍 แนะนำ', '🍺 ยอดนิยม'],
        }
      : {
                zh: ['🔥 點食率最高', '🌟 鎮店招牌', '👍 大受好評', '🍺 宵夜首選'],
                en: ['🔥 Top Choice', '🌟 Chef Special', '👍 Highly Rated', '🍺 Midnight Best'],
                ja: ['🔥 一番人気', '🌟 看板メニュー', '👍 大好評', '🍺 夜食定番'],
                ko: ['🔥 최고 인기', '🌟 시그니처', '👍 극찬 요리', '🍺 야식 추천'],
                th: ['🔥 เมนูฮิต', '🌟 จานเด็ด', '👍 แนะนำ', '🍺 ยอดนิยม'],
                vi: ['🔥 Yêu thích nhất', '🌟 Đặc sản của quán', '👍 Đánh giá cao', '🍺 Đồ nhắm đêm tuyệt vời'],
        };

  return (
    <div
      className={
        variant === 'compact'
          ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
          : 'grid grid-cols-1 sm:grid-cols-2 gap-4'
      }
    >
      {popularItems.map((item, idx) => {
        const badgeText = badges[currentLang] ? badges[currentLang][idx % 4] : badges['zh'][idx % 4];
        return variant === 'compact' ? (
                      <div
                        key={item.id}
                        className="bg-[#161616] border border-white/5 rounded-2xl overflow-hidden shadow-md hover:border-[#E5B453]/50 transition duration-300 flex flex-row items-stretch text-left relative group hover:scale-[1.02] active:scale-[1.01]"
                      >
                        <div
                          onClick={() => {
                            if (item.available) setSelectedDetailItem(item);
                          }}
                          className="w-16 h-16 sm:w-20 sm:h-20 flex-shrink-0 relative bg-zinc-950 border-r border-[#E5B453]/10 overflow-hidden cursor-pointer"
                        >
                          {!isSimplifiedMode && item.image ? (
                            <picture className="w-full h-full block">
                              {item.avifThumbnailUrl && <source srcSet={item.avifThumbnailUrl} type="image/avif" />}
                              <img
                                src={item.thumbnailUrl || item.image}
                                loading="lazy"
                                decoding="async"
                                alt={getLocalizedText(item.name, currentLang) || 'dish'}
                                className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                                referrerPolicy="no-referrer"
                              />
                            </picture>
                          ) : (
                            <div className="w-full h-full bg-zinc-900 flex flex-col items-center justify-center text-zinc-500">
                              <span className="text-xl">🍲</span>
                            </div>
                          )}
                          <span className="absolute top-1 left-1 bg-black/75 backdrop-blur-xs text-[#E5B453] text-[8px] sm:text-[9px] font-black px-1.5 py-0.5 rounded shadow-sm border border-[#E5B453]/15">
                            {badgeText}
                          </span>
                        </div>

                        <div className="flex-1 p-2.5 flex flex-col justify-between min-w-0">
                          <div className="space-y-1">
                            <h6
                              onClick={() => {
                                if (item.available) setSelectedDetailItem(item);
                              }}
                              className="font-bold text-white text-xs sm:text-sm hover:text-[#E5B453] cursor-pointer transition truncate flex items-center gap-1"
                            >
                              <Flame size={12} className="text-[#E5B453] fill-amber-500 shrink-0" />
                              <span>{getLocalizedText(item.name, currentLang) || ''}</span>
                            </h6>
                            <div className="flex items-center gap-1.5 py-0.5">
                              <span className="bg-amber-500/10 text-[#E5B453] text-[9px] px-1.5 py-0.5 rounded border border-[#E5B453]/20 font-sans font-black select-none">
                                📈 {idx === 0 ? '98%' : idx === 1 ? '94%' : idx === 2 ? '91%' : '88%'}{' '}
                                {currentLang === 'zh'
                                  ? '點購率'
                                  : currentLang === 'en'
                                    ? 'Order Rate'
                                    : currentLang === 'th'
                                      ? 'อัตราสั่งซื้อ'
                                      : currentLang === 'ja'
                                        ? '注文率'
                                        : currentLang === 'ko'
                                          ? '주문율'
                                          : currentLang === 'ru'
                                            ? 'Частота заказа'
                                            : currentLang === 'es'
                                              ? 'Tasa de pedido'
                                              : 'Tỷ lệ đặt'}
                              </span>
                            </div>
                            <p className="text-white/45 text-[9px] sm:text-xs leading-snug line-clamp-1">
                              {getLocalizedText(item.description, currentLang)}
                            </p>
                          </div>
                          <div className="flex items-center text-white/30 text-[9px]">
                            <Clock size={9} className="mr-0.5 text-white/30" />
                            <span>約 10-15 分鐘</span>
                          </div>
                        </div>

                        <div className="w-20 sm:w-24 flex-shrink-0 p-2 border-l border-white/5 flex flex-col items-center justify-center bg-white/2 gap-1 pb-1">
                          <span className="text-[#E5B453] text-[11px] sm:text-xs font-black font-sans leading-none mb-1">
                            NT$ {item.price}
                          </span>

                          <div className="flex flex-col gap-1 w-full">
                            <button
                              type="button"
                              onClick={() => {
                                if (item.available) setSelectedDetailItem(item);
                              }}
                              className="w-full py-0.5 bg-white/5 hover:bg-white/10 text-white/80 font-black text-[9px] sm:text-[10px] rounded border border-white/10 cursor-pointer transition active:scale-95 text-center"
                            >
                              {isStoreCurrentlyOpen ? '詳情' : '瀏覽'}
                            </button>
                            {isStoreCurrentlyOpen && item.available && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickAddToCart(item);
                                }}
                                className="w-full py-1 bg-[#E5B453] hover:bg-[#F0C46B] text-[#0F0F0F] font-black text-[9px] sm:text-[10px] rounded cursor-pointer transition active:scale-95 shadow-md shadow-[#E5B453]/10 text-center"
                              >
                                點餐
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
        ) : (
                  <div
                    key={item.id}
                    className="bg-[#161616] border border-white/5 rounded-2xl p-3.5 flex flex-col md:flex-row gap-3 shadow-md hover:border-[#E5B453]/50 transition group hover:scale-[1.02] active:scale-[1.01] duration-300"
                  >
                    <div
                      onClick={() => setSelectedDetailItem(item)}
                      className="w-full md:w-28 h-28 rounded-xl overflow-hidden relative shrink-0 cursor-pointer bg-neutral-950"
                    >
                      {!isSimplifiedMode && item.image ? (
                        <picture className="w-full h-full block">
                          {item.avifThumbnailUrl && <source srcSet={item.avifThumbnailUrl} type="image/avif" />}
                          <img
                            src={item.thumbnailUrl || item.image}
                            loading="lazy"
                            decoding="async"
                            alt={getLocalizedText(item.name, currentLang) || 'dish'}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            referrerPolicy="no-referrer"
                          />
                        </picture>
                      ) : (
                        <div className="w-full h-full bg-zinc-900 flex flex-col items-center justify-center text-zinc-500">
                          <span className="text-3xl">🍲</span>
                        </div>
                      )}
                      <span className="absolute top-1.5 left-1.5 bg-black/70 backdrop-blur-sm text-[#E5B453] text-[9px] font-black px-2 py-0.5 rounded-full border border-[#E5B453]/20">
                        {badgeText}
                      </span>
                    </div>

                    <div className="flex-1 flex flex-col justify-between text-left space-y-2">
                      <div className="space-y-1">
                        <h6
                          onClick={() => setSelectedDetailItem(item)}
                          className="font-bold text-white text-sm hover:text-[#E5B453] cursor-pointer transition line-clamp-1 flex items-center gap-1"
                        >
                          <Flame size={14} className="text-[#E5B453] fill-amber-500 shrink-0" />
                          <span>{getLocalizedText(item.name, currentLang) || ''}</span>
                        </h6>
                        <div className="flex items-center gap-1.5 py-0.5">
                          <span className="bg-amber-500/10 text-[#E5B453] text-[9px] px-1.5 py-0.5 rounded border border-[#E5B453]/20 font-sans font-black select-none">
                            📈 {idx === 0 ? '98%' : idx === 1 ? '94%' : idx === 2 ? '91%' : '88%'} 點購率 (Order Rate)
                          </span>
                        </div>
                        <p className="text-[11px] text-white/50 line-clamp-2 md:line-clamp-1">
                          {getLocalizedText(item.description, currentLang)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-sm font-bold text-[#E5B453] font-mono">
                          NT$ {item.price}
                        </span>

                        <div className="flex items-center space-x-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedDetailItem(item)}
                            className="bg-white/5 hover:bg-white/10 text-white/80 font-black text-[10px] px-2.5 py-1.5 rounded-lg cursor-pointer transition active:scale-95 border border-white/10"
                          >
                            {isStoreCurrentlyOpen ? t('detailsOrAdjust') : t('clickToBrowse')}
                          </button>
                          {isStoreCurrentlyOpen && (
                            <button
                              type="button"
                              onClick={() => handleQuickAddToCart(item)}
                              className="bg-[#E5B453] hover:bg-[#F0C46B] text-[#0F0F0F] font-black text-[10px] px-2.5 py-1.5 rounded-lg cursor-pointer transition active:scale-95 shadow-md shadow-[#E5B453]/10"
                            >
                              {t('quickAddCart')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
        );
      })}
    </div>
  );
};