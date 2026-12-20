import { validateCategoryPayload } from '../../validators';
import { cachedCategories, setCachedCategories, CACHE_TTL_MS } from '../../helpers';
import { invalidatePublicBootstrapCache } from '../bootstrap';
import type { MenuRouteContext, RouteRegister } from './images.routes';

export function registerMenuCategoriesRoutes(
  helpers: {
    get: RouteRegister;
    post: RouteRegister;
    put: RouteRegister;
    del: RouteRegister;
  },
  ctx: MenuRouteContext
) {
  const { db, requireStaffAuth, sendErrorResponse } = ctx;
  const { get, post, put, del } = helpers;

  // 2. Get Categories
  get('/categories', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=300, stale-while-revalidate=600');

      const nowMs = Date.now();
      if (cachedCategories && (nowMs - cachedCategories.timestamp < CACHE_TTL_MS)) {
        return res.json(cachedCategories.data);
      }

      const snapshot = await db.collection('categories').select('id', 'name', 'showOnCustomerPage', 'orderIndex').get();
      const categories = snapshot.docs
        .map(doc => {
          const d = doc.data() as any;
          return { ...d, id: d.id ?? doc.id };
        })
        .sort((a, b) => {
          const idxA = typeof a.orderIndex === 'number' && Number.isFinite(a.orderIndex) ? a.orderIndex : 999999;
          const idxB = typeof b.orderIndex === 'number' && Number.isFinite(b.orderIndex) ? b.orderIndex : 999999;
          return idxA !== idxB ? idxA - idxB : String(a.id ?? '').localeCompare(String(b.id ?? ''));
        });

      setCachedCategories({ data: categories, timestamp: nowMs });
      res.json(categories);
    } catch (error) {
      console.error('Error fetching categories:', error);
      sendErrorResponse(res, error);
    }
  });

  // 9. Create Category
  post('/categories', requireStaffAuth, async (req, res) => {
    try {
      const data = req.body;
      const validation = validateCategoryPayload(data);
      if (!validation.isValid || !validation.sanitizedData) {
        return res.status(400).json({ error: validation.error || '無效的分類資料' });
      }
      const categoryData = validation.sanitizedData;
      const finalId = categoryData.id;
      const catCol = db.collection('categories') as any;
      if (typeof catCol.get === 'function') {
        const existingSnap = await catCol.get();
        const docsToDelete: any[] = [];
        existingSnap.docs.forEach((docSnap: any) => {
          const d = docSnap.data() || {};
          const docDataId = typeof d.id === 'string' ? d.id.trim() : '';
          if (docSnap.id !== finalId && (!docDataId && d.name?.zh === categoryData.name.zh)) {
            if (categoryData.orderIndex === undefined && typeof d.orderIndex === 'number') {
              categoryData.orderIndex = d.orderIndex;
            }
            docsToDelete.push(docSnap.ref);
          }
        });
        if (categoryData.orderIndex === undefined) {
          categoryData.orderIndex = Math.max(0, existingSnap.docs.length - docsToDelete.length);
        }
        if (docsToDelete.length > 0) {
          await Promise.all(docsToDelete.map((ref) => ref.delete()));
        }
      }
      await db.collection('categories').doc(finalId).set(categoryData, { merge: true });
      invalidatePublicBootstrapCache();
      return res.json({ success: true, id: finalId, category: categoryData });
    } catch (error) {
      console.error('Error creating category:', error);
      sendErrorResponse(res, error);
    }
  });

  // 10. Reorder Categories (MUST be registered BEFORE `PUT /categories/:id` to prevent route shadowing!)
  put('/categories/reorder', requireStaffAuth, async (req, res) => {
    const { order } = req.body || {};
    if (
      !Array.isArray(order) ||
      order.length > 200 ||
      !order.every((id) => typeof id === 'string' && id.trim().length > 0)
    ) {
      return res.status(400).json({ error: 'Invalid order parameter' });
    }
    try {
      const existingSnap = await db.collection('categories').select('id').get();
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
        const targetRef = refById.get(id.trim());
        if (targetRef) {
          batch.update(targetRef, { orderIndex: index, updatedAt: now });
          updatedCount++;
        }
      });
      if (updatedCount > 0) {
        await batch.commit();
      }
      invalidatePublicBootstrapCache();
      return res.json({ success: true, count: updatedCount });
    } catch (error) {
      return sendErrorResponse(res, error);
    }
  });

  // 11. Update Category
  put('/categories/:id', requireStaffAuth, async (req, res) => {
    try {
      const id = req.params.id as string;
      const data = req.body;
      const validation = validateCategoryPayload(data, id);
      if (!validation.isValid || !validation.sanitizedData) {
        return res.status(400).json({ error: validation.error || '無效的分類資料' });
      }
      const categoryData = validation.sanitizedData;
      const finalId = categoryData.id;
      const previousId = validation.previousId;
      const catCol = db.collection('categories') as any;
      if (typeof catCol.get === 'function') {
        const existingSnap = await catCol.get();
        const docsToDelete: any[] = [];
        existingSnap.docs.forEach((docSnap: any) => {
          const d = docSnap.data() || {};
          const docDataId = typeof d.id === 'string' ? d.id.trim() : '';
          const isTargetDoc = docSnap.id === finalId || docDataId === finalId;
          const isLegacyEmptyDoc = !docDataId && (
            previousId === '' ||
            id === '__empty__' ||
            !id.trim() ||
            (d.name?.zh && d.name.zh === categoryData.name.zh)
          );
          const isPreviousIdDoc = Boolean(previousId && (docSnap.id === previousId || docDataId === previousId));
          if (isTargetDoc || isLegacyEmptyDoc || isPreviousIdDoc) {
            if (categoryData.orderIndex === undefined && typeof d.orderIndex === 'number') {
              categoryData.orderIndex = d.orderIndex;
            }
            if (docSnap.id !== finalId) {
              docsToDelete.push(docSnap.ref);
            }
          }
        });
        if (docsToDelete.length > 0) {
          await Promise.all(docsToDelete.map((ref) => ref.delete()));
        }
      }
      await db.collection('categories').doc(finalId).set(categoryData, { merge: true });
      invalidatePublicBootstrapCache();
      return res.json({ success: true, id: finalId, category: categoryData });
    } catch (error) {
      console.error('Error updating category:', error);
      sendErrorResponse(res, error);
    }
  });

  // 12. Delete Category
  del('/categories/:id', requireStaffAuth, async (req, res) => {
    try {
      const id = req.params.id as string;
      const isDeletingEmpty = id === '__empty__' || !id.trim();
      if (!isDeletingEmpty) {
        await db.collection('categories').doc(id).delete();
      }
      const catCol = db.collection('categories') as any;
      if (typeof catCol.get === 'function') {
        const existingSnap = await catCol.get();
        const extraRefs: any[] = [];
        existingSnap.docs.forEach((docSnap: any) => {
          const d = docSnap.data() || {};
          const docDataId = typeof d.id === 'string' ? d.id.trim() : '';
          if (isDeletingEmpty ? !docDataId : (docDataId === id && docSnap.id !== id)) {
            extraRefs.push(docSnap.ref);
          }
        });
        if (extraRefs.length > 0) {
          await Promise.all(extraRefs.map((ref) => ref.delete()));
        }
      }
      invalidatePublicBootstrapCache();
      res.json({ success: true });
    } catch (error) {
      console.error('Error deleting category:', error);
      sendErrorResponse(res, error);
    }
  });
}
