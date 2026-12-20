import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { Ingredient, OperatingHourSlot } from '../../types';
import { apiFetch } from '../../lib/api';
import { addRequestToQueue } from '../../lib/offlineQueue';

interface UseSettingsAndInventoryActionsParams {
  setIngredients: Dispatch<SetStateAction<Ingredient[]>>;
  setServicePaused: Dispatch<SetStateAction<boolean>>;
  setPromoCombo: Dispatch<SetStateAction<any>>;
  setMinSpend: Dispatch<SetStateAction<number>>;
  setCustomerNotice: Dispatch<SetStateAction<string>>;
  setPopularItemIds: Dispatch<SetStateAction<string[]>>;
  setSystemVersion: Dispatch<SetStateAction<string>>;
  restDaysRef: MutableRefObject<string[]>;
  servicePausedRef: MutableRefObject<boolean>;
  syncServerClockOffset: (serverNowMs: unknown) => void;
  recalculateScheduleLocally: (
    slotsOverride?: OperatingHourSlot[],
    restDaysOverride?: string[],
    pausedOverride?: boolean
  ) => any;
  applySchedulePayload: (
    statusData: any,
    slotsOverride?: OperatingHourSlot[],
    restDaysOverride?: string[],
    pausedOverride?: boolean
  ) => void;
  fetchData: (forceFull?: boolean, bypassReorderLock?: boolean) => Promise<void>;
}

export function useSettingsAndInventoryActions({
  setIngredients,
  setServicePaused,
  setPromoCombo,
  setMinSpend,
  setCustomerNotice,
  setPopularItemIds,
  setSystemVersion,
  restDaysRef,
  servicePausedRef,
  syncServerClockOffset,
  recalculateScheduleLocally,
  applySchedulePayload,
  fetchData,
}: UseSettingsAndInventoryActionsParams) {
  const handleRestock = async (id: string, amount: number) => {
    try {
      await apiFetch('/api/ingredients/restock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, amount }),
      });
      await fetchData();
    } catch (err) {
      console.error('[Sabay Stocking update error]', err);
    }
  };

  const handleAddIngredient = async (
    id: string,
    name: { zh: string; en?: string },
    stock: number,
    minThreshold: number,
    unit: string
  ) => {
    try {
      const res = await apiFetch('/api/ingredients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, name, stock, minThreshold, unit }),
      });
      if (!res.ok) {
        const errData = await res.json();
        return { success: false, error: errData.error || 'Failed to add ingredient' };
      }
      await fetchData();
      return { success: true };
    } catch (err) {
      console.error('[Add Ingredient Error]', err);
      return { success: false, error: 'Network error adding ingredient' };
    }
  };

  const handleAdjustIngredientStock = async (ingredientId: string, quantityChanged: number, note: string) => {
    const description = `調整原料庫存 ID:${ingredientId} (${quantityChanged > 0 ? '+' : ''}${quantityChanged})`;
    if (!navigator.onLine) {
      addRequestToQueue('/api/inventory/adjust', 'POST', { ingredientId, quantityChanged, note }, description);
      setIngredients(prev => prev.map(i => i.id === ingredientId ? { ...i, stock: i.stock + quantityChanged } : i));
      return;
    }
    try {
      await apiFetch('/api/inventory/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ingredientId, quantityChanged, note }),
      });
      await fetchData();
    } catch (_err) {
      addRequestToQueue('/api/inventory/adjust', 'POST', { ingredientId, quantityChanged, note }, description);
    }
  };

  const handleToggleServicePause = async (paused: boolean) => {
    try {
      const res = await apiFetch('/api/settings/service-pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ servicePaused: paused }),
      });
      if (res.ok) {
        setServicePaused(paused);
        recalculateScheduleLocally(undefined, undefined, paused);
        await fetchData(true, true);
      }
    } catch (err) {
      console.error('[Sabay Service Pause Toggle Error]', err);
    }
  };

  const handleSavePromoComboConfig = async (newConfig: any) => {
    try {
      const res = await apiFetch('/api/promo-combo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newConfig),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.config) {
          setPromoCombo(data.config);
          return { success: true };
        }
      }
      return { success: false, error: '無法更新優惠套餐設定' };
    } catch (e: any) {
      console.error('[Save Promo Combo Config Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  const handleUpdateMinSpend = async (newVal: number) => {
    try {
      const res = await apiFetch('/api/settings/min-spend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minSpend: newVal }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.minSpend !== undefined) {
          setMinSpend(data.minSpend);
          return { success: true };
        }
      }
      return { success: false, error: '無法更新低消設定' };
    } catch (e: any) {
      console.error('[Update Min Spend Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  const handleUpdateOperatingHours = async (slots: OperatingHourSlot[], restDays?: string[]) => {
    try {
      const res = await apiFetch('/api/settings/operating-hours', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slots, restDays }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.slots) {
          const nextRestDays = data.restDays ?? restDaysRef.current;
          syncServerClockOffset(data.serverNowMs);
          applySchedulePayload(data, data.slots, nextRestDays, servicePausedRef.current);
          return { success: true };
        }
      }
      return { success: false, error: '無法更新營業時間設定' };
    } catch (e: any) {
      console.error('[Update Operating Hours Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  const handleUpdateCustomerNotice = async (notice: string) => {
    try {
      const res = await apiFetch('/api/settings/customer-notice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notice }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.notice !== undefined) {
          setCustomerNotice(data.notice);
          return { success: true };
        }
      }
      return { success: false, error: '無法更新顧客注意事項' };
    } catch (e: any) {
      console.error('[Update Customer Notice Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  const handleUpdatePopularItemIds = async (ids: string[]) => {
    try {
      const res = await apiFetch('/api/settings/popular-item-ids', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ popularItemIds: ids }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.popularItemIds) {
          setPopularItemIds(data.popularItemIds);
          return { success: true };
        }
      }
      return { success: false, error: '無法更新今日熱銷品項' };
    } catch (e: any) {
      console.error('[Update Popular Item Ids Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  const handleUpdateSystemVersion = async (version: string) => {
    try {
      const res = await apiFetch('/api/settings/version', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.success) {
          const newVer = data.version || version;
          setSystemVersion(newVer);
          return { success: true, version: newVer };
        }
      }
      const errData = await res.json().catch(() => null);
      return { success: false, error: errData?.error || '無法更新系統版本號' };
    } catch (e: any) {
      console.error('[Update System Version Error]', e);
      return { success: false, error: e.message || '連線錯誤' };
    }
  };

  return {
    handleRestock,
    handleAddIngredient,
    handleAdjustIngredientStock,
    handleToggleServicePause,
    handleSavePromoComboConfig,
    handleUpdateMinSpend,
    handleUpdateOperatingHours,
    handleUpdateCustomerNotice,
    handleUpdatePopularItemIds,
    handleUpdateSystemVersion,
  };
}
