import React from 'react';
import { Check } from 'lucide-react';
import { Order, MenuItem, Category, TableConfig, Reservation, Language } from '../../types';
import { isReservationUpcoming } from '../../context/RestaurantDataContext';
import { KdsTicketHeader } from './ticket/KdsTicketHeader';
import { KdsTicketItemList } from './ticket/KdsTicketItemList';
import { KdsTicketFlagAndNotes } from './ticket/KdsTicketFlagAndNotes';
import { KdsTicketActions } from './ticket/KdsTicketActions';

export interface KdsTicketCardProps {
  order: Order;
  menuItems: MenuItem[];
  categories?: Category[];
  tables: TableConfig[];
  reservations?: Reservation[];
  currentLang: Language;
  t: (key: string) => string;
  selectedCategory: string;
  printerIp: string;
  operatingHours?: any[];
  dragStates?: Record<string, { startX: number; currentX: number; isDragging: boolean }>;
  handleCardTouchStart?: (orderId: string, clientX: number) => void;
  handleCardTouchMove?: (orderId: string, clientX: number) => void;
  handleCardTouchEnd?: (orderId: string) => void;
  getUrgencyText: (dateStr: string) => { text: string; style: string };
  getElapsedTime: (dateStr: string) => { mins: number; text: string; style: string };
  getTableOccupancyElapsedTime: (tableNumber: string) => any;
  isOrderLateForPrepTime: (order: Order) => any;

  collapsedOrders: Set<string>;
  toggleOrderCollapse: (orderId: string) => void;
  editingOrderId: string | null;
  setEditingOrderId: (orderId: string | null) => void;
  editingTableValue: string;
  setEditingTableValue: (val: string) => void;
  onUpdateTableNumber?: (
    orderId: string,
    newTableNumber: string
  ) => Promise<{ success: boolean; error?: string }>;
  setQuickViewOrder: (order: Order) => void;
  setPrintConfirmData: (data: any) => void;
  toggleFlagState: (orderId: string, currentFlagged: boolean, reason: string) => void;
  flaggingOrderId: string | null;
  setFlaggingOrderId: (val: string | null) => void;
  flagReasonInput: string;
  setFlagReasonInput: (val: string) => void;
  flagError: string | null;
  setFlagError: (val: string | null) => void;
  submitFlagReason: (orderId: string) => void;
  handleItemStatusToggle: (
    orderId: string,
    itemId: string,
    isCompleted: boolean,
    isPrepared: boolean
  ) => void;
  startDictation: (orderId: string) => void;
  dictatingOrderId: string | null;
  isDictating: boolean;
  dictatedText: string;
  setDictatedText: (val: string) => void;
  noteError: string | null;
  cancelDictation: () => void;
  stopRecordingAndParse: () => void;
  saveDictatedNote: (orderId: string) => void;
  clearQuickNote: (orderId: string) => void;
  handleStatusChange: (orderId: string, newStatus: Order['status']) => void;
  processingOrderIds: Set<string>;
}

export const KdsTicketCard: React.FC<KdsTicketCardProps> = React.memo(({
  order,
  menuItems,
  tables,
  reservations = [],
  currentLang,
  t,
  selectedCategory,
  printerIp,
  dragStates,
  handleCardTouchStart,
  handleCardTouchMove,
  handleCardTouchEnd,
  getUrgencyText,
  getElapsedTime,
  getTableOccupancyElapsedTime,
  isOrderLateForPrepTime,
  collapsedOrders,
  toggleOrderCollapse,
  editingOrderId,
  setEditingOrderId,
  editingTableValue,
  setEditingTableValue,
  onUpdateTableNumber,
  setQuickViewOrder,
  setPrintConfirmData,
  toggleFlagState,
  flaggingOrderId,
  setFlaggingOrderId,
  flagReasonInput,
  setFlagReasonInput,
  flagError,
  setFlagError,
  submitFlagReason,
  handleItemStatusToggle,
  startDictation,
  dictatingOrderId,
  isDictating,
  dictatedText,
  setDictatedText,
  noteError,
  cancelDictation,
  stopRecordingAndParse,
  saveDictatedNote,
  clearQuickNote,
  handleStatusChange,
  processingOrderIds,
}) => {
  // ⚡ 效能優化：將拖曳滑動狀態降階至卡片內部，杜絕 60fps 全看板重繪風暴
  const [localDrag, setLocalDrag] = React.useState<{
    startX: number;
    currentX: number;
    isDragging: boolean;
  }>({
    startX: 0,
    currentX: 0,
    isDragging: false,
  });

  const onTouchStart = (clientX: number) => {
    setLocalDrag({ startX: clientX, currentX: clientX, isDragging: true });
    if (handleCardTouchStart) handleCardTouchStart(order.id, clientX);
  };

  const onTouchMove = (clientX: number) => {
    setLocalDrag((prev) => {
      if (!prev.isDragging) return prev;
      return { ...prev, currentX: clientX };
    });
    if (handleCardTouchMove) handleCardTouchMove(order.id, clientX);
  };

  const onTouchEnd = () => {
    const offset = Math.max(0, localDrag.currentX - localDrag.startX);
    if (offset >= 150) {
      handleStatusChange(order.id, 'completed');
    }
    setLocalDrag({ startX: 0, currentX: 0, isDragging: false });
    if (handleCardTouchEnd) handleCardTouchEnd(order.id);
  };

  const urg = getUrgencyText(order.createdAt);
  const elapsed = getElapsedTime(order.createdAt);
  const occ = getTableOccupancyElapsedTime(order.tableNumber);
  const drag = dragStates ? dragStates[order.id] || localDrag : localDrag;
  const offset = drag.isDragging ? Math.max(0, drag.currentX - drag.startX) : 0;
  const lateCheck = isOrderLateForPrepTime(order);
  const totalQty = order.items.reduce((sum, item) => sum + (item.qty || 0), 0);
  const isCollapsed = collapsedOrders.has(order.id);

  const matchingUpcomingRes = (reservations || []).find((r) => {
    if (String(r.tableNumber).trim() !== String(order.tableNumber).trim()) return false;
    if (r.status === 'upcoming' || isReservationUpcoming(r)) return true;
    if (r.status === 'pending' && r.date && r.time) {
      const [year, month, day] = r.date.split('-').map(Number);
      const [hour, minute] = r.time.split(':').map(Number);
      if (!isNaN(year) && !isNaN(month) && !isNaN(day) && !isNaN(hour) && !isNaN(minute)) {
        const resDateTime = new Date(year, month - 1, day, hour, minute);
        const diffMinutes = (resDateTime.getTime() - Date.now()) / (1000 * 60);
        return diffMinutes > -120 && diffMinutes <= 60;
      }
    }
    return false;
  });

  return (
    <div
      key={order.id}
      className="relative overflow-hidden rounded-xl select-none"
      style={{ touchAction: 'pan-y' }}
    >
      {/* Swipe-to-Complete Background Indicator */}
      <div
        className="absolute inset-0 bg-gradient-to-r from-[#00C300] via-emerald-500 to-emerald-600 flex items-center justify-between px-6 rounded-xl transition-opacity duration-200"
        style={{
          opacity: offset > 10 ? Math.min(1, offset / 120) : 0,
        }}
      >
        <div className="flex items-center space-x-2 text-white">
          <Check size={18} className="stroke-[3] animate-bounce" />
          <span className="font-sans font-black text-xs tracking-wider">
            {offset >= 150 ? '🎉 鬆開立即完成出餐！' : '👉 右滑直接出餐 (Swipe to complete)'}
          </span>
        </div>
        {offset >= 150 && (
          <span className="text-[10px] bg-white/20 border border-white/30 text-white font-extrabold px-2 py-0.5 rounded-full animate-pulse">
            RELEASE TO DONE
          </span>
        )}
      </div>

      {/* Order main card content */}
      <div
        id={`kds-card-${order.id}`}
        style={{
          transform: `translateX(${offset}px)`,
          transition: drag.isDragging ? 'none' : 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
          cursor: drag.isDragging ? 'grabbing' : 'grab',
        }}
        onTouchStart={(e) => onTouchStart(e.touches[0].clientX)}
        onTouchMove={(e) => onTouchMove(e.touches[0].clientX)}
        onTouchEnd={() => onTouchEnd()}
        onMouseDown={(e) => onTouchStart(e.clientX)}
        onMouseMove={(e) => {
          if (drag.isDragging) {
            onTouchMove(e.clientX);
          }
        }}
        onMouseUp={() => onTouchEnd()}
        onMouseLeave={() => {
          if (drag.isDragging) {
            onTouchEnd();
          }
        }}
        className={`bg-[#161616] border rounded-xl overflow-hidden shadow-md flex flex-col justify-between text-left transition-colors duration-300 ${
          order.isFlagged
            ? 'border-red-500 ring-2 ring-red-500/50 shadow-[0_0_15px_rgba(239,68,68,0.5)]'
            : lateCheck.isLate
              ? 'animate-red-breathing-glow border-red-500 ring-2 ring-red-500/35 shadow-[0_0_15px_rgba(239,68,68,0.35)] font-bold'
              : order.status === 'pending' || order.status === 'pending_kitchen_verification'
                ? 'border-amber-400 ring-2 ring-amber-400/60 animate-pulse bg-gradient-to-b from-amber-950/40 via-[#161616] to-[#161616] shadow-[0_0_25px_rgba(245,158,11,0.45)] font-bold'
                : order.status === 'confirmed'
                  ? 'border-sky-400 ring-2 ring-sky-400/50 bg-gradient-to-b from-sky-950/30 via-[#161616] to-[#161616] shadow-[0_0_20px_rgba(56,189,248,0.35)] font-bold'
                  : order.status === 'paid'
                    ? 'border-emerald-500/60 ring-2 ring-emerald-500/40 bg-gradient-to-b from-emerald-950/30 via-[#161616] to-[#161616] shadow-[0_0_15px_rgba(16,185,129,0.3)]'
                    : order.status === 'preparing'
                      ? 'border-sky-500/40 hover:border-sky-500'
                      : 'border-white/10'
        }`}
      >
        {/* Upcoming Reservation Alert Banner */}
        {matchingUpcomingRes && (
          <div className="bg-amber-950/95 border-b-2 border-amber-500/50 px-4 py-2 text-left space-y-1 animate-pulse">
            <div className="flex items-center justify-between gap-2">
              <span className="bg-amber-500 text-slate-950 font-sans font-black text-[10px] px-1.5 py-0.5 rounded tracking-wide">
                ⚠️ 桌位即將到來
              </span>
              <span className="text-[#E5B453] font-mono text-[10px] font-black">
                預約時間: {matchingUpcomingRes.time}
              </span>
            </div>
            <p className="text-[10px] text-zinc-300 font-sans leading-relaxed">
              此桌即將有預約顧客{' '}
              <strong className="text-amber-400 font-black">
                {matchingUpcomingRes.customerName}
              </strong>{' '}
              ({matchingUpcomingRes.guestCount}人) 抵達，請盡速清理與備餐！
            </p>
          </div>
        )}

        {/* Card Header */}
        <KdsTicketHeader
          order={order}
          tables={tables}
          currentLang={currentLang}
          t={t}
          printerIp={printerIp}
          totalQty={totalQty}
          isCollapsed={isCollapsed}
          toggleOrderCollapse={toggleOrderCollapse}
          editingOrderId={editingOrderId}
          setEditingOrderId={setEditingOrderId}
          editingTableValue={editingTableValue}
          setEditingTableValue={setEditingTableValue}
          onUpdateTableNumber={onUpdateTableNumber}
          setQuickViewOrder={setQuickViewOrder}
          setPrintConfirmData={setPrintConfirmData}
          toggleFlagState={toggleFlagState}
          urg={urg}
          elapsed={elapsed}
          occ={occ}
          lateCheck={lateCheck}
        />

        {/* Detailed tasks in Chinese */}
        {!isCollapsed && (
          <>
            <div className="p-5 flex-1 min-h-[140px] space-y-4">
              <KdsTicketItemList
                order={order}
                menuItems={menuItems}
                currentLang={currentLang}
                t={t}
                selectedCategory={selectedCategory}
                handleItemStatusToggle={handleItemStatusToggle}
              />

              <KdsTicketFlagAndNotes
                order={order}
                toggleFlagState={toggleFlagState}
                flaggingOrderId={flaggingOrderId}
                setFlaggingOrderId={setFlaggingOrderId}
                flagReasonInput={flagReasonInput}
                setFlagReasonInput={setFlagReasonInput}
                flagError={flagError}
                setFlagError={setFlagError}
                submitFlagReason={submitFlagReason}
                startDictation={startDictation}
                dictatingOrderId={dictatingOrderId}
                isDictating={isDictating}
                dictatedText={dictatedText}
                setDictatedText={setDictatedText}
                noteError={noteError}
                cancelDictation={cancelDictation}
                stopRecordingAndParse={stopRecordingAndParse}
                saveDictatedNote={saveDictatedNote}
                clearQuickNote={clearQuickNote}
              />
            </div>

            {/* Interactive Status updater actions */}
            <KdsTicketActions
              order={order}
              t={t}
              handleStatusChange={handleStatusChange}
              processingOrderIds={processingOrderIds}
            />
          </>
        )}
      </div>
    </div>
  );
});
