import React, { useState } from 'react';
import { Plus, Layers, Edit, Trash2 } from 'lucide-react';
import { Category, Language, MenuItem, SoldOutType } from '../../types';
import { getLocalizedText } from '../../utils/i18n';

import { useDashboardStore } from '../../stores/dashboard/useDashboardStore';
import { useShallow } from 'zustand/react/shallow';

interface ManagerMenuTabProps {
  currentLang: Language;
  menuItems: MenuItem[];
  categories: Category[];
  triggerAddMenuItemMode: () => void;
  triggerEditMenuItemMode: (item: MenuItem) => void;
  onToggleMenuItemAvailability?: (id: string, targetType?: SoldOutType) => void;
  onDeleteMenuItem?: (id: string) => Promise<any>;
  onReorderMenuItems?: (items: any) => Promise<any>;
  triggerAddCatMode: () => void;
  triggerEditCatMode: (cat: Category) => void;
  onAddCategory?: (id: any, name?: any, show?: any) => Promise<any>;
  onEditCategory?: (id: any, name?: any, show?: any) => Promise<any>;
  onDeleteCategory?: (id: string) => Promise<any>;
  onReorderCategories?: (cats: any) => Promise<any>;
}

export const ManagerMenuTab: React.FC<ManagerMenuTabProps> = ({
  currentLang,
  menuItems,
  categories,
  triggerAddMenuItemMode,
  triggerEditMenuItemMode,
  onToggleMenuItemAvailability,
  onDeleteMenuItem,
  onReorderMenuItems,
  triggerAddCatMode,
  triggerEditCatMode,
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
  onReorderCategories,
}) => {
  const {
    localMenuItemOrder,
    setLocalMenuItemOrder,
    isMenuItemSortingMode,
    setIsMenuItemSortingMode,
    setHasUnsavedMenuItemOrder,
    localCategoryOrder,
    setLocalCategoryOrder,
    isCategorySortingMode,
    setIsCategorySortingMode,
    setHasUnsavedCategoryOrder,
    setConfirmActionModal,
  } = useDashboardStore(
    useShallow((s) => ({
      localMenuItemOrder: s.localMenuItemOrder,
      setLocalMenuItemOrder: s.setLocalMenuItemOrder,
      isMenuItemSortingMode: s.isMenuItemSortingMode,
      setIsMenuItemSortingMode: s.setIsMenuItemSortingMode,
      setHasUnsavedMenuItemOrder: s.setHasUnsavedMenuItemOrder,
      localCategoryOrder: s.localCategoryOrder,
      setLocalCategoryOrder: s.setLocalCategoryOrder,
      isCategorySortingMode: s.isCategorySortingMode,
      setIsCategorySortingMode: s.setIsCategorySortingMode,
      setHasUnsavedCategoryOrder: s.setHasUnsavedCategoryOrder,
      setConfirmActionModal: s.setConfirmActionModal,
    }))
  );

  const [draggedMenuItemId, setDraggedMenuItemId] = useState<string | null>(null);
  const [draggedCategoryId, setDraggedCategoryId] = useState<string | null>(null);

  const handleMenuItemDragStart = (e: React.DragEvent, id: string) => {
    if (!isMenuItemSortingMode) {
      e.preventDefault();
      return;
    }
    setDraggedMenuItemId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
    setTimeout(() => {
      if (e.target instanceof HTMLElement) {
        e.target.classList.add('opacity-50', 'scale-[0.99]');
      }
    }, 0);
  };

  const handleMenuItemDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleMenuItemDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedMenuItemId || draggedMenuItemId === targetId) return;

    const draggedIndex = localMenuItemOrder.findIndex(m => m.id === draggedMenuItemId);
    const targetIndex = localMenuItemOrder.findIndex(m => m.id === targetId);

    if (draggedIndex === -1 || targetIndex === -1) return;

    const newItems = [...localMenuItemOrder];
    const [draggedItem] = newItems.splice(draggedIndex, 1);
    newItems.splice(targetIndex, 0, draggedItem);

    setLocalMenuItemOrder(newItems);
    setHasUnsavedMenuItemOrder(true);
  };

  const handleMenuItemDragEnd = (e: React.DragEvent) => {
    setDraggedMenuItemId(null);
    if (e.target instanceof HTMLElement) {
      e.target.classList.remove('opacity-50', 'scale-[0.99]');
    }
  };

  const handleCategoryDragStart = (e: React.DragEvent, id: string) => {
    if (!isCategorySortingMode) {
      e.preventDefault();
      return;
    }
    setDraggedCategoryId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
    setTimeout(() => {
      if (e.target instanceof HTMLElement) {
        e.target.classList.add('opacity-50', 'scale-[0.98]');
      }
    }, 0);
  };

  const handleCategoryDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleCategoryDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedCategoryId || draggedCategoryId === targetId) return;

    const draggedIndex = localCategoryOrder.findIndex(c => c.id === draggedCategoryId);
    const targetIndex = localCategoryOrder.findIndex(c => c.id === targetId);

    if (draggedIndex === -1 || targetIndex === -1) return;

    const newCats = [...localCategoryOrder];
    const [draggedCat] = newCats.splice(draggedIndex, 1);
    newCats.splice(targetIndex, 0, draggedCat);

    setLocalCategoryOrder(newCats);
    setHasUnsavedCategoryOrder(true);
  };

  const handleCategoryDragEnd = (e: React.DragEvent) => {
    setDraggedCategoryId(null);
    if (e.target instanceof HTMLElement) {
      e.target.classList.remove('opacity-50', 'scale-[0.98]');
    }
  };

  const handleMoveMenuItem = (id: string, direction: 'up' | 'down') => {
    const index = localMenuItemOrder.findIndex(m => m.id === id);
    if (index === -1) return;
    
    const newItems = [...localMenuItemOrder];
    if (direction === 'up' && index > 0) {
      const temp = newItems[index];
      newItems[index] = newItems[index - 1];
      newItems[index - 1] = temp;
    } else if (direction === 'down' && index < newItems.length - 1) {
      const temp = newItems[index];
      newItems[index] = newItems[index + 1];
      newItems[index + 1] = temp;
    } else {
      return;
    }
    
    setLocalMenuItemOrder(newItems);
    setHasUnsavedMenuItemOrder(true);
  };

  const handleSaveMenuItemOrder = async () => {
    if (!onReorderMenuItems) return;
    const orderIds = localMenuItemOrder.map(item => item.id);
    await onReorderMenuItems(orderIds);
    setHasUnsavedMenuItemOrder(false);
    setIsMenuItemSortingMode(false);
  };

  const handleCancelMenuItemOrder = () => {
    setLocalMenuItemOrder(menuItems);
    setHasUnsavedMenuItemOrder(false);
    setIsMenuItemSortingMode(false);
  };

  const handleMoveCategory = (id: string, direction: 'up' | 'down') => {
    const index = localCategoryOrder.findIndex(c => c.id === id);
    if (index === -1) return;
    
    const newCategories = [...localCategoryOrder];
    if (direction === 'up' && index > 0) {
      const temp = newCategories[index];
      newCategories[index] = newCategories[index - 1];
      newCategories[index - 1] = temp;
    } else if (direction === 'down' && index < newCategories.length - 1) {
      const temp = newCategories[index];
      newCategories[index] = newCategories[index + 1];
      newCategories[index + 1] = temp;
    } else {
      return;
    }
    
    setLocalCategoryOrder(newCategories);
    setHasUnsavedCategoryOrder(true);
  };

  const handleSaveCategoryOrder = async () => {
    if (!onReorderCategories) return;
    const orderIds = localCategoryOrder.map(cat => cat.id);
    await onReorderCategories(orderIds);
    setHasUnsavedCategoryOrder(false);
    setIsCategorySortingMode(false);
  };

  const handleCancelCategoryOrder = () => {
    setLocalCategoryOrder(categories);
    setHasUnsavedCategoryOrder(false);
    setIsCategorySortingMode(false);
  };
  return (
    <div className="space-y-6 animate-fadeIn text-left" id="subtab-section-menu">
      {/* Main List & Create trigger */}
      <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex justify-between items-center border-b border-white/5 pb-3 flex-wrap gap-3">
          <div>
            <h4 className="font-bold text-sm text-white font-serif">🍜 菜單全品編輯與可售狀態 Availability Dashboard</h4>
            <p className="text-white/40 text-xs mt-1">變更餐點是否沽清、客製配料或上下架（設為沽清之品項將於隔日中午12:00自動恢復販售）。</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {onReorderMenuItems && (
              <>
                {!isMenuItemSortingMode ? (
                  <button
                    type="button"
                    onClick={() => setIsMenuItemSortingMode(true)}
                    className="bg-amber-500/20 hover:bg-[#E5B453] hover:text-black border-2 border-amber-500 text-[#E5B453] px-3 py-1.5 rounded-lg text-xs font-bold active:scale-95 transition-all duration-300 cursor-pointer flex items-center gap-2 shadow-[0_0_10px_rgba(245,158,11,0.2)] hover:shadow-[0_0_15px_rgba(245,158,11,0.4)]"
                    id="btn-menuitem-sort-start"
                    title="開啟手動調整品項排序模式 (Drag & Drop or Arrows)"
                  >
                    <span>↕️</span>
                    <span>調整品項排序</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 bg-zinc-900/60 px-2 py-1 rounded-lg border border-white/5 shadow-inner">
                      <span className="text-[10px] text-zinc-500 hidden sm:inline font-bold px-1">自動排序:</span>
                      <button
                        type="button"
                        onClick={() => {
                           const sorted = [...localMenuItemOrder].sort((a, b) => {
                             const catOrderA = localCategoryOrder.findIndex(c => c.id === a.category);
                             const catOrderB = localCategoryOrder.findIndex(c => c.id === b.category);
                             if (catOrderA !== catOrderB) {
                               return (catOrderA !== -1 ? catOrderA : 999) - (catOrderB !== -1 ? catOrderB : 999);
                             }
                             return a.price - b.price; // fallback to price if same category
                           });
                           setLocalMenuItemOrder(sorted);
                           setHasUnsavedMenuItemOrder(true);
                        }}
                        className="bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 px-2 py-1 rounded text-[10px] transition cursor-pointer flex items-center gap-1 border border-sky-500/20 active:scale-95"
                        title="自動依目前分類順序排列 (同分類依價格遞增)"
                      >
                        🗂️ 依分類
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                           const sorted = [...localMenuItemOrder].sort((a, b) => a.price - b.price);
                           setLocalMenuItemOrder(sorted);
                           setHasUnsavedMenuItemOrder(true);
                        }}
                        className="bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 px-2 py-1 rounded text-[10px] transition cursor-pointer flex items-center gap-1 border border-indigo-500/20 active:scale-95"
                        title="自動依價格(由低至高)排列"
                      >
                        💲 依價格
                      </button>
                    </div>
                    
                    <div className="flex items-center gap-2 bg-zinc-900/80 p-1 rounded-lg border border-white/5">
                      <button
                        type="button"
                        onClick={handleSaveMenuItemOrder}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded text-xs font-bold active:scale-95 transition cursor-pointer flex items-center gap-1 shadow-md shadow-emerald-900/40 animate-pulse"
                        id="btn-menuitem-sort-confirm"
                      >
                        💾 確認儲存品項排序
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelMenuItemOrder}
                        className="bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white px-2 py-1 rounded text-xs transition cursor-pointer"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
            <button
              type="button"
              onClick={triggerAddMenuItemMode}
              className="flex items-center space-x-1 bg-[#E5B453] hover:bg-amber-400 text-slate-900 border border-white/5 px-3.5 py-1.5 rounded-lg text-xs font-bold active:scale-95 transition cursor-pointer font-sans"
            >
              <Plus size={14} />
              <span>新增全新品項 Add</span>
            </button>
          </div>
        </div>

        {/* Excel-style table of menu items catalog */}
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
              {localMenuItemOrder.map((item, index) => {
                const foundCategoryObj = categories.find(c => c.id === item.category);
                return (
                  <tr 
                    key={item.id}
                    draggable={isMenuItemSortingMode}
                    onDragStart={(e) => handleMenuItemDragStart(e, item.id)}
                    onDragOver={handleMenuItemDragOver}
                    onDrop={(e) => handleMenuItemDrop(e, item.id)}
                    onDragEnd={handleMenuItemDragEnd}
                    className={`transition-all duration-300 ease-in-out ${
                      index % 2 === 0 ? 'bg-zinc-900/20' : 'bg-black/30'
                    } ${isMenuItemSortingMode ? 'hover:bg-amber-500/10 border-l-4 border-l-amber-500/60 cursor-grab active:cursor-grabbing' : 'hover:bg-[#E5B453]/5'} ${draggedMenuItemId === item.id ? 'opacity-50 bg-amber-500/20' : ''}`}
                  >
                    {/* # Row Index */}
                    <td className="p-2.5 border-r border-white/10 text-center text-zinc-500 font-mono text-[10px]">{index + 1}</td>
                    
                    {/* 排序操作 */}
                    <td className="p-2.5 border-r border-white/10 text-center">
                      {isMenuItemSortingMode ? (
                        <div className="flex items-center justify-center space-x-1.5 animate-pulse bg-amber-500/10 p-1 rounded border border-amber-500/25 cursor-grab">
                          <span className="text-amber-500 opacity-60 text-[10px] hidden sm:inline" title="可拖曳排序">☰</span>
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => handleMoveMenuItem(item.id, 'up')}
                            className="p-1 px-2 rounded bg-[#E5B453] hover:bg-amber-400 text-slate-900 transition active:scale-90 cursor-pointer disabled:opacity-20 disabled:cursor-not-allowed text-[10px] font-black flex items-center space-x-0.5"
                            title="上移此品項"
                          >
                            <span>▲</span>
                            <span className="text-[9px]">上移</span>
                          </button>
                          <button
                            type="button"
                            disabled={index === localMenuItemOrder.length - 1}
                            onClick={() => handleMoveMenuItem(item.id, 'down')}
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
                    
                    {/* ID碼 */}
                    <td className="p-2.5 border-r border-white/10 font-mono text-zinc-400 font-medium select-all">{item.id}</td>
                    
                    {/* 菜品分類 */}
                    <td className="p-2.5 border-r border-white/10">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                        {foundCategoryObj?.name?.zh || item.category}
                      </span>
                    </td>
                    
                    {/* 品名 */}
                    <td className="p-2.5 border-r border-white/10 font-sans">
                      <div className="flex items-center space-x-2">
                        {item.image ? (
                          <picture className="w-10 h-10 flex-shrink-0 block">
                            {item.avifThumbnailUrl && <source srcSet={item.avifThumbnailUrl} type="image/avif" />}
                            <img
                              src={item.thumbnailUrl || item.image}
                              alt={getLocalizedText(item.name, currentLang)}
                              className="w-10 h-10 object-cover rounded-lg bg-black flex-shrink-0 border border-white/10"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                console.warn(`[ManagerMenuTab Image Error] Dish ID: ${item.id}, URL: ${target.currentSrc || target.src}`);
                                target.style.display = 'none';
                              }}
                            />
                          </picture>
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-zinc-800 border border-white/10 flex-shrink-0 flex items-center justify-center text-base text-zinc-500" title="無圖片 No Image">
                            🥣
                          </div>
                        )}
                        <div className="space-y-0.5 truncate">
                          <p className="font-bold text-white text-[13px] truncate">{getLocalizedText(item.name, currentLang)}</p>
                          {typeof item.name === 'object' && item.name?.en && <p className="text-[10px] text-zinc-500 truncate">{item.name.en}</p>}
                        </div>
                      </div>
                    </td>
                    
                    {/* 定價 */}
                    <td className="p-2.5 border-r border-white/10 text-right font-mono font-bold text-white">
                      NT$ {item.price}
                    </td>

                    {/* 庫存數量 */}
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
                    
                    {/* 可售狀態 */}
                    <td className="p-2.5 border-r border-white/10 text-center">
                      <div className="flex flex-col items-center justify-center gap-0.5">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          item.available
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}>
                          {item.available ? '● 可販售' : (item.soldOutType === 'permanent' ? '🔴 永久結清' : '🟡 當日結清')}
                        </span>
                        {!item.available && (
                          <span className="text-[9px] text-amber-300/80 tracking-tight" title={item.soldOutType === 'permanent' ? '長期下架 (需手動恢復)' : '今日售罄 (明日凌晨自動恢復)'}>
                            {item.soldOutType === 'permanent' ? '需手動恢復' : '⏰ 明日自動恢復'}
                          </span>
                        )}
                      </div>
                    </td>
                    
                    {/* 附加規格 */}
                    <td className="p-2.5 border-r border-white/10 text-zinc-400 text-[10px]">
                      <div className="flex flex-wrap gap-1">
                        {item.isNotSpicy && (
                          <span className="bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded text-[9px] border border-emerald-500/15">完全不辣</span>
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

                    {/* 後端控制 */}
                    <td className="p-2.5 text-center">
                      <div className="flex items-center justify-center space-x-1.5">
                        <div className="flex bg-black/40 p-0.5 rounded-md border border-white/10 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => onToggleMenuItemAvailability && onToggleMenuItemAvailability(item.id, 'none')}
                            className={`px-1.5 py-1 text-[9px] font-bold transition select-none ${
                              item.available ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-sm' : 'text-zinc-500 hover:text-white hover:bg-white/10 rounded-sm'
                            }`}
                          >
                            可販售
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleMenuItemAvailability && onToggleMenuItemAvailability(item.id, 'daily')}
                            className={`px-1.5 py-1 text-[9px] font-bold transition select-none ${
                              !item.available && item.soldOutType === 'daily' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded-sm' : 'text-zinc-500 hover:text-white hover:bg-white/10 rounded-sm'
                            }`}
                          >
                            當日結清
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleMenuItemAvailability && onToggleMenuItemAvailability(item.id, 'permanent')}
                            className={`px-1.5 py-1 text-[9px] font-bold transition select-none ${
                              !item.available && item.soldOutType === 'permanent' ? 'bg-rose-500/20 text-rose-455 border border-rose-500/30 rounded-sm' : 'text-zinc-500 hover:text-white hover:bg-white/10 rounded-sm'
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
      </div>

      {/* Business categories settings panel */}
      <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-3" id="manager-categories-panel">
        <div className="flex justify-between items-center border-b border-white/5 pb-2 flex-wrap gap-2">
          <div className="flex items-center space-x-1.5">
            <Layers size={15} className="text-[#E5B453]" />
            <h4 className="font-bold text-sm">🗂️ 菜色分類標籤控制 Categories Panel</h4>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {onReorderCategories && (
              <>
                {!isCategorySortingMode ? (
                  <button
                    type="button"
                    onClick={() => setIsCategorySortingMode(true)}
                    className="bg-amber-500/20 hover:bg-[#E5B453] hover:text-black border-2 border-amber-500 text-[#E5B453] px-3 py-1.5 rounded-lg text-xs font-bold active:scale-95 transition-all duration-300 cursor-pointer flex items-center gap-2 shadow-[0_0_10px_rgba(245,158,11,0.2)] hover:shadow-[0_0_15px_rgba(245,158,11,0.4)]"
                    id="btn-category-sort-start"
                    title="開啟手動調整分類排序模式 (Drag & Drop or Arrows)"
                  >
                    <span>↕️</span>
                    <span>調整分類排序</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 bg-zinc-900/80 p-1 rounded-lg border border-white/5">
                    <button
                      type="button"
                      onClick={handleSaveCategoryOrder}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded text-xs font-bold active:scale-95 transition cursor-pointer flex items-center gap-1 shadow-md shadow-emerald-900/40 animate-pulse"
                      id="btn-category-sort-confirm"
                    >
                      💾 確認儲存排序
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelCategoryOrder}
                      className="bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white px-2 py-1 rounded text-xs transition cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                )}
              </>
            )}
            {onAddCategory && (
              <button
                type="button"
                onClick={triggerAddCatMode}
                className="bg-white/5 hover:bg-white/10 border border-white/10 text-white px-2.5 py-1.5 rounded-lg text-xs font-bold active:scale-95 transition cursor-pointer"
              >
                新增菜色分類標籤
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 text-xs">
          {localCategoryOrder.map((cat) => {
            const catIndex = localCategoryOrder.indexOf(cat);
            const isFirst = catIndex === 0;
            return (
              <div 
                key={cat.id}
                draggable={isCategorySortingMode}
                onDragStart={(e) => handleCategoryDragStart(e, cat.id)}
                onDragOver={handleCategoryDragOver}
                onDrop={(e) => handleCategoryDrop(e, cat.id)}
                onDragEnd={handleCategoryDragEnd}
                className={`bg-black/35 border p-4 flex flex-col justify-between space-y-3 rounded-xl shadow-md transition-all duration-300 ease-in-out ${
                  isCategorySortingMode 
                    ? 'border-amber-500/60 shadow-[0_0_10px_rgba(245,158,11,0.15)] hover:border-amber-400 hover:ring-1 hover:ring-amber-400/50 cursor-grab active:cursor-grabbing' 
                    : (isFirst 
                      ? 'border-[#E5B453]/60 bg-gradient-to-br from-[#E5B453]/[0.08] to-transparent ring-[1.5px] ring-[#E5B453]/20 shadow-[0_0_15px_rgba(229,180,83,0.06)] hover:border-[#E5B453]/45' 
                      : 'border-white/10 hover:border-[#E5B453]/45')
                } ${draggedCategoryId === cat.id ? 'opacity-50 bg-amber-500/10' : ''}`}
              >
                <div className="text-left font-sans text-xs space-y-1.5">
                  <div className="flex items-start justify-between gap-2.5 flex-wrap">
                    <div className="flex items-center space-x-1.5 min-w-0">
                      <span 
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-mono font-black border ${
                          isFirst
                            ? 'bg-[#E5B453] text-black border-[#E5B453]'
                            : 'bg-white/5 text-zinc-400 border-white/10'
                        }`}
                        title={`顯示排序：第 ${catIndex + 1} 順位`}
                      >
                        {catIndex + 1}
                      </span>
                      <span className="text-xs sm:text-sm font-black text-white truncate">{getLocalizedText(cat.name, 'zh')}</span>
                    </div>
                    
                    {/* 菜色分類排序 (Category Sorting Controls) */}
                    {isCategorySortingMode ? (
                      <div className="flex items-center space-x-1 shrink-0 bg-amber-500/10 p-0.5 rounded-lg border border-amber-500/20 animate-pulse cursor-grab">
                        <span className="text-amber-500 opacity-60 text-[10px] pl-1 pr-0.5 hidden sm:inline" title="可拖曳排序">☰</span>
                        <button
                          type="button"
                          disabled={catIndex === 0}
                          onClick={() => handleMoveCategory(cat.id, 'up')}
                          className="p-1 px-1.5 text-[9px] font-black text-[#E5B453] hover:text-amber-400 hover:bg-white/5 rounded transition disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer flex items-center space-x-0.5"
                          title="往前移動分類 (提升排序)"
                        >
                          <span>◀</span>
                          <span className="text-[8px]">前移</span>
                        </button>
                        <button
                          type="button"
                          disabled={catIndex === localCategoryOrder.length - 1}
                          onClick={() => handleMoveCategory(cat.id, 'down')}
                          className="p-1 px-1.5 text-[9px] font-black text-[#E5B453] hover:text-amber-400 hover:bg-white/5 rounded transition disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer flex items-center space-x-0.5"
                          title="往後移動分類 (降低排序)"
                        >
                          <span className="text-[8px]">後移</span>
                          <span>▶</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center space-x-1 shrink-0 bg-white/5 px-1.5 py-0.5 rounded border border-white/5 text-[9px] text-zinc-500 font-mono">
                        <span>🔒 排序鎖定中</span>
                      </div>
                    )}
                  </div>
                  
                  <div className="flex items-center justify-between mt-1 text-[10px]">
                    <p className="text-zinc-500 font-mono">標記 ID: {cat.id}</p>
                    <span className={`px-1.5 py-0.5 rounded-md font-bold text-[9px] shrink-0 ${cat.showOnCustomerPage !== false ? 'bg-emerald-500/10 text-emerald-400 font-extrabold' : 'bg-rose-500/10 text-rose-450 font-extrabold'}`}>
                      {cat.showOnCustomerPage !== false ? '顧客可見' : '後台限定'}
                    </span>
                  </div>
                </div>
              <div className="flex items-center gap-2 w-full pt-2.5 border-t border-white/5">
                {onEditCategory && (
                  <button
                    type="button"
                    onClick={() => triggerEditCatMode(cat)}
                    className="flex-1 h-9 flex items-center justify-center gap-1.5 bg-amber-500/10 hover:bg-[#E5B453] hover:text-[#0c0c0c] text-[#E5B453] rounded-lg border border-amber-500/20 transition active:scale-95 text-xs font-bold cursor-pointer"
                    title="編輯該分類名稱"
                  >
                    <Edit size={12} />
                    <span>編輯</span>
                  </button>
                )}
                {onDeleteCategory && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmActionModal({
                        isOpen: true,
                        title: '🧩 刪除餐點分類標籤確定',
                        message: `⚠️ 安全確定：您確定要刪除 [${getLocalizedText(cat.name, 'zh')}] 分類標籤嗎？刪除後，線上顧客與員工點餐畫面中此分類的所有餐點將不再顯示。`,
                        actionLabel: '確定刪除 Delete',
                        onConfirm: async () => {
                          await onDeleteCategory(cat.id);
                        },
                      });
                    }}
                    className="flex-1 h-9 flex items-center justify-center gap-1.5 bg-rose-500/10 hover:bg-rose-500 hover:text-white text-rose-455 rounded-lg border border-rose-500/20 transition active:scale-95 text-xs font-bold cursor-pointer"
                    title="刪除"
                  >
                    <Trash2 size={12} />
                    <span>刪除</span>
                  </button>
                )}
              </div>
            </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
