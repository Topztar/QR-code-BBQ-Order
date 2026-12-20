import React, { useState, useEffect } from 'react';
import { Category, Ingredient, Language } from '../../../types';
import { useModalEscape } from '../../../hooks/useModalEscape';
import { ModalErrorBoundary } from '../../common/ModalErrorBoundary';
import { EMPTY_LANG_MAP, normalizeLanguageMap } from './dish/dishLanguageUtils';
import { DishPhotoPreview, DishPhotoUploader } from './dish/DishPhotoUploader';
import { DishMultilingualEditor } from './dish/DishMultilingualEditor';
import { DishAddOnsEditor } from './dish/DishAddOnsEditor';
import { DishRecipeEditor } from './dish/DishRecipeEditor';

export interface DishFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingItem: any | null;
  onSave: (formData: any) => Promise<void>;
  globalRules: any[];
  categories: Category[];
  ingredients: Ingredient[];
}

export const DishFormModal: React.FC<DishFormModalProps> = ({
  isOpen,
  onClose,
  editingItem,
  onSave,
  globalRules,
  categories,
  ingredients,
}) => {
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [itemNames, setItemNames] = useState<Record<Language, string>>({ ...EMPTY_LANG_MAP });
  const [itemDescs, setItemDescs] = useState<Record<Language, string>>({ ...EMPTY_LANG_MAP });
  const [itemCategory, setItemCategory] = useState('skewers');
  const [itemPrice, setItemPrice] = useState<number | ''>(100);
  const [itemImage, setItemImage] = useState('');
  const [itemThumbnailUrl, setItemThumbnailUrl] = useState('');
  const [itemAvifUrl, setItemAvifUrl] = useState('');
  const [itemAvifThumbnailUrl, setItemAvifThumbnailUrl] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isLocalPreviewOnly, setIsLocalPreviewOnly] = useState(false);
  const [isNotSpicy, setIsNotSpicy] = useState(false);
  const [isTakeoutAvailable, setIsTakeoutAvailable] = useState(false);
  const [trackInventory, setTrackInventory] = useState(false);
  const [inventoryCount, setInventoryCount] = useState<number | string>(0);
  const [customAddOns, setCustomAddOns] = useState<any[]>([]);
  const [itemRecipe, setItemRecipe] = useState<{ ingredientId: string; amount: number }[]>([]);
  const [newRecipeIngId, setNewRecipeIngId] = useState('');
  const [newRecipeAmount, setNewRecipeAmount] = useState('1');

  useEffect(() => {
    if (isOpen) {
      setIsUploadingImage(false);
      setIsLocalPreviewOnly(false);
      if (editingItem) {
        setItemNames(normalizeLanguageMap(editingItem.names, editingItem.name));
        setItemDescs(normalizeLanguageMap(editingItem.descriptions, editingItem.description));
        setItemCategory(editingItem.category || 'skewers');
        setItemPrice(editingItem.price !== undefined ? editingItem.price : 100);
        setItemImage(editingItem.image || '');
        setItemThumbnailUrl(editingItem.thumbnailUrl || '');
        setItemAvifUrl(editingItem.avifUrl || '');
        setItemAvifThumbnailUrl(editingItem.avifThumbnailUrl || '');
        setIsNotSpicy(editingItem.isNotSpicy || false);
        setIsTakeoutAvailable(editingItem.isTakeoutAvailable || false);
        setTrackInventory(editingItem.trackInventory || false);
        setInventoryCount(editingItem.inventoryCount ?? 0);
        setCustomAddOns(editingItem.customAddOns || []);
        setItemRecipe(editingItem.recipe || []);
        setIsDirty(false);
      } else {
        setItemNames({ ...EMPTY_LANG_MAP });
        setItemDescs({ ...EMPTY_LANG_MAP });
        setItemCategory('skewers');
        setItemPrice(100);
        setItemImage('');
        setItemThumbnailUrl('');
        setItemAvifUrl('');
        setItemAvifThumbnailUrl('');
        setIsNotSpicy(false);
        setIsTakeoutAvailable(false);
        setTrackInventory(false);
        setInventoryCount(0);
        setCustomAddOns([]);
        setItemRecipe([]);
      }
      setNewRecipeIngId('');
      setNewRecipeAmount('1');
    }
  }, [isOpen, editingItem]);

  useEffect(() => {
    if (!isOpen) return;
    const initialNames = editingItem ? normalizeLanguageMap(editingItem.names, editingItem.name) : EMPTY_LANG_MAP;
    const initialDescs = editingItem ? normalizeLanguageMap(editingItem.descriptions, editingItem.description) : EMPTY_LANG_MAP;
    const initialCategory = editingItem?.category || 'skewers';
    const initialPrice = editingItem?.price !== undefined ? editingItem.price : 100;
    const initialImage = editingItem?.image || '';
    const initialIsNotSpicy = editingItem?.isNotSpicy || false;
    const initialIsTakeoutAvailable = editingItem?.isTakeoutAvailable || false;
    const initialTrackInventory = editingItem?.trackInventory || false;
    const initialInventoryCount = editingItem?.inventoryCount ?? 0;
    const initialCustomAddOns = editingItem?.customAddOns || [];
    const initialRecipe = editingItem?.recipe || [];

    const parsedCurrentCount =
      typeof inventoryCount === 'string' ? parseInt(inventoryCount, 10) || 0 : inventoryCount ?? 0;

    const dirty =
      JSON.stringify(itemNames) !== JSON.stringify(initialNames) ||
      JSON.stringify(itemDescs) !== JSON.stringify(initialDescs) ||
      itemCategory !== initialCategory ||
      itemPrice !== initialPrice ||
      itemImage !== initialImage ||
      isNotSpicy !== initialIsNotSpicy ||
      isTakeoutAvailable !== initialIsTakeoutAvailable ||
      trackInventory !== initialTrackInventory ||
      (trackInventory && parsedCurrentCount !== initialInventoryCount) ||
      JSON.stringify(customAddOns) !== JSON.stringify(initialCustomAddOns) ||
      JSON.stringify(itemRecipe) !== JSON.stringify(initialRecipe);

    setIsDirty(dirty);
  }, [
    itemNames,
    itemDescs,
    itemCategory,
    itemPrice,
    itemImage,
    isNotSpicy,
    isTakeoutAvailable,
    trackInventory,
    inventoryCount,
    customAddOns,
    itemRecipe,
    isOpen,
    editingItem,
  ]);

  const handleSafeClose = () => {
    if (isDirty) {
      if (window.confirm('您有未儲存的變更，確定要關閉嗎？ (Unsaved changes will be lost)')) {
        onClose();
      }
    } else {
      onClose();
    }
  };

  useModalEscape(isOpen, onClose, isDirty);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isUploadingImage) {
      alert('圖片仍在處理並上傳中，請稍候再儲存！');
      return;
    }

    if (isLocalPreviewOnly || (itemImage && itemImage.startsWith('data:image/') && itemImage.length > 2048)) {
      alert(
        '⚠️ 圖片尚未成功上傳至雲端儲存 (Firebase Storage)！\n為避免資料庫寫入過大字串，請確認網路正常並重新選擇圖片上傳，或填寫外部圖片網址。'
      );
      return;
    }
    setIsSaving(true);
    try {
      const parsedCount =
        typeof inventoryCount === 'string' ? parseInt(inventoryCount, 10) || 0 : inventoryCount ?? 0;
      const finalInventoryCount = trackInventory ? (Number.isFinite(parsedCount) ? parsedCount : 0) : null;
      const autoSoldOut =
        trackInventory && typeof finalInventoryCount === 'number' && finalInventoryCount <= 0;

      await onSave({
        name: itemNames,
        description: itemDescs,
        category: itemCategory,
        price: itemPrice,
        image: itemImage,
        thumbnailUrl: itemThumbnailUrl,
        avifUrl: itemAvifUrl,
        avifThumbnailUrl: itemAvifThumbnailUrl,
        isNotSpicy,
        isTakeoutAvailable,
        trackInventory,
        inventoryCount: finalInventoryCount,
        ...(autoSoldOut ? { available: false, soldOutType: 'permanent', stockStatus: 'SOLD_OUT' } : {}),
        customAddOns,
        recipe: itemRecipe,
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const numericInventoryCount =
    typeof inventoryCount === 'number' ? inventoryCount : parseInt(inventoryCount, 10) || 0;

  return (
    <ModalErrorBoundary onClose={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 text-xs font-sans"
        onClick={handleSafeClose}
      >
        <form
          onSubmit={handleFormSubmit}
          className="bg-[#121212] border border-white/10 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="p-5 pb-3 border-b border-white/5 flex-shrink-0">
            <h3 className="font-bold text-sm text-amber-400">
              {editingItem
                ? `✏️ 編輯餐點品項 Spec: ${typeof editingItem.id === 'string' || typeof editingItem.id === 'number' ? editingItem.id : ''}`
                : '➕ 新增菜單美食單品 Add Dish'}
            </h3>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <DishPhotoPreview
              itemImage={itemImage}
              isUploadingImage={isUploadingImage}
              isLocalPreviewOnly={isLocalPreviewOnly}
              onClearImage={() => {
                setItemImage('');
                setItemThumbnailUrl('');
                setItemAvifUrl('');
                setItemAvifThumbnailUrl('');
                setIsLocalPreviewOnly(false);
              }}
            />

            <div className="space-y-3.5 text-left text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-zinc-400">食材分類標記 category</label>
                  <select
                    value={itemCategory}
                    onChange={(e) => setItemCategory(e.target.value)}
                    className="w-full bg-[#1e1e1e] border border-white/10 rounded px-2.5 py-1.5 text-white leading-tight"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name?.zh || (typeof c.name === 'string' ? c.name : c.id)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-zinc-400">售價 Price (可輸入負數折扣，NT$)</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={itemPrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setItemPrice(val === '' ? '' : Number(val));
                    }}
                    className="w-full bg-[#1e1e1e] border border-white/10 rounded px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
              </div>

              <DishPhotoUploader
                editingItemId={editingItem?.id}
                itemImage={itemImage}
                setItemImage={setItemImage}
                setItemThumbnailUrl={setItemThumbnailUrl}
                setItemAvifUrl={setItemAvifUrl}
                setItemAvifThumbnailUrl={setItemAvifThumbnailUrl}
                isUploadingImage={isUploadingImage}
                setIsUploadingImage={setIsUploadingImage}
                setIsLocalPreviewOnly={setIsLocalPreviewOnly}
              />

              <DishMultilingualEditor
                names={itemNames}
                descs={itemDescs}
                setItemNames={setItemNames}
                setItemDescs={setItemDescs}
              />

              <div className="flex flex-col space-y-2 text-left pt-1">
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="checkbox-is-not-spicy"
                    checked={isNotSpicy}
                    onChange={(e) => setIsNotSpicy(e.target.checked)}
                    className="w-3.5 h-3.5 outline-none rounded bg-[#1e1e1e] border-white/10 text-amber-500 focus:ring-0 active:scale-95 transition"
                  />
                  <label htmlFor="checkbox-is-not-spicy" className="text-zinc-300 font-bold cursor-pointer select-none">
                    此餐品為【完全不辣】(不勾選則為預設香辣/可調辣度)
                  </label>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="checkbox-is-takeout-available"
                    checked={isTakeoutAvailable}
                    onChange={(e) => setIsTakeoutAvailable(e.target.checked)}
                    className="w-3.5 h-3.5 outline-none rounded bg-[#1e1e1e] border-white/10 text-emerald-500 focus:ring-0 active:scale-95 transition"
                  />
                  <label
                    htmlFor="checkbox-is-takeout-available"
                    className="text-zinc-300 font-bold cursor-pointer select-none text-emerald-400"
                  >
                    ✅ 此餐品【可供外帶】(勾選後在外帶模式中可供點購)
                  </label>
                </div>

                <div className="mt-2 p-3 bg-white/5 border border-white/10 rounded-lg">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      id="checkbox-track-inventory"
                      checked={trackInventory}
                      onChange={(e) => {
                        setTrackInventory(e.target.checked);
                        if (e.target.checked && (inventoryCount === undefined || inventoryCount === null)) {
                          setInventoryCount(0);
                        }
                      }}
                      className="w-3.5 h-3.5 outline-none rounded bg-[#1e1e1e] border-white/10 text-amber-500 focus:ring-0 active:scale-95 transition cursor-pointer"
                    />
                    <span className="font-semibold text-sm text-zinc-200">
                      對齊【餐點數量】(確認訂單後自動扣除，數量 ≤ 0 時自動切換為已結清)
                    </span>
                  </label>
                  {trackInventory && (
                    <div className="mt-2.5 ml-6 flex items-center gap-2.5">
                      <span className="text-xs text-zinc-300">餐點數量 (支援負數):</span>
                      <input
                        type="number"
                        step="1"
                        id="input-inventory-count"
                        value={inventoryCount}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '' || val === '-' || /^-0+$/.test(val)) {
                            setInventoryCount(val);
                          } else {
                            const parsed = parseInt(val, 10);
                            setInventoryCount(Number.isFinite(parsed) ? parsed : 0);
                          }
                        }}
                        className={`w-24 px-2 py-1 rounded bg-[#1a1a1a] text-xs font-mono border outline-none ${
                          numericInventoryCount < 0
                            ? 'border-rose-500 text-rose-400 font-bold'
                            : 'border-zinc-700 text-white'
                        }`}
                      />
                      {numericInventoryCount < 0 && (
                        <span className="text-rose-400 text-xs font-medium">⚠️ 目前低於庫存</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <DishAddOnsEditor
                customAddOns={customAddOns}
                setCustomAddOns={setCustomAddOns}
                globalRules={globalRules}
              />

              <DishRecipeEditor
                ingredients={ingredients}
                itemRecipe={itemRecipe}
                setItemRecipe={setItemRecipe}
                newRecipeIngId={newRecipeIngId}
                setNewRecipeIngId={setNewRecipeIngId}
                newRecipeAmount={newRecipeAmount}
                setNewRecipeAmount={setNewRecipeAmount}
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2 p-5 border-t border-white/5 bg-zinc-900/40 flex-shrink-0">
            <button
              type="button"
              onClick={handleSafeClose}
              className="px-4 py-2 hover:bg-white/5 border border-white/10 rounded-lg font-bold transition active:scale-95 cursor-pointer text-white"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isUploadingImage || isSaving}
              className={`flex items-center space-x-2 px-5 py-2 font-extrabold rounded-lg active:scale-95 transition shadow-md ${
                isUploadingImage || isSaving
                  ? 'bg-zinc-700 text-zinc-400 cursor-not-allowed opacity-60'
                  : 'bg-[#E5B453] hover:bg-amber-400 text-slate-900 cursor-pointer'
              }`}
            >
              {(isUploadingImage || isSaving) && (
                <svg
                  className="animate-spin -ml-1 mr-1.5 h-4 w-4 text-zinc-300"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                </svg>
              )}
              <span>{isUploadingImage ? '☁️ 圖片處理中...' : isSaving ? '儲存中...' : '儲存餐點'}</span>
            </button>
          </div>
        </form>
      </div>
    </ModalErrorBoundary>
  );
};
