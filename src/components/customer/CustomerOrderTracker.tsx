import React from 'react';
import { Order, MenuItem, Category, Language } from '../../types';
import { getLocalizedText } from '../../utils/i18n';
import { Clock, Sparkles, Flame, ShoppingCart } from 'lucide-react';
import { OrderItemCustomizationList } from './tracker/OrderItemCustomizationList';
import { OrderRatingBox } from './tracker/OrderRatingBox';
import { BestsellersGrid } from './tracker/BestsellersGrid';
import { orderCalculationService, isTakeoutTable } from '@sabay/shared';
import { parseSafeDate } from '../../utils/dateUtils';

const statusColors: Record<string, string> = {
  pending: 'text-amber-400 border-amber-400/20 bg-amber-400/5',
  pending_kitchen_verification: 'text-amber-300 border-amber-300/20 bg-amber-300/5',
  confirmed: 'text-sky-400 border-sky-400/20 bg-sky-400/5',
  preparing: 'text-blue-400 border-blue-400/20 bg-blue-400/5',
  delivering: 'text-violet-400 border-violet-400/20 bg-violet-400/5',
  completed: 'text-emerald-400 border-emerald-400/20 bg-emerald-400/5',
  cancelled: 'text-rose-400 border-rose-400/20 bg-rose-400/5',
};

const statusLabels: Record<string, Record<string, string>> = {
  pending: {
    zh: '⏳ 候餐排隊中',
    en: 'Pending',
    ko: 'Pending',
    ja: 'Pending',
    th: 'Pending',
    vi: '⏳ Đang chờ xếp món',
  },
  pending_kitchen_verification: {
    zh: '👀 廚房確認接收中',
    en: 'Awaiting Kitchen',
    ko: 'Awaiting Kitchen',
    ja: 'Awaiting Kitchen',
    th: 'Awaiting Kitchen',
    vi: '👀 Chờ xác nhận bếp',
  },
  confirmed: {
    zh: '✅ 店家已確認接單',
    en: 'Order Confirmed',
    ko: 'Order Confirmed',
    ja: 'Order Confirmed',
    th: 'Order Confirmed',
    vi: '✅ Cửa hàng đã xác nhận',
  },
  preparing: {
    zh: '🍳 師傅大火製餐中',
    en: 'Cooking',
    ko: 'Cooking',
    ja: 'Cooking',
    th: 'Cooking',
    vi: '🍳 Đầu bếp đang chế biến',
  },
  delivering: {
    zh: '🚀 出餐上桌中',
    en: 'Delivering',
    ko: 'Delivering',
    ja: 'Delivering',
    th: 'Delivering',
    vi: '🚀 Đang giao món',
  },
  completed: {
    zh: '✅ 餐點已上齊 (待結帳)',
    en: 'Dished Up',
    ko: 'Dished Up',
    ja: 'Dished Up',
    th: 'Dished Up',
    vi: '✅ Món ăn đã sẵn sàng (Chờ thanh toán)',
  },
  cancelled: {
    zh: '❌ 訂單已撤銷',
    en: 'Cancelled',
    ko: 'Cancelled',
    ja: 'Cancelled',
    th: 'Cancelled',
    vi: '❌ Đơn hàng đã hủy',
  },
};

export interface CustomerOrderTrackerProps {
  isOrderHistoryVisible: boolean;
  activeSegmentTab: 'bestsellers' | 'history';
  setActiveSegmentTab: (tab: 'bestsellers' | 'history') => void;
  clientActiveOrders: Order[];
  currentLang: Language;
  isSimplifiedMode?: boolean;
  categories: Category[];
  displayedMenuItems: MenuItem[];
  popularItemIds?: string[];
  isStoreCurrentlyOpen?: boolean;
  ratingStates: Record<string, { rating: number; feedback: string; isSubmitted: boolean; isEditing: boolean }>;
  setRatingStates: React.Dispatch<
    React.SetStateAction<Record<string, { rating: number; feedback: string; isSubmitted: boolean; isEditing: boolean }>>
  >;
  ratingSubmitting: Record<string, boolean>;
  setRatingSubmitting: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  showToast: (msg: string, type: 'success' | 'error') => void;
  handleReorderOrder: (items: any[]) => void;
  setSelectedDetailItem: (item: MenuItem | null) => void;
  handleQuickAddToCart: (item: MenuItem) => void;
  t: (key: string) => string;
}

const getItemUnitPrice = (item: any): number => {
  return orderCalculationService.computeOrderItemUnitPrice(item);
};

export const CustomerOrderTracker: React.FC<CustomerOrderTrackerProps> = ({
  isOrderHistoryVisible,
  activeSegmentTab,
  setActiveSegmentTab,
  clientActiveOrders,
  currentLang,
  isSimplifiedMode = false,
  categories,
  displayedMenuItems,
  popularItemIds = ['ty-01', 'nd-01', 'sk-02', 'sk-01'],
  isStoreCurrentlyOpen = true,
  ratingStates,
  setRatingStates,
  ratingSubmitting,
  setRatingSubmitting,
  showToast,
  handleReorderOrder,
  setSelectedDetailItem,
  handleQuickAddToCart,
  t,
}) => {
  return (
    <div className="pt-6 border-t border-white/10 text-left space-y-4 font-sans" id="switchable-orders-segment">
      {isOrderHistoryVisible ? (
        <div className="space-y-4">
          {/* Tabs Navigation */}
          <div className="flex bg-white/5 p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setActiveSegmentTab('history')}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                activeSegmentTab === 'history'
                  ? 'bg-[#E5B453] text-[#0F0F0F] shadow-md'
                  : 'text-white/60 hover:text-white hover:bg-white/5'
              }`}
            >
              {t('myOrdersTab')}
            </button>
            <button
              type="button"
              onClick={() => setActiveSegmentTab('bestsellers')}
              className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                activeSegmentTab === 'bestsellers'
                  ? 'bg-[#E5B453] text-[#0F0F0F] shadow-md'
                  : 'text-white/60 hover:text-white hover:bg-white/5'
              }`}
            >
              {t('bestSellersTab')}
            </button>
          </div>

          {activeSegmentTab === 'history' ? (
            <div className="space-y-6">
              {/* 1. Live Active Queue Orders (unpaid orders) */}
              {(() => {
                const liveQueueOrders = clientActiveOrders.filter((o) => !o.isPaid);
                if (liveQueueOrders.length === 0) return null;

                return (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-white/5 pb-2">
                      <h6 className="text-xs font-black text-[#E5B453] flex items-center gap-1.5 uppercase tracking-wider">
                        <Clock size={12} className="text-[#E5B453] animate-pulse" />
                        <span>
                          {t('liveActiveQueue')} ({liveQueueOrders.length})
                        </span>
                      </h6>
                      <span className="text-[10px] text-white/40">{t('autoUpdate')}</span>
                    </div>

                    <div className="space-y-3">
                      {liveQueueOrders.map((order) => {


                        return (
                          <div
                            key={order.id}
                            id={`history-order-${order.id}`}
                            className="bg-[#161616] border border-white/5 rounded-xl p-4 space-y-3 shadow-md"
                          >
                            <div className="flex items-center justify-between">
                              <div className="text-left space-y-0.5">
                                <span className="text-xs font-mono font-bold text-[#E5B453] bg-white/5 border border-white/10 px-2 py-0.5 rounded">
                                  {order.id}
                                </span>
                                <span className="text-xs text-white/40 pl-2">
                                  {order.createdAt ? parseSafeDate(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'N/A'} ·{' '}
                                  {order.takeoutInfo || isTakeoutTable(order.tableNumber)
                                    ? `單號: #${order.id}`
                                    : `${
                                        currentLang === 'vi'
                                          ? 'Bàn'
                                          : currentLang === 'ru'
                                            ? 'Стол'
                                            : currentLang === 'es'
                                              ? 'Mesa'
                                              : currentLang === 'en'
                                                ? 'Table'
                                                : '桌次'
                                      }: ${order.tableNumber} ${currentLang === 'zh' ? '桌' : ''}`}
                                </span>
                              </div>

                              <span
                                className={`text-[11px] font-bold px-3 py-1 rounded-full border ${
                                  statusColors[order.status] || ''
                                }`}
                              >
                                {statusLabels[order.status]?.[currentLang] || order.status}
                              </span>
                            </div>

                            {/* mini listing */}
                            <div className="space-y-1.5 py-1 text-white/70 text-xs text-left">
                              {order.items.map((it, idx) => {
                                const unitPrice = getItemUnitPrice(it);
                                return (
                                  <div
                                    key={it.id || `${order.id}-${idx}`}
                                    className="flex flex-col mb-1.5 border-b border-white/5 pb-1.5 last:border-0 last:pb-0"
                                  >
                                    <div className="flex justify-between font-medium">
                                      <span>
                                        {getLocalizedText(it.name, currentLang) || ''}{' '}
                                        <strong className="text-[#E5B453] bg-white/5 px-1 rounded text-[11px] ml-1">
                                          x {it.qty}
                                        </strong>
                                      </span>
                                      <span className="font-mono text-white/40">
                                        NT$ {unitPrice * it.qty}
                                      </span>
                                    </div>
                            <OrderItemCustomizationList it={it} itemIndex={idx} currentLang={currentLang} t={t} paddingClass="pl-2" />
                                  </div>
                                );
                              })}
                            </div>

                            <div className="flex justify-between items-center pt-2.5 border-t border-white/5 text-xs">
                              <span className="text-white/45 font-semibold uppercase">
                                {t('payMethod')}: {order.paymentMethod.toUpperCase()}
                              </span>
                              <span className="text-white/80 font-bold text-sm">
                                {t('payableTotal')}:{' '}
                                <strong className="text-[#E5B453] font-mono text-base font-bold">
                                  NT${' '}
                                  {order.total ||
                                    order.items.reduce(
                                      (sum, it) => sum + getItemUnitPrice(it) * it.qty,
                                      0
                                    )}
                                </strong>
                              </span>
                            </div>

                            {order.status === 'completed' && (
                              <div className="pt-3.5 border-t border-white/5 mt-2 space-y-3 text-left">
                                <OrderRatingBox order={order} ratingStates={ratingStates} setRatingStates={setRatingStates} ratingSubmitting={ratingSubmitting} setRatingSubmitting={setRatingSubmitting} showToast={showToast} t={t} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* 2. Past Orders and Member Return Welcome */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-white/5 pb-2">
                  <h6 className="text-xs font-black text-[#E5B453] flex items-center gap-1.5 uppercase tracking-wider">
                    <Sparkles size={12} className="text-[#E5B453]" />
                    <span>📜 已完成之歷史訂單 Past Orders</span>
                  </h6>
                </div>


                {/* Past Orders List */}
                {(() => {
                  const pastOrdersList = [
                    ...clientActiveOrders.filter(
                      (o) => o.status === 'completed' || o.status === 'cancelled'
                    ),
                  ];

                  if (pastOrdersList.length === 0) {
                    return (
                      <p className="text-xs text-white/40 text-center py-6 font-sans">
                        {t('noPastRecords')}
                      </p>
                    );
                  }

                  return (
                    <div className="space-y-3.5">
                      {pastOrdersList.map((pastOrder, idx) => (
                        <div
                          key={pastOrder.id || idx}
                          className="bg-[#161616] border border-white/5 rounded-2xl p-4 flex flex-col justify-between shadow-md hover:border-white/10 transition space-y-3.5"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-2">
                              <span className="text-xs font-mono font-bold text-[#E5B453] bg-white/5 border border-white/10 px-2 py-0.5 rounded">
                                {pastOrder.id}
                              </span>
                              <span className="text-[11px] text-white/40 font-mono">
                                {pastOrder.createdAt.includes('T')
                                  ? pastOrder.createdAt.split('T')[0]
                                  : pastOrder.createdAt}{' '}
                                •{' '}
                                {pastOrder.takeoutInfo || isTakeoutTable(pastOrder.tableNumber)
                                  ? `單號: #${pastOrder.id}`
                                  : `${currentLang === 'vi' ? 'Bàn' : '桌號'}: ${pastOrder.tableNumber} ${
                                      currentLang === 'vi' ? '' : '桌'
                                    }`}
                              </span>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#E5B453]/10 border border-[#E5B453]/25 text-[#E5B453]">
                              {t('pastRecordLabel')}
                            </span>
                          </div>

                          {/* List items */}
                          <div className="space-y-1.5 pl-1">
                            {pastOrder.items.map((it, iIdx) => {
                              const unitPrice = getItemUnitPrice(it);
                              return (
                                <div
                                  key={it.id || `${pastOrder.id}-${iIdx}`}
                                  className="flex flex-col mb-1.5 border-b border-white/5 pb-1.5 last:border-0 last:pb-0"
                                >
                                  <div className="flex justify-between text-xs text-white/80 font-sans">
                                    <span className="flex items-center space-x-1">
                                      <span className="text-[#E5B453]">•</span>
                                      <span>{getLocalizedText(it.name, currentLang) || ''}</span>
                                      <strong className="text-[#E5B453] bg-white/5 px-1.5 py-0.2 rounded text-[10px]">
                                        x {it.qty}
                                      </strong>
                                    </span>
                                    <span className="font-mono text-white/40">
                                      NT$ {unitPrice * it.qty}
                                    </span>
                                  </div>
                                  <OrderItemCustomizationList it={it} itemIndex={iIdx} currentLang={currentLang} t={t} paddingClass="pl-3" />
                                </div>
                              );
                            })}
                          </div>

                          {/* Pricing & Reorder */}
                          <div className="flex items-center justify-between pt-3 border-t border-white/5">
                            <div className="text-xs text-white/55">
                              {t('totalPastSpend')}{' '}
                              <strong className="text-[#E5B453] text-[13px] font-mono font-bold">
                                NT${' '}
                                {pastOrder.total ||
                                  pastOrder.items.reduce(
                                    (sum, it) => sum + getItemUnitPrice(it) * it.qty,
                                    0
                                  )}
                              </strong>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleReorderOrder(pastOrder.items)}
                              className="flex items-center space-x-1.5 bg-[#E5B453] hover:bg-[#F0C46B] text-[#0F0F0F] text-xs font-black px-3.5 py-2 rounded-xl cursor-pointer transition active:scale-95 shadow-md shadow-[#E5B453]/10"
                            >
                              <ShoppingCart size={12} />
                              <span>{t('reorderBtn')}</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          ) : (
            /* Best Sellers Inside Tabs Mode */
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <h6 className="text-xs font-black text-[#E5B453] flex items-center gap-1.5 uppercase tracking-wider">
                  <Flame size={14} className="text-[#E5B453] fill-amber-500 shrink-0" />
                  <span>{t('bestSellersTab')}</span>
                </h6>
              </div>

              <BestsellersGrid variant="compact" categories={categories} displayedMenuItems={displayedMenuItems} popularItemIds={popularItemIds} currentLang={currentLang} isSimplifiedMode={isSimplifiedMode} isStoreCurrentlyOpen={isStoreCurrentlyOpen} setSelectedDetailItem={setSelectedDetailItem} handleQuickAddToCart={handleQuickAddToCart} t={t} />
            </div>
          )}
        </div>
      ) : (
        /* Normal Best Sellers when isOrderHistoryVisible is false */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h5 className="font-bold text-white flex items-center space-x-1.5 font-serif tracking-wide text-sm sm:text-base">
              <Sparkles size={16} className="text-[#E5B453]" />
              <span>{t('todayBestSellersHeader')}</span>
            </h5>
            <span className="text-xs text-[#E5B453] bg-[#E5B453]/10 border border-[#E5B453]/20 px-2 py-0.5 rounded font-bold animate-pulse">
              HOT 🔥
            </span>
          </div>

          <p className="text-xs text-white/50">{t('todayBestSellersDesc')}</p>

          <BestsellersGrid variant="full" categories={categories} displayedMenuItems={displayedMenuItems} popularItemIds={popularItemIds} currentLang={currentLang} isSimplifiedMode={isSimplifiedMode} isStoreCurrentlyOpen={isStoreCurrentlyOpen} setSelectedDetailItem={setSelectedDetailItem} handleQuickAddToCart={handleQuickAddToCart} t={t} />
        </div>
      )}
    </div>
  );
};