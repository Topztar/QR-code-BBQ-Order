/* eslint-disable no-control-regex */
/**
 * Server-Side Input Sanitization and Validation
 * Prevents NoSQL/SQL injection, XSS vectors, prototype pollution, and malformed payloads
 */

export interface ValidationResult<T> {
  isValid: boolean;
  sanitizedData?: T;
  error?: string;
}

import {
  type Table,
  type CategoryPresetEntry,
  CATEGORY_I18N_PRESETS,
  normalizeCategoryId,
  generateRandomCategoryId,
  resolveCategoryId,
  resolveCategoryMultilingualNames,
  getTableCapacity,
  findOptimalTableCombination,
  validateReservationCapacityAndHoarding,
  getTaipeiTimeComponents,
  TAIPEI_UTC_OFFSET_MS,
} from '@sabay/shared';

export {
  type Table,
  type CategoryPresetEntry,
  CATEGORY_I18N_PRESETS,
  normalizeCategoryId,
  generateRandomCategoryId,
  resolveCategoryId,
  resolveCategoryMultilingualNames,
  getTableCapacity,
  findOptimalTableCombination,
  validateReservationCapacityAndHoarding,
};

/**
 * Basic string sanitization: strips potentially dangerous tags and control characters
 */
export function sanitizeString(input: any, maxLength: number = 255): string {
  if (input === null || input === undefined) return '';
  const str = String(input).trim();
  // Strip null bytes, control chars, and inline script tags
  const clean = str
    .replace(/[\u0000-\u0008\u000B-\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<\/?script[^>]*>/gi, '');
  return clean.slice(0, maxLength);
}

/**
 * Validates and sanitizes Order submission payload
 */
export function validateOrderPayload(body: any): ValidationResult<any> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, error: '無效的訂單資料格式 (Invalid JSON payload)' };
  }

  const tableNumber = sanitizeString(body.tableNumber, 50);
  if (!tableNumber) {
    return { isValid: false, error: '請指定有效的桌號或外帶識別 (Missing tableNumber)' };
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return { isValid: false, error: '購物車內無有效餐點項目 (Empty items list)' };
  }

  if (body.items.length > 200) {
    return { isValid: false, error: '單筆訂單品項數量超出上限 (Items limit exceeded: max 200)' };
  }

  const sanitizedItems = [];

  for (let i = 0; i < body.items.length; i++) {
    const item = body.items[i];
    if (!item || typeof item !== 'object') {
      return { isValid: false, error: `第 ${i + 1} 項餐點格式錯誤 (Invalid item object)` };
    }

    const name = typeof item.name === 'object' && item.name !== null
      ? item.name
      : sanitizeString(item.name || '', 100);
    
    const qty = Number(item.qty);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty) || qty > 1000) {
      return { isValid: false, error: `餐點數量異常 (Invalid quantity: ${qty})` };
    }

    const price = Number(item.price);
    // Supports negative-price discount items (e.g. #1 Hakka Coin Card Payment -1000, #2 Empty Thai Tea Bucket -30)
    // Authoritative unit prices are reconciled against Firestore menu in POST /orders
    if (!Number.isFinite(price) || price < -1000000 || price > 1000000) {
      return { isValid: false, error: `餐點金額異常 (Invalid price: ${price})` };
    }

    let sanitizedCustomization = item.customization;
    if (item.customization && typeof item.customization === 'object' && !Array.isArray(item.customization)) {
      sanitizedCustomization = {
        ...item.customization,
        notes: sanitizeString(item.customization.notes || '', 500),
      };
      if (Array.isArray(item.customization.selectedAddOns)) {
        sanitizedCustomization.selectedAddOns = item.customization.selectedAddOns
          .filter((a: any) => a && typeof a === 'object')
          .slice(0, 50)
          .map((a: any) => ({
            ...a,
            id: a.id !== undefined ? sanitizeString(a.id, 100) : a.id,
            name: typeof a.name === 'object' && a.name !== null ? a.name : sanitizeString(a.name || '', 100),
            price: Number.isFinite(Number(a.price)) ? Math.max(0, Number(a.price)) : 0,
          }));
      }
    }

    let sanitizedMenuItemId = item.menuItemId;
    if (item.menuItemId !== undefined) {
      if (typeof item.menuItemId !== 'string') {
        return { isValid: false, error: `第 ${i + 1} 項餐點編號格式錯誤 (Invalid menuItemId)` };
      }
      const trimmedId = sanitizeString(item.menuItemId, 120);
      if (trimmedId.includes('/') || trimmedId.includes('..')) {
        return { isValid: false, error: `第 ${i + 1} 項餐點編號包含不合法字元 (Invalid menuItemId path)` };
      }
      sanitizedMenuItemId = trimmedId;
    }

    sanitizedItems.push({
      ...item,
      ...(sanitizedMenuItemId !== undefined ? { menuItemId: sanitizedMenuItemId } : {}),
      name,
      qty,
      price,
      ...(sanitizedCustomization !== undefined ? { customization: sanitizedCustomization } : {}),
    });
  }
  const STRICT_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const STRICT_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

  const topLevelPickupTime = sanitizeString(body.pickupTime || '', 10);
  if (topLevelPickupTime && !STRICT_24H_REGEX.test(topLevelPickupTime)) {
    return { isValid: false, error: '預計取餐時間格式不正確，請使用 24 小時制 HH:mm (Invalid pickup time format)' };
  }
  const topLevelPickupDate = sanitizeString(body.pickupDate || '', 10);
  if (topLevelPickupDate && !STRICT_DATE_REGEX.test(topLevelPickupDate)) {
    return { isValid: false, error: '預計取餐日期格式不正確，請使用 YYYY-MM-DD (Invalid pickup date format)' };
  }

  let sanitizedTakeoutInfo: any = undefined;
  if (body.takeoutInfo && typeof body.takeoutInfo === 'object' && !Array.isArray(body.takeoutInfo)) {
    const rawPickupTime = sanitizeString(body.takeoutInfo.pickupTime ?? body.pickupTime ?? '', 10);
    if (rawPickupTime && !STRICT_24H_REGEX.test(rawPickupTime)) {
      return { isValid: false, error: '預計取餐時間格式不正確，請使用 24 小時制 HH:mm (Invalid pickup time format)' };
    }
    const rawPickupDate = sanitizeString(body.takeoutInfo.pickupDate ?? body.pickupDate ?? '', 10);
    if (rawPickupDate && !STRICT_DATE_REGEX.test(rawPickupDate)) {
      return { isValid: false, error: '預計取餐日期格式不正確，請使用 YYYY-MM-DD (Invalid pickup date format)' };
    }

    const takeoutName = sanitizeString(body.takeoutInfo.customerName || '', 50);
    if (!takeoutName) {
      return { isValid: false, error: '請輸入有效的外帶取餐人姓名 (Missing takeoutInfo.customerName)' };
    }

    const takeoutPhone = sanitizeString(body.takeoutInfo.phone || '', 30);
    const takeoutPhoneDigits = takeoutPhone.replace(/\D/g, '').slice(0, 10);
    const isValidTakeoutMobile = /^09\d{8}$/.test(takeoutPhoneDigits);
    const isValidTakeoutLandline = /^0[2-8]\d{7,8}$/.test(takeoutPhoneDigits);
    if (!takeoutPhone || (!isValidTakeoutMobile && !isValidTakeoutLandline)) {
      return { isValid: false, error: '請輸入有效的台灣電話號碼：手機需為10位數（09開頭），市話需為9至10位數（02~08開頭）' };
    }

    sanitizedTakeoutInfo = {
      customerName: takeoutName,
      phone: takeoutPhone,
      ...(rawPickupTime ? { pickupTime: rawPickupTime } : {}),
      ...(rawPickupDate ? { pickupDate: rawPickupDate } : {}),
    };
  }

  const resolvedPickupTime = sanitizedTakeoutInfo?.pickupTime || topLevelPickupTime || undefined;
  const resolvedPickupDate = sanitizedTakeoutInfo?.pickupDate || topLevelPickupDate || undefined;

  const sanitizedOrder: Record<string, any> = {
    tableNumber,
    items: sanitizedItems,
    customerName: sanitizeString(body.customerName || sanitizedTakeoutInfo?.customerName || '', 50),
    customerPhone: sanitizeString(body.customerPhone || body.phone || sanitizedTakeoutInfo?.phone || '', 30),
    customerAvatar: sanitizeString(body.customerAvatar || '', 255) || undefined,
    paymentMethod: ['cash', 'credit', 'member', 'twqr'].includes(body.paymentMethod) ? body.paymentMethod : 'cash',
    guestCount: (typeof body.guestCount === 'number' && Number.isFinite(body.guestCount) && body.guestCount > 0) ? Math.min(Math.floor(body.guestCount), 100) : undefined,
    notes: sanitizeString(body.notes || '', 500),
    source: sanitizeString(body.source || 'direct', 50),
    utm_medium: sanitizeString(body.utm_medium || '', 50) || undefined,
    pickupTime: resolvedPickupTime,
    pickupDate: resolvedPickupDate,
    takeoutInfo: sanitizedTakeoutInfo,
    clientOrderId: sanitizeString(body.clientOrderId || '', 100) || undefined,
    reservationNo: sanitizeString(body.reservationNo || '', 50) || undefined,
    reservationDate: sanitizeString(body.reservationDate || '', 20) || undefined,
    reservationTime: sanitizeString(body.reservationTime || '', 20) || undefined,
    isMember: Boolean(body.isMember),
    isDeleted: false,
    notificationSent: false
  };

  return { isValid: true, sanitizedData: sanitizedOrder };
}

/**
 * Validates and sanitizes Reservation payload
 */
export function validateReservationPayload(body: any): ValidationResult<any> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, error: '無效的預約資料格式 (Invalid JSON payload)' };
  }

  const customerName = sanitizeString(body.customerName, 50);
  if (!customerName || customerName.length < 1) {
    return { isValid: false, error: '請輸入有效的預約聯絡人姓名 (Missing customerName)' };
  }

  const phone = sanitizeString(body.phone, 30);
  const phoneDigits = phone.replace(/\D/g, '').slice(0, 10);
  const isMobile = /^09\d{8}$/.test(phoneDigits);
  const isLandline = /^0[2-8]\d{7,8}$/.test(phoneDigits);
  if (!phone || (!isMobile && !isLandline)) {
    return { isValid: false, error: '請輸入有效的台灣電話號碼：手機需為10位數（09開頭），市話需為9至10位數（02~08開頭）' };
  }

  const guestCount = Number(body.guestCount);
  if (!Number.isFinite(guestCount) || guestCount < 1 || guestCount > 100 || !Number.isInteger(guestCount)) {
    return { isValid: false, error: '預約人數必須為 1 至 100 之間的整數 (Invalid guestCount)' };
  }

  const date = sanitizeString(body.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { isValid: false, error: '預約日期格式不正確，請使用 YYYY-MM-DD (Invalid date format)' };
  }

  const time = sanitizeString(body.time, 10);
  if (!time || !/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) {
    return { isValid: false, error: '預約時段格式不正確 (Invalid time format)' };
  }

  // Check booking range (within 3 months in Asia/Taipei, immune to UTC container drift)
  const [y, m, d] = date.split('-').map(Number);
  const utcCheck = new Date(Date.UTC(y, m - 1, d));
  if (
    utcCheck.getUTCFullYear() !== y ||
    utcCheck.getUTCMonth() + 1 !== m ||
    utcCheck.getUTCDate() !== d
  ) {
    return { isValid: false, error: '無效的預約日期 (Invalid date)' };
  }
  const targetDayStartMs = Date.UTC(y, m - 1, d) - TAIPEI_UTC_OFFSET_MS;

  const twToday = getTaipeiTimeComponents();
  const maxDateUtc = new Date(Date.UTC(twToday.year, twToday.month - 1, twToday.date));
  maxDateUtc.setUTCMonth(maxDateUtc.getUTCMonth() + 3);
  const maxDayStartMs =
    Date.UTC(maxDateUtc.getUTCFullYear(), maxDateUtc.getUTCMonth(), maxDateUtc.getUTCDate()) -
    TAIPEI_UTC_OFFSET_MS;

  if (targetDayStartMs > maxDayStartMs) {
    const maxDateStr = `${maxDateUtc.getUTCFullYear()}-${String(maxDateUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(maxDateUtc.getUTCDate()).padStart(2, '0')}`;
    return { isValid: false, error: `預約日期最多只能提前 3 個月 (最晚至 ${maxDateStr})` };
  }

  const sanitizedTableNumber =
    body.tableNumber !== undefined && body.tableNumber !== null
      ? sanitizeString(body.tableNumber, 100)
      : undefined;
  const sanitizedReservationNo = sanitizeString(body.reservationNo || '', 50);

  // Strict field whitelist — strips unauthenticated id/status/createdAt/isStaffOverride/notifiedAt mass-assignment
  const sanitizedReservation: Record<string, any> = {
    customerName,
    phone,
    guestCount,
    date,
    time,
    ...(sanitizedTableNumber !== undefined ? { tableNumber: sanitizedTableNumber } : {}),
    ...(sanitizedReservationNo ? { reservationNo: sanitizedReservationNo } : {}),
    notes: sanitizeString(body.notes || '', 300),
    source: sanitizeString(body.source || 'direct', 50),
    utm_medium: sanitizeString(body.utm_medium || '', 50),
    notificationSent: false,
  };

  return { isValid: true, sanitizedData: sanitizedReservation };
}

/**
 * Validates and sanitizes Image Upload payload
 */
export function validateImageUploadPayload(body: any): ValidationResult<{
  base64Clean: string;
  mime: string;
  cleanExt: string;
  targetFolder: string;
  targetFilename: string;
}> {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: '無效的圖片上傳請求 (Invalid body)' };
  }

  const rawData = body.base64 || body.data;
  if (!rawData || typeof rawData !== 'string') {
    return { isValid: false, error: '缺少圖片 base64 資料 (Missing image base64 data)' };
  }

  let mime = body.contentType || 'image/jpeg';
  let base64Clean = rawData;
  if (rawData.includes(';base64,')) {
    const parts = rawData.split(';base64,');
    const mimeMatch = parts[0].match(/data:(.*?)$/);
    if (mimeMatch) mime = mimeMatch[1];
    base64Clean = parts[1];
  }

  let sniffedMime = '';
  if (base64Clean.startsWith('/9j/')) sniffedMime = 'image/jpeg';
  else if (base64Clean.startsWith('iVBORw0KGgo')) sniffedMime = 'image/png';
  else if (base64Clean.startsWith('R0lGODlh')) sniffedMime = 'image/gif';
  else if (base64Clean.startsWith('UklGR')) sniffedMime = 'image/webp';
  
  if (sniffedMime) {
    mime = sniffedMime;
  } else {
    return { isValid: false, error: '檔案格式錯誤：無法辨識的圖片魔術字節' };
  }

  const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!allowedMimeTypes.includes(mime)) {
    return { isValid: false, error: `不支援的圖片格式 (${mime})，僅允許 JPEG, PNG, WEBP, GIF` };
  }

  const extMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif'
  };
  const cleanExt = extMap[mime] || 'jpg';

  // Sanitize folder: only allow alphanumeric, dash, underscore (prevent ../ path traversal)
  const rawFolder = sanitizeString(body.folder || 'dishes', 50);
  const targetFolder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, '') || 'dishes';

  // Sanitize filename
  const rawFilename = sanitizeString(body.filename || '', 100);
  let targetFilename = rawFilename
    ? rawFilename.replace(/[^a-zA-Z0-9._-]/g, '')
    : `dish-${Date.now()}.${cleanExt}`;
  
  targetFilename = targetFilename.replace(/-+\./g, '.').replace(/\.+/g, '.').replace(/^-+|-+$/g, '');
  if (!targetFilename.includes('.')) {
    targetFilename = `${targetFilename}.${cleanExt}`;
  }

  return {
    isValid: true,
    sanitizedData: {
      base64Clean,
      mime,
      cleanExt,
      targetFolder,
      targetFilename
    }
  };
}

/**
 * Validates and sanitizes Order Rating payload
 */
export function validateRatingPayload(body: any): ValidationResult<{
  rating: number;
  feedback: string;
}> {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: '無效的評價資料格式 (Invalid rating payload)' };
  }

  const ratingNum = Number(body.rating);
  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    return { isValid: false, error: '評分星級必須為 1 到 5 之間的整數 (Rating must be 1-5)' };
  }

  const feedback = sanitizeString(body.feedback || '', 500);

  return {
    isValid: true,
    sanitizedData: {
      rating: ratingNum,
      feedback
    }
  };
}

/**
 * Validates and sanitizes Checkout payload
 */
export function validateCheckoutPayload(body: any): ValidationResult<{
  paymentMethod: string;
  cashTendered: number;
  changeAmount: number;
  checkoutRecord: any | null;
}> {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: '無效的結帳資料格式' };
  }

  const paymentMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod : 'cash';
  const cashTendered = Number(body.cashTendered) || 0;
  const changeAmount = Number(body.changeAmount) || 0;
  
  if (cashTendered < 0 || changeAmount < 0) {
    return { isValid: false, error: '金額不能為負數' };
  }

  let checkoutRecord: Record<string, any> | null = null;
  if (body.checkoutRecord && typeof body.checkoutRecord === 'object' && !Array.isArray(body.checkoutRecord)) {
    const raw = body.checkoutRecord as Record<string, any>;
    const sanitizedRecord: Record<string, any> = {};

    if (raw.id !== undefined) sanitizedRecord.id = sanitizeString(raw.id, 100);
    if (raw.orderId !== undefined) sanitizedRecord.orderId = sanitizeString(raw.orderId, 100);
    if (raw.tableNumber !== undefined) sanitizedRecord.tableNumber = sanitizeString(raw.tableNumber, 100);
    if (Array.isArray(raw.mergedTableNumbers)) {
      sanitizedRecord.mergedTableNumbers = raw.mergedTableNumbers
        .slice(0, 100)
        .map((t: any) => sanitizeString(t, 50))
        .filter(Boolean);
    }
    if (Array.isArray(raw.mergedOrderIds)) {
      sanitizedRecord.mergedOrderIds = raw.mergedOrderIds
        .slice(0, 200)
        .map((oid: any) => sanitizeString(oid, 100))
        .filter(Boolean);
    }

    const numericKeys = ['subtotal', 'discount', 'serviceCharge', 'total', 'amountPaid', 'changeProvided'] as const;
    for (const key of numericKeys) {
      if (raw[key] !== undefined && Number.isFinite(Number(raw[key]))) {
        sanitizedRecord[key] = Number(raw[key]);
      }
    }

    if (raw.paymentMethod !== undefined) {
      sanitizedRecord.paymentMethod = sanitizeString(raw.paymentMethod, 30);
    }
    if (raw.checkoutTime !== undefined) {
      sanitizedRecord.checkoutTime = sanitizeString(raw.checkoutTime, 50);
    }

    checkoutRecord = sanitizedRecord;
  }

  return {
    isValid: true,
    sanitizedData: {
      paymentMethod,
      cashTendered,
      changeAmount,
      checkoutRecord
    }
  };
}

const MENU_BOOLEAN_FLAGS = [
  'isSetMeal', 'requiredSaucesOption', 'hasNoodlesOption', 'hasCoconutsMilkOption',
  'containsBeef', 'containsPork', 'containsSeafood', 'isNotSpicy'
] as const;
const MENU_IMAGE_FIELDS = ['image', 'thumbnailUrl', 'avifUrl', 'avifThumbnailUrl'] as const;
const VALID_SOLD_OUT_TYPES = ['none', 'daily', 'permanent'];

function sanitizeLocalizedText(value: any, maxLen: number): Record<string, string> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = sanitizeString(v, maxLen);
    }
    return out;
  }
  if (typeof value === 'string') {
    return { zh: sanitizeString(value, maxLen) };
  }
  return { zh: '' };
}

export interface MenuItemValidationOptions {
  /**
   * 'create' (default): fill every field with defaults — used by POST /menu.
   * 'update': sparse — emit ONLY the fields present in the payload, so that a
   * Firestore `set(..., { merge: true })` never overwrites unsent fields
   * (available / soldOutType / allergen flags / orderIndex ...) with defaults.
   */
  mode?: 'create' | 'update';
}

/**
 * Validates and sanitizes Menu Item payload (for admin menu mutations)
 * Enforces Phase 1 Zero-Trust, allows negative prices (discounts) and negative inventory (shortage),
 * supports inventory tracking toggling. The sold-out linkage is computed separately by
 * `applyInventoryLinkage` against the persisted document (see routes/menu.ts).
 */
export function validateMenuItemPayload(body: any, options: MenuItemValidationOptions = {}): ValidationResult<any> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, error: '無效的菜單資料格式 (Invalid JSON payload)' };
  }
  const isUpdate = options.mode === 'update';
  const has = (key: string) => body[key] !== undefined;
  const out: Record<string, any> = {};

  if (!isUpdate || has('name')) out.name = sanitizeLocalizedText(body.name, 100);
  if (!isUpdate || has('description')) out.description = sanitizeLocalizedText(body.description, 500);

  // Price supports negative numbers (discounts, e.g. Hakka Coin Card Payment -1000), 0, and positive numbers
  if (!isUpdate || has('price')) {
    const priceNum = Number(body.price);
    if (body.price === null || !Number.isFinite(priceNum) || priceNum < -1000000 || priceNum > 1000000) {
      return { isValid: false, error: `無效的餐點定價 (Invalid price: ${body.price})` };
    }
    out.price = priceNum;
  }

  if (!isUpdate || has('category')) out.category = sanitizeString(body.category || 'skewers', 50);

  for (const field of MENU_IMAGE_FIELDS) {
    if (!isUpdate || has(field)) {
      out[field] = typeof body[field] === 'string' ? sanitizeString(body[field], 2048) : '';
    }
  }

  // Inventory tracking alignment (0 and negative counts are legal)
  if (!isUpdate || has('trackInventory')) out.trackInventory = Boolean(body.trackInventory);
  if (out.trackInventory === false) {
    // Explicit null wipes legacy numeric values when unchecked (merge:true ignores omitted keys)
    out.inventoryCount = null;
  } else if (has('inventoryCount') && body.inventoryCount !== null && body.inventoryCount !== '') {
    const parsed = Number(body.inventoryCount);
    out.inventoryCount = Number.isFinite(parsed) ? Math.round(parsed) : 0;
  } else if (out.trackInventory === true && (!isUpdate || body.inventoryCount === null || body.inventoryCount === '')) {
    out.inventoryCount = 0;
  } else if (!isUpdate) {
    out.inventoryCount = null;
  }

  // Sold out / available states — only written when explicitly provided (or on create)
  if (!isUpdate || has('available')) out.available = has('available') ? Boolean(body.available) : true;
  if (!isUpdate || has('soldOutType')) {
    out.soldOutType = VALID_SOLD_OUT_TYPES.includes(body.soldOutType)
      ? body.soldOutType
      : (out.available === false ? 'permanent' : 'none');
  }
  if (!isUpdate || has('soldOutDate')) out.soldOutDate = body.soldOutDate ? sanitizeString(body.soldOutDate, 20) : null;
  if (!isUpdate || has('soldOutAt')) out.soldOutAt = body.soldOutAt ? sanitizeString(body.soldOutAt, 50) : null;
  if (has('stockStatus')) out.stockStatus = body.stockStatus === 'SOLD_OUT' ? 'SOLD_OUT' : 'AVAILABLE';

  for (const flag of MENU_BOOLEAN_FLAGS) {
    if (!isUpdate || has(flag)) out[flag] = Boolean(body[flag]);
  }
  if (!isUpdate || has('isTakeoutAvailable')) out.isTakeoutAvailable = body.isTakeoutAvailable !== false;
  if (!isUpdate || has('customAddOns')) out.customAddOns = Array.isArray(body.customAddOns) ? body.customAddOns : [];
  if (!isUpdate || has('recipe')) out.recipe = Array.isArray(body.recipe) ? body.recipe : [];
  if (!isUpdate || has('orderIndex')) {
    out.orderIndex = Number.isFinite(Number(body.orderIndex)) ? Number(body.orderIndex) : 999;
  }

  if (!isUpdate) {
    // Create: derive linkage from the payload alone
    Object.assign(out, applyInventoryLinkage({}, out));
    if (!out.stockStatus) out.stockStatus = out.available ? 'AVAILABLE' : 'SOLD_OUT';
  }

  out.updatedAt = new Date().toISOString();
  if (body.id) out.id = sanitizeString(body.id, 100);

  return { isValid: true, sanitizedData: out };
}

/**
 * Pure inventory ↔ sold-out linkage, evaluated on the EFFECTIVE state (existing doc + patch).
 * Returns the extra fields to merge into the patch.
 *  - tracked && count <= 0                     → permanent SOLD_OUT lock
 *  - restock (count > 0) of an item that was locked by inventory (tracked && count <= 0),
 *    and the admin did not explicitly send `available` → auto-recover to AVAILABLE.
 *    Manually sold-out items (untracked or count > 0) are never auto-recovered.
 */
export function applyInventoryLinkage(existing: Record<string, any> | null | undefined, patch: Record<string, any>): Record<string, any> {
  const prev = existing || {};
  const track = patch.trackInventory !== undefined ? !!patch.trackInventory : !!prev.trackInventory;
  const rawCount = patch.inventoryCount !== undefined ? patch.inventoryCount : prev.inventoryCount;
  const needsDefaultZero = track && (typeof rawCount !== 'number' || !Number.isFinite(rawCount));
  const count = needsDefaultZero ? 0 : rawCount;

  if (track && typeof count === 'number' && count <= 0) {
    return {
      ...(needsDefaultZero ? { inventoryCount: 0 } : {}),
      available: false,
      soldOutType: 'permanent',
      soldOutAt: patch.soldOutAt || prev.soldOutAt || new Date().toISOString(),
      stockStatus: 'SOLD_OUT'
    };
  }

  const wasInventoryLocked = !!prev.trackInventory && typeof prev.inventoryCount === 'number' && prev.inventoryCount <= 0;
  const canAutoRecover = patch.available === undefined || (patch.available === false && prev.available === false);
  if ((!track || (typeof count === 'number' && count > 0)) && wasInventoryLocked && canAutoRecover) {
    return { available: true, soldOutType: 'none', soldOutAt: null, soldOutDate: null, stockStatus: 'AVAILABLE' };
  }
  return {};
}


export function validateCategoryPayload(body: any, paramId?: string): ValidationResult<any> & { previousId?: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, error: '無效的分類資料格式 (Invalid category payload)' };
  }

  const rawBodyId = typeof body.id === 'string' ? body.id : '';
  const rawParamId = typeof paramId === 'string' && paramId !== '__empty__' ? paramId : '';
  const finalCategoryId = resolveCategoryId(rawBodyId || rawParamId);

  const resolvedName = resolveCategoryMultilingualNames(body.name, {
    overwriteExisting: false,
    fallbackToSource: true,
  });

  if (!resolvedName.zh) {
    return { isValid: false, error: '請填寫中文分類名稱 (Missing Category Name Zh)' };
  }

  const showOnCustomerPage = body.showOnCustomerPage !== undefined
    ? Boolean(body.showOnCustomerPage)
    : (body.showOnCustomer !== undefined ? Boolean(body.showOnCustomer) : true);

  const sanitizedData: Record<string, any> = {
    id: finalCategoryId,
    name: resolvedName,
    showOnCustomerPage,
    updatedAt: new Date().toISOString(),
  };

  if (body.orderIndex !== undefined && Number.isFinite(Number(body.orderIndex))) {
    sanitizedData.orderIndex = Number(body.orderIndex);
  }

  const previousId = typeof body.previousId === 'string' ? body.previousId.trim() : undefined;

  return {
    isValid: true,
    sanitizedData,
    previousId,
  };
}
