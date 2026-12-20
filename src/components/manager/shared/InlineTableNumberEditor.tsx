import React from 'react';
import { Check, X } from 'lucide-react';
import { TableConfig } from '../../../types';

export type InlineTableNumberEditorVariant = 'drilldown' | 'cashier' | 'kds';

export interface InlineTableNumberEditorProps {
  orderId: string;
  value: string;
  onChange: (newValue: string) => void;
  tables?: TableConfig[];
  onUpdateTableNumber?: (
    orderId: string,
    newTableNumber: string
  ) => Promise<{ success: boolean; error?: string }>;
  onSaved?: (newTableNumber: string) => void;
  onCancel: () => void;
  variant?: InlineTableNumberEditorVariant;
  id?: string;
}

const DEFAULT_TABLE_NUMBERS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const DEFAULT_TAKEOUT_SLOTS = Array.from({ length: 15 }, (_, i) => `外帶 #${i + 1}`);

export const InlineTableNumberEditor: React.FC<InlineTableNumberEditorProps> = ({
  orderId,
  value,
  onChange,
  tables,
  onUpdateTableNumber,
  onSaved,
  onCancel,
  variant = 'cashier',
  id,
}) => {
  const extraTables = (tables || []).filter((t) => !DEFAULT_TABLE_NUMBERS.includes(t.id));

  const handleSave = async () => {
    if (onUpdateTableNumber) {
      const res = await onUpdateTableNumber(orderId, value);
      if (res && !res.success) {
        alert(res.error || (variant === 'kds' ? '無法變更桌號' : '變更桌號失敗'));
        if (variant === 'kds') {
          onCancel();
        }
        return;
      }
    }
    onSaved?.(value);
    onCancel();
  };

  const renderSelectOptions = (includeEnglishTags: boolean) => (
    <>
      <optgroup label="客席就座桌號">
        {DEFAULT_TABLE_NUMBERS.map((num) => (
          <option key={num} value={num}>
            🪑 第 {num} 桌{includeEnglishTags ? ' (Dine-in)' : ''}
          </option>
        ))}
        {extraTables.map((t) => (
          <option key={t.id} value={t.id}>
            🪑 第 {t.id} 桌
          </option>
        ))}
      </optgroup>
      <optgroup label={variant === 'drilldown' ? '外帶自取佇列號碼' : '外帶自取佇列'}>
        {DEFAULT_TAKEOUT_SLOTS.map((takeoutId) => (
          <option key={takeoutId} value={takeoutId}>
            🛍️ {takeoutId}{includeEnglishTags ? ' (Takeout)' : ''}
          </option>
        ))}
      </optgroup>
    </>
  );

  if (variant === 'drilldown') {
    return (
      <div className="mt-1 space-y-1.5" id={id ?? 'editing-order-table-section-drilldown'}>
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-[#1c1c1c] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#E5B453]"
        >
          {renderSelectOptions(true)}
        </select>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={handleSave}
            className="text-[9px] bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold px-2 py-0.5 rounded cursor-pointer transition active:scale-95"
          >
            確改 OK
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="text-[9px] bg-zinc-700 hover:bg-zinc-650 text-zinc-300 font-extrabold px-2 py-0.5 rounded cursor-pointer transition active:scale-95"
          >
            取消
          </button>
        </div>
      </div>
    );
  }

  if (variant === 'kds') {
    return (
      <div
        className="flex items-center gap-1 bg-black/40 border border-[#E5B453]/30 px-1.5 py-0.5 rounded-lg"
        id={id}
      >
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="bg-black text-white font-bold text-xs rounded px-1.5 py-0.5 w-28 focus:outline-none focus:ring-1 focus:ring-[#E5B453]"
        >
          {renderSelectOptions(false)}
        </select>
        <button
          type="button"
          onClick={handleSave}
          className="bg-[#E5B453] hover:bg-amber-400 text-black rounded p-1 cursor-pointer transition flex items-center justify-center font-bold"
          title="確認 Save"
        >
          <Check size={11} className="stroke-[3]" />
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="bg-zinc-800 hover:bg-zinc-700 text-zinc-350 rounded p-1 cursor-pointer transition flex items-center justify-center font-bold"
          title="取消 Cancel"
        >
          <X size={11} />
        </button>
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-1.5 bg-black/40 border border-white/15 rounded-lg px-2 py-1"
      id={id ?? 'editing-order-table-section-cashier'}
    >
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-[#1c1c1c] border border-white/20 rounded px-2 py-0.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#E5B453]"
      >
        {renderSelectOptions(true)}
      </select>
      <button
        type="button"
        onClick={handleSave}
        className="text-[10px] bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold px-2 py-0.5 rounded cursor-pointer transition active:scale-95"
      >
        儲存
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="text-[10px] bg-zinc-700 hover:bg-zinc-650 text-zinc-300 font-extrabold px-2 py-0.5 rounded cursor-pointer transition active:scale-95"
      >
        取消
      </button>
    </div>
  );
};
