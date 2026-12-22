import express from 'express';
import type { Order, MenuItem, Category, TableConfig, Reservation } from '../../../types';

export interface OrderRouteContext {
  getLiveOrders: () => Order[];
  setLiveOrders: (orders: Order[]) => void;
  getLiveTables: () => TableConfig[];
  getLiveMenu: () => MenuItem[];
  getLiveCategories?: () => Category[];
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
