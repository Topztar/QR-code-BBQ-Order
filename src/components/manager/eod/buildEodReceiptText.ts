import { Ingredient, PrinterConfig } from '../../../types';
import { getLocalizedText } from '../../../utils/i18n';

export interface EodItemQuantity {
  zh: string;
  qty: number;
}

export interface BuildEodReceiptTextParams {
  eodSelectedDate: string;
  isToday: boolean;
  totalRev: number;
  paidCount: number;
  unpaidCount: number;
  cashSum: number;
  creditSum: number;
  twqrSum: number;
  memberSum: number;
  itemQuants: Record<string, EodItemQuantity>;
  ingredients: Ingredient[];
  calculatedDeductions: Record<string, number>;
  billPrinter: PrinterConfig;
  now?: Date;
}

/**
 * Builds the plain-text EOD (End of Day) thermal receipt body.
 * Single source of truth for both the print-preview modal and the direct print dispatch.
 */
export function buildEodReceiptText({
  eodSelectedDate,
  isToday,
  totalRev,
  paidCount,
  unpaidCount,
  cashSum,
  creditSum,
  twqrSum,
  memberSum,
  itemQuants,
  ingredients,
  calculatedDeductions,
  billPrinter,
  now = new Date(),
}: BuildEodReceiptTextParams): string {
  const lines = Object.entries(itemQuants)
    .map(([lbl, val]) => `  • ${lbl.padEnd(16)} x${val.qty}`)
    .join('\n');
  const ingredientLines = ingredients
    .map((ig) => {
      const consumption = calculatedDeductions[ig.id] || 0;
      return `  • ${getLocalizedText(ig.name, 'zh').padEnd(12)}: 剩餘 ${ig.stock} ${ig.unit} (當日已扣減 ${consumption} ${ig.unit})`;
    })
    .join('\n');

  return `
========================================
       沙貝燒烤 (每日營業結算日報表)
========================================
列印時間: ${now.toLocaleString()}
結算日期: ${eodSelectedDate} ${isToday ? '(今日)' : ''}
-----------------------------------------
【${isToday ? '今日' : eodSelectedDate} 營業數據加總】
實收總額 (Net Revenue): NT$ ${totalRev} 元
成功收款單數 (Paid Bills): ${paidCount} 筆
未收細單單數 (Unpaid Bills): ${unpaidCount} 筆

【付款方式明細匯總】
  - 💵 現金收銀 (Cash):   NT$ ${cashSum} 元
  - 💳 信用卡結 (Credit): NT$ ${creditSum} 元
  - 🖥️ 行動支付 (TWQR):   NT$ ${twqrSum} 元
  - 👤 會員儲值 (Member): NT$ ${memberSum} 元
-----------------------------------------
【餐點熱銷排行明細】
${lines || `  (${isToday ? '今日' : eodSelectedDate} 尚無完成收銀單商品)`}
-----------------------------------------
【連動數據庫存原料位變動】
${ingredientLines || '  (尚無庫存異動記錄)'}
-----------------------------------------
設定店名: ${billPrinter.restaurantName}
聯絡電話: ${billPrinter.printTelephone}
店鋪地址: ${billPrinter.printAddress}
========================================`.trim();
}
