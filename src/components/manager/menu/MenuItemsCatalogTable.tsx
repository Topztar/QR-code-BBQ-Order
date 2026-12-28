import React from 'react';
import { Category, Language, MenuItem, SoldOutType } from '../../../types';
import { getLocalizedText } from '../../../utils/i18n';
import { DishPicture } from '../../common/DishPicture';

export interface MenuItemsCatalogTableProps {
  currentLang: Language;
  items: MenuItem[];
  categories: Category[];
  isSortingMode: boolean;
  draggedId: string | null;
  onDragStart: (e: React.DragEvent, id: string) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent, id: string) => void;
  onDragEnd: (e: React.DragEvent) => void;
  onMoveItem: (id: string, direction: 'up' | 'down') => void;
  triggerEditMenuItemMode: (item: MenuItem) => void;
  onToggleMenuItemAvailability?: (id: string, targetType?: SoldOutType) => void;
  onDeleteMenuItem?: (id: string) => Promise<any>;
  setConfirmActionModal: (cfg: any) => void;
}

export const MenuItemsCatalogTable: React.FC<MenuItemsCatalogTableProps> = ({
  currentLang,
  items,
  categories,
  isSortingMode,
  draggedId,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMoveItem,
  triggerEditMenuItemMode,
  onToggleMenuItemAvailability,
  onDeleteMenuItem,
  setConfirmActionModal,
}) => {
  return (
    <div className="overflow-x-auto border border-white/10 rounded-xl bg-black/10">
      <table className="w-full min-w-[800px] border-collapse text-xs text-left font-sans">
        <thead>
          <tr className="bg-zinc-800/80 border-b border-white/10 text-[11px] font-bold text-amber-400">
            <th scope="col" className="p-3 border-r border-white/10 text-center w-10">#</th>
            <th scope="col" className="p-3 border-r border-white/10 text-center w-24">手動排序 (Sort)</th>
            <th scope="col" className="p-3 border-r border-white/10 font-sans">ID碼 (ID Code)</th>
            <th scope="col" className="p-3 border-r border-white/10">菜品分類 (Category)</th>
            <th scope="col" className="p-3 border-r border-white/10">品名 (Dish Name)</th>
            <th scope="col" className="p-3 border-r border-white/10 text-right">定價 (Price)</th>
            <th scope="col" className="p-3 border-r border-white/10 text-center">庫存數量 (Inventory Count)</th>
            <th scope="col" className="p-3 border-r border-white/10 text-center">可售狀態 (Stock Status)</th>
            <th scope="col" className="p-3 border-r border-white/10">附加規格 (Options)</th>
            <th scope="col" className="p-3 text-center">後端控制 (Operations)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {items.map((item, index) => {
            const foundCategoryObj = categories.find((c) => c.id === item.category);
            return (
              <tr
                key={item.id}
                draggable={isSortingMode}
                onDragStart={(e) => onDragStart(e, item.id)}
                onDragOver={onDragOver}
                onDrop={(e) => onDrop(e, item.id)}
                onDragEnd={onDragEnd}
                className={`transition-all duration-300 ease-in-out ${
                  index % 2 === 0 ? 'bg-zinc-900/20' : 'bg-black/30'
                } ${
                  isSortingMode
                    ? 'hover:bg-amber-500/10 border-l-4 border-l-amber-500/60 cursor-grab active:cursor-grabbing'
                    : 'hover:bg-[#E5B453]/5'
                } ${draggedId === item.id ? 'opacity-50 bg-amber-500/20' : ''}`}
              >
                <td className="p-2.5 border-r border-white/10 text-center text-zinc-500 font-mono text-[10px]">
                  {index + 1}
                </td>

                <td className="p-2.5 border-r border-white/10 text-center">
                  {isSortingMode ? (
                    <div className="flex items-center justify-center space-x-1.5 animate-pulse bg-amber-500/10 p-1 rounded border border-amber-500/25 cursor-grab">
                      <span className="text-amber-500 opacity-60 text-[10px] hidden sm:inline" title="可拖曳排序">
                        ☰
                      </span>
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => onMoveItem(item.id, 'up')}
                        className="p-1 px-2 rounded bg-[#E5B453] hover:bg-amber-400 text-slate-900 transition active:scale-90 cursor-pointer disabled:opacity-20 disabled:cursor-not-allowed text-[10px] font-black flex items-center space-x-0.5"
                        title="上移此品項"
                      >
                        <span>▲</span>
                        <span className="text-[9px]">上移</span>
                      </button>
                      <button
                        type="button"
                        disabled={index === items.length - 1}
                        onClick={() => onMoveItem(item.id, 'down')}
                        className="p-1 px-2 rounded bg-[#E5B453] hover:bg-amber-400 text-slate-900 transition active:scale-90 cursor-pointer disabled:opacity-20 disabled:cursor-not-allowed text-[10px] font-black flex items-center space-x-0.5"
                        title="下移此品項"
                      >
                        <span>▼</span>
                        <span className="text-[9px]">下移</span>
                      </button>
                    </div>
                  ) : (
                    <div className="text-zinc-500 text-[10px] font-mono text-center flex items-center justify-center gap-1">
                      <span>🔒</span>
                      <span className="text-[9px]">排序鎖定</span>
                    </div>
                  )}
                </td>

                <td className="p-2.5 border-r border-white/10 font-mono text-zinc-400 font-medium select-all">
                  {item.id}
                </td>

                <td className="p-2.5 border-r border-white/10">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    {foundCategoryObj?.name?.zh || item.category}
                  </span>
                </td>

                <td className="p-2.5 border-r border-white/10 font-sans">
                  <div className="flex items-center space-x-2">
                    {item.image ? (
                      <DishPicture
                        avifSrc={item.avifThumbnailUrl}
                        primarySrc={item.thumbnailUrl || item.image}
                        fallbackSrc={item.image}
                        alt={getLocalizedText(item.name, currentLang)}
                        pictureClassName="w-10 h-10 flex-shrink-0 block"
                        className="w-10 h-10 object-cover rounded-lg bg-black flex-shrink-0 border border-white/10"
                        loading="lazy"
                        decoding="async"
                        logContext={`[ManagerMenuTab Image Error] Dish ID: ${item.id}`}
                        fallback={
                          <div
                            className="w-10 h-10 rounded-lg bg-zinc-800 border border-white/10 flex-shrink-0 flex items-center justify-center text-base text-zinc-500"
                            title="無圖片 No Image"
                          >
                            🥣
                          </div>
                        }
                      />
                    ) : (
                      <div
                        className="w-10 h-10 rounded-lg bg-zinc-800 border border-white/10 flex-shrink-0 flex items-center justify-center text-base text-zinc-500"
                        title="無圖片 No Image"
                      >
                        🥣
                      </div>
                    )}
                    <div className="space-y-0.5 truncate">
                      <p className="font-bold text-white text-[13px] truncate">
                        {getLocalizedText(item.name, currentLang)}
                      </p>
                      {typeof item.name === 'object' && item.name?.en && (
                        <p className="text-[10px] text-zinc-500 truncate">{item.name.en}</p>
                      )}
                    </div>
                  </div>
                </td>

                <td className="p-2.5 border-r border-white/10 text-right font-mono font-bold text-white">
                  NT$ {item.price}
                </td>

                <td className="p-2.5 border-r border-white/10 text-center font-mono">
                  {!item.trackInventory || item.inventoryCount === null || item.inventoryCount === undefined ? (
                    <span className="text-zinc-500 text-xs font-sans">-- (無限制)</span>
                  ) : item.inventoryCount < 0 ? (
                    <span className="text-rose-400 bg-rose-500/15 px-2 py-0.5 rounded font-bold text-xs inline-block">
                      {item.inventoryCount} (低於庫存)
                    </span>
                  ) : item.inventoryCount === 0 ? (
                    <span className="text-amber-400 font-semibold text-xs inline-block">
                      0 份 (已售罄)
                    </span>
                  ) : (
                    <span className="text-emerald-400 font-semibold text-xs inline-block">
                      {item.inventoryCount} 份
                    </span>
                  )}
                </td>

                <td className="p-2.5 border-r border-white/10 text-center">
                  <div className="flex flex-col items-center justify-center gap-0.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        item.available
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                      }`}
                    >
                      {item.available
                        ? '● 可販售'
                        : item.soldOutType === 'permanent'
                          ? '🔴 永久結清'
                          : '🟡 當日結清'}
                    </span>
                    {!item.available && (
                      <span
                        className="text-[9px] text-amber-300/80 tracking-tight"
                        title={item.soldOutType === 'permanent' ? '長期下架 (需手動恢復)' : '今日售罄 (明日凌晨自動恢復)'}
                      >
                        {item.soldOutType === 'permanent' ? '需手動恢復' : '⏰ 明日自動恢復'}
                      </span>
                    )}
                  </div>
                </td>

                <td className="p-2.5 border-r border-white/10 text-zinc-400 text-[10px]">
                  <div className="flex flex-wrap gap-1">
                    {item.isNotSpicy && (
                      <span className="bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded text-[9px] border border-emerald-500/15">
                        完全不辣
                      </span>
                    )}
                    {Array.isArray(item.customAddOns) && item.customAddOns.length > 0 ? (
                      <span className="bg-zinc-500/15 text-zinc-300 px-1.5 py-0.5 rounded text-[9px] border border-zinc-500/20">
                        加價項目x{item.customAddOns.length}
                      </span>
                    ) : (
                      <span className="text-zinc-550 italic">無加選</span>
                    )}
                  </div>
                </td>

                <td className="p-2.5 text-center">
                  <div className="flex items-center justify-center space-x-1.5">
                    <div className="flex bg-black/40 p-0.5 rounded-md border border-white/10 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onToggleMenuItemAvailability?.(item.id, 'none')}
                        className={`px-1.5 py-1 text-[9px] font-bold transition select-none ${
                          item.available
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-sm'
                            : 'text-zinc-500 hover:text-white hover:bg-white/10 rounded-sm'
                        }`}
                      >
                        可販售
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleMenuItemAvailability?.(item.id, 'daily')}
                        className={`px-1.5 py-1 text-[9px] font-bold transition select-none ${
                          !item.available && item.soldOutType === 'daily'
                            ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded-sm'
                            : 'text-zinc-500 hover:text-white hover:bg-white/10 rounded-sm'
                        }`}
                      >
                        當日結清
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleMenuItemAvailability?.(item.id, 'permanent')}
                        className={`px-1.5 py-1 text-[9px] font-bold transition select-none ${
                          !item.available && item.soldOutType === 'permanent'
                            ? 'bg-rose-500/20 text-rose-455 border border-rose-500/30 rounded-sm'
                            : 'text-zinc-500 hover:text-white hover:bg-white/10 rounded-sm'
                        }`}
                      >
                        永久結清
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerEditMenuItemMode(item)}
                      className="bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/30 px-2 py-1 rounded text-[10px] font-bold transition cursor-pointer select-none active:scale-95 flex items-center space-x-1"
                    >
                      <span>編輯品項 ✏️</span>
                    </button>
                    {onDeleteMenuItem && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmActionModal({
                            isOpen: true,
                            title: '🚨 刪除餐點品項確認',
                            message: `您確定要永久刪除餐點 [${getLocalizedText(item.name, 'zh')}] 嗎？刪除後，線上顧客與員工點餐畫面中將不再顯示此餐點，且此操作無法復原。`,
                            actionLabel: '確定刪除 Delete',
                            onConfirm: async () => {
                              await onDeleteMenuItem(item.id);
                            },
                          });
                        }}
                        className="bg-rose-500/10 hover:bg-rose-550/20 text-rose-400 border border-rose-500/35 px-2 py-1 rounded text-[10px] font-bold transition cursor-pointer select-none active:scale-95 flex items-center space-x-1"
                      >
                        <span>刪除 🗑️</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
