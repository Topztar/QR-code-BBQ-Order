import React, { useState } from 'react';
import { Maximize2, ShoppingBag, Minus, Plus, Trash2 } from 'lucide-react';
import { useDashboardStore } from '../../../stores/dashboard/useDashboardStore';
import { useShallow } from 'zustand/react/shallow';
import { orderCalculationService, formatTableDisplayLabel } from '@sabay/shared';
import { getLocalizedText } from '../../../utils/i18n';
import { isTakeoutOrder } from '../../../utils/orderUtils';
import {
  formatItemCustomizationParts,
  formatItemCustomizationSummary,
  getDineInElapsedAlert,
} from '../../../utils/orderFormatting';
import { Language, TableConfig, Order } from '../../../types';
import { InlineTableNumberEditor } from '../shared/InlineTableNumberEditor';
import { CashierScopeSelector } from './CashierScopeSelector';
import { CashierTableControlCard } from './CashierTableControlCard';
import { CashierAdjustmentCard } from './CashierAdjustmentCard';

export interface CashierOrderDetailPanelProps {
  cashierPanelWidth: number;
  setCashierPanelWidth: (w: number) => void;
  getPanelWidthClass: (w?: number) => string;
  cashierSelectedOrder: Order;
  cashierCandidateOrders: {
    sameTableOrders: Order[];
    allConnectedOrders: Order[];
    hasMergedTables: boolean;
  };
  cashierMergedOrders: Order[];
  orders: Order[];
  menuItems: any[];
  tables: TableConfig[];
  currentLang: Language;
  minSpend: number;
  onUpdateOrderItems?: (orderId: string, items: any[]) => Promise<void>;
  onDeleteOrder?: (orderId: string) => Promise<{ success: boolean; error?: string }>;
  onUpdateTableNumber?: (orderId: string, tableNumber: string) => Promise<{ success: boolean; error?: string }>;
  onUpdateTableStatus?: (id: string, updates: Partial<Omit<TableConfig, 'id' | 'qrCodeUrl'>>) => Promise<{ success: boolean; error?: string }>;
  setConfirmActionModal?: (modal: any) => void;
}

export const CashierOrderDetailPanel: React.FC<CashierOrderDetailPanelProps> = ({
  cashierPanelWidth,
  setCashierPanelWidth,
  getPanelWidthClass,
  cashierSelectedOrder,
  cashierCandidateOrders,
  cashierMergedOrders,
  orders,
  menuItems,
  tables,
  currentLang,
  minSpend,
  onUpdateOrderItems,
  onDeleteOrder,
  onUpdateTableNumber,
  onUpdateTableStatus,
  setConfirmActionModal,
}) => {
  const {
    setSelectedCashierOrderId,
    selectedCashierOrderId,
    cashierCheckoutScope,
    setCashierCheckoutScope,
    cashierSelectedMergeOrderIds,
    setCashierSelectedMergeOrderIds,
    cashierDiscountType,
    setCashierDiscountType,
    cashierDiscountFlat,
    setCashierDiscountFlat,
    cashierDiscountRate,
    setCashierDiscountRate,
    cashierSurchargeType,
    setCashierSurchargeType,
    cashierSurchargeFlat,
    setCashierSurchargeFlat,
    cashierSurchargeRate,
    setCashierSurchargeRate,
    isCashierWidthAuto,
    setIsCashierWidthAuto,
    editingOrderTableId,
    setEditingOrderTableId,
    editingOrderTableValue,
    setEditingOrderTableValue,
    simulatedElapsedOrders,
  } = useDashboardStore(
    useShallow((s) => ({
      setSelectedCashierOrderId: s.setSelectedCashierOrderId,
      selectedCashierOrderId: s.selectedCashierOrderId,
      cashierCheckoutScope: s.cashierCheckoutScope,
      setCashierCheckoutScope: s.setCashierCheckoutScope,
      cashierSelectedMergeOrderIds: s.cashierSelectedMergeOrderIds,
      setCashierSelectedMergeOrderIds: s.setCashierSelectedMergeOrderIds,
      cashierDiscountType: s.cashierDiscountType,
      setCashierDiscountType: s.setCashierDiscountType,
      cashierDiscountFlat: s.cashierDiscountFlat,
      setCashierDiscountFlat: s.setCashierDiscountFlat,
      cashierDiscountRate: s.cashierDiscountRate,
      setCashierDiscountRate: s.setCashierDiscountRate,
      cashierSurchargeType: s.cashierSurchargeType,
      setCashierSurchargeType: s.setCashierSurchargeType,
      cashierSurchargeFlat: s.cashierSurchargeFlat,
      setCashierSurchargeFlat: s.setCashierSurchargeFlat,
      cashierSurchargeRate: s.cashierSurchargeRate,
      setCashierSurchargeRate: s.setCashierSurchargeRate,
      isCashierWidthAuto: s.isCashierWidthAuto,
      setIsCashierWidthAuto: s.setIsCashierWidthAuto,
      editingOrderTableId: s.editingOrderTableId,
      setEditingOrderTableId: s.setEditingOrderTableId,
      editingOrderTableValue: s.editingOrderTableValue,
      setEditingOrderTableValue: s.setEditingOrderTableValue,
      simulatedElapsedOrders: s.simulatedElapsedOrders,
    }))
  );

  const [cashierNewItemInput, setCashierNewItemInput] = useState<string>('');

  const handleCashierAddMenuItem = async (menuItemId: string) => {
    if (!cashierSelectedOrder || !onUpdateOrderItems) return;
    const dish = menuItems.find((m: any) => m.id === menuItemId);
    if (!dish) return;

    const existing = cashierSelectedOrder.items.find((it: any) => it.menuItemId === menuItemId);
    const updatedItems = existing
      ? cashierSelectedOrder.items.map((it: any) =>
          it.menuItemId === menuItemId ? { ...it, qty: it.qty + 1 } : it
        )
      : [
          ...cashierSelectedOrder.items,
          {
            id: `oi-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            menuItemId: dish.id,
            name: dish.name,
            price: dish.price,
            qty: 1,
            customization: {
              spiciness: 1,
              notes: '櫃檯收銀加點',
            },
          },
        ];

    await onUpdateOrderItems(cashierSelectedOrder.id, updatedItems);
    setCashierNewItemInput('');
  };

  const confirmDeleteEmptyOrder = async (orderId: string, promptMessage: string) => {
    const confirmDeleteZeroItems = async () => {
      if (onDeleteOrder) {
        try {
          const res = await onDeleteOrder(orderId);
          if (res && res.success === false) {
            alert(`❌ 刪除訂單失敗：${res.error || '伺服器拒絕或網路異常'}`);
            return;
          }
        } catch (err: any) {
          console.error('[CashierOrderDetailPanel] Delete error:', err);
          alert(`❌ 刪除訂單失敗：${err?.message || '未知錯誤'}`);
          return;
        }
      }
      if (selectedCashierOrderId === orderId) {
        setSelectedCashierOrderId(null);
      }
    };

    if (setConfirmActionModal) {
      setConfirmActionModal({
        isOpen: true,
        title: '⚠️ 訂單已無菜品',
        message: promptMessage,
        actionLabel: '確定刪除 Delete',
        onConfirm: confirmDeleteZeroItems,
      });
    } else if (window.confirm(promptMessage)) {
      await confirmDeleteZeroItems();
    }
  };

  const handleCombinedQtyChange = async (orderId: string, itemId: string, delta: number) => {
    if (!onUpdateOrderItems) return;
    const ordObj = orders.find((o) => o.id === orderId);
    if (!ordObj) return;
    const updatedItems = ordObj.items
      .map((it: any) => (it.id === itemId ? { ...it, qty: it.qty + delta } : it))
      .filter((it: any) => it.qty > 0);

    if (updatedItems.length === 0) {
      await confirmDeleteEmptyOrder(
        orderId,
        `訂單 [${orderId}] 的菜品已被清空。是否直接刪除此訂單？`
      );
      return;
    }

    await onUpdateOrderItems(orderId, updatedItems);
  };

  const handleCombinedRemoveItem = async (orderId: string, itemId: string) => {
    if (!onUpdateOrderItems) return;
    const ordObj = orders.find((o) => o.id === orderId);
    if (!ordObj) return;
    const updatedItems = ordObj.items.filter((it: any) => it.id !== itemId);

    if (updatedItems.length === 0) {
      await confirmDeleteEmptyOrder(
        orderId,
        `移除此品項後，訂單 [${orderId}] 將無任何菜品。是否直接刪除此訂單？`
      );
      return;
    }

    await onUpdateOrderItems(orderId, updatedItems);
  };

  const dineInAlert = getDineInElapsedAlert(
    cashierSelectedOrder,
    menuItems,
    minSpend,
    simulatedElapsedOrders.includes(cashierSelectedOrder.id)
  );
  const isDineIn = !isTakeoutOrder(cashierSelectedOrder);

  return (
    <div
      className={`bg-[#121212] border border-white/15 rounded-2xl p-6 w-full ${getPanelWidthClass(cashierPanelWidth)} max-h-[92vh] flex flex-col relative shadow-2xl animate-scaleUp overflow-y-auto min-w-0`}
      id="cashier-checkout-left-subpanel"
    >
      <button
        type="button"
        onClick={() => setSelectedCashierOrderId(null)}
        className="absolute top-4 right-4 text-zinc-400 hover:text-white transition p-2.5 hover:bg-white/5 rounded-full cursor-pointer z-10"
        title="關閉視窗 Close Dialog"
      >
        ✕
      </button>

      {/* Width Auto-Scaling Controls */}
      <div className="bg-[#181818] border border-white/10 rounded-xl p-4 mb-4 space-y-3 text-left" id="cashier-width-scaler-control">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#E5B453] flex items-center gap-1.5">
            <Maximize2 size={14} className="text-[#E5B453]" />
            <span>🖥️ 收銀視窗寬度自適應 / 縮放功能 Panel Width Customizer</span>
          </span>
          <span className="text-[10px] text-zinc-400 font-mono">
            當前寬度: {cashierPanelWidth}% {isCashierWidthAuto ? '(自動適應中)' : '(手動微調中)'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsCashierWidthAuto(!isCashierWidthAuto)}
              className={`text-[11px] px-3 py-1.5 rounded-lg border font-bold h-8 flex items-center gap-1 cursor-pointer transition active:scale-95 ${
                isCashierWidthAuto
                  ? 'bg-emerald-600/20 text-emerald-400 border-emerald-500/30'
                  : 'bg-zinc-800 text-zinc-300 border-white/5 hover:bg-white/5'
              }`}
            >
              {isCashierWidthAuto ? '🟢 自動適應邊界 ON' : '⚪ 手動微調模式'}
            </button>
            <div className="flex-1 flex items-center gap-2">
              <input
                type="range"
                min="35"
                max="100"
                step="1"
                disabled={isCashierWidthAuto}
                value={cashierPanelWidth}
                onChange={(e) => setCashierPanelWidth(Number(e.target.value))}
                className={`w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-[#E5B453] ${isCashierWidthAuto ? 'opacity-40 cursor-not-allowed' : ''}`}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 justify-end flex-wrap">
            <span className="text-[10px] text-zinc-500 shrink-0">快速比例:</span>
            {[
              { val: 40, label: '窄版' },
              { val: 48, label: '標準' },
              { val: 65, label: '寬版' },
              { val: 80, label: '極寬' },
              { val: 95, label: '全螢幕' },
            ].map((btn) => (
              <button
                key={btn.val}
                type="button"
                onClick={() => {
                  setIsCashierWidthAuto(false);
                  setCashierPanelWidth(btn.val);
                }}
                className={`text-[10px] px-2 py-1 rounded border transition active:scale-95 cursor-pointer ${
                  !isCashierWidthAuto && cashierPanelWidth === btn.val
                    ? 'bg-[#E5B453] text-zinc-950 font-black border-[#E5B453]'
                    : 'bg-black/20 text-zinc-400 border-transparent hover:border-white/10'
                }`}
              >
                {btn.label} ({btn.val}%)
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col justify-between min-h-0" id="cashier-active-register-area">
        <div className="flex-1 overflow-y-auto space-y-4 text-left pr-2">
          {/* Active Order Header */}
          <div className="border-b border-white/5 pb-3.5 flex justify-between items-start">
            <div className="space-y-1 font-sans">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-[#E5B453] bg-[#E5B453]/10 border border-[#E5B453]/35 px-2 py-0.5 rounded font-black">
                  {cashierSelectedOrder.id}
                </span>
                <span className="text-[11px] font-mono text-zinc-400">
                  {new Date(cashierSelectedOrder.createdAt).toLocaleTimeString()} · 下單時間
                </span>
              </div>
              <div className="flex items-center gap-3 flex-wrap mt-1">
                <h4 className="font-extrabold text-base text-white flex items-center gap-1.5">
                  <ShoppingBag size={18} className="text-[#E5B453]" />
                  <span>
                    櫃檯收銀中：{' '}
                    {!isDineIn
                      ? formatTableDisplayLabel(cashierSelectedOrder.tableNumber)
                      : `第 ${cashierSelectedOrder.tableNumber || ''} 桌`}
                  </span>
                </h4>
                {editingOrderTableId === cashierSelectedOrder.id ? (
                  <InlineTableNumberEditor
                    orderId={cashierSelectedOrder.id}
                    value={editingOrderTableValue}
                    onChange={setEditingOrderTableValue}
                    tables={tables}
                    onUpdateTableNumber={onUpdateTableNumber}
                    onSaved={(val) => {
                      cashierSelectedOrder.tableNumber = val;
                    }}
                    onCancel={() => setEditingOrderTableId(null)}
                    variant="cashier"
                    id="editing-order-table-section-cashier"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingOrderTableId(cashierSelectedOrder.id);
                      setEditingOrderTableValue(cashierSelectedOrder.tableNumber);
                    }}
                    className="text-[10px] text-[#E5B453] hover:text-amber-300 bg-white/5 border border-white/5 hover:border-[#E5B453]/20 px-2 py-1 rounded cursor-pointer transition font-bold"
                  >
                    ✎ 更改桌號/外帶
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center space-x-2 mr-8">
              {onDeleteOrder && (
                <button
                  type="button"
                  onClick={async () => {
                    const confirmDelete = async () => {
                      try {
                        const res = await onDeleteOrder(cashierSelectedOrder.id);
                        if (res && res.success === false) {
                          alert(`❌ 刪除訂單失敗：${res.error || '伺服器拒絕或網路異常'}`);
                          return;
                        }
                        setSelectedCashierOrderId(null);
                      } catch (err: any) {
                        console.error('[CashierOrderDetailPanel] Delete error:', err);
                        alert(`❌ 刪除訂單失敗：${err?.message || '未知錯誤'}`);
                      }
                    };

                    if (setConfirmActionModal) {
                      setConfirmActionModal({
                        isOpen: true,
                        title: '🚨 永久刪除此訂單',
                        message: `您確定要永久刪除訂單 [${cashierSelectedOrder.id}] 嗎？此操作將永久刪除此訂單，且無法復原。`,
                        actionLabel: '確定刪除 Delete',
                        onConfirm: confirmDelete,
                      });
                    } else if (window.confirm(`您確定要永久刪除訂單 [${cashierSelectedOrder.id}] 嗎？此操作將永久刪除此訂單，且無法復原。`)) {
                      await confirmDelete();
                    }
                  }}
                  className="text-xs bg-rose-600/20 hover:bg-rose-600 text-rose-400 hover:text-white transition active:scale-95 border border-rose-500/30 px-3 py-1.5 rounded-lg cursor-pointer font-bold"
                >
                  🗑️ 刪除訂單 Delete
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedCashierOrderId(null)}
                className="text-zinc-400 hover:text-white transition active:scale-95 text-xs border border-white/10 px-3 py-1.5 rounded-lg bg-white/5 cursor-pointer font-bold"
              >
                關閉帳單 Exit
              </button>
            </div>
          </div>

          {/* Dine-In Minimum Spend Reminder Alert */}
          {dineInAlert.showDineInAlert && (
            <div className="bg-rose-500/10 border border-rose-500 text-rose-300 p-4 rounded-xl text-center font-extrabold text-xs sm:text-sm animate-pulse tracking-wide font-sans leading-relaxed">
              🚨 未達到低消，用餐時間結束
              <div className="text-[11px] font-medium text-rose-400 mt-1">
                每桌內用低消人數限制: {dineInAlert.orderGuests} 人 · 應達最低總額: {dineInAlert.orderGuests * minSpend} 元 (目前僅有 NT$ {dineInAlert.orderDisplayTotal.toLocaleString()}，人均餐額 NT$ {Math.round(dineInAlert.avgAmt)})
              </div>
            </div>
          )}

          {/* Checkout Scope & Merging Selector */}
          <CashierScopeSelector
            cashierSelectedOrder={cashierSelectedOrder}
            cashierCandidateOrders={cashierCandidateOrders}
            cashierMergedOrders={cashierMergedOrders}
            cashierCheckoutScope={cashierCheckoutScope}
            setCashierCheckoutScope={setCashierCheckoutScope}
            cashierSelectedMergeOrderIds={cashierSelectedMergeOrderIds}
            setCashierSelectedMergeOrderIds={setCashierSelectedMergeOrderIds}
            menuItems={menuItems}
            currentLang={currentLang}
          />

          {/* Table Status & Merging Control panel */}
          {isDineIn && (
            <CashierTableControlCard
              tableId={cashierSelectedOrder.tableNumber}
              tables={tables}
              onUpdateTableStatus={onUpdateTableStatus}
            />
          )}

          {/* Items Brief */}
          <div className="bg-black/30 border border-white/5 rounded-xl p-3 space-y-3">
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <span className="text-[10px] text-zinc-400 block font-bold tracking-wider uppercase">
                🍽️ 點餐菜品明細 {cashierMergedOrders.length > 1 ? `(合併共 ${cashierMergedOrders.length} 筆訂單 · 計 ${cashierMergedOrders.reduce((sum, o) => sum + (o.items?.length || 0), 0)} 項)` : `(本單共 ${cashierMergedOrders[0]?.items?.length || 0} 項)`}
              </span>
              {cashierMergedOrders.length > 1 && (
                <span className="text-[10px] text-[#E5B453] font-bold font-mono">
                  已合併 {Array.from(new Set(cashierMergedOrders.map((o) => o.tableNumber))).join(' + ')} 桌
                </span>
              )}
            </div>
            <div className="space-y-4 divide-y divide-white/5 text-xs">
              {cashierMergedOrders.map((ord, oidx) => (
                <div key={ord.id} className={oidx > 0 ? 'pt-3.5' : ''}>
                  {cashierMergedOrders.length > 1 && (
                    <div className="flex justify-between items-center bg-white/5 px-2.5 py-1 rounded-lg mb-2 font-mono text-[10px] text-[#E5B453] font-bold">
                      <span>🥢 第 {ord.tableNumber} 桌之點單</span>
                      <span className="opacity-60">{ord.id.slice(-6).toUpperCase()}</span>
                    </div>
                  )}
                  <div className="space-y-3">
                    {(ord.items || []).map((it) => {
                      const pName = it.name
                        ? typeof it.name === 'object'
                          ? getLocalizedText(it.name, currentLang) || '未命名'
                          : it.name
                        : '未命名';
                      const dish = menuItems.find((m: any) => m.id === it.menuItemId);
                      const baseUnitPrice = dish ? dish.price : it.price || 0;
                      const effectiveUnitPrice = orderCalculationService.computeOrderItemUnitPrice(it, menuItems);
                      const itemRowTotal = effectiveUnitPrice * (it.qty || 0);
                      const { spicinessName, noodleName, soupBaseName, addOns, notes } =
                        formatItemCustomizationParts(it.customization);
                      const customizationSummary = formatItemCustomizationSummary(it, {
                        style: 'cashier',
                        lang: currentLang,
                      });

                      return (
                        <div key={it.id} className="pt-2.5 pb-2.5 border-b border-white/10 flex flex-col gap-2 text-zinc-300 font-sans">
                          <div className="flex justify-between items-start gap-2">
                            <div className="text-left space-y-1 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-extrabold text-white text-sm">{pName}</span>
                                <span className="text-[10px] font-mono text-zinc-400 bg-white/5 border border-white/10 px-1.5 py-0.5 rounded">
                                  主餐原價 NT$ {baseUnitPrice}
                                </span>
                                <span className="font-mono text-[#E5B453] font-black text-xs bg-[#E5B453]/10 border border-[#E5B453]/30 px-1.5 py-0.5 rounded">
                                  x{it.qty || 0}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center space-x-2 shrink-0">
                              <div className="flex items-center bg-black/40 rounded-lg p-0.5 border border-white/10">
                                <button
                                  type="button"
                                  onClick={() => handleCombinedQtyChange(ord.id, it.id, -1)}
                                  className="p-1 hover:bg-white/10 rounded text-zinc-400 hover:text-white transition cursor-pointer"
                                  title="減少數量"
                                >
                                  <Minus size={11} />
                                </button>
                                <span className="px-1.5 text-xs font-black text-white min-w-[16px] text-center">
                                  {it.qty || 0}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCombinedQtyChange(ord.id, it.id, 1)}
                                  className="p-1 hover:bg-white/10 rounded text-zinc-400 hover:text-white transition cursor-pointer"
                                  title="增加數量"
                                >
                                  <Plus size={11} />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCombinedRemoveItem(ord.id, it.id)}
                                className="p-1.5 hover:bg-red-500/20 rounded text-red-400 hover:text-red-300 transition cursor-pointer border border-red-500/20"
                                title="移除品項"
                              >
                                <Trash2 size={12} />
                              </button>
                              <div className="text-right min-w-[70px]">
                                <span className="font-mono text-amber-300 font-extrabold text-sm block">
                                  NT$ {itemRowTotal.toLocaleString()}
                                </span>
                                <span className="text-[10px] text-zinc-400 font-mono block">
                                  (單價 NT$ {effectiveUnitPrice})
                                </span>
                              </div>
                            </div>
                          </div>

                          {it.customization && (
                            <div
                              className="bg-[#181818] border border-white/10 rounded-lg p-2.5 space-y-2 text-left"
                              title={customizationSummary}
                            >
                              <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-zinc-300">
                                {noodleName && (
                                  <span className="bg-amber-500/15 border border-amber-500/30 text-amber-300 px-2 py-0.5 rounded font-bold">
                                    🍝 麵條: {noodleName}
                                  </span>
                                )}
                                {soupBaseName && (
                                  <span className="bg-amber-500/15 border border-amber-500/30 text-amber-300 px-2 py-0.5 rounded font-bold">
                                    🥥 {soupBaseName}
                                  </span>
                                )}
                                <span className="bg-zinc-800 border border-white/10 text-zinc-300 px-2 py-0.5 rounded font-medium">
                                  🌶️ {spicinessName}
                                </span>
                              </div>

                              {addOns.length > 0 && (
                                <div className="space-y-1.5 pt-1.5 border-t border-white/10">
                                  <span className="text-[11px] font-extrabold text-[#E5B453] flex items-center gap-1">
                                    <span>➕ 加購/加點細項明細 Add-ons Detail:</span>
                                  </span>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {addOns.map((addOn: any, aidx: number) => {
                                      const addOnName =
                                        getLocalizedText(addOn.name, currentLang) ||
                                        (typeof addOn.name === 'string' ? addOn.name : '加點項目');
                                      const addOnPrice = Number(addOn.price) || 0;
                                      return (
                                        <div
                                          key={addOn.id || `${it.id || 'item'}-addon-${aidx}`}
                                          className="flex justify-between items-center bg-black/50 border border-amber-500/20 rounded px-2.5 py-1 text-[11px]"
                                        >
                                          <span className="text-zinc-200 font-bold">• {addOnName}</span>
                                          <span className="font-mono font-black text-amber-300">
                                            +NT$ {addOnPrice}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {notes && (
                                <div className="text-[11px] text-amber-200/90 font-medium bg-amber-500/10 border border-amber-500/25 px-2.5 py-1 rounded">
                                  📝 廚房特調備註: {notes}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-white/5 flex gap-2 items-center">
              <label className="text-[10px] text-zinc-400 shrink-0 font-bold">加點餐點：</label>
              <select
                value={cashierNewItemInput}
                onChange={(e) => {
                  if (e.target.value) {
                    handleCashierAddMenuItem(e.target.value);
                  }
                }}
                className="flex-1 bg-black/60 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-[#E5B453]"
              >
                <option value="">-- 🔎 選擇加點品項 (Add Dish) --</option>
                {menuItems &&
                  menuItems
                    .filter((item) => item.available !== false)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {getLocalizedText(item.name, 'zh')} (+NT$ {item.price})
                      </option>
                    ))}
              </select>
            </div>
          </div>

          {/* Cashier Adjustments (Discount & Surcharge) Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <CashierAdjustmentCard
              kind="discount"
              variant="card"
              adjustmentType={cashierDiscountType}
              onChangeType={setCashierDiscountType}
              rate={cashierDiscountRate}
              onChangeRate={setCashierDiscountRate}
              flat={cashierDiscountFlat}
              onChangeFlat={setCashierDiscountFlat}
              maxFlat={cashierSelectedOrder.subtotal}
            />
            <CashierAdjustmentCard
              kind="surcharge"
              variant="card"
              adjustmentType={cashierSurchargeType}
              onChangeType={setCashierSurchargeType}
              rate={cashierSurchargeRate}
              onChangeRate={setCashierSurchargeRate}
              flat={cashierSurchargeFlat}
              onChangeFlat={setCashierSurchargeFlat}
              maxFlat={cashierSelectedOrder.subtotal}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
