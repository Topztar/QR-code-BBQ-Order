import React from 'react';
import { OrderItem, Language } from '../../types';
import { TRANSLATIONS } from '../../data';
import { getLocalizedText } from '../../utils/i18n';
import { Sparkles } from 'lucide-react';

export interface CustomerHoverCartDialogProps {
  isHoverCartOpen: boolean;
  hoverCartItem: OrderItem | null;
  currentLang: Language;
  isSimplifiedMode: boolean;
  cartItemsCount: number;
  cartTotal: number;
  onContinue: () => void;
  onGoToCheckout: () => void;
}

export const CustomerHoverCartDialog: React.FC<CustomerHoverCartDialogProps> = ({
  isHoverCartOpen,
  hoverCartItem,
  currentLang,
  isSimplifiedMode,
  cartItemsCount,
  cartTotal,
  onContinue,
  onGoToCheckout,
}) => {
  if (!isHoverCartOpen || !hoverCartItem) return null;

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-fade-in"
      id="hover-cart-dialog"
    >
      <div
        className={`rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl border flex flex-col p-5 space-y-4 animate-slide-up transition-all ${
          isSimplifiedMode
            ? 'bg-[#FFFFFF] text-black border-[#FFA500] border-4'
            : 'bg-[#191919] border-[#E5B453]/35 text-white shadow-[#E5B453]/5'
        }`}
      >
        <div className="flex items-center space-x-2.5">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
              isSimplifiedMode ? 'bg-[#FFA500]/10' : 'bg-[#E5B453]/15 border border-[#E5B453]/30'
            }`}
          >
            <Sparkles
              className={`size-5 ${isSimplifiedMode ? 'text-[#FFA500]' : 'text-[#E5B453]'}`}
            />
          </div>
          <div className="text-left">
            <h4
              className={`font-black text-sm sm:text-base ${
                isSimplifiedMode ? 'text-black' : 'text-zinc-100'
              }`}
            >
              {currentLang === 'zh'
                ? '🎉 餐點已加入購物車'
                : currentLang === 'en'
                  ? '🎉 Added to Cart'
                  : currentLang === 'th'
                    ? '🎉 เพิ่มลงตะกร้าแล้ว'
                    : currentLang === 'ja'
                      ? '🎉 カートに追加しました'
                      : currentLang === 'ko'
                        ? '🎉 장바구니에 추가됨'
                        : currentLang === 'ru'
                          ? '🎉 Добавлено в корзину'
                          : currentLang === 'es'
                            ? '🎉 Añadido al carrito'
                            : '🎉 Đã thêm vào giỏ hàng'}
            </h4>
            <p className="text-[10px] text-zinc-500 font-mono">Successfully Added to Cart</p>
          </div>
        </div>

        <div
          className={`p-4 rounded-xl border text-left space-y-1.5 ${
            isSimplifiedMode ? 'bg-[#FFF9EE] border-zinc-300' : 'bg-black/35 border-white/5'
          }`}
        >
          <div className="flex items-start justify-between gap-1.5">
            <span
              className={`font-black text-sm sm:text-base ${
                isSimplifiedMode ? 'text-black' : 'text-zinc-100'
              }`}
            >
              {getLocalizedText(hoverCartItem.name, currentLang) || ''}
            </span>
            <span
              className={`font-mono text-xs font-bold leading-none px-2.5 py-1 rounded shrink-0 ${
                isSimplifiedMode
                  ? 'bg-[#FFA500] text-black font-extrabold border border-black'
                  : 'bg-[#E5B453]/20 text-[#E5B453]'
              }`}
            >
              {hoverCartItem.qty}{' '}
              {currentLang === 'zh'
                ? '份'
                : currentLang === 'en'
                  ? 'portion(s)'
                  : currentLang === 'th'
                    ? 'ที่'
                    : currentLang === 'ja'
                      ? '点'
                      : currentLang === 'ko'
                        ? '개'
                        : currentLang === 'ru'
                          ? 'порц.'
                          : currentLang === 'es'
                            ? 'porción(es)'
                            : 'phần'}
            </span>
          </div>

          <div className="flex flex-wrap gap-1 mt-1">
            {hoverCartItem.customization.noodleType && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded ${
                  isSimplifiedMode
                    ? 'bg-zinc-200 text-black border border-zinc-300 font-bold'
                    : 'bg-white/5 border border-white/10 text-zinc-400'
                }`}
              >
                🍝{' '}
                {hoverCartItem.customization.noodleType === 'rice-noodle'
                  ? TRANSLATIONS.riceNoodle?.[currentLang] || '河粉'
                  : TRANSLATIONS.vermicelli?.[currentLang] || '米線'}
              </span>
            )}
            {hoverCartItem.customization.soupBase === 'coconut-milk' && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded ${
                  isSimplifiedMode
                    ? 'bg-zinc-200 text-black border border-zinc-300 font-bold'
                    : 'bg-white/5 border border-white/10 text-zinc-400'
                }`}
              >
                🥥{' '}
                {currentLang === 'zh'
                  ? '加椰奶'
                  : currentLang === 'en'
                    ? 'Add Coconut'
                    : currentLang === 'th'
                      ? 'ใส่กะทิ'
                      : currentLang === 'ja'
                        ? 'ココナッツ加'
                        : currentLang === 'ko'
                          ? '코코넛 추가'
                          : currentLang === 'ru'
                            ? 'Кокосовое молоко'
                            : currentLang === 'es'
                              ? 'Con leche de coco'
                              : 'Thêm cốt dừa'}
              </span>
            )}
            {hoverCartItem.customization.spiciness > 0 && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded ${
                  isSimplifiedMode
                    ? 'bg-zinc-200 text-black border border-zinc-300 font-bold'
                    : 'bg-white/5 border border-white/10 text-zinc-400'
                }`}
              >
                🌶️ {TRANSLATIONS.spicy?.[currentLang] || '辣味'}
              </span>
            )}
            {hoverCartItem.customization.notes && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded ${
                  isSimplifiedMode
                    ? 'bg-zinc-200 text-black border border-zinc-300 font-bold'
                    : 'bg-white/5 border border-white/10 text-[#E5B453] italic'
                }`}
              >
                📝 {hoverCartItem.customization.notes}
              </span>
            )}
            {hoverCartItem.customization.selectedAddOns &&
              hoverCartItem.customization.selectedAddOns.map((addOn, index) => (
                <span
                  key={addOn.id || `${addOn.price}-${index}`}
                  className={`text-[10px] px-1.5 py-0.5 rounded ${
                    isSimplifiedMode
                      ? 'bg-[#FFA500]/10 text-black font-bold'
                      : 'bg-[#E5B453]/10 border border-[#E5B453]/15 text-[#E5B453]'
                  }`}
                >
                  ＋{getLocalizedText(addOn.name, currentLang)}
                </span>
              ))}
          </div>
        </div>

        <div
          className={`text-center text-xs py-1 font-sans ${
            isSimplifiedMode ? 'text-zinc-600' : 'text-zinc-400'
          }`}
        >
          {currentLang === 'zh' ? (
            <>
              目前購物車共{' '}
              <strong
                className={`font-mono ${
                  isSimplifiedMode ? 'text-black text-sm font-black' : 'text-white'
                }`}
              >
                {cartItemsCount}
              </strong>{' '}
              份餐點，總計{' '}
              <strong
                className={`font-mono ${
                  isSimplifiedMode ? 'text-amber-800 text-sm font-black' : 'text-[#E5B453]'
                }`}
              >
                NT$ {cartTotal}
              </strong>{' '}
              元
            </>
          ) : currentLang === 'ja' ? (
            <>
              カートに{' '}
              <strong
                className={`font-mono ${
                  isSimplifiedMode ? 'text-black text-sm font-black' : 'text-white'
                }`}
              >
                {cartItemsCount}
              </strong>{' '}
              品目、合計{' '}
              <strong
                className={`font-mono ${
                  isSimplifiedMode ? 'text-amber-800 text-sm font-black' : 'text-[#E5B453]'
                }`}
              >
                NT$ {cartTotal}
              </strong>
            </>
          ) : currentLang === 'th' ? (
            <>
              ในตะกร้ามีอาหาร{' '}
              <strong
                className={`font-mono ${
                  isSimplifiedMode ? 'text-black text-sm font-black' : 'text-white'
                }`}
              >
                {cartItemsCount}
              </strong>{' '}
              รายการ รวม{' '}
              <strong
                className={`font-mono ${
                  isSimplifiedMode ? 'text-amber-800 text-sm font-black' : 'text-[#E5B453]'
                }`}
              >
                NT$ {cartTotal}
              </strong>
            </>
          ) : currentLang === 'ko' ? (
            <>
              장바구니에{' '}
              <strong
                className={`font-mono ${
                  isSimplifiedMode ? 'text-black text-sm font-black' : 'text-white'
                }`}
              >
                {cartItemsCount}
              </strong>{' '}
              개 품목, 총{' '}
              <strong
                className={`font-mono ${
                  isSimplifiedMode ? 'text-amber-800 text-sm font-black' : 'text-[#E5B453]'
                }`}
              >
                NT$ {cartTotal}
              </strong>
            </>
          ) : (
            <>
              Total{' '}
              <strong
                className={`font-mono ${
                  isSimplifiedMode ? 'text-black text-sm font-black' : 'text-white'
                }`}
              >
                {cartItemsCount}
              </strong>{' '}
              item(s) in cart, total{' '}
              <strong
                className={`font-mono ${
                  isSimplifiedMode ? 'text-amber-800 text-sm font-black' : 'text-[#E5B453]'
                }`}
              >
                NT$ {cartTotal}
              </strong>
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            id="btn-continue-dining"
            onClick={onContinue}
            className={`flex items-center justify-center h-10 px-3 rounded-xl transition active:scale-95 font-bold text-xs cursor-pointer ${
              isSimplifiedMode
                ? 'bg-zinc-100 hover:bg-zinc-200 text-black border border-zinc-400 font-extrabold'
                : 'bg-white/5 hover:bg-white/10 text-white/90 border border-white/10'
            }`}
          >
            {currentLang === 'zh'
              ? '繼續點餐'
              : currentLang === 'en'
                ? 'Continue'
                : currentLang === 'th'
                  ? 'เลือกเมนูต่อ'
                  : currentLang === 'ja'
                    ? '注文を続ける'
                    : currentLang === 'ko'
                      ? '계속 주문'
                      : currentLang === 'ru'
                        ? 'Продолжить заказ'
                        : currentLang === 'es'
                          ? 'Seguir pidiendo'
                          : 'Tiếp tục'}
          </button>
          <button
            type="button"
            id="btn-goto-checkout"
            onClick={onGoToCheckout}
            className={`flex items-center justify-center h-10 px-3 rounded-xl transition active:scale-95 font-bold text-xs cursor-pointer ${
              isSimplifiedMode
                ? 'bg-[#FFA500] hover:bg-[#E5B453] text-black border-2 border-black font-extrabold shadow-md'
                : 'bg-[#E5B453] hover:bg-[#F0C46B] text-[#0F0F0F] font-black shadow-md shadow-[#E5B453]/10'
            }`}
          >
            💳 {TRANSLATIONS.cartLobby?.[currentLang] || '結帳大廳'}
          </button>
        </div>
      </div>
    </div>
  );
};
