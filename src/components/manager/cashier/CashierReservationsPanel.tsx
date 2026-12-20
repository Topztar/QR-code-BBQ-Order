import React from 'react';
import { Calendar } from 'lucide-react';
import { parseTableIds } from '@sabay/shared';
import { isReservationUpcoming } from '../../../context/RestaurantDataContext';
import { useDashboardStore } from '../../../stores/dashboard/useDashboardStore';
import { useShallow } from 'zustand/react/shallow';
import { Order, Reservation, TableConfig } from '../../../types';

export interface CashierReservationsPanelProps {
  reservations: Reservation[];
  scheduledTakeoutOrders: Order[];
  tables: TableConfig[];
  triggerAddReservationMode: () => void;
  triggerEditReservationMode: (res: Reservation) => void;
  onEditReservation?: (id: string, updates: Partial<Reservation>) => Promise<{ success: boolean; error?: string }>;
  onDeleteReservation?: (id: string) => Promise<{ success: boolean; error?: string }>;
  onUpdateTableStatus?: (id: string, updates: Partial<Omit<TableConfig, 'id' | 'qrCodeUrl'>>) => Promise<{ success: boolean; error?: string }>;
  handleOpenTakeoutDetailModal: (order: Order) => void;
}

export const CashierReservationsPanel: React.FC<CashierReservationsPanelProps> = ({
  reservations,
  scheduledTakeoutOrders,
  tables,
  triggerAddReservationMode,
  triggerEditReservationMode,
  onEditReservation,
  onDeleteReservation,
  onUpdateTableStatus,
  handleOpenTakeoutDetailModal,
}) => {
  const {
    setSelectedCashierOrderId,
    batchSuccessMessage,
    setBatchSuccessMessage,
    isBatchProcessing,
    setIsBatchProcessing,
    selectedResIds,
    setSelectedResIds,
    selectedCalendarStatusFilter,
    setSelectedCalendarStatusFilter,
    reservationToDeleteId,
    setReservationToDeleteId,
  } = useDashboardStore(
    useShallow((s) => ({
      setSelectedCashierOrderId: s.setSelectedCashierOrderId,
      batchSuccessMessage: s.batchSuccessMessage,
      setBatchSuccessMessage: s.setBatchSuccessMessage,
      isBatchProcessing: s.isBatchProcessing,
      setIsBatchProcessing: s.setIsBatchProcessing,
      selectedResIds: s.selectedResIds,
      setSelectedResIds: s.setSelectedResIds,
      selectedCalendarStatusFilter: s.selectedCalendarStatusFilter,
      setSelectedCalendarStatusFilter: s.setSelectedCalendarStatusFilter,
      reservationToDeleteId: s.reservationToDeleteId,
      setReservationToDeleteId: s.setReservationToDeleteId,
    }))
  );

  const filteredListForBatch =
    selectedCalendarStatusFilter === 'takeout_scheduled'
      ? []
      : (reservations || []).filter((r) =>
          selectedCalendarStatusFilter === 'all'
            ? true
            : selectedCalendarStatusFilter === 'upcoming'
              ? isReservationUpcoming(r)
              : r.status === selectedCalendarStatusFilter
        );

  const displayedTakeoutOrders =
    selectedCalendarStatusFilter === 'all' ||
    selectedCalendarStatusFilter === 'takeout_scheduled'
      ? scheduledTakeoutOrders
      : [];

  const filteredPendingList = filteredListForBatch.filter((r) => r.status === 'pending');
  const isAllPendingSelected =
    filteredPendingList.length > 0 &&
    filteredPendingList.every((r) => selectedResIds.includes(r.id));
  const isSomePendingSelected =
    filteredPendingList.length > 0 &&
    filteredPendingList.some((r) => selectedResIds.includes(r.id)) &&
    !isAllPendingSelected;

  const filterLabels: Record<string, string> = {
    takeout_scheduled: '線上外帶預約',
    pending: '待確認',
    upcoming: '即將到來',
    confirmed: '已確認',
    seated: '已就座',
    completed: '已完成/已結帳',
    cancelled: '已取消',
  };

  return (
    <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4 text-left font-sans">
      <div className="flex justify-between items-center border-b border-white/5 pb-2">
        <div className="flex items-center space-x-1.5">
          <Calendar size={16} className="text-[#E5B453]" />
          <h4 className="font-bold text-sm text-white font-serif tracking-wide">
            🗓️ 餐廳預約訂位與客席保留管理系統
          </h4>
        </div>
        <button
          type="button"
          onClick={triggerAddReservationMode}
          className="bg-[#E5B453] hover:bg-amber-400 text-slate-950 px-3 py-1.5 rounded text-xs transition font-extrabold cursor-pointer active:scale-95"
        >
          + 新增預約訂位 Add Reservation
        </button>
      </div>

      <p className="text-white/40 text-[11px] leading-relaxed">
        在此登錄顧客預訂之席次與日期。點選「帶位就座」後將自動與桌面狀態連動，將該客座設置為「用餐中（In Use）」，以便服務流程追蹤與防範衝突。
      </p>

      {/* Status Filter */}
      <div className="bg-zinc-900/40 border border-white/5 p-3.5 rounded-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs">
        <div className="space-y-0.5">
          <span className="text-[#E5B453] font-extrabold text-xs flex items-center gap-1.5">
            <span>🔍 預約狀態快速篩選 (Status Filter):</span>
          </span>
          <p className="text-zinc-500 text-[10px]">
            快速切換檢視「已確認 / 已就座」、「待確認」、「已完成」與「已取消」的預約
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'all', label: '🔍 全部預約 All' },
            { key: 'takeout_scheduled', label: '🛍️ 線上外帶預約' },
            { key: 'pending', label: '⏳ 待確認' },
            { key: 'upcoming', label: '⚡ 即將到來' },
            { key: 'confirmed', label: '🟢 已確認' },
            { key: 'seated', label: '🔵 已就座' },
            { key: 'completed', label: '✅ 已完成 / 已結帳' },
            { key: 'cancelled', label: '🔴 已取消' },
          ].map((filter) => {
            const count =
              filter.key === 'all'
                ? (reservations || []).length + scheduledTakeoutOrders.length
                : filter.key === 'takeout_scheduled'
                  ? scheduledTakeoutOrders.length
                  : filter.key === 'upcoming'
                    ? (reservations || []).filter((r) => isReservationUpcoming(r)).length
                    : (reservations || []).filter((r) => r.status === filter.key).length;
            return (
              <button
                key={filter.key}
                type="button"
                onClick={() => setSelectedCalendarStatusFilter(filter.key)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 ${
                  selectedCalendarStatusFilter === filter.key
                    ? 'bg-[#E5B453] text-slate-950 border-[#E5B453] font-black shadow-md shadow-[#E5B453]/10'
                    : 'bg-white/5 border-white/10 text-zinc-400 hover:text-white hover:bg-white/10'
                }`}
              >
                <span>{filter.label}</span>
                <span
                  className={`text-[9px] px-1.5 py-0.2 rounded-full font-extrabold ${
                    selectedCalendarStatusFilter === filter.key
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-white/10 text-zinc-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-4">
        {/* Batch Action Banner */}
        {selectedResIds.length > 0 && (
          <div className="bg-[#E5B453]/10 border border-[#E5B453]/30 p-3.5 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-3 text-xs animate-fadeIn">
            <div className="flex items-center gap-2">
              <span className="flex items-center justify-center w-5 h-5 rounded-full bg-[#E5B453] text-slate-950 text-[10px] font-black">
                {selectedResIds.length}
              </span>
              <span className="text-xs text-[#E5B453] font-extrabold">
                已選取 {selectedResIds.length} 筆「待確認」預約
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedResIds([])}
                className="px-2.5 py-1.5 bg-white/5 hover:bg-white/10 text-zinc-300 rounded border border-white/10 text-[11px] font-bold transition active:scale-95 cursor-pointer"
              >
                取消選擇 Deselect
              </button>
              <button
                type="button"
                disabled={isBatchProcessing}
                onClick={async () => {
                  setIsBatchProcessing(true);
                  try {
                    const selectedPendingRes = filteredPendingList.filter((r) =>
                      selectedResIds.includes(r.id)
                    );
                    await Promise.all(
                      selectedPendingRes.map(async (res) => {
                        if (onEditReservation) {
                          await onEditReservation(res.id, { status: 'confirmed' });
                        }
                      })
                    );
                    setSelectedResIds([]);
                    setBatchSuccessMessage(
                      `⚡ 成功批次預約確認 ${selectedPendingRes.length} 筆預約！`
                    );
                    setTimeout(() => setBatchSuccessMessage(null), 4000);
                  } catch (err) {
                    console.error(err);
                  } finally {
                    setIsBatchProcessing(false);
                  }
                }}
                className="px-3.5 py-1.5 bg-[#E5B453] hover:bg-amber-400 disabled:opacity-50 text-slate-950 rounded font-black text-[11px] transition active:scale-95 cursor-pointer shadow-lg shadow-[#E5B453]/10 flex items-center gap-1.5"
              >
                {isBatchProcessing ? (
                  <>
                    <span className="animate-spin inline-block w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full" />
                    <span>批次更新中...</span>
                  </>
                ) : (
                  <span>⚡ 批次確認預約 (改為已確認) Batch Confirm</span>
                )}
              </button>
            </div>
          </div>
        )}

        {batchSuccessMessage && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 p-3 rounded-xl text-emerald-400 font-bold text-xs flex items-center gap-2 animate-slideIn">
            <span>✅</span>
            <span>{batchSuccessMessage}</span>
          </div>
        )}

        <div className="overflow-x-auto border border-white/5 rounded-xl bg-black/15">
          <table className="w-full text-xs text-zinc-300">
            <thead>
              <tr className="bg-white/5 border-b border-white/5 text-zinc-400 font-bold text-[11px]">
                <th className="p-3 text-center w-[50px] whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={isAllPendingSelected}
                    ref={(el) => {
                      if (el) {
                        el.indeterminate = isSomePendingSelected;
                      }
                    }}
                    onChange={(e) => {
                      if (e.target.checked) {
                        const newIds = [...selectedResIds];
                        filteredPendingList.forEach((r) => {
                          if (!newIds.includes(r.id)) {
                            newIds.push(r.id);
                          }
                        });
                        setSelectedResIds(newIds);
                      } else {
                        const pendingIds = filteredPendingList.map((r) => r.id);
                        setSelectedResIds((prev) => prev.filter((id) => !pendingIds.includes(id)));
                      }
                    }}
                    className="w-4 h-4 rounded border-zinc-700 bg-black/40 text-[#E5B453] focus:ring-[#E5B453] cursor-pointer"
                    title="全選待確認預約 (Select All Pending)"
                  />
                </th>
                <th className="p-3 text-left min-w-[140px]">預約顧客</th>
                <th className="p-3 text-left min-w-[120px] whitespace-nowrap">預約時間</th>
                <th className="p-3 text-left min-w-[100px] whitespace-nowrap">指定桌號</th>
                <th className="p-3 text-left min-w-[100px] whitespace-nowrap">用餐人數</th>
                <th className="p-3 text-left min-w-[160px]">備註 / 需求</th>
                <th className="p-3 text-left min-w-[120px] whitespace-nowrap">狀態</th>
                <th className="p-3 text-center min-w-[160px] whitespace-nowrap">操作面板</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredListForBatch.length === 0 && displayedTakeoutOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-zinc-500 font-medium font-sans animate-fadeIn">
                    {selectedCalendarStatusFilter === 'all'
                      ? '目前尚無存檔之顧客預訂記錄。您可以點選上方按鈕新增第一筆預訂！'
                      : `目前尚無符合「${filterLabels[selectedCalendarStatusFilter] || selectedCalendarStatusFilter}」狀態的預約。`}
                  </td>
                </tr>
              ) : (
                <>
                  {displayedTakeoutOrders.map((tOrder) => {
                    const pDate =
                      tOrder.takeoutInfo?.pickupDate ||
                      tOrder.pickupDate ||
                      (tOrder.createdAt ? tOrder.createdAt.slice(0, 10) : '今日');
                    const pTime = tOrder.takeoutInfo?.pickupTime || tOrder.pickupTime || '即刻取餐';
                    const itemCount = (tOrder.items || []).reduce((acc, it) => acc + (it.qty || 1), 0);
                    return (
                      <tr key={`takeout-${tOrder.id}`} className="bg-purple-950/15 hover:bg-purple-950/25 transition">
                        <td className="p-3 text-center w-[50px] whitespace-nowrap">
                          <input
                            type="checkbox"
                            disabled
                            checked={false}
                            className="w-4 h-4 rounded border-zinc-800 bg-zinc-900/20 text-zinc-650 opacity-20 cursor-not-allowed"
                            title="線上外帶預約不佔客席，不參與內用批次帶位"
                          />
                        </td>
                        <td className="p-3 min-w-[140px]">
                          <span className="font-bold text-white block">
                            {tOrder.takeoutInfo?.customerName || tOrder.customerName || '線上外帶顧客'}
                          </span>
                          <span className="text-[10px] text-amber-300/90 font-mono">
                            {tOrder.takeoutInfo?.phone || tOrder.customerPhone || '未留電話'}
                          </span>
                        </td>
                        <td className="p-3 min-w-[120px] whitespace-nowrap">
                          <span className="text-white block font-semibold">{pDate}</span>
                          <span className="text-[10px] text-purple-300 font-mono font-bold bg-purple-500/20 border border-purple-500/30 px-1.5 py-0.5 rounded-md inline-block mt-0.5">
                            {pTime}
                          </span>
                        </td>
                        <td className="p-3 min-w-[100px] whitespace-nowrap">
                          <span className="font-bold text-purple-200 bg-purple-600/25 border border-purple-500/40 px-2 py-0.5 rounded text-[10px]">
                            🛍️ 外帶自取・不佔客席
                          </span>
                        </td>
                        <td className="p-3 min-w-[100px] whitespace-nowrap">
                          <span className="text-zinc-400 text-[11px]">外帶（不佔席）</span>
                        </td>
                        <td className="p-3 min-w-[160px] max-w-xs truncate" title={tOrder.quickNotes || `訂單 #${tOrder.id}`}>
                          <span className="text-zinc-300">
                            #{tOrder.id} · 共 {itemCount} 件{tOrder.quickNotes ? ` · ${tOrder.quickNotes}` : ''}
                          </span>
                        </td>
                        <td className="p-3 min-w-[120px] whitespace-nowrap">
                          {tOrder.isPaid || tOrder.status === 'paid' ? (
                            <span className="bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 px-2 py-0.5 rounded-md font-sans font-bold text-[10px] inline-block">
                              ✅ 已結帳
                            </span>
                          ) : tOrder.status === 'completed' ? (
                            <span className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 px-2 py-0.5 rounded-md font-sans font-bold text-[10px] inline-block">
                              ✨ 廚房已備妥
                            </span>
                          ) : tOrder.status === 'preparing' ? (
                            <span className="bg-blue-500/10 border border-blue-500/20 text-blue-400 px-2 py-0.5 rounded-md font-sans font-bold text-[10px] inline-block">
                              👨‍🍳 備餐製作中
                            </span>
                          ) : (
                            <span className="bg-amber-500/10 border border-amber-500/20 text-amber-400 px-2 py-0.5 rounded-md font-sans font-bold text-[10px] inline-block">
                              ⏳ 待接單/製作
                            </span>
                          )}
                        </td>
                        <td className="p-3 min-w-[160px] text-center">
                          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px]">
                            <button
                              type="button"
                              onClick={() => handleOpenTakeoutDetailModal(tOrder)}
                              className="px-2 py-1 bg-purple-600/20 hover:bg-purple-600/40 text-purple-200 border border-purple-500/30 font-bold rounded transition active:scale-95 cursor-pointer"
                            >
                              📋 查看明細
                            </button>
                            {!tOrder.isPaid && tOrder.status !== 'paid' && (
                              <button
                                type="button"
                                onClick={() => setSelectedCashierOrderId(tOrder.id)}
                                className="px-2 py-1 bg-[#E5B453] hover:bg-amber-400 text-slate-950 font-black rounded transition active:scale-95 cursor-pointer"
                              >
                                ⚡ 前往結帳
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {[...filteredListForBatch]
                    .sort((a, b) => {
                      const dateCompare = a.date.localeCompare(b.date);
                      if (dateCompare !== 0) return dateCompare;
                      return a.time.localeCompare(b.time);
                    })
                    .map((res) => (
                      <tr key={res.id} className="hover:bg-white/5 transition">
                        <td className="p-3 text-center w-[50px] whitespace-nowrap">
                          {res.status === 'pending' ? (
                            <input
                              type="checkbox"
                              checked={selectedResIds.includes(res.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedResIds((prev) => [...prev, res.id]);
                                } else {
                                  setSelectedResIds((prev) => prev.filter((id) => id !== res.id));
                                }
                              }}
                              className="w-4 h-4 rounded border-zinc-700 bg-black/40 text-[#E5B453] focus:ring-[#E5B453] cursor-pointer"
                            />
                          ) : (
                            <input
                              type="checkbox"
                              disabled
                              checked={false}
                              className="w-4 h-4 rounded border-zinc-800 bg-zinc-900/20 text-zinc-650 opacity-20 cursor-not-allowed"
                              title="此預約已確認或已結帳/取消，無法批次選取"
                            />
                          )}
                        </td>
                        <td className="p-3 min-w-[140px]">
                          <span className="font-bold text-white block">{res.customerName}</span>
                          <span className="text-[10px] text-zinc-500 font-mono">{res.phone}</span>
                        </td>
                        <td className="p-3 min-w-[120px] whitespace-nowrap">
                          <span className="text-white block font-semibold">{res.date}</span>
                          <span className="text-[10px] text-[#E5B453] font-mono font-bold bg-[#E5B453]/10 px-1.5 py-0.5 rounded-md inline-block mt-0.5">
                            {res.time}
                          </span>
                        </td>
                        <td className="p-3 min-w-[100px] whitespace-nowrap">
                          <span className="font-bold text-white bg-slate-800 border border-slate-700 px-2 py-0.5 rounded font-mono">
                            {res.tableNumber} 桌
                          </span>
                        </td>
                        <td className="p-3 min-w-[100px] whitespace-nowrap">
                          <span className="font-extrabold font-mono text-white text-sm">
                            {res.guestCount}{' '}
                          </span>
                          人
                        </td>
                        <td className="p-3 min-w-[160px] max-w-xs truncate" title={res.notes}>
                          <span className="text-zinc-400">{res.notes || '無特殊需求'}</span>
                        </td>
                        <td className="p-3 min-w-[120px] whitespace-nowrap">
                          {res.status === 'pending' && (
                            <span className="bg-amber-500/10 border border-amber-500/20 text-amber-400 px-2 py-0.5 rounded-md font-sans font-bold text-[10px] inline-block">
                              ⏳ 待確認 Pending
                            </span>
                          )}
                          {res.status === 'confirmed' &&
                            (isReservationUpcoming(res) ? (
                              <span className="bg-rose-500/15 border border-rose-550/30 text-rose-400 px-2 py-0.5 rounded-md font-sans font-extrabold text-[10px] inline-block animate-pulse">
                                ⚡ 即將到來 Upcoming
                              </span>
                            ) : (
                              <span className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-md font-sans font-bold text-[10px] inline-block">
                                🟢 已確認 Confirmed
                              </span>
                            ))}
                          {res.status === 'upcoming' && (
                            <span className="bg-rose-500/15 border border-rose-550/30 text-rose-400 px-2 py-0.5 rounded-md font-sans font-extrabold text-[10px] inline-block animate-pulse">
                              ⚡ 即將到來 Upcoming
                            </span>
                          )}
                          {res.status === 'seated' && (
                            <span className="bg-blue-500/10 border border-blue-500/20 text-blue-400 px-2 py-0.5 rounded-md font-sans font-bold text-[10px] inline-block">
                              🔵 已就座 Seated
                            </span>
                          )}
                          {res.status === 'completed' && (
                            <span className="bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 px-2 py-0.5 rounded-md font-sans font-bold text-[10px] inline-block">
                              ✅ 已結帳 Completed
                            </span>
                          )}
                          {res.status === 'cancelled' && (
                            <span className="bg-rose-500/10 border border-rose-500/20 text-rose-450 px-2 py-0.5 rounded-md font-sans font-bold text-[10px] inline-block">
                              🔴 已取消 Cancelled
                            </span>
                          )}
                        </td>
                        <td className="p-3 min-w-[160px] text-center">
                          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px]">
                            {(res.status === 'pending' ||
                              res.status === 'confirmed' ||
                              res.status === 'upcoming') && (
                              <>
                                {res.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (onEditReservation) {
                                        await onEditReservation(res.id, { status: 'confirmed' });
                                      }
                                    }}
                                    className="px-2.5 py-1 bg-[#E5B453] hover:bg-amber-400 text-slate-950 font-black shadow-md font-extrabold rounded transition active:scale-90 cursor-pointer"
                                  >
                                    ✔ 確認預約
                                  </button>
                                )}
                                {(() => {
                                  if (res.status !== 'confirmed' && res.status !== 'upcoming') {
                                    return null;
                                  }
                                  const [year, month, day] = res.date.split('-').map(Number);
                                  const [hour, minute] = res.time.split(':').map(Number);
                                  const resDateTime = new Date(year, month - 1, day, hour, minute);
                                  const diffMinutes =
                                    (resDateTime.getTime() - Date.now()) / (1000 * 60);

                                  if (diffMinutes <= 20) {
                                    return (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          if (onEditReservation) {
                                            await onEditReservation(res.id, {
                                              status: 'seated',
                                              seatedAt: new Date().toISOString(),
                                            });
                                          }
                                          if (onUpdateTableStatus) {
                                            const tableIds = parseTableIds(res.tableNumber);
                                            await Promise.all(
                                              tableIds.map((tid) =>
                                                onUpdateTableStatus(tid, {
                                                  status: 'in_use',
                                                  preservedFor: '',
                                                })
                                              )
                                            );
                                          }
                                        }}
                                        className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded transition active:scale-90 cursor-pointer"
                                      >
                                        💡 帶位就座
                                      </button>
                                    );
                                  }
                                  return null;
                                })()}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (onEditReservation) {
                                      await onEditReservation(res.id, { status: 'cancelled' });
                                    }
                                    if (onUpdateTableStatus) {
                                      const tableIds = parseTableIds(res.tableNumber);
                                      await Promise.all(
                                        tableIds
                                          .filter(
                                            (tid) =>
                                              tables.find((t) => t.id === tid)?.status === 'preserved'
                                          )
                                          .map((tid) =>
                                            onUpdateTableStatus(tid, {
                                              status: 'available',
                                              preservedFor: '',
                                            })
                                          )
                                      );
                                    }
                                  }}
                                  className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded transition active:scale-90 cursor-pointer"
                                >
                                  取消預約
                                </button>
                              </>
                            )}
                            {res.status === 'seated' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (onEditReservation) {
                                    await onEditReservation(res.id, { status: 'completed' });
                                  }
                                  if (onUpdateTableStatus && res.tableNumber) {
                                    const tableIds = parseTableIds(res.tableNumber);
                                    await Promise.all(
                                      tableIds.map((tid) =>
                                        onUpdateTableStatus(tid, {
                                          status: 'available',
                                          preservedFor: '',
                                        })
                                      )
                                    );
                                  }
                                }}
                                className="px-2 py-1 bg-cyan-600 hover:bg-cyan-500 text-white font-extrabold rounded transition active:scale-90 cursor-pointer"
                              >
                                ✅ 完成結帳
                              </button>
                            )}
                            {reservationToDeleteId === res.id ? (
                              <div className="flex items-center gap-1 bg-rose-500/10 border border-rose-500/20 p-1.5 rounded-lg shrink-0">
                                <span className="text-rose-455 font-bold block shrink-0 text-[10px]">
                                  確認刪除？
                                </span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const tableIds = parseTableIds(res.tableNumber);
                                    if (onDeleteReservation) {
                                      await onDeleteReservation(res.id);
                                    }
                                    if (tableIds.length > 0 && onUpdateTableStatus) {
                                      await Promise.all(
                                        tableIds.map((tid) =>
                                          onUpdateTableStatus(tid, {
                                            status: 'available',
                                            preservedFor: '',
                                          })
                                        )
                                      );
                                    }
                                    setReservationToDeleteId(null);
                                  }}
                                  className="text-white bg-rose-600 hover:bg-rose-500 font-bold font-sans text-[10px] px-2 py-0.5 rounded cursor-pointer leading-tight active:scale-90 transition"
                                >
                                  確定
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setReservationToDeleteId(null)}
                                  className="text-zinc-300 hover:text-white bg-white/10 font-sans text-[10px] px-2 py-0.5 rounded cursor-pointer leading-tight active:scale-90 transition"
                                >
                                  取消
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => triggerEditReservationMode(res)}
                                  className="px-1.5 py-1 bg-[#E5B453]/10 hover:bg-[#E5B453] hover:text-[#0C0C0C] text-[#E5B453] rounded border border-[#E5B453]/20 transition active:scale-90 cursor-pointer"
                                >
                                  編輯
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setReservationToDeleteId(res.id)}
                                  className="px-1.5 py-1 bg-rose-600/10 hover:bg-rose-600 text-rose-450 hover:text-white rounded border border-rose-500/20 transition active:scale-90 cursor-pointer"
                                >
                                  刪除
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
