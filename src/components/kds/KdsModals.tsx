import React from 'react';
import { Order, Language } from '../../types';
import { getLocalizedText } from '../../utils/i18n';
import { buildKitchenReceipt } from '../../utils/receiptBuilder';
import { isTakeoutOrder } from '../../utils/orderUtils';
import {
  AlertTriangle,
  Clock,
  Timer,
  ChefHat,
  Check,
  Printer,
  X,
  ShieldAlert,
  LogOut,
  Moon,
} from 'lucide-react';
import { PrintConfirmModal } from '../common/PrintConfirmModal';

export interface KdsQuickViewModalProps {
  quickViewOrder: Order | null;
  setQuickViewOrder: (order: Order | null) => void;
  currentLang: Language;
  t: (key: string) => string;
  getElapsedTime: (dateStr: string) => { mins: number; text: string; style: string };

  operatingHours?: any[];
  getTableOccupancyElapsedTime: (tableNumber: string) => any;
  orders: Order[];
  printerIp: string;
  setPrintConfirmData: (data: any) => void;
  handleItemStatusToggle: (
    orderId: string,
    itemId: string,
    isCompleted: boolean,
    isPrepared: boolean
  ) => void;
}

export const KdsQuickViewModal: React.FC<KdsQuickViewModalProps> = ({
  quickViewOrder,
  setQuickViewOrder,
  currentLang,
  t,
  getElapsedTime,
  operatingHours: _operatingHours = [],
  getTableOccupancyElapsedTime,
  orders,
  printerIp,
  setPrintConfirmData,
  handleItemStatusToggle,
}) => {
  if (!quickViewOrder) return null;

  const qvOcc = getTableOccupancyElapsedTime(quickViewOrder.tableNumber);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm"
      id="kds-quick-view-modal"
    >
      <div className="w-full max-w-2xl bg-[#121212] border-2 border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh] text-left">
        {/* Modal Header */}
        <div
          className={`p-5 border-b border-white/10 flex items-center justify-between ${
            quickViewOrder.isFlagged ? 'bg-red-950/40' : 'bg-black/40'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span className="bg-[#E5B453] text-black font-mono font-black text-sm px-3 py-1 rounded-md">
              #{quickViewOrder.id}
            </span>
            <h3 className="text-lg font-bold text-white font-sans">
              {isTakeoutOrder(quickViewOrder)
                ? `單號: #${quickViewOrder.id}`
                : `${quickViewOrder.tableNumber} 桌`}{' '}
              餐點明細 (KDS Quick View)
            </h3>
            {quickViewOrder.isFlagged && (
              <span className="bg-red-500 text-white text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded animate-pulse select-none flex items-center gap-1">
                <AlertTriangle size={10} />
                <span>特別關注</span>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setQuickViewOrder(null)}
            className="text-white/40 hover:text-white bg-white/5 hover:bg-white/10 p-2 rounded-xl transition cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-left scrollbar-thin">
          {/* Order Metadata Box */}
          <div className="grid grid-cols-2 gap-4 bg-white/5 p-4 rounded-xl border border-white/5 text-xs font-mono">
            <div>
              <p className="text-white/40">下單時間 Order Time</p>
              <p className="text-white font-bold text-sm mt-0.5">
                {new Date(quickViewOrder.createdAt).toLocaleTimeString()}
              </p>
            </div>
            <div>
              <p className="text-white/40 font-bold">等候時間 Elapsed Time</p>
              <p
                className={`font-black text-sm mt-0.5 inline-flex items-center gap-1 ${
                  Math.floor(
                    (Date.now() - new Date(quickViewOrder.createdAt).getTime()) / 60000
                  ) > 30
                    ? 'text-red-500 font-extrabold animate-pulse'
                    : Math.floor(
                          (Date.now() - new Date(quickViewOrder.createdAt).getTime()) / 60000
                        ) > 15
                      ? 'text-yellow-400 font-bold animate-pulse'
                      : 'text-white'
                }`}
              >
                <Clock size={12} />
                {getElapsedTime(quickViewOrder.createdAt).text}
              </p>
            </div>

            {qvOcc && (
              <div className="col-span-2 bg-sky-500/5 border border-sky-500/15 p-3 rounded-lg text-left text-xs font-mono">
                <p className="text-sky-400 font-bold text-[10px] uppercase tracking-wider flex items-center gap-1.5">
                  <Timer size={12} className="text-sky-450" />
                  {isTakeoutOrder(quickViewOrder)
                    ? '顧客滯留總時間 Guest Wait Session'
                    : '桌況佔用總時間 Table Occupancy'}
                </p>
                <p className="text-white font-bold text-xs mt-1 flex flex-wrap items-center gap-1.5 leading-relaxed">
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-black font-mono ${qvOcc.style}`}
                  >
                    {qvOcc.text}
                  </span>
                  <span className="text-zinc-400 font-sans">
                    (自首筆點單於{' '}
                    {new Date(
                      orders.find((o) => o.id === qvOcc.oldestOrderId)?.createdAt || ''
                    ).toLocaleTimeString()}{' '}
                    送出起算，該桌目前共 {qvOcc.orderCount} 筆未完成點單)
                  </span>
                </p>
              </div>
            )}
            {quickViewOrder.quickNotes && (
              <div className="col-span-2 bg-[#E5B453]/5 border border-[#E5B453]/25 p-3 rounded-lg text-left">
                <p className="text-[#E5B453] font-bold text-[10px] uppercase tracking-wider">
                  KDS 快速備註 Quick Note
                </p>
                <p className="text-white font-black text-sm mt-1">
                  📝 {quickViewOrder.quickNotes}
                </p>
              </div>
            )}
            {quickViewOrder.isFlagged && quickViewOrder.flagReason && (
              <div className="col-span-2 bg-red-500/10 border-2 border-red-500/20 p-3 rounded-lg text-left animate-pulse">
                <p className="text-red-400 font-black text-[10px] uppercase tracking-wider flex items-center gap-1">
                  <AlertTriangle size={12} />
                  特別關注 Attention Required
                </p>
                <p className="text-white font-bold text-sm mt-1">
                  ⚠️ {quickViewOrder.flagReason}
                </p>
              </div>
            )}
          </div>

          {/* Items Breakdown list */}
          <div className="space-y-4">
            <h4 className="text-xs text-white/50 font-bold uppercase tracking-wider">
              餐點清單 Item Breakdown ({quickViewOrder.items.length})
            </h4>

            <div className="space-y-3">
              {quickViewOrder.items.map((it, idx) => {
                const spicinessText =
                  it.customization?.spiciness === 1 ? t('spicy') : t('notSpicy');

                return (
                  <div
                    key={it.id || `${quickViewOrder.id}-${idx}`}
                    className={`border rounded-xl p-4 space-y-3 transition ${
                      it.isCompleted
                        ? 'bg-emerald-950/10 border-emerald-500/20 hover:border-emerald-500/30'
                        : 'bg-black/30 border-white/5 hover:border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className={it.isCompleted ? 'opacity-40 line-through' : ''}>
                        <span className="font-extrabold text-lg text-white block">
                          {getLocalizedText(it.name, currentLang)}
                        </span>
                        <span className="text-xs text-zinc-400 font-medium block mt-0.5 font-mono">
                          {getLocalizedText(it.name, currentLang === 'zh' ? 'en' : 'zh')}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="bg-[#E5B453] text-[#0F0F0F] rounded-lg px-4 py-1.5 text-lg font-black font-mono">
                          x {it.qty} {t('qtyPortion')}
                        </span>

                        {!it.isCompleted && !it.isPrepared && (
                          <button
                            type="button"
                            onClick={() => {
                              handleItemStatusToggle(quickViewOrder.id, it.id, false, true);
                            }}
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
                              onClick={() => {
                                handleItemStatusToggle(quickViewOrder.id, it.id, false, false);
                              }}
                              className="h-10 px-2 rounded-xl text-[11px] font-bold transition-all duration-200 flex items-center justify-center gap-1 border cursor-pointer bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30"
                              title="點擊可取消已備餐狀態"
                            >
                              <ChefHat size={12} />
                              <span>{t('itemPreparedBtn')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                handleItemStatusToggle(quickViewOrder.id, it.id, true, true);
                              }}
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
                            onClick={() => {
                              handleItemStatusToggle(quickViewOrder.id, it.id, false, false);
                            }}
                            className="h-10 px-4 rounded-xl text-xs font-black transition-all duration-200 shadow-sm flex items-center justify-center gap-1 border cursor-pointer bg-emerald-500 hover:bg-emerald-600 text-[#0F0F0F] border-emerald-400 shadow-emerald-500/10"
                            title="標示為未完成 (Mark as Pending)"
                          >
                            <Check size={14} className="stroke-[3]" />
                            <span>{t('itemCompletedBtn')}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                      {it.customization?.spiciness !== undefined && (
                        <div
                          className={`p-2.5 rounded-lg border text-xs ${
                            it.customization.spiciness === 0
                              ? 'bg-zinc-900 border-zinc-800 text-zinc-400'
                              : it.customization.spiciness >= 2
                                ? 'bg-red-500/10 border-red-500/30 text-red-400 font-black'
                                : 'bg-amber-500/10 border-amber-500/25 text-amber-400 font-bold'
                          }`}
                        >
                          <span className="text-[10px] text-zinc-500 font-bold block uppercase mb-1">
                            {t('spiciness')} Spiciness
                          </span>
                          <span className="text-xs">{spicinessText}</span>
                        </div>
                      )}

                      {it.customization?.noodleType && (
                        <div className="p-2.5 bg-white/5 border border-white/10 rounded-lg text-xs text-white">
                          <span className="text-[10px] text-zinc-500 font-bold block uppercase mb-1">
                            {t('noodleOption')} Noodle Type
                          </span>
                          <span className="font-extrabold">
                            {it.customization.noodleType === 'rice-noodle'
                              ? `🍜 ${t('riceNoodle')} (Rice Noodle)`
                              : it.customization.noodleType === 'vermicelli'
                                ? `🍜 ${t('vermicelli')} (Vermicelli)`
                                : t('noNoodle')}
                          </span>
                        </div>
                      )}

                      {it.customization?.soupBase && (
                        <div className="p-2.5 bg-white/5 border border-white/10 rounded-lg text-xs text-white">
                          <span className="text-[10px] text-zinc-500 font-bold block uppercase mb-1">
                            {t('soupBaseLabel')} Soup Base
                          </span>
                          <span className="font-extrabold">
                            {it.customization.soupBase === 'coconut-milk'
                              ? `🥥 ${t('coconutMilkAdd')}`
                              : '冬蔭功 Tom Yum'}
                          </span>
                        </div>
                      )}

                      {it.customization?.selectedAddOns &&
                        it.customization.selectedAddOns.length > 0 && (
                          <div className="col-span-1 sm:col-span-2 p-2.5 bg-amber-500/5 border border-amber-500/15 rounded-lg text-xs text-amber-300">
                            <span className="text-[10px] text-amber-500/70 font-bold block uppercase mb-1">
                              {t('addOnsLabel')} Add-ons
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {it.customization.selectedAddOns.map((addOn) => (
                                <span
                                  key={addOn.id}
                                  className="bg-amber-500/15 text-amber-250 border border-amber-500/30 font-bold px-2 py-0.5 rounded text-xs"
                                >
                                  ＋ {getLocalizedText(addOn.name, 'zh')}
                                  {currentLang !== 'zh'
                                    ? ` / ${getLocalizedText(addOn.name, currentLang)}`
                                    : ''}{' '}
                                  x{addOn.qty || 1}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                      {it.customization?.notes && (
                        <div className="col-span-1 sm:col-span-2 p-3 bg-red-500/5 border border-red-500/15 rounded-xl text-xs text-red-400">
                          <span className="text-[10px] text-red-500/60 font-bold block uppercase mb-1">
                            📌 該品項特殊客製備註 Item Notes
                          </span>
                          <p className="font-extrabold text-sm">{it.customization.notes}</p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-5 border-t border-white/10 bg-black/40 flex justify-between items-center gap-4">
          <span className="text-[10px] text-white/30 font-mono hidden sm:inline">
            Sabay Thai BBQ Kitchen System
          </span>
          <div className="flex gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                const ticketStr = buildKitchenReceipt(quickViewOrder, currentLang, printerIp, false);
                setPrintConfirmData({
                  title: `驗證列印廚房交代票 #${quickViewOrder.id}`,
                  ip: printerIp,
                  receiptType: 'kitchen',
                  receiptBody: ticketStr,
                  onConfirm: import.meta.env.DEV ? () => alert(`🖨️ 虛擬網卡列印指令傳送正常！(單號: ${quickViewOrder.id})`) : undefined,
                });
              }}
              className="bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-[#E5B453]/30 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition"
            >
              <Printer size={13} className="text-[#E5B453]" />
              <span>列印廚房單 Print Ticket</span>
            </button>
            <button
              type="button"
              onClick={() => setQuickViewOrder(null)}
              className="bg-zinc-800 hover:bg-zinc-750 text-white/85 border border-zinc-700 font-bold text-xs px-5 py-2.5 rounded-xl transition cursor-pointer"
            >
              關閉 Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export interface KdsPrintConfirmModalProps {
  printConfirmData: any;
  setPrintConfirmData: (data: any) => void;
}

export const KdsPrintConfirmModal: React.FC<KdsPrintConfirmModalProps> = ({
  printConfirmData,
  setPrintConfirmData,
}) => {
  return (
    <PrintConfirmModal
      printConfirmData={printConfirmData}
      setPrintConfirmData={setPrintConfirmData}
      id="print-confirmation-dialog-kds"
    />
  );
};

export interface KdsStatusOverlaysProps {
  showOccupiedModal: boolean;
  occupiedDeviceId: string;
  setShowOccupiedModal: (show: boolean) => void;
  executeRoleSwitch: (newRole: 'kitchen' | 'staff', force?: boolean) => void | Promise<void>;
  isSystemIdle: boolean;
  isKitchenPreempted: boolean;
  dismissPreemptedAlert: () => void;
}

export const KdsStatusOverlays: React.FC<KdsStatusOverlaysProps> = ({
  showOccupiedModal,
  occupiedDeviceId,
  setShowOccupiedModal,
  executeRoleSwitch,
  isSystemIdle,
  isKitchenPreempted,
  dismissPreemptedAlert,
}) => {
  return (
    <>
      {/* ⚠️ KDS Mutex Lock: 廚房角色已被佔用確認彈窗 (Conflict Occupied Modal) */}
      {showOccupiedModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#18181b] border-2 border-amber-500/70 rounded-2xl p-6 max-w-md w-full shadow-2xl shadow-amber-500/20 text-center animate-in fade-in zoom-in-95 duration-200">
            <div className="w-16 h-16 bg-amber-500/10 border border-amber-500/30 rounded-2xl mx-auto flex items-center justify-center text-amber-400 mb-4">
              <ShieldAlert size={36} />
            </div>
            <h3 className="text-xl font-black text-white font-serif mb-2">
              廚房主控權限已被佔用
            </h3>
            <p className="text-xs text-white/70 leading-relaxed mb-4">
              目前已有另一台平板（設備識別：<span className="font-mono text-amber-400 bg-black/40 px-1.5 py-0.5 rounded">{occupiedDeviceId}</span>）登入為【廚房】角色。
              <br /><br />
              全店僅允許單一設備擔任廚房主控台以確保備餐進度一致。請問是否確認強制收回主控權並登出該裝置？
            </p>
            <div className="flex space-x-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowOccupiedModal(false);
                  executeRoleSwitch('staff');
                }}
                className="flex-1 py-3 bg-white/10 hover:bg-white/15 text-white/80 font-bold rounded-xl text-xs transition cursor-pointer"
              >
                取消（保持店員模式）
              </button>
              <button
                type="button"
                onClick={() => executeRoleSwitch('kitchen', true)}
                className="flex-1 py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black rounded-xl text-xs shadow-lg shadow-amber-500/25 transition cursor-pointer"
              >
                強制接管廚房
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 💤 System Idle Overlay */}
      {isSystemIdle && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-[#18181b] border-2 border-slate-700 rounded-2xl p-8 max-w-lg w-full shadow-2xl text-center animate-in fade-in zoom-in-95 duration-300">
            <div className="w-20 h-20 bg-slate-800 rounded-full mx-auto flex items-center justify-center text-slate-400 mb-6 shadow-inner">
              <Moon size={40} className="animate-pulse" />
            </div>
            <h3 className="text-2xl font-black text-white font-serif mb-3 tracking-wide">
              系統休眠中 (System Idle)
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed mb-8">
              為節省雲端資源與資料庫流量，系統已暫停自動同步。<br />
              (Firebase sync paused to conserve resources)
            </p>
            <button
              type="button"
              className="w-full py-4 bg-gradient-to-r from-orange-600 to-orange-500 hover:from-orange-500 hover:to-orange-400 text-white font-black rounded-xl text-lg shadow-[0_0_20px_rgba(249,115,22,0.3)] transition-all active:scale-95 cursor-pointer"
            >
              點擊任意處喚醒 (Tap Anywhere to Resume)
            </button>
          </div>
        </div>
      )}

      {/* 🚨 KDS Mutex Lock: 廚房角色遭接管強制登出通知 (Preempted Notification Modal) */}
      {isKitchenPreempted && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-[#18181b] border-2 border-red-500/70 rounded-2xl p-6 max-w-md w-full shadow-2xl shadow-red-500/20 text-center animate-in fade-in zoom-in-95 duration-200">
            <div className="w-16 h-16 bg-red-500/10 border border-red-500/30 rounded-2xl mx-auto flex items-center justify-center text-red-400 mb-4 animate-bounce">
              <LogOut size={36} />
            </div>
            <h3 className="text-xl font-black text-white font-serif mb-2">
              廚房主控權限已轉移
            </h3>
            <p className="text-xs text-white/70 leading-relaxed mb-6">
              另一台平板已接管全店唯一的【廚房】主控角色。
              <br /><br />
              系統已自動將本裝置切換為【店員對齊模式】，您仍可查看看板並執行劃線，資料將隨時以廚房主畫面最新進度自動對齊。
            </p>
            <button
              type="button"
              onClick={dismissPreemptedAlert}
              className="w-full py-3.5 bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-400 hover:to-rose-500 text-white font-black rounded-xl text-xs shadow-lg shadow-red-500/25 transition cursor-pointer"
            >
              我知道了，切換為店員模式
            </button>
          </div>
        </div>
      )}
    </>
  );
};
