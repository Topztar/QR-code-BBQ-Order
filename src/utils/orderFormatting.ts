import { orderCalculationService } from '@sabay/shared';
import { CustomAddOn, FoodCustomization, Language, MenuItem, Order, OrderItem } from '../types';
import { getLocalizedText } from './i18n';
import { isTakeoutOrder } from './orderUtils';

export interface ItemCustomizationParts {
  spicinessName: string;
  noodleName: string | null;
  soupBaseName: string | null;
  addOns: CustomAddOn[];
  notes: string;
}

export interface FormatCustomizationOptions {
  style?: 'inline' | 'csv' | 'cashier';
  lang?: Language;
}

/**
 * Extracts structured customization display parts for an order item.
 * Shared across CashierOrderDetailPanel, OrderDetailDrilldownModal, and analytics export.
 */
export function formatItemCustomizationParts(
  customization: Partial<FoodCustomization> | null | undefined,
  options: { soupBaseLabel?: string } = {}
): ItemCustomizationParts {
  const spicinessName = customization?.spiciness === 1 ? '辣味' : '不辣';
  const noodleName =
    customization?.noodleType === 'rice-noodle'
      ? '河粉'
      : customization?.noodleType === 'vermicelli'
        ? '米線'
        : null;
  const soupBaseName =
    customization?.soupBase === 'coconut-milk'
      ? options.soupBaseLabel ?? '升級奶香冬蔭 (+NT$ 50)'
      : null;
  const addOns = Array.isArray(customization?.selectedAddOns)
    ? customization.selectedAddOns
    : [];
  const notes = customization?.notes || '';

  return {
    spicinessName,
    noodleName,
    soupBaseName,
    addOns,
    notes,
  };
}

/**
 * Formats an order item's customization into a compact summary string:
 * - `style: 'inline'` (default, OrderDetailDrilldownModal): `"不辣 / 河粉 / 升級奶香冬蔭(+50) / +加蛋(+$20) / 客備：少鹽"`
 * - `style: 'csv'` (useManagerAnalyticsAndExport): `"辣：不辣; 麵：河粉; 湯：椰奶; 加購配料：+加蛋 x1; 備註：少鹽"`
 */
export function formatItemCustomizationSummary(
  itemOrCustomization: Pick<OrderItem, 'customization'> | Partial<FoodCustomization> | null | undefined,
  options: FormatCustomizationOptions = {}
): string {
  const { style = 'inline', lang = 'zh' } = options;
  const customization: Partial<FoodCustomization> | undefined =
    itemOrCustomization && 'customization' in itemOrCustomization
      ? itemOrCustomization.customization
      : (itemOrCustomization as Partial<FoodCustomization> | undefined);

  if (style === 'csv') {
    const details: string[] = [];
    if (customization?.spiciness !== undefined) {
      details.push(`辣：${customization.spiciness === 1 ? '辣味' : '不辣'}`);
    }
    if (customization?.noodleType) {
      const noodle =
        customization.noodleType === 'rice-noodle'
          ? '河粉'
          : customization.noodleType === 'vermicelli'
            ? '米線'
            : '無';
      details.push(`麵：${noodle}`);
    }
    if (customization?.soupBase === 'coconut-milk') {
      details.push('湯：椰奶');
    }
    if (customization?.selectedAddOns && customization.selectedAddOns.length > 0) {
      const addOnsText = customization.selectedAddOns
        .map((addon) => `+${getLocalizedText(addon.name, lang) || String(addon.name)} x${addon.qty || 1}`)
        .join(',');
      details.push(`加購配料：${addOnsText}`);
    }
    if (customization?.notes) {
      details.push(`備註：${customization.notes}`);
    }
    return details.join('; ');
  }

  let addOnsStr = '';
  if (customization?.selectedAddOns && Array.isArray(customization.selectedAddOns)) {
    addOnsStr = customization.selectedAddOns
      .map((a) => `+${getLocalizedText(a.name, lang) || String(a.name)}(+$${a.price})`)
      .join(' ');
  }

  return [
    customization?.spiciness === 1 ? '辣味' : '不辣',
    customization?.noodleType === 'rice-noodle'
      ? '河粉'
      : customization?.noodleType === 'vermicelli'
        ? '米線'
        : '',
    customization?.soupBase === 'coconut-milk' ? '升級奶香冬蔭(+50)' : '',
    addOnsStr,
    customization?.notes ? `客備：${customization.notes}` : '',
  ]
    .filter(Boolean)
    .join(' / ');
}

export interface DineInElapsedAlertResult {
  isDineIn: boolean;
  orderGuests: number;
  orderDisplayTotal: number;
  avgAmt: number;
  timeElapsedMs: number;
  orderIsHourElapsed: boolean;
  orderBelowMinSpend: boolean;
  showDineInAlert: boolean;
}

const ONE_HOUR_MS = 3_600_000;

/**
 * Evaluates the 1-hour dine-in minimum spend elapsed alert for an order.
 * Shared across CashierOrderCard and CashierOrderDetailPanel.
 */
export function getDineInElapsedAlert(
  order: Order,
  menuItems: MenuItem[],
  minSpend: number,
  isSimulated = false,
  nowMs: number = Date.now()
): DineInElapsedAlertResult {
  const isDineIn = !isTakeoutOrder(order);
  const orderGuests = order.guestCount || 1;
  const orderCalculated = orderCalculationService.calculateOrderPricing(order, menuItems);
  const orderDisplayTotal = orderCalculated.total;
  const avgAmt = orderDisplayTotal / orderGuests;
  const orderCreatedAtTime = new Date(order.createdAt).getTime();
  const timeElapsedMs = nowMs - orderCreatedAtTime;

  const orderIsHourElapsed = timeElapsedMs >= ONE_HOUR_MS || isSimulated;
  const orderBelowMinSpend = avgAmt < minSpend;
  const showDineInAlert = isDineIn && orderBelowMinSpend && orderIsHourElapsed;

  return {
    isDineIn,
    orderGuests,
    orderDisplayTotal,
    avgAmt,
    timeElapsedMs,
    orderIsHourElapsed,
    orderBelowMinSpend,
    showDineInAlert,
  };
}
