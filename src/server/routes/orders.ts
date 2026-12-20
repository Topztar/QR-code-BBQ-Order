import express from 'express';
import { Order, MenuItem, TableConfig, Reservation } from '../../types';
import { registerOrderQueriesRoutes } from './orders/queries';
import { registerOrderSubmitRoutes } from './orders/submit';
import { registerOrderMutationsRoutes } from './orders/mutations';
import { registerOrderCheckoutRoutes } from './orders/checkout';
import { registerOrderKdsRoutes } from './orders/kds';

export interface OrderRouteContext {
  getLiveOrders: () => Order[];
  setLiveOrders: (orders: Order[]) => void;
  getLiveTables: () => TableConfig[];
  getLiveMenu: () => MenuItem[];
  getLiveReservations: () => Reservation[];
  getLivePrinterIp: () => string;
  getLivePrinterSettings: () => any;
  getPrintLogs: () => any[];
  getFirestoreDb: () => any;
  isStoreOpen: () => boolean;
  getTaiwanDateString: () => string;
  calculatePromoDiscount: (items: any[]) => number;
  triggerCashDrawerOpen: (settings: any) => Promise<{ success: boolean; log: string }>;
  saveStateToDisk: () => void;
  orderRateLimiter?: express.RequestHandler;
  ratingRateLimiter?: express.RequestHandler;
  historyRateLimiter?: express.RequestHandler;
  getLiveIngredients?: () => any[];
  getInventoryLogs?: () => any[];
  getLiveStaffPin?: () => string;
  getLiveOperatingHours?: () => any[];
  getLiveRestDays?: () => string[];
  getLiveServicePaused?: () => boolean;
}

export function registerOrdersRoutes(app: express.Express, ctx: OrderRouteContext) {
  registerOrderQueriesRoutes(app, ctx);
  registerOrderSubmitRoutes(app, ctx);
  registerOrderMutationsRoutes(app, ctx);
  registerOrderCheckoutRoutes(app, ctx);
  registerOrderKdsRoutes(app, ctx);
}
