import React, { useState } from 'react';
import { Coins } from 'lucide-react';
import { useDashboardStore } from '../../../stores/dashboard/useDashboardStore';
import { useShallow } from 'zustand/react/shallow';
import { memberService } from '../../../services/memberService';
import {
  deductMemberBalanceForCheckout,
  rollbackMemberDeduction,
} from '../../../services/memberCheckoutHelper';
import { openCashDrawerViaBridge } from '../../../lib/posBridgeClient';
import { apiFetch } from '../../../lib/api';
import { Order } from '../../../types';
import { isTakeoutTable } from '@sabay/shared';
import { CashierCashNumpad } from './CashierCashNumpad';
import { CashierMemberBalanceCard } from './CashierMemberBalanceCard';
import { CashierAdjustmentCard } from './CashierAdjustmentCard';
import { CashierCheckoutConfirmModal } from './CashierCheckoutConfirmModal';

export interface CashierCheckoutPanelProps {
  cashierPanelWidth: number;
  getPanelWidthClass: (w?: number) => string;
  orders: Order[];
  posBridgeUrl?: string;
  billPrinter?: any;
  cashierSelectedOrder: Order;
  cashierMergedOrders: Order[];
  cashierCalculatedTotals: {
    subtotal: number;
    discount: number;
    surcharge: number;
    total: number;
  };
  onPayOrder?: (orderId: string, paymentData: any) => Promise<void>;
  onBulkPayOrders?: (orderIds: string[], checkoutData: any) => Promise<{ success: boolean }>;
  onUpdateTableStatus?: (id: string, updates: any) => Promise<{ success: boolean; error?: string }>;
  setCheckoutSuccessData?: (data: any) => void;
}

export const CashierCheckoutPanel: React.FC<CashierCheckoutPanelProps> = ({
  cashierPanelWidth,
  getPanelWidthClass,
  orders,
  posBridgeUrl,
  billPrinter,
  cashierSelectedOrder,
  cashierMergedOrders,
  cashierCalculatedTotals,
  onPayOrder,
  onBulkPayOrders,
  onUpdateTableStatus,
  setCheckoutSuccessData,
}) => {
  const {
    cashierPaymentMethod,
    setCashierPaymentMethod,
    cashierCashReceived,
    setCashierCashReceived,
    cashierCashChannel,
    setCashierCashChannel,
    cashierCheckoutScope,
    cashierDiscountType,
    setCashierDiscountType,
    cashierDiscountRate,
    setCashierDiscountRate,
    cashierDiscountFlat,
    setCashierDiscountFlat,
    cashierSurchargeType,
    setCashierSurchargeType,
    cashierSurchargeRate,
    setCashierSurchargeRate,
    cashierSurchargeFlat,
    setCashierSurchargeFlat,
    isAdjustingSurcharge,
    setIsAdjustingSurcharge,
    isAdjustingDiscount,
    setIsAdjustingDiscount,
    setSelectedCashierOrderId,
    showCheckoutConfirm,
    setShowCheckoutConfirm,
  } = useDashboardStore(
    useShallow((s) => ({
      cashierPaymentMethod: s.cashierPaymentMethod,
      setCashierPaymentMethod: s.setCashierPaymentMethod,
      cashierCashReceived: s.cashierCashReceived,
      setCashierCashReceived: s.setCashierCashReceived,
      cashierCashChannel: s.cashierCashChannel,
      setCashierCashChannel: s.setCashierCashChannel,
      cashierCheckoutScope: s.cashierCheckoutScope,
      cashierDiscountType: s.cashierDiscountType,
      setCashierDiscountType: s.setCashierDiscountType,
      cashierDiscountRate: s.cashierDiscountRate,
      setCashierDiscountRate: s.setCashierDiscountRate,
      cashierDiscountFlat: s.cashierDiscountFlat,
      setCashierDiscountFlat: s.setCashierDiscountFlat,
      cashierSurchargeType: s.cashierSurchargeType,
      setCashierSurchargeType: s.setCashierSurchargeType,
      cashierSurchargeRate: s.cashierSurchargeRate,
      setCashierSurchargeRate: s.setCashierSurchargeRate,
      cashierSurchargeFlat: s.cashierSurchargeFlat,
      setCashierSurchargeFlat: s.setCashierSurchargeFlat,
      isAdjustingSurcharge: s.isAdjustingSurcharge,
      setIsAdjustingSurcharge: s.setIsAdjustingSurcharge,
      isAdjustingDiscount: s.isAdjustingDiscount,
      setIsAdjustingDiscount: s.setIsAdjustingDiscount,
      setSelectedCashierOrderId: s.setSelectedCashierOrderId,
      showCheckoutConfirm: s.showCheckoutConfirm,
      setShowCheckoutConfirm: s.setShowCheckoutConfirm,
    }))
  );

  const [isCheckoutSubmitting, setIsCheckoutSubmitting] = useState(false);

  // ─── Tier B: Google Identity Protection ───────────────────────────────────
  const [cashierMemberData, setCashierMemberData] = React.useState<any>(null);
  const [cashierMemberLoading, setCashierMemberLoading] = React.useState(false);

  const fetchMemberData = React.useCallback(async (customerName: string) => {
    try {
      const cached = memberService.getMemberByName(customerName);
      if (cached?.email) {
        setCashierMemberLoading(true);
        try {
          const res = await apiFetch(`/api/members/${encodeURIComponent(cached.email)}`);
          if (res.ok) {
            const data = await res.json();
            setCashierMemberData(data);
            memberService.updateMember(cached.email, {
              balance: data.balance,
              points: data.points,
            });
            return;
          }
        } finally {
          setCashierMemberLoading(false);
        }
        setCashierMemberData(cached);
        await apiFetch('/api/members', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cached.email,
            name: cached.name,
            avatar: cached.avatar,
            balance: cached.balance || 0,
            points: cached.points || 0,
          }),
        });
        return;
      }
    } catch (e) {
      console.error('[Members] fetchMemberData error:', e);
    }
    setCashierMemberData(null);
  }, []);

  const selectedOrderId = cashierSelectedOrder?.id;
  const selectedCustomerName = cashierSelectedOrder?.customerName;

  React.useEffect(() => {
    if (cashierPaymentMethod === 'member' && selectedCustomerName) {
      fetchMemberData(selectedCustomerName);
    } else {
      setCashierMemberData(null);
    }
  }, [cashierPaymentMethod, selectedOrderId, selectedCustomerName, fetchMemberData]);

  const handleCashierCheckoutSubmit = async () => {
    if (!cashierSelectedOrder || !onPayOrder) return;
    if (isCheckoutSubmitting) return;

    if (cashierPaymentMethod === 'cash' && cashierCashReceived < cashierCalculatedTotals.total) {
      alert(
        `⚠️ 實收現金金額不足！實收 (NT$ ${cashierCashReceived}) 需大於或等於應收總額 (NT$ ${cashierCalculatedTotals.total})。`
      );
      return;
    }

    let cashierDeductedEmail: string | null = null;
    let cashierDeductedAmount = 0;

    if (cashierPaymentMethod === 'member') {
      const member = cashierSelectedOrder?.customerName
        ? memberService.getMemberByName(cashierSelectedOrder.customerName)
        : null;
      const vipEmail = member?.email || '';
      const deductResult = await deductMemberBalanceForCheckout(
        vipEmail,
        cashierCalculatedTotals.total,
        cashierSelectedOrder?.id
      );
      if (!deductResult.success) {
        alert(`⚠️ ${deductResult.error}`);
        return;
      }
      cashierDeductedEmail = deductResult.email || vipEmail;
      cashierDeductedAmount = deductResult.amount || cashierCalculatedTotals.total;
    }

    setIsCheckoutSubmitting(true);
    try {
      const change =
        cashierPaymentMethod === 'cash' ? cashierCashReceived - cashierCalculatedTotals.total : 0;

      const mergedTableIds = cashierMergedOrders.map((o) => o.tableNumber);
      const mergedOrderIds = cashierMergedOrders.map((o) => o.id);

      const checkoutRecord = {
        id: `TX-bulk-${mergedOrderIds[0]}`,
        orderId: cashierSelectedOrder.id,
        tableNumber: cashierSelectedOrder.tableNumber,
        mergedTableNumbers: mergedTableIds,
        mergedOrderIds,
        subtotal: cashierCalculatedTotals.subtotal,
        discount: cashierCalculatedTotals.discount,
        serviceCharge: cashierCalculatedTotals.surcharge,
        total: cashierCalculatedTotals.total,
        amountPaid:
          cashierPaymentMethod === 'cash' ? cashierCashReceived : cashierCalculatedTotals.total,
        changeProvided: change,
        paymentMethod: cashierPaymentMethod,
        checkoutTime: new Date().toISOString(),
      };

      const dbPostRecord = {
        id: checkoutRecord.id,
        orderId: checkoutRecord.orderId,
        tableNumber: checkoutRecord.tableNumber,
        subtotal: checkoutRecord.subtotal,
        discount: checkoutRecord.discount,
        serviceCharge: checkoutRecord.serviceCharge,
        total: checkoutRecord.total,
        amountPaid: checkoutRecord.amountPaid,
        changeProvided: checkoutRecord.changeProvided,
        paymentMethod: checkoutRecord.paymentMethod,
        checkoutTime: checkoutRecord.checkoutTime,
      };

      const staticMergedOrders = [...cashierMergedOrders];

      if (onBulkPayOrders) {
        await onBulkPayOrders(
          staticMergedOrders.map((o) => o.id),
          {
            paymentMethod: cashierPaymentMethod,
            subtotal: cashierCalculatedTotals.subtotal,
            serviceCharge: cashierCalculatedTotals.surcharge,
            discount: cashierCalculatedTotals.discount,
            total: cashierCalculatedTotals.total,
            cashTendered:
              cashierPaymentMethod === 'cash' ? cashierCashReceived : cashierCalculatedTotals.total,
            changeAmount: change,
            tableNumbers: mergedTableIds,
            checkoutRecord: dbPostRecord,
          }
        );
      } else {
        for (let i = 0; i < staticMergedOrders.length; i++) {
          const ord = staticMergedOrders[i];
          if (ord.id === cashierSelectedOrder.id) {
            await onPayOrder(cashierSelectedOrder.id, {
              paymentMethod: cashierPaymentMethod,
              subtotal: cashierCalculatedTotals.subtotal,
              serviceCharge: cashierCalculatedTotals.surcharge,
              discount: cashierCalculatedTotals.discount,
              total: cashierCalculatedTotals.total,
              isPaid: true,
              checkoutRecord: dbPostRecord,
            });
          } else {
            await onPayOrder(ord.id, {
              paymentMethod: cashierPaymentMethod,
              subtotal: 0,
              serviceCharge: 0,
              discount: 0,
              total: 0,
              isPaid: true,
            });
          }
        }

        if (onUpdateTableStatus) {
          const uniqueTableIds: string[] = Array.from(new Set<string>(mergedTableIds));
          for (const tid of uniqueTableIds) {
            if (tid && !isTakeoutTable(tid)) {
              const remainingUnpaidForTable = orders.filter(
                (o) =>
                  String(o.tableNumber).trim() === String(tid).trim() &&
                  !staticMergedOrders.some((m) => m.id === o.id) &&
                  !o.isPaid &&
                  o.status !== 'cancelled'
              );
              if (remainingUnpaidForTable.length === 0) {
                await onUpdateTableStatus(tid, {
                  status: 'cleaning',
                  preservedFor: '',
                  mergedWith: '',
                  cleaningStartedAt: new Date().toISOString(),
                });
              }
            }
          }
        }
      }

      setSelectedCashierOrderId(null);

      const distinctTableDisplay = Array.from(
        new Set(staticMergedOrders.map((o) => o.tableNumber))
      ).join(' + ');

      setCheckoutSuccessData?.({
        id: cashierSelectedOrder.id,
        tableNumber: distinctTableDisplay || cashierSelectedOrder.tableNumber,
        subtotal: checkoutRecord.subtotal,
        discount: checkoutRecord.discount,
        serviceCharge: checkoutRecord.serviceCharge,
        total: checkoutRecord.total,
        amountPaid: checkoutRecord.amountPaid,
        changeProvided: checkoutRecord.changeProvided,
        paymentMethod: checkoutRecord.paymentMethod,
        isCashier: true,
        mergedCount: staticMergedOrders.length,
        checkoutScope: cashierCheckoutScope,
      });

      if (billPrinter?.cashDrawerEnabled) {
        const triggerServerDrawerFallback = () =>
          apiFetch('/api/printer/open-drawer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ settings: billPrinter }),
          })
            .then((res) => res.json())
            .then((data) => console.log('[Cash Drawer Server Log]', data.log))
            .catch((e) => console.error('[Cash Drawer Server Error]', e));

        const targetPort = billPrinter.usbPort?.includes(':')
          ? billPrinter.usbPort.toUpperCase()
          : `${billPrinter.usbPort?.toUpperCase() || 'LPT1'}:`;
        openCashDrawerViaBridge(targetPort, posBridgeUrl)
          .then((bRes) => {
            if (bRes.success) {
              console.log('[Cash Drawer Bridge Success]', bRes.message);
            } else {
              console.warn(
                '[Cash Drawer Bridge Warning] Local bridge failed, triggering server fallback...',
                bRes.message
              );
              triggerServerDrawerFallback();
            }
          })
          .catch((e) => {
            console.warn('[Cash Drawer Bridge Warning]', e);
            triggerServerDrawerFallback();
          });
      }
    } catch (err: any) {
      console.error('[Cashier Checkout processing error]', err);
      const rb = await rollbackMemberDeduction(cashierDeductedEmail, cashierDeductedAmount);
      if (rb.success) {
        alert(
          `❌ 收銀失敗！已自動撤銷會員扣款，返還 NT$ ${cashierDeductedAmount}。\n錯誤原因: ${err?.message || String(err)}`
        );
        return;
      }
      alert(`❌ 收銀失敗: ${err?.message || String(err)}`);
    } finally {
      setIsCheckoutSubmitting(false);
    }
  };

  const handleOpenConfirm = async () => {
    if (!cashierSelectedOrder) return;

    if (cashierPaymentMethod === 'cash' && cashierCashReceived < cashierCalculatedTotals.total) {
      alert(
        `⚠️ 實收現金金額不足！實收 (NT$ ${cashierCashReceived}) 需大於或等於應收總額 (NT$ ${cashierCalculatedTotals.total})。`
      );
      return;
    }

    if (cashierPaymentMethod === 'member') {
      const memberToValidate = cashierMemberData;
      if (!memberToValidate?.email) {
        alert('⚠️ 找不到會員帳號資料，無法使用儲值卡付款。請確認訂單綁定了 Google 會員。');
        return;
      }
      try {
        const vRes = await apiFetch(`/api/members/${encodeURIComponent(memberToValidate.email)}`);
        if (!vRes.ok) {
          alert('⚠️ 無法從後端驗證會員餘額，請稍後再試。');
          return;
        }
        const freshMember = await vRes.json();
        setCashierMemberData(freshMember);
        if (freshMember.balance < cashierCalculatedTotals.total) {
          alert(
            `⚠️ 【後端驗證】會員餘額不足！\n後端核實餘額：NT$ ${freshMember.balance}\n應收總額：NT$ ${cashierCalculatedTotals.total}\n\n請先進行現場儲值增額再結帳。`
          );
          return;
        }
      } catch (err) {
        alert(`⚠️ 後端驗證連線失敗，請確認伺服器正常運作後再試。\n${err}`);
        return;
      }
    }

    setShowCheckoutConfirm(true);
  };

  return (
    <>
      <div
        className={`bg-[#121212] border border-white/15 rounded-2xl p-6 w-full ${getPanelWidthClass(cashierPanelWidth)} max-h-[92vh] flex flex-col relative shadow-2xl animate-scaleUp overflow-y-auto min-w-0`}
        id="cashier-checkout-right-subpanel"
      >
        <div className="flex-1 flex flex-col justify-between min-h-0" id="cashier-active-payment-area">
          <div className="flex-1 overflow-y-auto space-y-4 text-left pr-2">
            {/* Payment Method Selector Grid */}
            <div className="space-y-2">
              <span className="text-[10px] text-zinc-500 font-bold tracking-wider uppercase block">
                💳 選擇收銀支付管道 (Payment Method Selector)
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'cash', label: '💵 現金收銀', desc: '實收大鈔與選管道' },
                  { id: 'credit', label: '💳 信用卡結', desc: '預設 10% 服務加成' },
                  { id: 'member', label: '⭐️ 會員儲值', desc: '扣抵會員與儲值管理' },
                  { id: 'twqr', label: '📱 TWQR支付', desc: '預設 10% 服務加成' },
                ].map((pay) => {
                  const isAct = cashierPaymentMethod === pay.id;
                  return (
                    <button
                      key={pay.id}
                      type="button"
                      onClick={() => {
                        setCashierPaymentMethod(pay.id);
                        if (pay.id === 'credit' || pay.id === 'twqr') {
                          setCashierSurchargeRate(10);
                          setCashierSurchargeFlat(0);
                          setCashierSurchargeType('percent');
                        } else {
                          setCashierSurchargeRate(0);
                          setCashierSurchargeFlat(0);
                          setCashierSurchargeType('percent');
                        }
                      }}
                      className={`text-left rounded-xl p-2.5 border cursor-pointer flex flex-col justify-between transition-all active:scale-95 duration-100 ${
                        isAct
                          ? pay.id === 'member'
                            ? 'bg-amber-400/10 border-amber-400 text-white shadow shadow-amber-400/10'
                            : 'bg-[#E5B453]/10 border-[#E5B453] text-white shadow shadow-[#E5B453]/10'
                          : 'bg-[#161616] border-white/5 text-zinc-400 hover:text-white hover:border-white/10'
                      }`}
                    >
                      <span className={`font-bold text-xs ${isAct ? 'text-[#E5B453]' : 'text-zinc-300'}`}>
                        {pay.label}
                      </span>
                      <span className="text-[9px] opacity-60 mt-0.5 block leading-tight">
                        {pay.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {cashierPaymentMethod === 'cash' && (
              <CashierCashNumpad
                totalDue={cashierCalculatedTotals.total}
                cashierCashReceived={cashierCashReceived}
                setCashierCashReceived={setCashierCashReceived}
                cashierCashChannel={cashierCashChannel}
                setCashierCashChannel={setCashierCashChannel}
              />
            )}

            {cashierPaymentMethod === 'member' && (
              <CashierMemberBalanceCard
                cashierSelectedOrder={cashierSelectedOrder}
                totalDue={cashierCalculatedTotals.total}
                cashierMemberData={cashierMemberData}
                setCashierMemberData={setCashierMemberData}
                cashierMemberLoading={cashierMemberLoading}
                setCashierCashReceived={setCashierCashReceived}
              />
            )}
          </div>

          {/* Bottom Area: Calculation & Submit */}
          <div className="bg-[#161616] border-t border-white/10 p-4 rounded-xl space-y-3 font-sans mt-2.5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs text-zinc-400">
              <div className="text-left bg-black/20 p-2 border border-white/5 rounded-lg">
                <span className="text-[9px] text-zinc-500 font-sans">原小計 Subtotal</span>
                <p className="font-mono text-xs text-white font-bold mt-0.5">
                  NT$ {cashierCalculatedTotals.subtotal}
                </p>
              </div>
              <div
                onClick={() => {
                  setIsAdjustingDiscount(!isAdjustingDiscount);
                  setIsAdjustingSurcharge(false);
                }}
                className={`text-left bg-black/20 p-2 border rounded-lg cursor-pointer transition active:scale-95 duration-100 group ${
                  isAdjustingDiscount
                    ? 'border-[#E5B453] bg-zinc-900 shadow-lg'
                    : 'border-white/5 hover:border-[#E5B453] hover:bg-zinc-900'
                }`}
                title="點擊此處可快速調整折扣 (Discount Modifier)"
              >
                <span className="text-[9px] text-[#E5B453]/80 group-hover:text-[#E5B453] font-bold flex items-center justify-between font-sans">
                  <span>割引折扣 Discount ⚙️</span>
                  <span className="text-[8px] opacity-65">
                    {isAdjustingDiscount ? '調整中' : '點擊調整'}
                  </span>
                </span>
                <p className="font-mono text-xs text-rose-400 font-bold mt-0.5">
                  {cashierCalculatedTotals.discount > 0
                    ? `- NT$ ${cashierCalculatedTotals.discount}`
                    : 'NT$ 0'}
                </p>
              </div>
              <div
                onClick={() => {
                  setIsAdjustingSurcharge(!isAdjustingSurcharge);
                  setIsAdjustingDiscount(false);
                }}
                className={`text-left bg-black/20 p-2 border rounded-lg cursor-pointer transition active:scale-95 duration-100 group ${
                  isAdjustingSurcharge
                    ? 'border-blue-500 bg-zinc-900 shadow-lg'
                    : 'border-white/5 hover:border-blue-500 hover:bg-zinc-900'
                }`}
                title="點擊此處可快速調整加成 (Surcharge Modifier)"
              >
                <span className="text-[9px] text-[#4b9eff]/80 group-hover:text-blue-400 font-bold flex items-center justify-between font-sans">
                  <span>服務成加 Surcharge ⚙️</span>
                  <span className="text-[8px] opacity-65">
                    {isAdjustingSurcharge ? '調整中' : '點擊調整'}
                  </span>
                </span>
                <p className="font-mono text-xs text-blue-400 font-bold mt-0.5">
                  {cashierCalculatedTotals.surcharge > 0
                    ? `+ NT$ ${cashierCalculatedTotals.surcharge}`
                    : 'NT$ 0'}
                </p>
              </div>
              <div className="text-left bg-[#1f1e1b] p-2 border border-amber-500/20 rounded-lg">
                <span className="text-[9px] text-amber-500 font-bold">總實收 Pay Total</span>
                <p className="font-mono text-sm text-[#E5B453] font-black mt-0.5">
                  NT$ {cashierCalculatedTotals.total}
                </p>
              </div>
            </div>

            {(isAdjustingDiscount || isAdjustingSurcharge) && (
              <div className="bg-zinc-950 border border-white/10 p-3.5 rounded-xl space-y-3.5 animate-fadeIn">
                {isAdjustingDiscount && (
                  <CashierAdjustmentCard
                    kind="discount"
                    variant="drawer"
                    adjustmentType={cashierDiscountType}
                    onChangeType={setCashierDiscountType}
                    rate={cashierDiscountRate}
                    onChangeRate={setCashierDiscountRate}
                    flat={cashierDiscountFlat}
                    onChangeFlat={setCashierDiscountFlat}
                    maxFlat={cashierSelectedOrder.subtotal}
                    onCloseDrawer={() => setIsAdjustingDiscount(false)}
                  />
                )}
                {isAdjustingSurcharge && (
                  <CashierAdjustmentCard
                    kind="surcharge"
                    variant="drawer"
                    adjustmentType={cashierSurchargeType}
                    onChangeType={setCashierSurchargeType}
                    rate={cashierSurchargeRate}
                    onChangeRate={setCashierSurchargeRate}
                    flat={cashierSurchargeFlat}
                    onChangeFlat={setCashierSurchargeFlat}
                    onCloseDrawer={() => setIsAdjustingSurcharge(false)}
                  />
                )}
              </div>
            )}

            <div className="bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-[11px] flex items-center justify-between text-zinc-300">
              <span className="text-zinc-400">結帳模式：</span>
              <span className="font-bold font-mono text-[#E5B453]">
                {cashierCheckoutScope === 'single' && '🔹 獨立單一結帳 (僅本單)'}
                {cashierCheckoutScope === 'same_table' && `🔸 同桌合併結帳 (${cashierMergedOrders.length} 筆)`}
                {cashierCheckoutScope === 'all_merged' && `🔷 跨桌全併結帳 (${cashierMergedOrders.length} 筆)`}
                {cashierCheckoutScope === 'custom' && `⚙️ 自訂勾選結帳 (${cashierMergedOrders.length} 筆)`}
              </span>
            </div>

            <div className="flex items-center space-x-2.5 pt-1">
              <button
                type="button"
                onClick={() => setSelectedCashierOrderId(null)}
                className="px-4 py-2 border border-white/5 hover:bg-white/5 rounded-lg font-bold text-xs text-zinc-400 transition cursor-pointer active:scale-95"
              >
                放棄本單
              </button>
              <button
                type="button"
                id="cashier-submit-checkout-btn"
                onClick={handleOpenConfirm}
                className="flex-1 py-2 text-xs font-black text-slate-900 bg-[#E5B453] hover:bg-amber-400 active:scale-[0.98] transition shadow-md shadow-[#E5B453]/10 cursor-pointer rounded-lg flex items-center justify-center gap-1.5"
              >
                <Coins size={14} />
                <span>
                  {cashierCheckoutScope === 'single'
                    ? `🎯 確認本單獨立收銀 (NT$ ${cashierCalculatedTotals.total})`
                    : `🎯 確認合併收銀 (${cashierMergedOrders.length} 筆 · NT$ ${cashierCalculatedTotals.total})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <CashierCheckoutConfirmModal
        isOpen={showCheckoutConfirm}
        cashierSelectedOrder={cashierSelectedOrder}
        cashierMergedOrders={cashierMergedOrders}
        cashierCheckoutScope={cashierCheckoutScope}
        cashierPaymentMethod={cashierPaymentMethod}
        cashierCalculatedTotals={cashierCalculatedTotals}
        cashierDiscountType={cashierDiscountType}
        cashierDiscountRate={cashierDiscountRate}
        cashierSurchargeType={cashierSurchargeType}
        cashierSurchargeRate={cashierSurchargeRate}
        cashierCashReceived={cashierCashReceived}
        isCheckoutSubmitting={isCheckoutSubmitting}
        onClose={() => setShowCheckoutConfirm(false)}
        onConfirm={handleCashierCheckoutSubmit}
      />
    </>
  );
};
