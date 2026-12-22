import React from 'react';
import { Plus } from 'lucide-react';
import { Category, Language, MenuItem, SoldOutType } from '../../types';
import { useDashboardStore } from '../../stores/dashboard/useDashboardStore';
import { useShallow } from 'zustand/react/shallow';
import { useDragReorder } from './menu/useDragReorder';
import { MenuItemsCatalogTable } from './menu/MenuItemsCatalogTable';
import { MenuCategoriesGrid } from './menu/MenuCategoriesGrid';

export interface ManagerMenuTabProps {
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

  const menuDrag = useDragReorder({
    items: localMenuItemOrder,
    setItems: setLocalMenuItemOrder,
    isSortingMode: isMenuItemSortingMode,
    setIsSortingMode: setIsMenuItemSortingMode,
    setHasUnsavedOrder: setHasUnsavedMenuItemOrder,
    sourceItems: menuItems,
    onSaveReorder: onReorderMenuItems,
    dragScaleClass: 'scale-[0.99]',
  });

  const catDrag = useDragReorder({
    items: localCategoryOrder,
    setItems: setLocalCategoryOrder,
    isSortingMode: isCategorySortingMode,
    setIsSortingMode: setIsCategorySortingMode,
    setHasUnsavedOrder: setHasUnsavedCategoryOrder,
    sourceItems: categories,
    onSaveReorder: onReorderCategories,
    dragScaleClass: 'scale-[0.98]',
  });

  const handleSortByCategory = () => {
    const sorted = [...localMenuItemOrder].sort((a, b) => {
      const catOrderA = localCategoryOrder.findIndex((c) => c.id === a.category);
      const catOrderB = localCategoryOrder.findIndex((c) => c.id === b.category);
      if (catOrderA !== catOrderB) {
        return (catOrderA !== -1 ? catOrderA : 999) - (catOrderB !== -1 ? catOrderB : 999);
      }
      return a.price - b.price;
    });
    setLocalMenuItemOrder(sorted);
    setHasUnsavedMenuItemOrder(true);
  };

  const handleSortByPrice = () => {
    const sorted = [...localMenuItemOrder].sort((a, b) => a.price - b.price);
    setLocalMenuItemOrder(sorted);
    setHasUnsavedMenuItemOrder(true);
  };

  return (
    <div className="space-y-6 animate-fadeIn text-left" id="subtab-section-menu">
      <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex justify-between items-center border-b border-white/5 pb-3 flex-wrap gap-3">
          <div>
            <h4 className="font-bold text-sm text-white font-serif">
              🍜 菜單全品編輯與可售狀態 Availability Dashboard
            </h4>
            <p className="text-white/40 text-xs mt-1">
              變更餐點是否沽清、客製配料或上下架（設為當日沽清之品項將於隔日凌晨 00:00 自動恢復販售）。
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {onReorderMenuItems &&
              (!isMenuItemSortingMode ? (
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
                      onClick={handleSortByCategory}
                      className="bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 px-2 py-1 rounded text-[10px] transition cursor-pointer flex items-center gap-1 border border-sky-500/20 active:scale-95"
                      title="自動依目前分類順序排列 (同分類依價格遞增)"
                    >
                      🗂️ 依分類
                    </button>
                    <button
                      type="button"
                      onClick={handleSortByPrice}
                      className="bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 px-2 py-1 rounded text-[10px] transition cursor-pointer flex items-center gap-1 border border-indigo-500/20 active:scale-95"
                      title="自動依價格(由低至高)排列"
                    >
                      💲 依價格
                    </button>
                  </div>

                  <div className="flex items-center gap-2 bg-zinc-900/80 p-1 rounded-lg border border-white/5">
                    <button
                      type="button"
                      onClick={menuDrag.handleSave}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded text-xs font-bold active:scale-95 transition cursor-pointer flex items-center gap-1 shadow-md shadow-emerald-900/40 animate-pulse"
                      id="btn-menuitem-sort-confirm"
                    >
                      💾 確認儲存品項排序
                    </button>
                    <button
                      type="button"
                      onClick={menuDrag.handleCancel}
                      className="bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white px-2 py-1 rounded text-xs transition cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                </div>
              ))}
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

        <MenuItemsCatalogTable
          currentLang={currentLang}
          items={localMenuItemOrder}
          categories={categories}
          isSortingMode={isMenuItemSortingMode}
          draggedId={menuDrag.draggedId}
          onDragStart={menuDrag.handleDragStart}
          onDragOver={menuDrag.handleDragOver}
          onDrop={menuDrag.handleDrop}
          onDragEnd={menuDrag.handleDragEnd}
          onMoveItem={menuDrag.handleMove}
          triggerEditMenuItemMode={triggerEditMenuItemMode}
          onToggleMenuItemAvailability={onToggleMenuItemAvailability}
          onDeleteMenuItem={onDeleteMenuItem}
          setConfirmActionModal={setConfirmActionModal}
        />
      </div>

      <MenuCategoriesGrid
        categories={localCategoryOrder}
        isSortingMode={isCategorySortingMode}
        setIsSortingMode={setIsCategorySortingMode}
        draggedId={catDrag.draggedId}
        onDragStart={catDrag.handleDragStart}
        onDragOver={catDrag.handleDragOver}
        onDrop={catDrag.handleDrop}
        onDragEnd={catDrag.handleDragEnd}
        onMoveCategory={catDrag.handleMove}
        onSaveOrder={catDrag.handleSave}
        onCancelOrder={catDrag.handleCancel}
        triggerAddCatMode={triggerAddCatMode}
        triggerEditCatMode={triggerEditCatMode}
        onAddCategory={onAddCategory}
        onEditCategory={onEditCategory}
        onDeleteCategory={onDeleteCategory}
        onReorderCategories={onReorderCategories}
        setConfirmActionModal={setConfirmActionModal}
      />
    </div>
  );
};
