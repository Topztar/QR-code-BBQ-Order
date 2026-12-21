import express from 'express';
import { Firestore } from 'firebase-admin/firestore';
import { Bucket } from '@google-cloud/storage';

export type RouteRegister = (path: string, ...handlers: express.RequestHandler[]) => void;

export interface RouteContext {
  db: Firestore;
  storageBucket: Bucket;
  requireStaffAuth: express.RequestHandler;
  createRateLimiter: (max: number, windowMs: number, name: string) => express.RequestHandler;
  sendErrorResponse: (res: express.Response, error: any, ctx?: string) => void;
}

export interface DualPrefixRouter {
  get: RouteRegister;
  post: RouteRegister;
  put: RouteRegister;
  patch: RouteRegister;
  del: RouteRegister;
}

export function createDualPrefixRouter(app: express.Application): DualPrefixRouter {
  return {
    get: (routePath, ...handlers) => app.get([`/api${routePath}`, routePath], ...handlers),
    post: (routePath, ...handlers) => app.post([`/api${routePath}`, routePath], ...handlers),
    put: (routePath, ...handlers) => app.put([`/api${routePath}`, routePath], ...handlers),
    patch: (routePath, ...handlers) => app.patch([`/api${routePath}`, routePath], ...handlers),
    del: (routePath, ...handlers) => app.delete([`/api${routePath}`, routePath], ...handlers),
  };
}

export const MENU_ITEM_SELECT_FIELDS = [
  'id',
  'category',
  'name',
  'price',
  'image',
  'thumbnailUrl',
  'avifUrl',
  'avifThumbnailUrl',
  'description',
  'available',
  'isSetMeal',
  'requiredSaucesOption',
  'hasNoodlesOption',
  'hasCoconutsMilkOption',
  'containsBeef',
  'containsPork',
  'containsSeafood',
  'isNotSpicy',
  'customAddOns',
  'recipe',
  'orderIndex',
  'isTakeoutAvailable',
  'soldOutAt',
  'soldOutType',
  'soldOutDate',
  'trackInventory',
  'inventoryCount',
  'stockStatus',
] as const;

export function normalizeMenuItemDoc(doc: FirebaseFirestore.DocumentSnapshot) {
  const d = doc.data() as any;
  return {
    id: d.id ?? doc.id,
    category: d.category ?? 'uncategorized',
    name: d.name ?? { zh: '' },
    price: typeof d.price === 'number' ? d.price : 0,
    image: d.image ?? '',
    thumbnailUrl: d.thumbnailUrl ?? '',
    avifUrl: d.avifUrl ?? '',
    avifThumbnailUrl: d.avifThumbnailUrl ?? '',
    description: d.description ?? { zh: '' },
    available: !!d.available || !!d.isAvailable, // fallback for legacy, map to available
    soldOutType: d.soldOutType || (d.available || d.isAvailable ? 'none' : 'permanent'),
    soldOutDate: d.soldOutDate ?? null,
    isSetMeal: !!d.isSetMeal,
    requiredSaucesOption: !!d.requiredSaucesOption,
    hasNoodlesOption: !!d.hasNoodlesOption,
    hasCoconutsMilkOption: !!d.hasCoconutsMilkOption,
    containsBeef: !!d.containsBeef,
    containsPork: !!d.containsPork,
    containsSeafood: !!d.containsSeafood,
    isNotSpicy: !!d.isNotSpicy,
    customAddOns: d.customAddOns ?? [],
    recipe: d.recipe ?? [],
    orderIndex: typeof d.orderIndex === 'number' ? d.orderIndex : 0,
    isTakeoutAvailable: d.isTakeoutAvailable !== false,
    soldOutAt: d.soldOutAt ?? null,
    trackInventory: !!d.trackInventory,
    inventoryCount: d.trackInventory ? (typeof d.inventoryCount === 'number' ? d.inventoryCount : 0) : null,
    stockStatus: d.stockStatus || (d.available ? 'AVAILABLE' : 'SOLD_OUT'),
    _docId: doc.id,
  };
}
