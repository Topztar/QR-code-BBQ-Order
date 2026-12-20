import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Edit,
  Timer,
  Eye,
  Printer,
  Clock,
  Flag,
} from 'lucide-react';
import { Order, TableConfig, Language } from '../../../types';
import { buildKitchenReceipt } from '../../../utils/receiptBuilder';
import { isTakeoutOrder } from '../../../utils/orderUtils';
import { InlineTableNumberEditor } from '../../manager/shared/InlineTableNumberEditor';

export interface KdsTicketHeaderProps {
  order: Order;
  tables: TableConfig[];
  currentLang: Language;
  t: (key: string) => string;
  printerIp: string;
  totalQty: number;
  isCollapsed: boolean;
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
  urg: { text: string; style: string };
  elapsed: { mins: number; text: string; style: string };
  occ: any;
  lateCheck: any;
}

export const KdsTicketHeader: React.FC<KdsTicketHeaderProps> = ({
  order,
  tables,
  currentLang,
  t,
  printerIp,
  totalQty,
  isCollapsed,
  toggleOrderCollapse,
  editingOrderId,
  setEditingOrderId,
  editingTableValue,
  setEditingTableValue,
  onUpdateTableNumber,
  setQuickViewOrder,
  setPrintConfirmData,
  toggleFlagState,
  urg,
  elapsed,
  occ,
  lateCheck,
}) => {
  return (
    <div className="p-3.5 sm:p-4 border-b border-white/5 flex items-center justify-between bg-black/25 shrink-0 gap-2 sm:gap-3">
      <div className="flex-1 min-w-0">
        <div className="flex items-center space-x-2 flex-wrap gap-y-1">
          <button
            type="button"
            onClick={() => toggleOrderCollapse(order.id)}
            className="p-1.5 bg-white/10 hover:bg-white/20 active:scale-95 rounded-lg border border-white/15 text-white/90 hover:text-white transition cursor-pointer shrink-0 flex items-center justify-center shadow-sm"
            title={isCollapsed ? '展開訂單 (Expand)' : '縮小/收合訂單 (Collapse)'}
            aria-label={isCollapsed ? '展開訂單' : '縮小/收合訂單'}
          >
            {isCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
          <span className="bg-white/5 border border-white/10 text-[#E5B453] font-mono font-bold text-xs px-2.5 py-0.5 rounded shrink-0">
            {order.id}
          </span>
          {order.source === 'google_business' && (
            <span className="bg-sky-500/20 text-sky-400 border border-sky-500/40 text-[10px] font-black px-2 py-0.5 rounded shadow-[0_0_10px_rgba(14,165,233,0.3)] shrink-0 flex items-center gap-1">
              <span>🌐 Google 商家</span>
            </span>
          )}
          <span className="bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 font-bold text-xs px-2 py-0.5 rounded shrink-0 shadow-[0_0_8px_rgba(99,102,241,0.15)] flex items-center gap-1">
            <span>{currentLang === 'zh' ? '共' : 'Total'}</span>
            <span className="text-sm font-black">{totalQty}</span>
            <span>{t('qtyPortion')}</span>
          </span>
          {order.isPaid && (
            <span className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[10px] font-black px-2 py-0.5 rounded shadow-[0_0_10px_rgba(16,185,129,0.2)] shrink-0">
              💳 櫃檯已結帳 (Paid)
            </span>
          )}
          {order.syncFailed && (
            <span
              className="bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] font-black px-2 py-0.5 rounded shadow-[0_0_10px_rgba(244,63,94,0.3)] shrink-0 flex items-center gap-1 animate-pulse"
              title="狀態同步異常，系統已自動放入離線重試佇列"
            >
              ⚠️ 同步延遲 (Sync Pending)
            </span>
          )}
          {isCollapsed && (
            <span className="text-[10px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded font-bold shrink-0">
              已收合
            </span>
          )}
          {editingOrderId === order.id ? (
            <InlineTableNumberEditor
              orderId={order.id}
              value={editingTableValue}
              onChange={setEditingTableValue}
              tables={tables}
              onUpdateTableNumber={onUpdateTableNumber}
              onSaved={(newTableNumber) => {
                order.tableNumber = newTableNumber;
              }}
              onCancel={() => setEditingOrderId(null)}
              variant="kds"
            />
          ) : (
            <div className="flex items-center space-x-1.5">
              <span className="font-bold text-base text-white font-serif">
                {isTakeoutOrder(order)
                  ? `單號: #${order.id}`
                  : currentLang === 'en'
                    ? `${t('tableLabel')} ${order.tableNumber}`
                    : `${order.tableNumber} ${t('tableLabel')}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingOrderId(order.id);
                  setEditingTableValue(order.tableNumber);
                }}
                className="text-white/40 hover:text-[#E5B453] hover:bg-white/5 p-1 rounded transition cursor-pointer"
                title="變更桌號 (Change Table)"
              >
                <Edit size={12} />
              </button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 mt-1">
          <span className="text-[10px] text-white/40 font-mono">
            {currentLang === 'zh' ? '下單' : 'Order'}:{' '}
            {new Date(order.createdAt).toLocaleTimeString()}
          </span>
          {lateCheck.isLate && (
            <span
              className="inline-flex items-center gap-1 bg-red-500/15 text-red-400 border border-red-500/35 text-[9px] font-black px-1.5 py-0.5 rounded shadow-[0_0_8px_rgba(239,68,68,0.2)] animate-pulse"
              title={`等待已有 ${Math.floor(lateCheck.currentWaitMins)}分鐘，已大於系統設定之超時門檻 30 分鐘`}
            >
              <Timer size={10} />
              <span>
                🚨 {currentLang === 'zh' ? '製作溢時' : 'Prep Overdue'} (
                {Math.floor(lateCheck.currentWaitMins)}m /{' '}
                {currentLang === 'zh' ? '限制' : 'Limit'} {Math.floor(lateCheck.limitMins)}m)
              </span>
            </span>
          )}

          <button
            type="button"
            onClick={() => setQuickViewOrder(order)}
            className="bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/10 hover:border-sky-500/30 text-[9px] font-bold px-1.5 py-0.5 rounded cursor-pointer transition flex items-center gap-1"
            title="單一訂單細節快速檢視 (Quick View Details)"
          >
            <Eye size={10} />
            <span>{t('quickViewBtn')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const ticketStr = buildKitchenReceipt(order, currentLang, printerIp, false);
              setPrintConfirmData({
                title: `驗證列印廚房交代票 #${order.id}`,
                ip: printerIp,
                receiptType: 'kitchen',
                receiptBody: ticketStr,
                onConfirm: import.meta.env.DEV
                  ? () => alert(`🖨️ 虛擬網卡列印指令傳送正常！(單號: ${order.id})`)
                  : undefined,
              });
            }}
            className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-[#E5B453]/20 hover:border-[#E5B453]/40 text-[9px] font-bold px-1.5 py-0.5 rounded cursor-pointer transition flex items-center gap-1"
            title="熱感出單前預覽虛擬收據 Print Preview and Cue"
          >
            <Printer size={10} className="text-[#E5B453]" />
            <span>{t('printPreviewBtn')}</span>
          </button>
        </div>
      </div>

      {/* Middle: Live 'Time Elapsed' wait clock */}
      <div className="flex flex-col items-center justify-center border-x border-white/5 px-2.5 min-w-[110px] gap-2">
        <div className="text-center w-full">
          <span
            className={`text-[9px] font-bold tracking-wider block font-sans uppercase ${
              ['pending', 'pending_kitchen_verification'].includes(order.status)
                ? 'text-[#E5B453]'
                : 'text-sky-450'
            }`}
          >
            {['pending', 'pending_kitchen_verification'].includes(order.status)
              ? t('pendingWaitState')
              : t('prepState')}
          </span>
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-black font-mono px-1.5 py-0.5 rounded border mt-0.5 ${elapsed.style}`}
          >
            <Clock size={10} className={elapsed.mins > 30 ? 'animate-pulse' : ''} />
            <span>{elapsed.text}</span>
          </span>
          {['pending', 'pending_kitchen_verification'].includes(order.status) &&
            elapsed.mins > 30 && (
              <div className="text-[8px] text-red-500 font-extrabold mt-0.5 animate-pulse uppercase tracking-tight">
                ⚠️ 嚴重超時 Overdue
              </div>
            )}
        </div>

        {occ && (
          <div className="text-center w-full border-t border-white/5 pt-1.5">
            <span
              className="text-[9px] text-white/35 font-bold tracking-wider block font-sans uppercase"
              title="該桌自首筆點單起算之累計時間"
            >
              {isTakeoutOrder(order) ? '顧客滯留 Live' : '桌況佔用 Seated'}
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-black font-mono px-1.5 py-0.5 rounded border mt-0.5 ${occ.style}`}
              title={`首筆訂單編號: #${occ.oldestOrderId}`}
            >
              <Timer
                size={10}
                className={
                  occ.minutes >= 30 ? 'animate-pulse font-bold text-[#E5B453]' : 'text-sky-450'
                }
              />
              <span>{occ.text}</span>
            </span>
          </div>
        )}
      </div>

      {/* Right Side: Urgency Status Badge & Special Attention Flag */}
      <div className="text-right flex flex-col items-end justify-center gap-1.5 min-w-[70px] shrink-0">
        <span className={`text-[11px] font-bold px-2 py-1 rounded-lg border ${urg.style}`}>
          {urg.text}
        </span>
        <button
          type="button"
          onClick={() => toggleFlagState(order.id, !!order.isFlagged, order.flagReason || '')}
          className={`text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1 transition-all cursor-pointer border ${
            order.isFlagged
              ? 'bg-red-500 text-white border-red-600 font-extrabold animate-pulse'
              : 'bg-white/5 text-red-400 border-red-500/20 hover:bg-red-500/10 hover:border-red-500/40'
          }`}
          title={
            order.isFlagged
              ? '取消特別關注標記 (Clear Flag)'
              : '將此訂單標記為特別關注 (Flag Order)'
          }
        >
          <Flag size={10} className={order.isFlagged ? 'fill-white' : ''} />
          <span>{order.isFlagged ? '已標記關注' : '關注標記'}</span>
        </button>
      </div>
    </div>
  );
};
