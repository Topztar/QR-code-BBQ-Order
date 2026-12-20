import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { TableConfig, Reservation } from '../../types';
import { apiFetch } from '../../lib/api';
import { addRequestToQueue } from '../../lib/offlineQueue';
import { validateReservationConflicts } from '@sabay/shared';

interface UseTableAndReservationActionsParams {
  tables: TableConfig[];
  setTables: Dispatch<SetStateAction<TableConfig[]>>;
  reservations: Reservation[];
  pendingTableMutationsRef: MutableRefObject<Map<string, number>>;
  serverClockOffsetMsRef: MutableRefObject<number>;
  fetchData: (forceFull?: boolean, bypassReorderLock?: boolean) => Promise<void>;
}

export function useTableAndReservationActions({
  tables,
  setTables,
  reservations,
  pendingTableMutationsRef,
  serverClockOffsetMsRef,
  fetchData,
}: UseTableAndReservationActionsParams) {
  const handleAddTable = async (id: string, qrCodeUrl?: string, maxCapacity?: number) => {
    try {
      const res = await apiFetch('/api/tables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, qrCodeUrl, maxCapacity }),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法新增桌號' };
      }
    } catch (err: any) {
      console.error('[Add Table error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleEditTable = async (id: string, qrCodeUrl: string, maxCapacity?: number) => {
    try {
      const res = await apiFetch(`/api/tables/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qrCodeUrl, maxCapacity }),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法編輯桌號 QR CODE' };
      }
    } catch (err: any) {
      console.error('[Edit Table error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleDeleteTable = async (id: string) => {
    try {
      const res = await apiFetch(`/api/tables/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法刪除桌號' };
      }
    } catch (err: any) {
      console.error('[Delete Table error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleUpdateTableStatus = async (id: string, updates: Partial<Omit<TableConfig, 'id' | 'qrCodeUrl'>>) => {
    const description = `變更 🥢 ${id} 桌狀態 -> ${updates.status || '設定項目'}`;
    pendingTableMutationsRef.current.set(id, Date.now() + 5000);
    setTables(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));

    if (!navigator.onLine) {
      addRequestToQueue(`/api/tables/${encodeURIComponent(id)}`, 'PUT', updates, description);
      return { success: true };
    }

    try {
      const res = await apiFetch(`/api/tables/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        await fetchData(true, true);
        pendingTableMutationsRef.current.delete(id);
        return { success: true };
      } else {
        addRequestToQueue(`/api/tables/${encodeURIComponent(id)}`, 'PUT', updates, description);
        return { success: true };
      }
    } catch (err: any) {
      console.warn('[Offline Fallback] Update Table Status failed, queued:', err);
      addRequestToQueue(`/api/tables/${encodeURIComponent(id)}`, 'PUT', updates, description);
      return { success: true };
    }
  };

  const handleAddReservation = async (reservation: Omit<Reservation, 'id' | 'createdAt'>) => {
    const validation = validateReservationConflicts(
      {
        date: String(reservation.date || '').trim(),
        time: String(reservation.time || '').trim(),
        guestCount: Number(reservation.guestCount) || 1,
        tableNumber: String(reservation.tableNumber || '').trim(),
        isStaffOverride: Boolean((reservation as any).isStaffOverride),
      },
      reservations || [],
      tables || [],
      {
        nowMs: Date.now() + serverClockOffsetMsRef.current,
        enforceDateAndAdvanceRules: true,
        maxMonthsAhead: 3,
        advanceMinutes: 240,
      }
    );

    if (!validation.isValid) {
      return { success: false, error: validation.error || '預約驗證失敗' };
    }

    try {
      const reservationPayload = {
        ...reservation,
        source: reservation.source || 'direct',
        notificationSent: false,
      };
      const res = await apiFetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reservationPayload),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法新增預約' };
      }
    } catch (err: any) {
      console.error('[Add Reservation Error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleUpdateReservation = async (id: string, updates: Partial<Reservation>) => {
    if (updates.date || updates.time || updates.tableNumber || updates.guestCount !== undefined) {
      const current = (reservations || []).find(r => r.id === id);
      const targetDate = (updates.date || current?.date || '').trim();
      const targetTime = (updates.time || current?.time || '').trim();
      const targetTable = String(updates.tableNumber || current?.tableNumber || '').trim();
      const targetStatus = updates.status || current?.status;
      const targetGuestCount = updates.guestCount !== undefined ? Number(updates.guestCount) || 1 : (current?.guestCount || 1);

      if (targetDate && targetTime && targetTable && targetStatus !== 'cancelled' && (targetStatus as string) !== 'rejected') {
        const validation = validateReservationConflicts(
          {
            id,
            date: targetDate,
            time: targetTime,
            guestCount: targetGuestCount,
            tableNumber: targetTable,
            isStaffOverride: true,
          },
          reservations || [],
          tables || [],
          {
            nowMs: Date.now() + serverClockOffsetMsRef.current,
            enforceDateAndAdvanceRules: false,
          }
        );

        if (!validation.isValid) {
          return { success: false, error: validation.error || '預約衝突驗證失敗' };
        }
      }
    }

    try {
      const res = await apiFetch(`/api/reservations/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法更新預約狀態' };
      }
    } catch (err: any) {
      console.error('[Update Reservation Error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  const handleDeleteReservation = async (id: string) => {
    try {
      const res = await apiFetch(`/api/reservations/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchData(true, true);
        return { success: true };
      } else {
        const data = await res.json();
        return { success: false, error: data.error || '無法刪除預約' };
      }
    } catch (err: any) {
      console.error('[Delete Reservation Error]', err);
      return { success: false, error: err.message || '連線錯誤' };
    }
  };

  return {
    handleAddTable,
    handleEditTable,
    handleDeleteTable,
    handleUpdateTableStatus,
    handleAddReservation,
    handleUpdateReservation,
    handleDeleteReservation,
  };
}
