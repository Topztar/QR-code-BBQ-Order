import React, { useState, useRef, useEffect } from 'react';
import { Edit, Trash2 } from 'lucide-react';
import { TableConfig } from '../../../types';
import { TableStatusBadge } from './TableStatusBadge';

export interface TableGridViewProps {
  tables: TableConfig[];
  tableToDeleteId: string | null;
  setTableToDeleteId: (id: string | null) => void;
  triggerEditTableMode: (table: TableConfig) => void;
  onUpdateTableStatus?: (
    id: string,
    updates: Partial<Omit<TableConfig, 'id' | 'qrCodeUrl'>>
  ) => Promise<{ success: boolean; error?: string }>;
  onDeleteTable: (id: string) => Promise<{ success: boolean; error?: string }>;
}

export const TableGridView: React.FC<TableGridViewProps> = ({
  tables,
  tableToDeleteId,
  setTableToDeleteId,
  triggerEditTableMode,
  onUpdateTableStatus,
  onDeleteTable,
}) => {
  const [preservedDrafts, setPreservedDrafts] = useState<Record<string, string>>({});
  const preservedTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    const timers = preservedTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t));
    };
  }, []);

  const commitPreservedFor = async (tableId: string, value: string, currentValue: string) => {
    if (preservedTimersRef.current[tableId]) {
      clearTimeout(preservedTimersRef.current[tableId]);
      delete preservedTimersRef.current[tableId];
    }
    if (value !== currentValue && onUpdateTableStatus) {
      await onUpdateTableStatus(tableId, { preservedFor: value, preservedSource: 'manual' });
    }
    setPreservedDrafts((prev) => {
      if (!(tableId in prev)) return prev;
      const next = { ...prev };
      delete next[tableId];
      return next;
    });
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 text-xs">
      {tables.map((tb) => (
        <div
          key={tb.id}
          className="p-4 bg-black/35 border border-white/10 rounded-xl flex flex-col justify-between space-y-3.5 shadow-md hover:border-[#E5B453]/25 transition text-left"
        >
          <div className="space-y-2.5">
            <p className="font-extrabold text-white text-sm flex items-center justify-between">
              <span className="flex flex-wrap items-center gap-1.5">
                <span>🥢 {tb.id} 桌</span>
                <TableStatusBadge status={tb.status} />
                {tb.mergedWith && (
                  <span className="bg-sky-500 text-white font-sans text-[8px] font-extrabold px-1.5 py-0.5 rounded">
                    併至 {tb.mergedWith} 桌
                  </span>
                )}
              </span>
              <span className="text-[9px] font-mono text-zinc-500">Table {tb.id}</span>
            </p>

            {/* Display state context helpers */}
            <div className="text-[10px] text-zinc-400 font-sans leading-relaxed">
              {tb.status === 'in_use' ? (
                <span className="text-sky-300 font-medium">💙 已帶位/用餐中</span>
              ) : tb.status === 'pending_checkout' ? (
                <span className="text-amber-400 font-bold">💵 帳單待結清</span>
              ) : tb.status === 'cleaning' ? (
                <span className="text-rose-450 text-rose-400 font-medium">🧹 待翻洗/整理中</span>
              ) : tb.status === 'preserved' ? (
                <span className="text-fuchsia-300 font-medium">
                  👤 保留：{tb.preservedFor || '預訂客戶'}
                </span>
              ) : (
                <span className="text-emerald-400">🟢 空閒可接待</span>
              )}
            </div>

            {/* Interactive Occupancy Select */}
            <div className="space-y-1">
              <span className="text-[10px] text-zinc-500 font-bold block">客座狀態設定:</span>
              <select
                value={tb.status || 'available'}
                onChange={async (e) => {
                  const newStatus = e.target.value;
                  let newPresName = tb.preservedFor || '';
                  if (newStatus === 'preserved' && !newPresName) {
                    const ans = prompt('請輸入預約保留顧客姓名 (Preserved Name)：');
                    if (ans !== null && ans.trim()) {
                      newPresName = ans.trim();
                    }
                  }
                  if (onUpdateTableStatus) {
                    await onUpdateTableStatus(tb.id, {
                      status: newStatus as any,
                      preservedFor: newStatus === 'preserved' ? newPresName : '',
                      ...(newStatus === 'preserved' ? { preservedSource: 'manual' as const } : {}),
                    });
                  }
                }}
                className="w-full bg-[#1a1a1a] border border-white/10 rounded bg-[#1e1e1e] text-white text-[11px] h-7 px-1.5 cursor-pointer outline-none focus:border-amber-400 text-xs"
              >
                <option value="available">🟢 空桌 Available (可帶位)</option>
                <option value="in_use">🔵 入座 Occupied (已入座)</option>
                <option value="pending_checkout">🟡 待結帳 Pending Unpaid (未付)</option>
                <option value="cleaning">🔴 清潔中 Cleaning (收拾中)</option>
                <option value="preserved">🟣 預約保留 Preserved (預約中)</option>
              </select>

              {tb.status === 'preserved' && (
                <div className="flex items-center gap-1.5 mt-1 bg-rose-500/10 border border-rose-500/20 px-2 py-1 rounded-lg">
                  <span className="text-[9px] text-rose-400 font-bold shrink-0">保留姓名:</span>
                  <input
                    type="text"
                    value={tb.id in preservedDrafts ? preservedDrafts[tb.id] : tb.preservedFor || ''}
                    placeholder="請輸入姓名"
                    onChange={(e) => {
                      const val = e.target.value;
                      setPreservedDrafts((prev) => ({ ...prev, [tb.id]: val }));
                      if (preservedTimersRef.current[tb.id]) {
                        clearTimeout(preservedTimersRef.current[tb.id]);
                      }
                      preservedTimersRef.current[tb.id] = setTimeout(() => {
                        void commitPreservedFor(tb.id, val, tb.preservedFor || '');
                      }, 500);
                    }}
                    onBlur={(e) => {
                      void commitPreservedFor(tb.id, e.target.value, tb.preservedFor || '');
                    }}
                    className="bg-transparent border-none text-white text-[10px] p-0 font-bold focus:ring-0 w-full font-sans"
                  />
                </div>
              )}
            </div>

            {/* Interactive Merging Select */}
            <div className="space-y-1">
              <span className="text-[10px] text-zinc-500 font-bold block">合併桌位 (併桌):</span>
              <select
                value={tb.mergedWith || ''}
                onChange={async (e) => {
                  const targetMerge = e.target.value;
                  if (onUpdateTableStatus) {
                    await onUpdateTableStatus(tb.id, { mergedWith: targetMerge });
                  }
                }}
                className="w-full bg-[#1a1a1a] border border-white/10 rounded bg-[#1e1e1e] text-white text-[11px] h-7 px-1.5 cursor-pointer outline-none focus:border-amber-400"
              >
                <option value="">🔗 獨立（不合併）</option>
                {tables
                  .filter((other) => other.id !== tb.id)
                  .map((other) => (
                    <option key={other.id} value={other.id}>
                      併帳至 ➔ {other.id} 桌
                    </option>
                  ))}
              </select>
            </div>

            <p
              className="text-[9px] min-[360px]:text-[10px] text-zinc-400 break-all bg-black/40 p-2 rounded-lg border border-white/5 font-mono max-h-12 overflow-y-auto scrollbar-none"
              title={tb.qrCodeUrl}
            >
              <span className="text-zinc-600 font-sans block text-[9px] mb-0.5">桌位 QR 連結:</span>
              {tb.qrCodeUrl || '無設定連結'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/5">
            {tableToDeleteId === tb.id ? (
              <div className="flex flex-wrap items-center justify-between gap-1.5 w-full bg-rose-500/10 border border-rose-500/20 p-1.5 rounded-lg">
                <span className="text-rose-450 font-bold text-[10px] shrink-0 text-rose-400">
                  確定刪除？
                </span>
                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteTable(tb.id);
                      setTableToDeleteId(null);
                    }}
                    className="text-white bg-rose-600 hover:bg-rose-500 font-bold font-sans text-[10px] px-2.5 py-1 rounded cursor-pointer leading-none h-6 active:scale-90 transition"
                  >
                    確定
                  </button>
                  <button
                    type="button"
                    onClick={() => setTableToDeleteId(null)}
                    className="text-zinc-300 hover:text-white bg-white/10 font-sans text-[10px] px-2.5 py-1 rounded cursor-pointer leading-none h-6 active:scale-90 transition"
                  >
                    取消
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => triggerEditTableMode(tb)}
                  className="flex-1 h-8 flex items-center justify-center gap-1.5 bg-amber-500/10 hover:bg-[#E5B453] hover:text-[#0C0C0C] text-[#E5B453] border border-amber-500/20 rounded-lg transition active:scale-95 text-[11px] font-bold cursor-pointer"
                  title="編輯桌次 QR 碼"
                >
                  <Edit size={11} />
                  <span>編輯</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTableToDeleteId(tb.id)}
                  className="flex-1 h-8 flex items-center justify-center gap-1.5 bg-rose-500/10 hover:bg-rose-500 hover:text-white text-rose-400 border border-rose-500/20 rounded-lg transition active:scale-95 text-[11px] font-bold cursor-pointer"
                  title="刪除"
                >
                  <Trash2 size={11} />
                  <span>刪除</span>
                </button>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
