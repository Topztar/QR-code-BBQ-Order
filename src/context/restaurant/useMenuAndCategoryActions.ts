import type { MutableRefObject } from 'react';
import { MenuItem, Category, SoldOutType } from '../../types';
import { apiFetch } from '../../lib/api';
import { saveMenuItem } from '../../lib/menuService';
import { getTaiwanDateString } from '../../utils/dateUtils';
import { resolveCategoryId, resolveCategoryMultilingualNames } from '../../utils/i18n';

interface UseMenuAndCategoryActionsParams {
  menuItems: MenuItem[];
  setMenuItems: (val: MenuItem[] | ((prev: MenuItem[]) => MenuItem[])) => void;
  categories: Category[];
  setCategories: (val: Category[] | ((prev: Category[]) => Category[])) => void;
  recentMenuMutationsRef: MutableRefObject<Map<string, { item: Partial<MenuItem>; expiresAt: number }>>;
  lastMenuReorderTimeRef: MutableRefObject<number>;
  lastCategoryReorderTimeRef: MutableRefObject<number>;
  fetchData: (forceFull?: boolean, bypassReorderLock?: boolean) => Promise<void>;
}

export function useMenuAndCategoryActions({
  menuItems,
  setMenuItems,
  categories,
  setCategories,
  recentMenuMutationsRef,
  lastMenuReorderTimeRef,
  lastCategoryReorderTimeRef,
  fetchData,
}: UseMenuAndCategoryActionsParams) {
  const handleToggleMenuItemAvailability = async (id: string, targetType?: SoldOutType) => {
    recentMenuMutationsRef.current.delete(id);
    lastMenuReorderTimeRef.current = Date.now() + 15000;

    setMenuItems(prev => prev.map(m => {
      if (m.id !== id) return m;
      if (targetType) {
        const nextAvailable = targetType === 'none';
        return {
          ...m,
          soldOutType: targetType,
          available: nextAvailable,
          soldOutDate: targetType === 'daily' ? getTaiwanDateString() : undefined,
        };
      }
      return { ...m, available: !m.available };
    }));

    try {
      const payload: any = { id };
      if (targetType) {
        payload.soldOutType = targetType;
        payload.soldOutDate = targetType === 'daily' ? getTaiwanDateString() : undefined;
      }

      const res = await apiFetch('/api/menu/toggle-available', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.item) {
          setMenuItems(prev => prev.map(m => m.id === id ? {
            ...m,
            available: data.item.available,
            soldOutType: data.item.soldOutType || targetType || (data.item.available ? 'none' : 'permanent'),
            soldOutDate: data.item.soldOutDate !== undefined ? data.item.soldOutDate : (targetType === 'daily' ? getTaiwanDateString() : undefined),
          } : m));
        }
      } else {
        lastMenuReorderTimeRef.current = 0;
        await fetchData(true, false);
      }
    } catch (err) {
      console.error('[Sabay Menu lock toggle error]', err);
      lastMenuReorderTimeRef.current = 0;
      await fetchData(true, false);
    } finally {
      lastMenuReorderTimeRef.current = 0;
    }
  };

  const handleAddMenuItem = async (itemData: any) => {
    lastMenuReorderTimeRef.current = Date.now();
    const res = await apiFetch('/api/menu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(itemData),
    });
    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      console.error('[Sabay Menu Add error]', errorData);
      throw new Error(errorData.error || `Menu add failed with status ${res.status}`);
    }
    await fetchData(true, true);
  };

  const handleEditMenuItem = async (id: string, itemData: any) => {
    lastMenuReorderTimeRef.current = Date.now() + 15000;
    const optimisticPatch: Partial<MenuItem> = { ...itemData, id };
    recentMenuMutationsRef.current.set(id, { item: optimisticPatch, expiresAt: Date.now() + 15000 });
    setMenuItems(prev => prev.map(m => m.id === id ? { ...m, ...optimisticPatch } : m));
    try {
      const saved = await saveMenuItem(id, itemData);
      const confirmedItem = (saved && typeof saved === 'object' && saved.item)
        ? saved.item
        : (saved && typeof saved === 'object' && saved.id ? saved : optimisticPatch);
      const mergedPatch: Partial<MenuItem> = { ...optimisticPatch, ...confirmedItem, id };
      recentMenuMutationsRef.current.set(id, { item: mergedPatch, expiresAt: Date.now() + 15000 });
      setMenuItems(prev => prev.map(m => m.id === id ? { ...m, ...mergedPatch } : m));
    } catch (err) {
      recentMenuMutationsRef.current.delete(id);
      lastMenuReorderTimeRef.current = 0;
      console.error('[Sabay Menu Edit error]', err);
      await fetchData(true, true);
      throw err;
    } finally {
      lastMenuReorderTimeRef.current = 0;
    }
    await fetchData(true, true);
  };

  const handleDeleteMenuItem = async (id: string) => {
    recentMenuMutationsRef.current.delete(id);
    lastMenuReorderTimeRef.current = Date.now();
    try {
      const res = await apiFetch(`/api/menu/${id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchData(true, true);
      }
    } catch (err) {
      console.error('[Sabay Menu Delete error]', err);
    }
  };

  const handleAddCategory = async (id: string, name: any, showOnCustomerPage?: boolean) => {
    lastCategoryReorderTimeRef.current = Date.now();
    try {
      const res = await apiFetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: resolveCategoryId(id),
          name: resolveCategoryMultilingualNames(name, { overwriteExisting: false, fallbackToSource: true }),
          showOnCustomerPage,
        }),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法新增類別' };
      }
    } catch (err: any) {
      console.error('[Sabay Category Add error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleEditCategory = async (id: string, name: any, showOnCustomerPage?: boolean, previousId?: string) => {
    lastCategoryReorderTimeRef.current = Date.now();
    try {
      const finalId = name !== undefined ? resolveCategoryId(id) : ((id && id.trim()) ? id.trim() : '__empty__');
      const res = await apiFetch(`/api/categories/${encodeURIComponent(finalId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: finalId,
          previousId,
          name: resolveCategoryMultilingualNames(name, { overwriteExisting: false, fallbackToSource: true }),
          showOnCustomerPage,
        }),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法編輯類別' };
      }
    } catch (err: any) {
      console.error('[Sabay Category Edit error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleDeleteCategory = async (id: string, name?: any) => {
    lastCategoryReorderTimeRef.current = Date.now();
    try {
      const finalId = name !== undefined ? resolveCategoryId(id) : ((id && id.trim()) ? id.trim() : '__empty__');
      const res = await apiFetch(`/api/categories/${encodeURIComponent(finalId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法刪除類別' };
      }
    } catch (err: any) {
      console.error('[Sabay Category Delete error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleReorderCategories = async (order: string[]) => {
    const previousCategories = categories;
    lastCategoryReorderTimeRef.current = Date.now() + 15000;
    const mappedCategories = order
      .map((id, index): Category | undefined => {
        const found = categories.find(c => c.id === id);
        return found ? { ...found, orderIndex: index } : undefined;
      })
      .filter((c): c is Category => !!c);
    setCategories(mappedCategories);

    try {
      const res = await apiFetch('/api/categories/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order }),
      });
      lastCategoryReorderTimeRef.current = 0;
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.categories)) {
          setCategories(data.categories);
        }
        await fetchData(true, true);
      } else {
        setCategories(previousCategories);
      }
    } catch (err) {
      lastCategoryReorderTimeRef.current = 0;
      setCategories(previousCategories);
      console.error('[Sabay Categories Reorder error]', err);
    }
  };

  const handleReorderMenuItems = async (order: string[]) => {
    const previousMenuItems = menuItems;
    lastMenuReorderTimeRef.current = Date.now() + 15000;
    const mappedItems = order
      .map((id, index): MenuItem | undefined => {
        const found = menuItems.find(m => m.id === id);
        return found ? { ...found, orderIndex: index } : undefined;
      })
      .filter((m): m is MenuItem => !!m);
    setMenuItems(mappedItems);

    try {
      const res = await apiFetch('/api/menu/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order }),
      });
      lastMenuReorderTimeRef.current = 0;
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.menu)) {
          setMenuItems(data.menu);
        }
        await fetchData(true, true);
      } else {
        setMenuItems(previousMenuItems);
      }
    } catch (err) {
      lastMenuReorderTimeRef.current = 0;
      setMenuItems(previousMenuItems);
      console.error('[Sabay Menu Reorder error]', err);
    }
  };

  return {
    handleToggleMenuItemAvailability,
    handleAddMenuItem,
    handleEditMenuItem,
    handleDeleteMenuItem,
    handleAddCategory,
    handleEditCategory,
    handleDeleteCategory,
    handleReorderCategories,
    handleReorderMenuItems,
  };
}
