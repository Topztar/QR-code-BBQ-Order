import { isMenuItemAvailable } from '@sabay/shared';
import { MenuItem, SoldOutType } from '../types';
import { getTaiwanDateString } from './dateUtils';

/**
 * Evaluates the effective availability of a menu item based on dual-mode sold-out settings.
 * Delegates to the `@sabay/shared` SSOT evaluator (`isMenuItemAvailable`) so frontend,
 * `/api/bootstrap`, `/api/store-status`, and `POST /api/orders` stay 100% consistent.
 */
export function evaluateDishAvailability(
  item: Partial<MenuItem>,
  todayStr: string = getTaiwanDateString()
): { isAvailable: boolean; effectiveSoldOutType: SoldOutType } {
  const result = isMenuItemAvailable(item, todayStr);
  if (result.available) {
    return { isAvailable: true, effectiveSoldOutType: 'none' };
  }

  if (result.reason === 'out_of_stock') {
    return {
      isAvailable: false,
      effectiveSoldOutType: item.soldOutType === 'daily' ? 'daily' : 'permanent',
    };
  }
  if (result.reason === 'daily_sold_out') {
    return { isAvailable: false, effectiveSoldOutType: 'daily' };
  }
  return { isAvailable: false, effectiveSoldOutType: 'permanent' };
}
