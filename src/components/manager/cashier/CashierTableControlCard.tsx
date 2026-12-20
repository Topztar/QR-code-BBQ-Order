import React, { useState, useEffect, useRef } from 'react';
import { TableConfig } from '../../../types';
import { TableStatusBadge } from './TableStatusBadge';

export interface CashierTableControlCardProps {
  tableId: string;
  tables: TableConfig[];
  onUpdateTableStatus?: (
    id: string,
    updates: Partial<Omit<TableConfig, 'id' | 'qrCodeUrl'>>
  ) => Promise<{ success: boolean; error?: string }>;
}

export const CashierTableControlCard: React.FC<CashierTableControlCardProps> = ({
  tableId,
  tables,
  onUpdateTableStatus,
}) => {
  const tbObj = tables.find((t) => t.id === tableId);
  const [localPreservedFor, setLocalPreservedFor] = useState<string>(tbObj?.preservedFor || '');
  const preservedDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocalPreservedFor(tbObj?.preservedFor || '');
  }, [tbObj?.id, tbObj?.preservedFor]);

  useEffect(() => {
    return () => {
      if (preservedDebounceRef.current) clearTimeout(preservedDebounceRef.current);
    };
  }, []);

  const commitDetailPreservedFor = async (id: string, value: string, currentValue: string) => {
    if (preservedDebounceRef.current) {
      clearTimeout(preservedDebounceRef.current);
      preservedDebounceRef.current = null;
    }
    if (value !== currentValue && onUpdateTableStatus) {
      await onUpdateTableStatus(id, { preservedFor: value, preservedSource: 'manual' });
    }
  };

  return (
    <div className="bg-[#161616] border border-white/10 rounded-xl p-4 space-y-4 font-sans text-left">
      <div className="flex items-center justify-between border-b border-white/5 pb-2">
        <span className="text-xs font-bold text-[#E5B453] flex items-center gap-1.5">
          <span>🥢 第 {tableId} 桌客席及併桌管理 Table Management</span>
        </span>
        <TableStatusBadge status={tbObj?.status} variant="inline" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left: Occupancy Status and Name */}
        <div className="space-y-2.5">
          <label className="text-[11px] text-zinc-400 font-bold block">
            1. 更改客席狀態 Switch Status
          </label>
          <select
            value={tbObj?.status || 'available'}
            onChange={async (e) => {
              const newStatus = e.target.value;
              let newPresName = tbObj?.preservedFor || '';
              if (newStatus === 'preserved' && !newPresName) {
                const ans = prompt('請輸入預約保留顧客姓名 (Preserved Name)：');
                if (ans !== null && ans.trim()) {
                  newPresName = ans.trim();
                }
              }
              if (onUpdateTableStatus) {
                await onUpdateTableStatus(tableId, {
                  status: newStatus as any,
                  preservedFor: newStatus === 'preserved' ? newPresName : '',
                  ...(newStatus === 'preserved' ? { preservedSource: 'manual' as const } : {}),
                });
              }
            }}
            className="w-full bg-[#121212] border border-white/10 rounded-xl text-white text-xs h-9 px-3 cursor-pointer outline-none focus:border-amber-400"
          >
            <option value="available">🟢 空桌 Available (空閒可帶位)</option>
            <option value="in_use">🔵 入座 Occupied (已帶位/用餐中)</option>
            <option value="pending_checkout">🟡 待結帳 Pending (尚未付款)</option>
            <option value="cleaning">🔴 清潔中 Cleaning (清潔收拾中)</option>
            <option value="preserved">🟣 預約保留 Preserved (座席保留)</option>
          </select>

          {tbObj?.status === 'preserved' && (
            <div className="space-y-1 bg-[#1c1c1c] p-2.5 border border-white/5 rounded-xl">
              <span className="text-[10px] text-rose-400 font-bold block">
                保留姓名 / 持有者 Reservation Name:
              </span>
              <input
                type="text"
                value={localPreservedFor}
                placeholder="請修改保留人姓名"
                onChange={(e) => {
                  const val = e.target.value;
                  setLocalPreservedFor(val);
                  if (preservedDebounceRef.current) {
                    clearTimeout(preservedDebounceRef.current);
                  }
                  preservedDebounceRef.current = setTimeout(() => {
                    void commitDetailPreservedFor(tableId, val, tbObj?.preservedFor || '');
                  }, 500);
                }}
                onBlur={(e) => {
                  void commitDetailPreservedFor(tableId, e.target.value, tbObj?.preservedFor || '');
                }}
                className="bg-black/45 border border-white/10 focus:border-rose-400 rounded-lg text-white text-xs py-1 px-2.5 w-full font-sans"
              />
            </div>
          )}
        </div>

        {/* Right: Merging Table Select */}
        <div className="space-y-2.5">
          <label className="text-[11px] text-zinc-400 font-bold block">
            2. 合併併桌設定 Merge with Table
          </label>
          <select
            value={tbObj?.mergedWith || ''}
            onChange={async (e) => {
              const targetMerge = e.target.value;
              if (onUpdateTableStatus) {
                await onUpdateTableStatus(tableId, { mergedWith: targetMerge });
              }
            }}
            className="w-full bg-[#121212] border border-white/10 rounded-xl text-white text-xs h-9 px-3 cursor-pointer outline-none focus:border-amber-400"
          >
            <option value="">🔗 獨立（不與他桌合併）</option>
            {tables
              .filter((other) => other.id !== tableId)
              .map((other) => (
                <option key={other.id} value={other.id}>
                  併帳至 ➔ 第 {other.id} 桌
                </option>
              ))}
          </select>

          {tbObj?.mergedWith && (
            <div className="bg-sky-500/10 border border-sky-500/20 text-sky-400 p-2 rounded-xl text-[10px] leading-relaxed">
              ℹ️ 本桌 (第 {tableId} 桌) 已設定併入 <strong>第 {tbObj.mergedWith} 桌</strong>。在 checkout 結帳時，兩桌的帳單會自動合併計算，店員僅需以此 lead 帳單進行款項清收。
            </div>
          )}

          {tables.some((t) => t.mergedWith === tableId) && (
            <div className="bg-amber-500/10 border border-amber-500/20 text-amber-400 p-2 rounded-xl text-[10px] leading-relaxed">
              ℹ️ 偵測到有其他客桌併入本桌：
              <strong>
                {tables
                  .filter((t) => t.mergedWith === tableId)
                  .map((t) => `${t.id}桌`)
                  .join(', ')}
              </strong>
              。系統已將該等客席之未結帳訂單內容動態合併，點餐明細已完成自動彙整。
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
