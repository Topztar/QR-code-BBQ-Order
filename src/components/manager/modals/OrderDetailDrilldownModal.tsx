import React from 'react';
import { Order, OrderStatus, Language, TableConfig, PaidModDetails } from '../../../types';
import { ConfirmActionModalConfig } from './ConfirmActionModal';
import { formatTableDisplayLabel } from '@sabay/shared';
import { useModalEscape } from '../../../hooks/useModalEscape';
import { isTakeoutOrder } from '../../../utils/orderUtils';
import { ModalErrorBoundary } from '../../common/ModalErrorBoundary';
import { InlineTableNumberEditor } from '../shared/InlineTableNumberEditor';
import { ReceiptReprintCard } from './order/ReceiptReprintCard';
import { OrderItemsEditor } from './order/OrderItemsEditor';
import { OrderCounterCheckoutCard } from './order/OrderCounterCheckoutCard';

const ORDER_STATUS_BUTTONS: { status: OrderStatus; label: string; color: string }[] = [
  { status: 'pending', label: '⏳ 待處理 Pending', color: 'hover:bg-amber-500/20 text-amber-400 border-amber-500/30' },
  { status: 'confirmed', label: '✅ 已確認 Confirmed', color: 'hover:bg-sky-500/20 text-sky-400 border-sky-500/30' },
  { status: 'pending_kitchen_verification', label: '👀 待廚房確認接收 Awaiting Kitchen', color: 'hover:bg-amber-500/20 text-amber-300 border-amber-500/30' },
  { status: 'preparing', label: '🍳 準備中 Preparing', color: 'hover:bg-blue-500/20 text-blue-400 border-blue-500/30' },
  { status: 'delivering', label: '🚀 出餐上桌中 Delivering', color: 'hover:bg-violet-500/20 text-violet-400 border-violet-500/30' },
  { status: 'paid', label: '💳 已結帳 Paid', color: 'hover:bg-emerald-500/20 text-emerald-400 border-emerald-500/30' },
  { status: 'completed', label: '✅ 已完成 Completed', color: 'hover:bg-emerald-500/20 text-emerald-400 border-emerald-500/30' },
  { status: 'cancelled', label: '❌ 已取消 Cancelled', color: 'hover:bg-rose-500/20 text-rose-400 border-rose-500/30' },
];

export interface OrderDetailDrilldownModalProps {
  selectedOrder: Order | null;
  setSelectedOrder: (order: Order | null) => void;
  tables: TableConfig[];
  menuItems: any[];
  currentLang: Language;
  printerIp?: string;
  editingOrderTableId: string | null;
  setEditingOrderTableId: (id: string | null) => void;
  editingOrderTableValue: string;
  setEditingOrderTableValue: (val: string) => void;
  cashReceivedInput: number;
  setCashReceivedInput: (val: number) => void;
  setConfirmActionModal: (cfg: ConfirmActionModalConfig | null) => void;
  setPaidModDetails: (details: PaidModDetails | null) => void;
  setPrintConfirmData: (data: any) => void;
  onDeleteOrder?: (id: string) => Promise<any> | any;
  onUpdateOrderStatus?: (orderId: string, status: OrderStatus) => Promise<void> | void;
  onUpdateTableNumber?: (orderId: string, tableNumber: string) => Promise<{ success: boolean; error?: string }>;
  handleLocalQtyChange: (itemId: string, delta: number) => Promise<void> | void;
  handleAddLocalItem: (menuItemId: string) => Promise<void> | void;
  handleProcessCheckout: () => Promise<void> | void;
}

export const OrderDetailDrilldownModal: React.FC<OrderDetailDrilldownModalProps> = ({
  selectedOrder,
  setSelectedOrder,
  tables,
  menuItems,
  currentLang,
  printerIp = '192.168.1.200',
  editingOrderTableId,
  setEditingOrderTableId,
  editingOrderTableValue,
  setEditingOrderTableValue,
  cashReceivedInput,
  setCashReceivedInput,
  setConfirmActionModal,
  setPaidModDetails,
  setPrintConfirmData,
  onDeleteOrder,
  onUpdateOrderStatus,
  onUpdateTableNumber,
  handleLocalQtyChange,
  handleAddLocalItem,
  handleProcessCheckout,
}) => {
  // Phase 0.2: Hook MUST be called unconditionally before any early return to prevent React #310
  useModalEscape(!!selectedOrder, () => setSelectedOrder(null));

  if (!selectedOrder) return null;

  const handleDeleteOrderClick = async () => {
    if (!onDeleteOrder) return;
    const confirmDelete = async () => {
      try {
        const res = await onDeleteOrder(selectedOrder.id);
        if (res && res.success === false) {
          alert(`❌ 刪除訂單失敗：${res.error || '伺服器拒絕或網路異常'}`);
          return;
        }
        setSelectedOrder(null);
      } catch (err: any) {
        console.error('[OrderDetailDrilldownModal] Delete error:', err);
        alert(`❌ 刪除訂單失敗：${err?.message || '未知錯誤'}`);
      }
    };

    if (setConfirmActionModal) {
      setConfirmActionModal({
        isOpen: true,
        title: '🚨 永久刪除此訂單',
        message: `您確定要永久刪除訂單 [${selectedOrder.id}] 嗎？此操作將永久刪除此訂單，且無法復原。`,
        actionLabel: '確定刪除 Delete',
        onConfirm: confirmDelete,
      });
    } else if (window.confirm(`您確定要永久刪除訂單 [${selectedOrder.id}] 嗎？此操作將永久刪除此訂單，且無法復原。`)) {
      await confirmDelete();
    }
  };

  return (
    <ModalErrorBoundary onClose={() => setSelectedOrder(null)}>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        id="order-detail-drilldown-modal"
        onClick={() => setSelectedOrder(null)}
      >
        <div
          className="bg-[#121212] border border-white/10 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden text-left"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="bg-white/5 px-6 py-4 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <span className="bg-[#E5B453] text-black font-extrabold px-2.5 py-1 rounded text-xs">
                單筆點單核數明細
              </span>
              <h3 className="font-bold text-base font-mono">{selectedOrder.id || ''}</h3>
              <span className="text-xs text-white/50">
                {selectedOrder.createdAt ? new Date(selectedOrder.createdAt).toLocaleString() : 'N/A'}
              </span>
            </div>
            <div className="flex items-center space-x-2">
              {onDeleteOrder && (
                <button
                  type="button"
                  onClick={handleDeleteOrderClick}
                  className="text-xs bg-rose-600/20 hover:bg-rose-600 text-rose-400 hover:text-white transition active:scale-95 border border-rose-500/30 px-3 py-1.5 rounded-lg cursor-pointer font-bold animate-fadeIn"
                >
                  🗑️ 刪除訂單 Delete
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="text-gray-400 hover:text-white transition text-xs cursor-pointer outline-none bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded-lg"
              >
                關閉 ✕
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="p-6 overflow-y-auto space-y-6 flex-1 grid grid-cols-1 md:grid-cols-12 gap-6">
            {/* Left Column: Customer, Table & Status Controls */}
            <div className="md:col-span-5 space-y-4">
              <div className="bg-black/30 border border-white/5 rounded-xl p-4 space-y-3">
                <span className="text-[10px] font-black tracking-widest text-[#E5B453] uppercase block">
                  顧客與桌席定位
                </span>
                <div className="flex items-center space-x-3 pb-3 border-b border-white/5">
                  <img
                    src={
                      selectedOrder.customerAvatar ||
                      'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&q=80&w=150'
                    }
                    alt="avatar"
                    className="w-10 h-10 rounded-full object-cover border border-white/10"
                    referrerPolicy="no-referrer"
                  />
                  <div>
                    <h4 className="font-bold text-white text-sm">{selectedOrder.customerName}</h4>
                    <p className="text-[10px] text-zinc-500 font-mono">
                      會員身份：{selectedOrder.isMember ? '⭐ 實體貴賓會員' : '本桌一般餐客'}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-white/40 block text-[10px] uppercase">餐客桌位/服務類型</span>
                    {editingOrderTableId === selectedOrder.id ? (
                      <InlineTableNumberEditor
                        orderId={selectedOrder.id}
                        value={editingOrderTableValue}
                        onChange={setEditingOrderTableValue}
                        tables={tables}
                        onUpdateTableNumber={onUpdateTableNumber}
                        onSaved={(newVal) => {
                          setSelectedOrder({ ...selectedOrder, tableNumber: newVal });
                        }}
                        onCancel={() => setEditingOrderTableId(null)}
                        variant="drilldown"
                      />
                    ) : (
                      <div className="flex flex-col items-start gap-1 mt-0.5">
                        <p className="font-extrabold text-sm text-white">
                          {isTakeoutOrder(selectedOrder)
                            ? formatTableDisplayLabel(selectedOrder.tableNumber)
                            : `${selectedOrder.tableNumber} 桌`}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOrderTableId(selectedOrder.id);
                            setEditingOrderTableValue(selectedOrder.tableNumber);
                          }}
                          className="text-[9px] text-[#E5B453] hover:text-amber-300 bg-white/5 border border-white/5 hover:border-[#E5B453]/20 px-1.5 py-0.5 rounded cursor-pointer transition font-bold"
                        >
                          ✎ 更改桌號/外帶
                        </button>
                      </div>
                    )}
                  </div>
                  <div>
                    <span className="text-white/40 block text-[10px] uppercase">支付途徑管道</span>
                    <p className="font-bold text-sm text-white capitalize mt-0.5">
                      {selectedOrder.paymentMethod === 'twqr'
                        ? 'TWQR支付'
                        : selectedOrder.paymentMethod === 'credit'
                          ? '信用卡支付'
                          : selectedOrder.paymentMethod === 'member'
                            ? '會員儲值支付'
                            : '現場現金結算'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Status modifier triggers */}
              <div className="bg-black/30 border border-white/5 rounded-xl p-4 space-y-3">
                <span className="text-[10px] font-black tracking-widest text-[#E5B453] uppercase block">
                  出餐進度狀態變更
                </span>
                <p className="text-[10px] text-white/40 leading-tight">
                  切換此狀態將向 KDS 後台及客端即時同步。點選「已取消」將會自動算退釋原物料庫存！
                </p>
                <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                  {ORDER_STATUS_BUTTONS.map((btn) => (
                    <button
                      type="button"
                      key={btn.status}
                      onClick={async () => {
                        if (!onUpdateOrderStatus) return;
                        if (btn.status === 'cancelled') {
                          setConfirmActionModal({
                            isOpen: true,
                            title: '⚠️ 訂單取消確定',
                            message: `您確定要取消此份點單 [${selectedOrder.id}] 嗎？切換為取消狀態後，系統將會釋出本單所消耗的原物料與配料库存！`,
                            actionLabel: '確定取消 Cancel Order',
                            onConfirm: async () => {
                              await onUpdateOrderStatus(selectedOrder.id, btn.status);
                              setSelectedOrder({ ...selectedOrder, status: btn.status });
                            },
                          });
                        } else {
                          await onUpdateOrderStatus(selectedOrder.id, btn.status);
                          setSelectedOrder({ ...selectedOrder, status: btn.status });
                        }
                      }}
                      className={`py-2 px-3 border rounded-lg text-[11px] font-bold transition active:scale-95 text-left flex items-center justify-between cursor-pointer ${btn.color} ${
                        selectedOrder.status === btn.status
                          ? 'bg-white/10 border-white/30 text-white font-black'
                          : 'bg-black/20'
                      }`}
                    >
                      <span>{btn.label}</span>
                      {selectedOrder.status === btn.status && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#E5B453]"></span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <ReceiptReprintCard
                order={selectedOrder}
                currentLang={currentLang}
                printerIp={printerIp}
                setPrintConfirmData={setPrintConfirmData}
              />
            </div>

            {/* Right Column: Ordered dishes list & checkout/paid status */}
            <div className="md:col-span-7 space-y-4 font-sans">
              <OrderItemsEditor
                order={selectedOrder}
                menuItems={menuItems}
                isPaid={!!selectedOrder.isPaid}
                handleLocalQtyChange={handleLocalQtyChange}
                handleAddLocalItem={handleAddLocalItem}
                setPaidModDetails={setPaidModDetails}
              />

              {!selectedOrder.isPaid && selectedOrder.takeoutInfo && (
                <div className="mt-4 bg-blue-950/40 border border-blue-500/30 rounded-xl p-4 font-sans space-y-2">
                  <div className="flex items-center gap-2 border-b border-blue-500/20 pb-2 mb-2">
                    <span className="text-lg">🥡</span>
                    <h4 className="text-xs font-black text-blue-300 uppercase tracking-wider">
                      外帶表單資訊 Takeout Info
                    </h4>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-zinc-500 block text-[10px] mb-0.5">顧客姓名 Name</span>
                      <span className="text-white font-bold">{selectedOrder.takeoutInfo.customerName}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500 block text-[10px] mb-0.5">聯絡電話 Phone</span>
                      <span className="text-white font-bold font-mono">{selectedOrder.takeoutInfo.phone}</span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-zinc-500 block text-[10px] mb-0.5">預訂取餐時間 Pickup Time</span>
                      <span className="text-amber-400 font-black font-mono text-sm">
                        {(() => {
                          const pDate = selectedOrder.takeoutInfo?.pickupDate || selectedOrder.pickupDate;
                          const pTime = selectedOrder.takeoutInfo?.pickupTime || selectedOrder.pickupTime;
                          if (pDate && pTime) return `${pDate} ${pTime}`;
                          return pTime || '即刻取餐';
                        })()}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {!selectedOrder.isPaid ? (
                <OrderCounterCheckoutCard
                  order={selectedOrder}
                  setSelectedOrder={setSelectedOrder}
                  cashReceivedInput={cashReceivedInput}
                  setCashReceivedInput={setCashReceivedInput}
                  handleProcessCheckout={handleProcessCheckout}
                />
              ) : (
                <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 text-center space-y-1">
                  <p className="text-emerald-400 font-extrabold text-xs">💸 此訂單已完成結帳</p>
                  <p className="text-[9.5px] text-zinc-500 font-sans">
                    本筆資金已被安全收付，且對應流水交易紀錄已在 Firebase 成功建檔。如因餐點規格異動已自動登錄對沖帳目。
                  </p>
                </div>
              )}

              <ReceiptReprintCard
                order={selectedOrder}
                currentLang={currentLang}
                printerIp={printerIp}
                setPrintConfirmData={setPrintConfirmData}
              />
            </div>
          </div>

          {/* Footer */}
          <div className="bg-white/5 px-6 py-4.5 border-t border-white/10 flex justify-end space-x-2">
            <button
              type="button"
              onClick={() => setSelectedOrder(null)}
              className="px-5 py-2 hover:bg-white/5 border border-white/10 rounded-xl text-xs font-bold active:scale-95 transition cursor-pointer"
            >
              關閉視窗
            </button>
          </div>
        </div>
      </div>
    </ModalErrorBoundary>
  );
};
