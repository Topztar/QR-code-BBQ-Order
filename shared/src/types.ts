// Shared SSOT Domain Types for Sabay BBQ (Frontend, Local Server, Cloud Functions)

export type Language = 'zh' | 'en' | 'ko' | 'ja' | 'th' | 'vi' | 'ru' | 'es';

export interface CustomAddOn {
  id: string;
  name: { [key in Language]?: string } | string;
  price: number;
  qty?: number;
}

export interface FoodCustomization {
  spiciness: number; // 0=None, 1=Spicy
  noodleType?: 'rice-noodle' | 'vermicelli' | 'none'; // for Tom Yum noodles
  soupBase?: 'plain' | 'coconut-milk'; // +50
  notes: string;
  selectedAddOns?: CustomAddOn[];
}

export type SoldOutType = 'none' | 'daily' | 'permanent';

export interface MenuItem {
  id: string;
  category: string;
  name: { [key in Language]?: string };
  price: number;
  image: string;
  thumbnailUrl?: string;
  avifUrl?: string;
  avifThumbnailUrl?: string;
  description: { [key in Language]?: string };
  available: boolean;
  isSetMeal?: boolean;
  requiredSaucesOption?: boolean; // needs dipping options
  hasNoodlesOption?: boolean;
  hasCoconutsMilkOption?: boolean;
  containsBeef?: boolean;
  containsPork?: boolean;
  containsSeafood?: boolean;
  isNotSpicy?: boolean;
  customAddOns?: CustomAddOn[];
  recipe?: { ingredientId: string; amount: number }[];
  orderIndex?: number;
  isTakeoutAvailable?: boolean;
  soldOutAt?: string | null;
  soldOutType?: SoldOutType;
  soldOutDate?: string; // YYYY-MM-DD
  trackInventory?: boolean; // Enables inventory management (if unchecked, unrestricted)
  inventoryCount?: number | null; // Current inventory count (allows negative values); null = unlimited (tracking off)
  stockStatus?: 'AVAILABLE' | 'SOLD_OUT'; // Derived by backend inventory ↔ sold-out linkage
  updatedAt?: any;
  showOnCustomerPage?: boolean;
}

export type Dish = MenuItem;

export interface OrderItem {
  id: string; // instance id
  menuItemId: string;
  name: { [key in Language]?: string };
  price: number;
  qty: number;
  customization: FoodCustomization;
  isPrepared?: boolean;
  isCompleted?: boolean;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'pending_kitchen_verification'
  | 'preparing'
  | 'delivering'
  | 'paid'
  | 'completed'
  | 'cancelled';

export type PaymentMethod = 'cash' | 'credit' | 'member' | 'twqr' | string;

export interface RefundLog {
  id?: string;
  timestamp: string;
  amount?: number;
  type?: string;
  itemName?: string;
  pricePerUnit?: number;
  qtyChange?: number;
  totalDiff?: number;
  reason?: string;
  notes?: string;
  authorizedByPin?: string;
  items?: { id: string; name: string; qty: number; price: number }[];
  refundedBy?: string;
  processedBy?: string;
}

export interface Order {
  id: string;
  tableNumber: string;
  items: OrderItem[];
  subtotal: number;
  serviceCharge: number; // 10% for dine-in if credit card, or 10% standard fee
  total: number;
  status: OrderStatus;
  kdsStatus?: 'pending' | 'preparing' | 'completed' | 'cancelled';
  kdsCompleted?: boolean;
  kdsCompletedAt?: string | null;
  completedAt?: string | null;
  paymentStatus?: 'unpaid' | 'paid' | 'refunded';
  paidAt?: string | null;
  orderNumber?: string;
  createdAt: string;
  customerName?: string;
  customerPhone?: string;
  customerAvatar: string;
  paymentMethod: PaymentMethod;
  isMember: boolean;
  isDeleted?: boolean;
  isPaid?: boolean;
  guestCount?: number;
  refundLogs?: RefundLog[];
  discount?: number;
  quickNotes?: string;
  isFlagged?: boolean;
  flagReason?: string;
  pickupTime?: string;
  pickupDate?: string;
  takeoutInfo?: {
    customerName?: string;
    phone?: string;
    pickupTime?: string;
    pickupDate?: string;
  };
  rating?: number;
  syncFailed?: boolean;
  feedback?: string;
  clientOrderId?: string;
  reservationNo?: string;
  reservationDate?: string;
  reservationTime?: string;
  source?: 'google_business' | 'direct' | string;
  utm_medium?: string;
  notificationSent?: boolean;
  inventoryDeducted?: boolean;
  version?: number;
  updatedAt?: string;
  lastUpdatedBy?: OrderItemModifier;
}

export interface OrderItemModifier {
  role: 'kitchen' | 'staff' | 'admin' | 'customer';
  deviceId: string;
  timestamp: string;
}

export interface KdsSession {
  activeKitchenDeviceId: string | null;
  lastHeartbeat: string | null;
  claimedAt: string | null;
  leaseExpiresAt: string | null;
}

export interface Ingredient {
  id: string;
  name: { [key in Language]?: string };
  stock: number;
  minThreshold: number; // triggers alerts
  unit: string;
}

export interface Category {
  id: string;
  name: { [key in Language]?: string };
  showOnCustomerPage?: boolean;
  orderIndex?: number;
}

export type TableStatus = 'available' | 'preserved' | 'in_use' | 'pending_checkout' | 'cleaning';

export interface TableConfig {
  id: string;
  qrCodeUrl: string;
  status?: TableStatus;
  preservedFor?: string;
  preservedSource?: 'reservation' | 'manual';
  mergedWith?: string;
  positionX?: number;
  positionY?: number;
  maxCapacity?: number;
  cleaningStartedAt?: string | null;
}

export type ReservationStatus =
  | 'pending'
  | 'confirmed'
  | 'seated'
  | 'cancelled'
  | 'completed'
  | 'checked_out'
  | 'upcoming';

export interface Reservation {
  id: string;
  customerName: string;
  phone: string;
  guestCount: number;
  tableNumber: string;
  date: string;
  time: string;
  status: ReservationStatus;
  notes?: string;
  createdAt: string;
  seatedAt?: string;
  reservationNo?: string;
  source?: 'google_business' | 'direct' | string;
  utm_medium?: string;
  notificationSent?: boolean;
}

export interface OperatingHourSlot {
  id: string;
  name: string;
  start: string; // "HH:MM"
  end: string;   // "HH:MM"
  days: number[]; // days of week, 0-6 (0 is Sunday, 6 is Saturday)
  isActive: boolean;
  isReservableOnly?: boolean; // 可預約時段 (營業時間外只開放給已預約顧客)
}

export interface PromoCombo {
  id?: string;
  name?: string;
  enabled: boolean;
  requiredQty: number;
  discountAmount: number;
  eligibleItemIds?: string[];
  [key: string]: any;
}

export interface PrinterConfig {
  connectionType: 'USB' | 'IP' | 'LPT';
  ip: string;
  usbPort: string;
  width: '58mm' | '80mm';
  fontSizeFactor: number;
  restaurantName: string;
  headerPrefix: string;
  footerSuffix: string;
  printAddress?: string;
  printTelephone?: string;
  printTimeEnabled?: boolean;
  cashDrawerEnabled?: boolean;
  cashDrawerDriver?: 'ESC_POS_RAW';
  cashDrawerEscPosCommand?: string;
}

export interface PaidModDetails {
  item?: any;
  menuItemId?: string;
  delta: number;
  isAddingNew: boolean;
}

export interface MergedDishItem {
  id: string;
  name: any;
  totalQty: number;
  orderItems: Array<{
    orderId: string;
    tableNumber: string;
    createdAt: string;
    qty: number;
    customization: any;
    originalOrder: Order;
  }>;
}

export interface MemberRewardItem {
  id: string;
  menuItemId: string;
  cost: number;
  fallbackPrice: number;
  enabled: boolean;
  fallbackName?: { [key in Language]?: string } | string;
}

export interface MembersConfig {
  pointsRatio: number; // 消費多少元獲得 1 點
  vipThreshold: number; // 升級 VIP 門檻點數
  vipDiscountRate: number; // VIP 折扣比例 (例如 0.9 = 9折)
  enablePointsDiscount: boolean; // 是否啟用點數折抵現金
  pointsRedeemRate: number; // 每 1 點折抵多少元現金
  rewards: MemberRewardItem[];
}

export interface MemberRecord {
  email: string;
  name: string;
  phone?: string;
  balance: number;
  points: number;
  isVip?: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export const POINTS_CONFIG = {
  EARN_RATIO: 20, // NT$20 = 1 point
  VIP_THRESHOLD: 1000,
  VIP_DISCOUNT_RATE: 0.9,
} as const;

export interface VipStatus {
  isVip: boolean;
  pointsToNext: number;
}

export function calculateEarnedPoints(amount: number, ratio: number = POINTS_CONFIG.EARN_RATIO): number {
  if (!amount || amount <= 0 || ratio <= 0) return 0;
  return Math.floor(amount / ratio);
}

export function isVipMember(totalPoints: number | undefined, threshold: number = POINTS_CONFIG.VIP_THRESHOLD): boolean {
  return (totalPoints || 0) >= threshold;
}

