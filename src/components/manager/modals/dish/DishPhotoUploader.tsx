import React from 'react';
import { getAuthHeader } from '../../../../lib/api';

const PRESET_GALLERY = [
  { name: '🍢 燒烤 skewers', url: 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&q=80&w=400' },
  { name: '🍜 湯麵 noodles', url: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&q=80&w=400' },
  { name: '🍲 火鍋 soup', url: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&q=80&w=400' },
  { name: '🍗 炸雞 fried', url: 'https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&q=80&w=400' },
  { name: '🥤 飲品 drink', url: 'https://images.unsplash.com/photo-1497534446932-c925b458314e?auto=format&fit=crop&q=80&w=400' },
];

export interface DishPhotoPreviewProps {
  itemImage: string;
  isUploadingImage: boolean;
  isLocalPreviewOnly: boolean;
  onClearImage: () => void;
}

export const DishPhotoPreview: React.FC<DishPhotoPreviewProps> = ({
  itemImage,
  isUploadingImage,
  isLocalPreviewOnly,
  onClearImage,
}) => (
  <div className="w-full h-36 rounded-xl overflow-hidden relative border border-white/10 [content-visibility:auto] bg-neutral-900/40">
    {isUploadingImage ? (
      <div className="w-full h-full flex flex-col items-center justify-center bg-black/70 backdrop-blur-xs text-amber-400 space-y-2">
        <div className="w-6 h-6 border-2 border-amber-400 border-t-transparent rounded-full animate-spin"></div>
        <span className="text-[11px] font-bold">☁️ 正在處理並上傳至雲端儲存 (Cloud Storage)...</span>
      </div>
    ) : itemImage ? (
      <>
        <img
          key={itemImage}
          src={itemImage}
          alt="dish mockup preview"
          className="w-full h-full object-cover bg-neutral-950"
          referrerPolicy="no-referrer"
          onError={(e) => {
            (e.target as HTMLElement).style.display = 'none';
          }}
        />
        {isLocalPreviewOnly && (
          <div className="absolute top-2 left-2 bg-amber-600/90 text-white text-[9.5px] font-bold px-2 py-0.5 rounded shadow">
            ⚠️ 僅為本機預覽 (尚未成功儲存至雲端)
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent flex items-end justify-between p-2.5">
          <span className="text-[10px] text-zinc-300 font-bold font-sans">🖼️ 菜品圖片預覽 Dish Photo Preview</span>
          <button
            type="button"
            onClick={onClearImage}
            className="bg-red-650 bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded cursor-pointer transition active:scale-95"
          >
            🗑️ 刪除照片 Delete
          </button>
        </div>
      </>
    ) : (
      <div className="w-full h-full flex flex-col items-center justify-center text-zinc-500 space-y-1">
        <span className="text-3xl">🍲</span>
        <span className="text-[10px] text-zinc-400 font-bold">目前無餐點照片 No Image Assigned</span>
        <span className="text-[9px] text-zinc-500">可在下方選擇預設、填入網址或上傳新圖片</span>
      </div>
    )}
  </div>
);

export interface DishPhotoUploaderProps {
  editingItemId?: string | number;
  itemImage: string;
  setItemImage: (url: string) => void;
  setItemThumbnailUrl: (url: string) => void;
  setItemAvifUrl: (url: string) => void;
  setItemAvifThumbnailUrl: (url: string) => void;
  isUploadingImage: boolean;
  setIsUploadingImage: (uploading: boolean) => void;
  setIsLocalPreviewOnly: (localOnly: boolean) => void;
}

export const DishPhotoUploader: React.FC<DishPhotoUploaderProps> = ({
  editingItemId,
  itemImage,
  setItemImage,
  setItemThumbnailUrl,
  setItemAvifUrl,
  setItemAvifThumbnailUrl,
  isUploadingImage,
  setIsUploadingImage,
  setIsLocalPreviewOnly,
}) => {
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      alert('⚠️ 圖片檔案過大（上限 10MB），建議壓縮後再上傳！');
      return;
    }

    const fileExt =
      (file.name.includes('.') ? file.name.split('.').pop()?.toLowerCase() : '') ||
      file.type.split('/')[1] ||
      'jpg';
    const cleanExt = fileExt === 'jpeg' ? 'jpg' : fileExt.replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
    const rawStem = file.name.includes('.')
      ? file.name.substring(0, file.name.lastIndexOf('.'))
      : file.name;
    const cleanStem = rawStem.replace(/[^a-zA-Z0-9_-]/g, '').replace(/^-+|-+$/g, '');
    const dishId = editingItemId ? String(editingItemId).replace(/[^a-zA-Z0-9_-]/g, '') : 'dish';
    const cleanFilename = cleanStem
      ? `${dishId}-${Date.now()}-${cleanStem}.${cleanExt}`
      : `${dishId}-${Date.now()}.${cleanExt}`;

    setIsUploadingImage(true);
    setIsLocalPreviewOnly(false);

    try {
      let fileToUpload = file;
      try {
        const bmp = await createImageBitmap(file);
        const canvas = document.createElement('canvas');
        let width = bmp.width;
        let height = bmp.height;
        const MAX_DIM = 1200;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bmp, 0, 0, width, height);
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/jpeg', 0.8)
          );
          if (blob) {
            fileToUpload = new File([blob], cleanFilename, { type: 'image/jpeg' });
          }
        }
      } catch (compErr) {
        console.warn('Image compression failed, uploading original', compErr);
      }

      const formData = new FormData();
      formData.append('file', fileToUpload);
      formData.append('folder', 'dishes');
      formData.append('filename', cleanFilename);

      const authHeaders = await getAuthHeader();
      const headers: Record<string, string> = { ...authHeaders };
      delete headers['Content-Type'];

      const res = await fetch('/api/images/upload', {
        method: 'POST',
        headers,
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        if (data?.url) {
          setItemImage(data.url);
          setItemThumbnailUrl(data.thumbnailUrl || '');
          setItemAvifUrl(data.avifUrl || '');
          setItemAvifThumbnailUrl(data.avifThumbnailUrl || '');
          setIsLocalPreviewOnly(false);
          return;
        }
      }
      throw new Error(`上傳回應異常狀態碼: ${res.status}`);
    } catch (uploadErr) {
      console.warn('Multipart storage upload fallback to local preview:', uploadErr);
      setIsLocalPreviewOnly(true);
      alert('⚠️ 圖片上傳雲端儲存失敗，目前僅提供本機暫時預覽！\n請確認網路連線正常或稍後重新選取圖片。');

      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          setItemImage(reader.result);
        }
      };
      reader.readAsDataURL(file);
    } finally {
      setIsUploadingImage(false);
    }
  };

  return (
    <div className="space-y-2 border border-white/5 bg-white/[0.02] p-3 rounded-xl text-left">
      <div className="flex items-center justify-between">
        <label className="text-amber-400 font-bold block text-[11.5px] tracking-wider uppercase">
          🎨 菜品照片設定 Custom Photo Settings
        </label>
      </div>

      <div className="space-y-1 mt-1">
        <span className="text-zinc-400 block text-[10px] font-medium">
          1. 📤 上傳本機照片 (Upload to Storage)
        </span>
        <input
          type="file"
          accept="image/*"
          disabled={isUploadingImage}
          onChange={handleFileChange}
          className="w-full bg-[#1e1e1e] border border-white/10 rounded px-2 py-1 text-zinc-300 font-mono text-[10.5px] file:mr-2 file:py-0.5 file:px-2 file:rounded file:border-0 file:text-[10px] file:font-bold file:bg-[#E5B453] file:text-slate-900 file:cursor-pointer hover:file:bg-amber-400 file:transition disabled:opacity-50"
        />
      </div>

      <div className="space-y-1 mt-1">
        <span className="text-zinc-400 block text-[10px] font-medium">
          2. 🔗 輸入外部圖片網址 (Custom URL)
        </span>
        <input
          type="text"
          placeholder="https://example.com/food.jpg 或 /api/images/dishes/..."
          value={itemImage}
          onChange={(e) => {
            setItemImage(e.target.value);
            setIsLocalPreviewOnly(false);
          }}
          onBlur={(e) => setItemImage(e.target.value.trim())}
          className="w-full bg-[#1e1e1e] border border-white/10 rounded px-2.5 py-1 text-white font-mono text-[10.5px]"
        />
      </div>

      <div className="space-y-1 mt-1">
        <span className="text-zinc-400 block text-[10px] font-medium">
          3. 🍢 選擇精選預設美食照片 (Preset Gallery)
        </span>
        <div className="grid grid-cols-5 gap-1.5 pt-0.5">
          {PRESET_GALLERY.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                setItemImage(preset.url);
                setIsLocalPreviewOnly(false);
              }}
              className={`text-[9.5px] p-1.5 rounded border text-center transition truncate cursor-pointer ${
                itemImage === preset.url
                  ? 'bg-amber-500/20 border-amber-500 text-[#E5B453] font-bold'
                  : 'bg-zinc-900 border-white/5 hover:border-white/10 text-zinc-400'
              }`}
              title={preset.name}
            >
              {preset.name.split(' ')[0]} {preset.name.split(' ')[1]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
