import React, { useMemo, useState, useEffect } from 'react';
import { Calendar } from 'lucide-react';
import { Ingredient, Order, PrinterConfig } from '../../types';
import { getLocalizedText } from '../../utils/i18n';
import { safeStorage } from '../../lib/safeStorage';
import { sessionAuth } from '../../lib/sessionAuth';
import { clearOfflineQueue } from '../../lib/offlineQueue';
import { apiFetch } from '../../lib/api';
import { printViaBridge } from '../../lib/posBridgeClient';
import { getLocalDateString, isOrderOnLocalDate } from './ManagerDashboardUtils';
import { orderCalculationService } from '@sabay/shared';
import { buildEodReceiptText, EodItemQuantity } from './eod/buildEodReceiptText';
import { EodUnpaidOrdersColumn } from './eod/EodUnpaidOrdersColumn';
import { EodInventoryDeductionColumn } from './eod/EodInventoryDeductionColumn';
import { EodReceiptPreviewColumn } from './eod/EodReceiptPreviewColumn';

const localStorage = safeStorage;

const getEodDeductionLockKey = (dateStr: string) => `sabay-eod-inventory-deducted-${dateStr}`;

const isLocalDevHost = () =>
  typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname);

export interface ManagerEodTabProps {
  orders: Order[];
  ingredients: Ingredient[];
  menuItems: any[];
  eodSelectedDate: string;
  setEodSelectedDate: (date: string) => void;
  recipeCompositionMap: { [dishId: string]: { name: string; qty: string }[] };
  billPrinter: PrinterConfig;
  posBridgeUrl: string;
  printerIp: string;
  onRestock: (id: string, amount: number) => Promise<void>;
  fetchInventoryLogs: () => Promise<void>;
  onPayOrder?: (
    orderId: string,
    checkoutData?: {
      paymentMethod?: string;
      subtotal?: number;
      serviceCharge?: number;
      total?: number;
      discount?: number;
      isPaid?: boolean;
    }
  ) => Promise<void>;
  setPrintConfirmData: (data: any) => void;
  onStaffLogout?: () => void;
}

const ManagerEodTab: React.FC<ManagerEodTabProps> = ({
  orders,
  ingredients,
  menuItems,
  eodSelectedDate,
  setEodSelectedDate,
  recipeCompositionMap,
  billPrinter,
  posBridgeUrl,
  printerIp,
  onRestock,
  fetchInventoryLogs,
  onPayOrder,
  setPrintConfirmData,
  onStaffLogout,
}) => {
  const todayStr = getLocalDateString();
  const isToday = eodSelectedDate === todayStr;
  const dateLabel = isToday ? '今日' : eodSelectedDate;
  const eodDeductionLockKey = getEodDeductionLockKey(eodSelectedDate);
  const [isDeducting, setIsDeducting] = useState(false);
  const [isEodDeductedForDate, setIsEodDeductedForDate] = useState<boolean>(
    () => localStorage.getItem(eodDeductionLockKey) === 'true'
  );

  useEffect(() => {
    setIsEodDeductedForDate(localStorage.getItem(getEodDeductionLockKey(eodSelectedDate)) === 'true');
  }, [eodSelectedDate]);

  const dailyOrders = useMemo(
    () => orders.filter((o) => isOrderOnLocalDate(o.createdAt, eodSelectedDate)),
    [orders, eodSelectedDate]
  );
  const paidOrders = useMemo(() => dailyOrders.filter((o) => o.isPaid), [dailyOrders]);
  const unpaidOrders = useMemo(
    () => dailyOrders.filter((o) => !o.isPaid && o.status !== 'cancelled'),
    [dailyOrders]
  );

  const { totalRev, cashSum, creditSum, twqrSum, memberSum } = useMemo(() => {
    let tr = 0, cs = 0, cr = 0, tw = 0, ms = 0;
    paidOrders.forEach((ord) => {
      const { total } = orderCalculationService.calculateOrderPricing(ord, menuItems);
      tr += total;
      if (ord.paymentMethod === 'cash') cs += total;
      else if (ord.paymentMethod === 'credit') cr += total;
      else if (ord.paymentMethod === 'twqr') tw += total;
      else if (ord.paymentMethod === 'member') ms += total;
    });
    return { totalRev: tr, cashSum: cs, creditSum: cr, twqrSum: tw, memberSum: ms };
  }, [paidOrders, menuItems]);

  const itemQuants = useMemo(() => {
    const quants: Record<string, EodItemQuantity> = {};
    paidOrders.forEach((o) => {
      o.items.forEach((it) => {
        const label = getLocalizedText(it.name, 'zh');
        if (!quants[label]) quants[label] = { zh: label, qty: 0 };
        quants[label].qty += it.qty;
      });
    });
    return quants;
  }, [paidOrders]);

  const calculatedDeductions = useMemo(() => {
    const deductions: Record<string, number> = {};
    const ingredientById = new Map<string, Ingredient>();
    const ingredientByName = new Map<string, Ingredient>();
    ingredients.forEach((ig) => {
      deductions[ig.id] = 0;
      ingredientById.set(ig.id, ig);
      ingredientByName.set(getLocalizedText(ig.name, 'zh'), ig);
    });

    paidOrders.forEach((o) => {
      o.items.forEach((it) => {
        const targetKey = it.menuItemId || it.id;
        const recipe = recipeCompositionMap[targetKey] || recipeCompositionMap[it.id];
        recipe?.forEach((rec) => {
          const ingObj = ingredientByName.get(rec.name) || ingredientById.get(rec.name);
          if (ingObj) {
            const match = rec.qty.match(/([\d.]+)/);
            const amountPerItem = match ? parseFloat(match[1]) : 1;
            deductions[ingObj.id] += amountPerItem * it.qty;
          }
        });
      });
    });
    return deductions;
  }, [ingredients, paidOrders, recipeCompositionMap]);

  const hasPositiveDeductions = Object.values(calculatedDeductions).some((v) => v > 0);

  const handlePerformInventoryEodDeduction = async (options?: { silent?: boolean }) => {
    if (isDeducting) return false;
    if (localStorage.getItem(eodDeductionLockKey) === 'true' || isEodDeductedForDate) {
      if (!options?.silent) {
        alert(`⚠️ ${eodSelectedDate} 當日配餐食材庫存已執行過關帳連動扣減，系統已自動攔截重複扣帳！`);
      }
      return true;
    }

    setIsDeducting(true);
    let successCount = 0;
    let skippedDuplicateCount = 0;
    try {
      for (const ig of ingredients) {
        const consumption = calculatedDeductions[ig.id] || 0;
        if (consumption > 0) {
          const res = await apiFetch('/api/inventory/adjust', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ingredientId: ig.id,
              quantityChanged: -consumption,
              idempotencyKey: `eod_deduct_${eodSelectedDate}_${ig.id}`,
              note: `EOD 每日關帳自動扣減 (${eodSelectedDate})：已售餐品配方消耗核銷`,
            }),
          });
          if (res.ok) {
            const payload = await res.json().catch(() => ({}));
            if (payload?.alreadyDeducted) skippedDuplicateCount++;
            else successCount++;
          }
        }
      }
      localStorage.setItem(eodDeductionLockKey, 'true');
      setIsEodDeductedForDate(true);
      if (!options?.silent) {
        if (skippedDuplicateCount > 0 && successCount === 0) {
          alert(`⚠️ ${eodSelectedDate} 當日配餐食材庫存已由伺服器冪等鎖核銷完畢，未重複扣減。`);
        } else {
          alert(`🎉 庫存連動扣除成功！已為您同步自動化核銷對應 ${successCount} 項餐品配方食材物料流向 (${eodSelectedDate})。`);
        }
      }
      if (ingredients.length > 0) {
        await onRestock(ingredients[0].id, 0); // Sync parent state
      }
      await fetchInventoryLogs();
      return true;
    } catch (err) {
      console.error(err);
      if (!options?.silent) alert('❌ 自動配方庫存扣減時發生預期外錯誤');
      return false;
    } finally {
      setIsDeducting(false);
    }
  };

  const buildReceiptBody = () =>
    buildEodReceiptText({
      eodSelectedDate,
      isToday,
      totalRev,
      paidCount: paidOrders.length,
      unpaidCount: unpaidOrders.length,
      cashSum,
      creditSum,
      twqrSum,
      memberSum,
      itemQuants,
      ingredients,
      calculatedDeductions,
      billPrinter,
    });

  const handleEodReceiptPrint = () => {
    const receiptBody = buildReceiptBody();
    const targetPort = billPrinter.usbPort?.includes(':')
      ? billPrinter.usbPort.toUpperCase()
      : `${billPrinter.usbPort?.toUpperCase() || 'LPT1'}:`;

    // 1. Local Windows POS bridge (always attempted)
    printViaBridge({ text: receiptBody, port: targetPort, autoOpenDrawer: false }, posBridgeUrl).catch(() => {});

    // 2. Backend print-receipt endpoint only exists on the local dev Express server (avoid 404 on Cloud Functions)
    if (isLocalDevHost()) {
      apiFetch('/api/printer/print-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target: 'eod',
          text: receiptBody,
          settings: { ...billPrinter, usbPort: targetPort },
          title: `每日結算日報表 (${eodSelectedDate})`,
        }),
      }).catch(() => {});
    }

    // 3. Browser print preview fallback
    const pWin = window.open();
    if (pWin) {
      pWin.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8">
            <title>SABAY 每日結帳報表 (EOD) - ${eodSelectedDate}</title>
            <style>
              body {
                font-family: "Microsoft JhengHei", "PingFang TC", "Heiti TC", "Noto Sans TC", "Segoe UI", sans-serif, monospace;
                background: #fff;
                color: #000;
                padding: 20px;
                font-size: ${billPrinter.width === '58mm' ? '12px' : '14px'};
                max-width: ${billPrinter.width === '58mm' ? '280px' : '400px'};
                margin: 0 auto;
                white-space: pre-wrap;
                word-break: break-all;
              }
            </style>
          </head>
          <body>
            <pre style="font-family: inherit;">${receiptBody}</pre>
            <script>window.onload = function() { window.print(); }</script>
          </body>
        </html>
      `);
      pWin.document.close();
    }
  };

  const handleRequestPrint = () => {
    setPrintConfirmData({
      title: `列印每日營業結算日報表 (${eodSelectedDate})`,
      ip: printerIp,
      receiptType: 'eod',
      receiptBody: buildReceiptBody(),
      onConfirm: handleEodReceiptPrint,
    });
  };

  const handleCompleteEodAndLogout = async () => {
    if (unpaidOrders.length > 0) {
      const proceed = window.confirm(
        `⚠️ 檢測到 ${eodSelectedDate} 尚有 ${unpaidOrders.length} 筆未結帳點單！確定要強制執行每日總結帳並登出嗎？`
      );
      if (!proceed) return;
    }

    if (hasPositiveDeductions && !isEodDeductedForDate && localStorage.getItem(eodDeductionLockKey) !== 'true') {
      await handlePerformInventoryEodDeduction({ silent: true });
    }

    alert('🏁 每日關帳作業與庫存對帳已核銷完畢，即將登出工作人員並鎖定客用介面！');

    clearOfflineQueue();

    sessionAuth.clear();
    localStorage.removeItem('staff_token');
    localStorage.removeItem('sabay_jwt_token');
    localStorage.removeItem('sabay-staff-auth');
    localStorage.removeItem('sabay-staff-active-tab');
    localStorage.removeItem('sabay-staff-subtab');
    localStorage.removeItem('google-current-member');
    localStorage.removeItem('line-profile');

    if (onStaffLogout) {
      onStaffLogout();
    } else {
      window.history.replaceState({}, '', '/');
      window.location.href = '/';
    }
  };

  const yesterdayStr = getLocalDateString(new Date(Date.now() - 24 * 3600 * 1000));

  return (
    <div className="space-y-6 animate-fadeIn text-left font-sans" id="subtab-section-eod">
      <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-white/5 pb-4">
          <div className="flex items-center space-x-2">
            <span className="text-2xl">🏁</span>
            <div>
              <h4 className="font-bold text-sm text-white">沙貝每日關帳結核系統 (Daily Business EOD Checkout Portal)</h4>
              <p className="text-white/40 text-xs">執行每日店面關帳結算，一鍵更新餐點銷售與原料配銷，產印熱感報表與結存變更，強化營運動能。</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-black/40 border border-white/10 p-1.5 rounded-xl text-xs">
            <span className="text-zinc-400 font-semibold pl-1.5 flex items-center gap-1">
              <Calendar size={13} className="text-[#E5B453]" />
              結算日期:
            </span>
            <input
              type="date"
              value={eodSelectedDate}
              onChange={(e) => {
                if (e.target.value) setEodSelectedDate(e.target.value);
              }}
              className="bg-zinc-900 border border-white/10 text-[#E5B453] font-mono font-bold px-2 py-1 rounded-lg text-xs outline-none focus:border-[#E5B453]"
            />
            <button
              type="button"
              onClick={() => setEodSelectedDate(todayStr)}
              className={`px-2 py-1 rounded-lg font-bold transition text-xs cursor-pointer ${
                isToday ? 'bg-[#E5B453] text-black' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              今日 (Today)
            </button>
            <button
              type="button"
              onClick={() => setEodSelectedDate(yesterdayStr)}
              className={`px-2 py-1 rounded-lg font-bold transition text-xs cursor-pointer ${
                !isToday && eodSelectedDate === yesterdayStr
                  ? 'bg-[#E5B453] text-black'
                  : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              昨日 (Yesterday)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 bg-black/30 p-4 rounded-xl border border-white/5">
          {[
            { label: `${dateLabel} 關帳實收金額`, value: `NT$ ${totalRev}`, color: 'text-[#E5B453]' },
            { label: `已收款單數 (${isToday ? '今日' : '當日'})`, value: `${paidOrders.length} 筆`, color: 'text-white' },
            { label: '現金收訖 (Cash)', value: `NT$ ${cashSum}`, color: 'text-emerald-400' },
            { label: '信用卡收訖 (Credit)', value: `NT$ ${creditSum}`, color: 'text-blue-400' },
            { label: 'TWQR/會員扣抵合計', value: `NT$ ${twqrSum + memberSum}`, color: 'text-teal-400' },
          ].map((kpi) => (
            <div key={kpi.label} className="text-center p-2.5 bg-zinc-900 border border-white/5 rounded-lg">
              <span className="text-[10px] text-zinc-500 block font-semibold">{kpi.label}</span>
              <span className={`text-lg font-mono font-black ${kpi.color}`}>{kpi.value}</span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <EodUnpaidOrdersColumn
            unpaidOrders={unpaidOrders}
            menuItems={menuItems}
            dateLabel={dateLabel}
            onPayOrder={onPayOrder}
          />
          <EodInventoryDeductionColumn
            ingredients={ingredients}
            calculatedDeductions={calculatedDeductions}
            isToday={isToday}
            eodSelectedDate={eodSelectedDate}
            isDeducting={isDeducting}
            isEodDeductedForDate={isEodDeductedForDate}
            onPerformDeduction={() => handlePerformInventoryEodDeduction()}
          />
          <EodReceiptPreviewColumn
            eodSelectedDate={eodSelectedDate}
            isToday={isToday}
            printerWidth={billPrinter.width}
            totalRev={totalRev}
            paidCount={paidOrders.length}
            unpaidCount={unpaidOrders.length}
            cashSum={cashSum}
            creditSum={creditSum}
            twqrSum={twqrSum}
            memberSum={memberSum}
            itemQuants={itemQuants}
            onRequestPrint={handleRequestPrint}
          />
        </div>

        <div className="bg-[#202020] border border-rose-500/20 p-4 rounded-xl flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="text-left space-y-1">
            <span className="text-xs font-bold text-rose-400 tracking-widest block uppercase">🏁 安全結帳與登出強制安全鎖</span>
            <p className="text-[11px] text-zinc-400">執行總營業終結轉後，為求當日帳款安全，系統將自動清理當日點餐通道並登出，返回訪客用餐前台頁面。</p>
          </div>

          <button
            type="button"
            onClick={handleCompleteEodAndLogout}
            className="px-6 py-3 bg-rose-600 hover:bg-rose-500 text-white font-black rounded-lg text-xs tracking-wider transition active:scale-95 cursor-pointer uppercase text-center whitespace-nowrap shrink-0"
          >
            🏁 立即執行每日總結帳登出 Exit Safely
          </button>
        </div>
      </div>
    </div>
  );
};

export { ManagerEodTab, getEodDeductionLockKey };
