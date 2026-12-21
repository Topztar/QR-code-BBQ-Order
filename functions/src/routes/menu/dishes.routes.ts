import express from 'express';
import { validateMenuItemPayload, applyInventoryLinkage } from '../../validators';
import {
  cachedMenu,
  setCachedMenu,
  CACHE_TTL_MS,
  processMenuItemSoldOut,
  cleanupMenuImages,
} from '../../helpers';
import { invalidatePublicBootstrapCache } from '../bootstrap';
import { markStoreStatusSummaryDirty } from '../../helpers';
import type { MenuRouteContext, RouteRegister } from './images.routes';

export function registerMenuDishesRoutes(
  helpers: {
    get: RouteRegister;
    post: RouteRegister;
    put: RouteRegister;
    patch: RouteRegister;
    del: RouteRegister;
  },
  ctx: MenuRouteContext
) {
  const { db, storageBucket, requireStaffAuth, sendErrorResponse } = ctx;
  const { get, post, put, patch, del } = helpers;

  // 3. Get Menu
  get('/menu', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=120, stale-while-revalidate=300');

      const nowMs = Date.now();
      if (cachedMenu && (nowMs - cachedMenu.timestamp < CACHE_TTL_MS)) {
        return res.json(cachedMenu.data);
      }

      const now = new Date();
      const snapshot = await db.collection('menu').select(
        'id', 'category', 'name', 'price', 'image', 'thumbnailUrl', 'avifUrl', 'avifThumbnailUrl',
        'description', 'available', 'isSetMeal', 'requiredSaucesOption', 'hasNoodlesOption',
        'hasCoconutsMilkOption', 'containsBeef', 'containsPork', 'containsSeafood', 'isNotSpicy',
        'customAddOns', 'recipe', 'orderIndex', 'isTakeoutAvailable', 'soldOutAt', 'soldOutType',
        'soldOutDate', 'trackInventory', 'inventoryCount', 'stockStatus'
      ).get();
      const items = snapshot.docs.map(doc => {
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
          available: !!d.available || !!d.isAvailable,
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
          _docId: doc.id
        };
      });

      const processedItems = items
        .map((item: any) => {
          const processed = processMenuItemSoldOut(item, now);
          delete processed._docId;
          return processed;
        })
        .sort((a: any, b: any) => {
          const idxA = typeof a.orderIndex === 'number' && Number.isFinite(a.orderIndex) ? a.orderIndex : 999999;
          const idxB = typeof b.orderIndex === 'number' && Number.isFinite(b.orderIndex) ? b.orderIndex : 999999;
          return idxA !== idxB ? idxA - idxB : String(a.id ?? '').localeCompare(String(b.id ?? ''));
        });

      setCachedMenu({ data: processedItems, timestamp: nowMs });
      res.json(processedItems);
    } catch (error) {
      console.error('Error fetching menu:', error);
      sendErrorResponse(res, error);
    }
  });

  // 4. Create Menu Item
  post('/menu', requireStaffAuth, async (req, res) => {
    try {
      const validation = validateMenuItemPayload(req.body);
      if (!validation.isValid || !validation.sanitizedData) {
        return res.status(400).json({ error: validation.error || '無效的餐點資料' });
      }
      const data = validation.sanitizedData;
      const newItem = {
        id: data.id || `dish-${Date.now()}`,
        ...data,
        orderIndex: data.orderIndex !== undefined ? data.orderIndex : 999
      };
      await db.collection('menu').doc(newItem.id).set(newItem);
      invalidatePublicBootstrapCache();
      if (newItem.available === false || (newItem.trackInventory && Number(newItem.inventoryCount) <= 0)) {
        await markStoreStatusSummaryDirty(db);
      }
      res.status(201).json(newItem);
    } catch (error) {
      console.error('Error creating menu:', error);
      sendErrorResponse(res, error);
    }
  });

  // 5. Reorder Menu
  put('/menu/reorder', requireStaffAuth, async (req, res) => {
    const { order } = req.body;
    if (
      !Array.isArray(order) ||
      order.length > 500 ||
      !order.every((id) => typeof id === 'string' && id.trim().length > 0)
    ) {
      return res.status(400).json({ error: 'Invalid order parameter' });
    }
    try {
      const existingSnap = await db.collection('menu').select('id').get();
      const refById = new Map<string, FirebaseFirestore.DocumentReference>();
      existingSnap.docs.forEach((docSnap) => {
        refById.set(docSnap.id, docSnap.ref);
        const dataId = (docSnap.data() as any)?.id;
        if (typeof dataId === 'string' && dataId) {
          refById.set(dataId, docSnap.ref);
        }
      });

      const batch = db.batch();
      const now = new Date().toISOString();
      let updatedCount = 0;
      order.forEach((id: string, index: number) => {
        const targetRef = refById.get(id);
        if (targetRef) {
          batch.update(targetRef, { orderIndex: index, updatedAt: now });
          updatedCount++;
        }
      });
      if (updatedCount > 0) {
        await batch.commit();
      }
      invalidatePublicBootstrapCache();
      res.json({ success: true, count: updatedCount });
    } catch (error) {
      sendErrorResponse(res, error);
    }
  });

  // 6. Update Menu Item (支援 /menu/:id, /admin/dishes/:id, /dishes/:id 之 PUT / PATCH)
  const updateMenuItemHandler: express.RequestHandler = async (req, res) => {
    try {
      const id = req.params.id as string;
      const validation = validateMenuItemPayload({ ...req.body, id }, { mode: 'update' });
      if (!validation.isValid || !validation.sanitizedData) {
        return res.status(400).json({ error: validation.error || '無效的餐點資料' });
      }
      const data = validation.sanitizedData;

      let docRef = db.collection('menu').doc(id);
      let docSnap = await docRef.get();
      if (!docSnap.exists) {
        const querySnap = await db.collection('menu').where('id', '==', id).limit(1).get();
        if (!querySnap.empty) {
          docRef = querySnap.docs[0].ref;
          docSnap = querySnap.docs[0];
        }
      }
      if (!docSnap.exists) {
        return res.status(404).json({ error: '找不到該餐點 (Item not found)' });
      }
      const oldData = docSnap.data() || {};

      Object.assign(data, applyInventoryLinkage(oldData, data));

      if (
        data.image !== undefined ||
        data.thumbnailUrl !== undefined ||
        data.avifUrl !== undefined ||
        data.avifThumbnailUrl !== undefined
      ) {
        cleanupMenuImages(oldData, data, storageBucket).catch((err) => {
          console.warn(`[Menu Update] Storage cleanup note for ${id}:`, err?.message);
        });
      }

      await docRef.set(data, { merge: true });
      invalidatePublicBootstrapCache();
      if (
        data.available !== undefined ||
        data.soldOutType !== undefined ||
        data.soldOutDate !== undefined ||
        data.trackInventory !== undefined ||
        data.inventoryCount !== undefined
      ) {
        await markStoreStatusSummaryDirty(db);
      }
      res.json({ success: true, item: { ...oldData, ...data, id } });
    } catch (error) {
      console.error('Error updating menu:', error);
      sendErrorResponse(res, error);
    }
  };

  put('/menu/:id', requireStaffAuth, updateMenuItemHandler);
  patch('/menu/:id', requireStaffAuth, updateMenuItemHandler);
  put('/admin/dishes/:id', requireStaffAuth, updateMenuItemHandler);
  patch('/admin/dishes/:id', requireStaffAuth, updateMenuItemHandler);
  put('/dishes/:id', requireStaffAuth, updateMenuItemHandler);
  patch('/dishes/:id', requireStaffAuth, updateMenuItemHandler);

  // 7. Delete Menu Item
  del('/menu/:id', requireStaffAuth, async (req, res) => {
    try {
      const id = req.params.id as string;
      let docRef = db.collection('menu').doc(id);
      let docSnap = await docRef.get();
      if (!docSnap.exists) {
        const querySnap = await db.collection('menu').where('id', '==', id).limit(1).get();
        if (!querySnap.empty) {
          docRef = querySnap.docs[0].ref;
          docSnap = querySnap.docs[0];
        }
      }

      if (docSnap.exists) {
        const itemData = docSnap.data();
        cleanupMenuImages(itemData, null, storageBucket).catch((err) => {
          console.warn(`[Menu Delete] Storage cleanup note for ${id}:`, err?.message);
        });
        await docRef.delete();
      } else {
        await db.collection('menu').doc(id).delete();
      }

      invalidatePublicBootstrapCache();
      await markStoreStatusSummaryDirty(db);
      res.json({ success: true });
    } catch (error) {
      console.error('Error deleting menu:', error);
      sendErrorResponse(res, error);
    }
  });

  // 8. Toggle Menu Availability (設為沽清 / 恢復販售)
  post('/menu/toggle-available', requireStaffAuth, async (req, res) => {
    try {
      const { id, soldOutType, soldOutDate } = req.body;
      if (!id) {
        return res.status(400).json({ error: 'Missing menu item id' });
      }

      let docRef = db.collection('menu').doc(id);
      let docSnap = await docRef.get();

      if (!docSnap.exists) {
        const query = await db.collection('menu').where('id', '==', id).limit(1).get();
        if (!query.empty) {
          docRef = query.docs[0].ref;
          docSnap = query.docs[0];
        }
      }

      if (docSnap.exists) {
        const currentData = docSnap.data();
        let newAvailable = !(currentData?.available ?? true);
        let newSoldOutType = undefined;
        let newSoldOutDate = undefined;

        if (soldOutType) {
          newAvailable = soldOutType === 'none';
          newSoldOutType = soldOutType;
          newSoldOutDate = soldOutDate || undefined;
        }

        const newSoldOutAt = !newAvailable ? new Date().toISOString() : null;
        const updateData: any = {
          available: newAvailable,
          soldOutAt: newSoldOutAt,
          soldOutType: newSoldOutType || null,
          soldOutDate: newSoldOutDate || null,
          updatedAt: new Date().toISOString()
        };

        await docRef.set(updateData, { merge: true });
        invalidatePublicBootstrapCache();
        await markStoreStatusSummaryDirty(db);
        const updatedItem = { ...currentData, ...updateData };
        return res.json({ success: true, item: updatedItem, available: newAvailable });
      }

      return res.status(404).json({ error: 'Menu item not found' });
    } catch (error: any) {
      console.error('Error toggling menu availability in Cloud Functions:', error);
      return res.status(500).json({ error: error?.message || 'Server error' });
    }
  });
}
