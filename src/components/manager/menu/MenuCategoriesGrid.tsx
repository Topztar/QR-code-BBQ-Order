import React from 'react';
import { Layers, Edit, Trash2 } from 'lucide-react';
import { Category } from '../../../types';
import { getLocalizedText } from '../../../utils/i18n';

export interface MenuCategoriesGridProps {
  categories: Category[];
  isSortingMode: boolean;
  setIsSortingMode: (active: boolean) => void;
  draggedId: string | null;
  onDragStart: (e: React.DragEvent, id: string) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent, id: string) => void;
  onDragEnd: (e: React.DragEvent) => void;
  onMoveCategory: (id: string, direction: 'up' | 'down') => void;
  onSaveOrder: () => Promise<void>;
  onCancelOrder: () => void;
  triggerAddCatMode: () => void;
  triggerEditCatMode: (cat: Category) => void;
  onAddCategory?: (id: any, name?: any, show?: any) => Promise<any>;
  onEditCategory?: (id: any, name?: any, show?: any) => Promise<any>;
  onDeleteCategory?: (id: string) => Promise<any>;
  onReorderCategories?: (cats: any) => Promise<any>;
  setConfirmActionModal: (cfg: any) => void;
}

export const MenuCategoriesGrid: React.FC<MenuCategoriesGridProps> = ({
  categories,
  isSortingMode,
  setIsSortingMode,
  draggedId,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMoveCategory,
  onSaveOrder,
  onCancelOrder,
  triggerAddCatMode,
  triggerEditCatMode,
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
  onReorderCategories,
  setConfirmActionModal,
}) => {
  return (
    <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-3" id="manager-categories-panel">
      <div className="flex justify-between items-center border-b border-white/5 pb-2 flex-wrap gap-2">
        <div className="flex items-center space-x-1.5">
          <Layers size={15} className="text-[#E5B453]" />
          <h4 className="font-bold text-sm">🗂️ 菜色分類標籤控制 Categories Panel</h4>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {onReorderCategories && (
            !isSortingMode ? (
              <button
                type="button"
                onClick={() => setIsSortingMode(true)}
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
                  onClick={onSaveOrder}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded text-xs font-bold active:scale-95 transition cursor-pointer flex items-center gap-1 shadow-md shadow-emerald-900/40 animate-pulse"
                  id="btn-category-sort-confirm"
                >
                  💾 確認儲存排序
                </button>
                <button
                  type="button"
                  onClick={onCancelOrder}
                  className="bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white px-2 py-1 rounded text-xs transition cursor-pointer"
                >
                  取消
                </button>
              </div>
            )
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
        {categories.map((cat, catIndex) => {
          const isFirst = catIndex === 0;
          return (
            <div
              key={cat.id}
              draggable={isSortingMode}
              onDragStart={(e) => onDragStart(e, cat.id)}
              onDragOver={onDragOver}
              onDrop={(e) => onDrop(e, cat.id)}
              onDragEnd={onDragEnd}
              className={`bg-black/35 border p-4 flex flex-col justify-between space-y-3 rounded-xl shadow-md transition-all duration-300 ease-in-out ${
                isSortingMode
                  ? 'border-amber-500/60 shadow-[0_0_10px_rgba(245,158,11,0.15)] hover:border-amber-400 hover:ring-1 hover:ring-amber-400/50 cursor-grab active:cursor-grabbing'
                  : isFirst
                    ? 'border-[#E5B453]/60 bg-gradient-to-br from-[#E5B453]/[0.08] to-transparent ring-[1.5px] ring-[#E5B453]/20 shadow-[0_0_15px_rgba(229,180,83,0.06)] hover:border-[#E5B453]/45'
                    : 'border-white/10 hover:border-[#E5B453]/45'
              } ${draggedId === cat.id ? 'opacity-50 bg-amber-500/10' : ''}`}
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
                    <span className="text-xs sm:text-sm font-black text-white truncate">
                      {getLocalizedText(cat.name, 'zh')}
                    </span>
                  </div>

                  {isSortingMode ? (
                    <div className="flex items-center space-x-1 shrink-0 bg-amber-500/10 p-0.5 rounded-lg border border-amber-500/20 animate-pulse cursor-grab">
                      <span className="text-amber-500 opacity-60 text-[10px] pl-1 pr-0.5 hidden sm:inline" title="可拖曳排序">
                        ☰
                      </span>
                      <button
                        type="button"
                        disabled={catIndex === 0}
                        onClick={() => onMoveCategory(cat.id, 'up')}
                        className="p-1 px-1.5 text-[9px] font-black text-[#E5B453] hover:text-amber-400 hover:bg-white/5 rounded transition disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer flex items-center space-x-0.5"
                        title="往前移動分類 (提升排序)"
                      >
                        <span>◀</span>
                        <span className="text-[8px]">前移</span>
                      </button>
                      <button
                        type="button"
                        disabled={catIndex === categories.length - 1}
                        onClick={() => onMoveCategory(cat.id, 'down')}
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
                  <span
                    className={`px-1.5 py-0.5 rounded-md font-bold text-[9px] shrink-0 ${
                      cat.showOnCustomerPage !== false
                        ? 'bg-emerald-500/10 text-emerald-400 font-extrabold'
                        : 'bg-rose-500/10 text-rose-450 font-extrabold'
                    }`}
                  >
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
  );
};
