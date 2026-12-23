import fs from 'fs';
import path from 'path';
import { PRINTER_CONSTANTS } from '@sabay/shared';
import {
  Order,
  Ingredient,
  MenuItem,
  Category,
  TableConfig,
  OperatingHourSlot,
  Reservation,
} from '../types';
import { PrinterStateManager } from './printerStateManager';

const dataJson = JSON.parse(fs.readFileSync('./public/data.json', 'utf-8'));
export const { INITIAL_MENU, INITIAL_INGREDIENTS, INITIAL_CATEGORIES } = dataJson as {
  INITIAL_MENU: MenuItem[];
  INITIAL_INGREDIENTS: Ingredient[];
  INITIAL_CATEGORIES: Category[];
};

export interface InventoryLog {
  id: string;
  timestamp: string;
  ingredientId: string;
  ingredientName: string;
  type: 'incoming' | 'outgoing' | 'adjustment';
  quantityChanged: number;
  remainingStock: number;
  note?: string;
}

export interface MemberRecord {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  balance: number;
  points: number;
  createdAt: number;
  updatedAt: number;
}

export function getMimeTypeFromExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.svg':
      return 'image/svg+xml';
    case '.bmp':
      return 'image/bmp';
    case '.ico':
      return 'image/x-icon';
    default:
      return 'image/jpeg';
  }
}

export function getSabayAuthenticImage(nameZh: string, defaultImg: string): string {
  if (defaultImg && defaultImg.trim() !== '') return defaultImg;
  const n = nameZh || '';
  if (n.includes('大魷MAMA') || n.includes('魷MAMA')) {
    return 'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('大魷魚') || n.includes('泰鮮大魷魚')) {
    return 'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('板腱牛')) {
    return 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('雞皮')) {
    return 'https://images.unsplash.com/photo-1560614382-3350eb976772?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('牛肉串') || n.includes('牛串') || n.includes('牛肉10串')) {
    return 'https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('羊肉串') || n.includes('羊串') || n.includes('羊肉10串')) {
    return 'https://images.unsplash.com/photo-1519690831526-22458522338f?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('金針菇豬肉') || n.includes('豬五花') || n.includes('豬肉串') || n.includes('豬肉')) {
    return 'https://images.unsplash.com/photo-1527362439-eed8ee0d6f98?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('櫛瓜') || n.includes('娃娃菜') || n.includes('高麗菜') || n.includes('菜')) {
    return 'https://images.unsplash.com/photo-1571091718767-18b5b1457add?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('泰式奶茶') || n.includes('泰奶')) {
    return 'https://images.unsplash.com/photo-1541658016709-82535e94bc69?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('美祿') || n.includes('可哥') || n.includes('可樂') || n.includes('可口')) {
    return 'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('泰奶包') || n.includes('爆漿') || n.includes('包')) {
    return 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('冬蔭功') || n.includes('酸辣')) {
    return 'https://images.unsplash.com/photo-1548943487-a2e4e43b4853?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('啤酒') || n.includes('麒麟') || n.includes('雪山') || n.includes('西貢')) {
    return 'https://images.unsplash.com/photo-1608270586620-248524c67de9?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('豆奶') || n.includes('Vitamilk') || n.includes('椰子') || n.includes('椰奶')) {
    return 'https://images.unsplash.com/photo-1563227812-0ea4c22e6cc8?auto=format&fit=crop&q=80&w=600';
  }
  if (n.includes('A餐') || n.includes('B餐') || n.includes('C餐') || n.includes('D餐')) {
    return 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&q=80&w=600';
  }
  return defaultImg;
}

export function buildSeededMenu(): MenuItem[] {
  return INITIAL_MENU.map((item, index) => {
    const id = item.id;
    const zh = item.name && item.name.zh ? item.name.zh : '';
    const category = item.category || '';

    const containsBeef =
      item.containsBeef || id.includes('beef') || zh.includes('牛肉') || id === 'sk-01' || id === 'nd-02' || id === 'ty-02' || id === 'cb-02';
    const containsPork =
      item.containsPork || id.includes('pork') || zh.includes('豬五花') || zh.includes('豬肉') || id === 'sk-02' || id === 'sk-03' || id === 'sk-07' || id === 'sk-12' || id === 'cb-01';
    const containsSeafood =
      item.containsSeafood || id.includes('seafood') || zh.includes('海鮮') || zh.includes('蝦') || zh.includes('蛤') || id === 'ty-01' || id === 'nd-01' || id.startsWith('sf-');
    const isNotSpicy =
      item.isNotSpicy || category === 'veggies' || category === 'sweets' || category === 'drinks' || category === 'sides' || zh.includes('不辣') || id.startsWith('vg-') || id.startsWith('sw-') || id.startsWith('dr-');

    const updatedImage = getSabayAuthenticImage(zh, item.image || '');

    return {
      ...item,
      image: updatedImage,
      containsBeef,
      containsPork,
      containsSeafood,
      isNotSpicy,
      isSetMeal: !!item.isSetMeal,
      orderIndex: item.orderIndex !== undefined ? item.orderIndex : index,
    };
  });
}

export function createPrinterStateManager(): PrinterStateManager {
  return new PrinterStateManager(process.env.PRINTER_IP || '127.0.0.1', {
    bill: {
      printTelephone: '0966626408',
      connectionType: 'LPT',
      printTimeEnabled: true,
      footerSuffix: '謝謝光臨，歡迎再度光臨！',
      restaurantName: '沙貝燒烤 SABAY BBQ',
      cashDrawerEscPosCommand: '1B700119FA',
      cashDrawerDriver: 'ESC_POS_RAW',
      cashDrawerOposName: 'CashDrawer1',
      fontSizeFactor: 0.8,
      cashDrawerEnabled: true,
      printAddress: '桃園市大園區高鐵北路二段198號1樓',
      width: '58mm',
      usbPort: 'LPT1:',
      ip: '192.168.123.102',
      headerPrefix: '★★★ 顧客結帳明細單 ★★★',
    },
    kitchen: {
      connectionType: 'IP',
      width: '80mm',
      printTelephone: '0966626408',
      printAddress: '桃園市大園區高鐵北路二段198號1樓',
      headerPrefix: '★★★ 廚房工作備餐單 ★★★',
      fontSizeFactor: 1,
      usbPort: 'USB001',
      ip: '' + PRINTER_CONSTANTS.DEFAULT_IP + '',
      restaurantName: '沙貝燒烤',
      footerSuffix: '請主廚盡速配餐出餐！',
      printTimeEnabled: true,
    },
  });
}

export interface LocalServerState {
  liveMenu: MenuItem[];
  liveIngredients: Ingredient[];
  inventoryLogs: InventoryLog[];
  tableCheckoutTimeouts: Map<string, NodeJS.Timeout>;
  liveCategories: Category[];
  defaultCategories: Category[];
  liveStaffPin: string;
  liveSystemVersion: string;
  liveTables: TableConfig[];
  liveReservations: Reservation[];
  liveTakeoutSeq: number;
  lastTakeoutDate: string;
  liveMinSpendPerPerson: number;
  liveOperatingHours: OperatingHourSlot[];
  liveRestDays: string[];
  liveCustomerNotice: string;
  liveServicePaused: boolean;
  liveOptionRules: any[];
  livePromoCombo: any;
  livePromoCombos: any[];
  liveNotificationSettings: any;
  liveOrders: Order[];
  printLogs: { id: string; timestamp: string; content: string; orderId: string; type: 'kitchen' | 'customer' }[];
  promoNotifications: { id: string; timestamp: string; title: string; message: string; badge: string; isRead: boolean }[];
  livePopularItemIds: string[];
  liveMemberPointsRatio: number;
  liveMemberVipThreshold: number;
  liveMemberVipDiscountRate: number;
  liveMemberEnablePointsDiscount: boolean;
  liveMemberPointsRedeemRate: number;
  liveMemberRewards: any[];
  liveMembers: MemberRecord[];
  printerStateManager: PrinterStateManager;
}

export function createInitialLocalServerState(): LocalServerState {
  const liveCategories: Category[] = [...INITIAL_CATEGORIES];
  return {
    liveMenu: buildSeededMenu(),
    liveIngredients: [...INITIAL_INGREDIENTS],
    inventoryLogs: [],
    tableCheckoutTimeouts: new Map<string, NodeJS.Timeout>(),
    liveCategories,
    defaultCategories: [...liveCategories],
    liveStaffPin: process.env.DEFAULT_STAFF_PIN || '070718',
    liveSystemVersion: '6.6.8',
    liveTables: [
      { id: '1', status: 'available', mergedWith: '', preservedFor: '', positionY: 15, positionX: 10, qrCodeUrl: '/?table=1', maxCapacity: 3 },
      { id: '2', status: 'available', mergedWith: '', preservedFor: '', positionX: 35, positionY: 15, qrCodeUrl: '/?table=2', maxCapacity: 3 },
      { id: '3', status: 'available', mergedWith: '', preservedFor: '', qrCodeUrl: '/?table=3', positionX: 60, positionY: 15, maxCapacity: 3 },
      { id: '4', status: 'available', mergedWith: '', preservedFor: '', qrCodeUrl: '/?table=4', positionY: 75, positionX: 10, maxCapacity: 4 },
      { id: '5', status: 'available', mergedWith: '', preservedFor: '', positionX: 10, positionY: 45, qrCodeUrl: '/?table=5', maxCapacity: 4 },
      { id: '6', status: 'available', mergedWith: '', preservedFor: '', qrCodeUrl: '/?table=6', positionY: 45, positionX: 35, maxCapacity: 4 },
      { id: '7', status: 'available', mergedWith: '', preservedFor: '', positionX: 35, qrCodeUrl: '/?table=7', positionY: 75, maxCapacity: 4 },
      { id: '8', status: 'available', mergedWith: '', preservedFor: '', positionY: 45, positionX: 60, qrCodeUrl: '/?table=8', maxCapacity: 2 },
    ],
    liveReservations: [],
    liveTakeoutSeq: 0,
    lastTakeoutDate: new Date().toDateString(),
    liveMinSpendPerPerson: 500,
    liveOperatingHours: [
      { id: 'oh-1', name: '午餐時段 Lunch Session', start: '11:00', end: '14:30', days: [0, 6], isActive: false, isReservableOnly: false },
      { id: 'oh-2', name: '晚餐時段 Dinner Session', start: '17:00', end: '23:30', days: [0, 1, 2, 3, 4, 5, 6], isActive: true, isReservableOnly: false },
      { id: 'oh-manual-1785135298026', name: '調整用', start: '00:00', end: '23:59', days: [0, 1, 2, 3, 4, 5, 6], isActive: false, isReservableOnly: false },
      { id: 'oh-res-1785135317557', name: '預約專用', start: '11:00', end: '12:30', days: [0, 1, 2, 3, 4, 5, 6], isActive: true, isReservableOnly: true },
    ],
    liveRestDays: [],
    liveCustomerNotice:
      '📣 歡迎來到沙貝泰式炭烤！我們提供正宗的泰南冬蔭功&頂級碳烤串燒。營業時間17: 00-00: 30，最後點餐為23:30。內用低消每人 500 元，未達低消用餐限時 60 分鐘。禁帶外食酒水飲料，自帶酒水酌收開瓶費500/支。 餐點標示價格為現金未稅價。 祝您用餐愉快！Sabay Thai BBQ wishes you a delicious meal!',
    liveServicePaused: false,
    liveOptionRules: [
      { name: '加河粉', category: '加配料', id: 'rule-1784360566576', price: 20 },
      { price: 20, id: 'rule-1784360574891', name: '加米線', category: '加配料' },
      { id: 'rule-1784360613823', price: 140, name: '升級套餐(烤蔬菜+泰奶一杯)', category: '加配料' },
      { id: 'rule-1795442254195', price: 0, name: '碳烤', category: '熟度調整' },
    ],
    livePromoCombo: { enabled: true, requiredQty: 10, discountAmount: 20, eligibleItemIds: [] },
    livePromoCombos: [],
    liveNotificationSettings: {},
    liveOrders: [],
    printLogs: [],
    promoNotifications: [],
    livePopularItemIds: [
      'dish-2509271759269',
      'dish-1909191959076',
      'dish-2208071820475',
      'dish-2508252141154',
      'dish-1794398247568',
    ],
    liveMemberPointsRatio: 50,
    liveMemberVipThreshold: 1000,
    liveMemberVipDiscountRate: 0.9,
    liveMemberEnablePointsDiscount: false,
    liveMemberPointsRedeemRate: 1,
    liveMemberRewards: [
      { menuItemId: 'sk-02', fallbackPrice: 10, cost: 900, enabled: false, id: 'rew-01' },
      { id: 'rew-02', menuItemId: 'vg-01', fallbackPrice: 10, enabled: false, cost: 800 },
      { menuItemId: 'dr-01', enabled: false, fallbackPrice: 10, cost: 1800, id: 'rew-03' },
      { id: 'rew-04', fallbackPrice: 10, enabled: false, cost: 900, menuItemId: 'sw-01' },
      { id: 'rew-05', enabled: false, fallbackPrice: 10, cost: 2600, menuItemId: 'ty-01' },
    ],
    liveMembers: [],
    printerStateManager: createPrinterStateManager(),
  };
}
