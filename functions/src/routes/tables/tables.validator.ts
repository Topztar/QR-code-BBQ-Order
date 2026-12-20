import express from 'express';
import { Firestore } from 'firebase-admin/firestore';
import { Bucket } from '@google-cloud/storage';
import { getTaipeiTimeComponents, maskPreservedForPublic } from '@sabay/shared';
import { sanitizeString } from '../../validators';

export { maskPreservedForPublic };

export type RouteRegister = (path: string, ...handlers: express.RequestHandler[]) => void;

export interface TablesRouteContext {
  db: Firestore;
  storageBucket: Bucket;
  requireStaffAuth: express.RequestHandler;
  createRateLimiter: (max: number, windowMs: number, name: string) => express.RequestHandler;
  sendErrorResponse: (res: express.Response, error: any, ctx?: string) => void;
}

export const VALID_TABLE_STATUSES = new Set(['available', 'preserved', 'in_use', 'pending_checkout', 'cleaning']);
export const VALID_PRESERVED_SOURCES = new Set(['reservation', 'manual']);
export const VALID_RESERVATION_STATUSES = new Set([
  'pending',
  'confirmed',
  'upcoming',
  'seated',
  'completed',
  'checked_out',
  'cancelled',
]);
export const ACTIVE_VERIFY_STATUSES = new Set(['pending', 'confirmed', 'upcoming', 'seated']);
export const SAFE_TABLE_ID_REGEX = /^[a-zA-Z0-9_-]{1,32}$/;

export function getTaiwanDateString(nowMs: number = Date.now()): string {
  return getTaipeiTimeComponents(nowMs).dateStr;
}

export function getTaiwanMaxDateString(monthsAhead: number = 3): string {
  const tw = getTaipeiTimeComponents();
  const maxUtc = new Date(Date.UTC(tw.year, tw.month - 1, tw.date));
  maxUtc.setUTCMonth(maxUtc.getUTCMonth() + monthsAhead);
  return `${maxUtc.getUTCFullYear()}-${String(maxUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(maxUtc.getUTCDate()).padStart(2, '0')}`;
}

export function sanitizeTableWritePayload(
  body: any,
  isCreate: boolean
): { isValid: boolean; data?: Record<string, any>; error?: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, error: '無效的桌位資料格式' };
  }
  const out: Record<string, any> = {};

  if (isCreate) {
    const id = sanitizeString(body.id, 32);
    if (!id || !SAFE_TABLE_ID_REGEX.test(id)) {
      return { isValid: false, error: '無效的桌號 ID 格式（僅允許英數、底線與連字號，1-32字元）' };
    }
    out.id = id;
  }

  if (body.qrCodeUrl !== undefined) {
    out.qrCodeUrl = sanitizeString(body.qrCodeUrl, 500);
  } else if (isCreate) {
    out.qrCodeUrl = '';
  }

  if (body.status !== undefined) {
    const status = sanitizeString(body.status, 30);
    if (!VALID_TABLE_STATUSES.has(status)) {
      return { isValid: false, error: `無效的桌位狀態: ${status}` };
    }
    out.status = status;
  } else if (isCreate) {
    out.status = 'available';
  }

  if (body.preservedFor !== undefined) {
    out.preservedFor = sanitizeString(body.preservedFor, 100);
  } else if (isCreate) {
    out.preservedFor = '';
  }

  if (body.preservedSource !== undefined) {
    if (body.preservedSource === null || body.preservedSource === '') {
      out.preservedSource = null;
    } else {
      const src = sanitizeString(body.preservedSource, 30);
      if (!VALID_PRESERVED_SOURCES.has(src)) {
        return { isValid: false, error: `無效的保留來源: ${src}` };
      }
      out.preservedSource = src;
    }
  }

  if (body.mergedWith !== undefined) {
    out.mergedWith = sanitizeString(body.mergedWith, 50);
  }

  if (body.maxCapacity !== undefined) {
    const cap = Number(body.maxCapacity);
    if (!Number.isFinite(cap) || !Number.isInteger(cap) || cap < 1 || cap > 100) {
      return { isValid: false, error: '桌位人數上限必須為 1 至 100 的整數' };
    }
    out.maxCapacity = cap;
  } else if (isCreate) {
    out.maxCapacity = 4;
  }

  if (body.positionX !== undefined) {
    const px = Number(body.positionX);
    if (!Number.isFinite(px) || px < -1000 || px > 10000) {
      return { isValid: false, error: '無效的 X 座標值' };
    }
    out.positionX = px;
  }

  if (body.positionY !== undefined) {
    const py = Number(body.positionY);
    if (!Number.isFinite(py) || py < -1000 || py > 10000) {
      return { isValid: false, error: '無效的 Y 座標值' };
    }
    out.positionY = py;
  }

  if (body.cleaningStartedAt !== undefined) {
    out.cleaningStartedAt = body.cleaningStartedAt === null ? null : sanitizeString(body.cleaningStartedAt, 50);
  }

  if (!isCreate && Object.keys(out).length === 0) {
    return { isValid: false, error: '未提供有效的桌位更新欄位' };
  }

  return { isValid: true, data: out };
}
