import { computeDishDeductions } from '@sabay/shared';
import { submitOrderTransaction } from './orders.submit.service';
import {
  confirmOrderTransaction,
  updateOrderStatusTransaction,
  updateOrderItemsTransaction,
  completeOrderTransaction,
  toggleOrderItemCompleteTransaction,
} from './orders.mutation.service';
import {
  checkoutOrderTransaction,
  bulkCheckoutTransaction,
} from './orders.checkout.service';
import {
  claimKdsKitchenRoleTransaction,
  heartbeatKdsKitchenRoleTransaction,
  releaseKdsKitchenRoleTransaction,
} from './orders.kds.service';

export {
  computeDishDeductions,
  confirmOrderTransaction,
  submitOrderTransaction,
  updateOrderStatusTransaction,
  updateOrderItemsTransaction,
  checkoutOrderTransaction,
  bulkCheckoutTransaction,
  completeOrderTransaction,
  toggleOrderItemCompleteTransaction,
  claimKdsKitchenRoleTransaction,
  heartbeatKdsKitchenRoleTransaction,
  releaseKdsKitchenRoleTransaction,
};
