import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import viteCompression from 'vite-plugin-compression';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const isEmulator = mode === 'emulator' || process.env.VITE_USE_FIREBASE_EMULATOR === 'true';
  const projectId = 'sabay-bbq-order';
  const region = 'asia-east1';

  return {
    ...(isEmulator
      ? {
          define: {
            'import.meta.env.VITE_USE_FIREBASE_EMULATOR': JSON.stringify('true'),
          },
        }
      : {}),
    plugins: [
    react(),
    tailwindcss(),
    // gzip 預壓縮（CDN 邊緣節點回退支援）
    viteCompression({ algorithm: 'gzip', threshold: 1024 }),
    // brotli 預壓縮（現代瀏覽器優先使用，壓縮比更佳）
    viteCompression({ algorithm: 'brotliCompress', threshold: 1024 }),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: [],
      includeManifestIcons: false,
      manifest: {
        name: 'SABAY BBQ Order System',
        short_name: 'SABAY BBQ',
        description: 'SABAY Thai BBQ Order & POS System',
        theme_color: '#ffffff',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,avif,woff,woff2,json}'],
        globIgnores: [
          '**/data.json',
          '**/vendor-charts*',
          '**/vendor-firebase-database*',
          '**/vendor-firebase-auth*',
          '**/vendor-firebase-firestore*',
          '**/vendor-firebase-core*',
          '**/vendor-staff-virtuoso*',
          '**/PrintConfirmModal*',
          '**/printLogExport*',
          '**/CustomerStaffPinModal*',
          '**/i18n-dish-dict*',
          '**/StaffAppShell*',
          '**/Manager*',
          '**/KitchenDisplaySystem*',
          '**/StaffPortalContainer*',
          '**/StaffLoginGate*',
          '**/posBridgeClient*'
        ],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5MB limits for firebase SDK chunks
        runtimeCaching: [
          // 🛡️ 離線點單統一由 src/lib/offlineQueue.ts (搭配 safeStorage 與指數退避) 進行管理與 UI 狀態回饋，
          // 移除 Workbox BackgroundSync 避免雙軌佇列競爭與重試碰撞 (Race Condition)。
          {
            urlPattern: /(?:firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/dishes|\.(?:png|jpg|jpeg|svg|gif|webp|avif)(?:\?.*)?$)/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'image-cache',
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 30 * 24 * 60 * 60, // 30 Days
              }
            }
          }
        ]
      }
    }),
  ],
    server: {
      port: 3000,
      proxy: {
        '/api': {
          target: isEmulator
            ? `http://127.0.0.1:5001/${projectId}/${region}/api`
            : 'http://localhost:3001',
          changeOrigin: true,
          rewrite: isEmulator ? (path) => path.replace(/^\/api/, '') : undefined,
        },
        '/ws': {
          target: 'ws://localhost:3001',
          ws: true,
        }
      }
    },
    esbuild: {
      target: ['es2020', 'safari14'],
    },
    build: {
      // 指定目標為現代瀏覽器與 Safari 14，確保向下相容性與最佳化 Tree-shaking
      target: ['es2020', 'safari14'],
      cssTarget: 'safari14',
    // 減少 chunk 大小警告門檻
    chunkSizeWarningLimit: 600,
    modulePreload: {
      resolveDependencies: (_filename, deps, { hostId: _hostId, hostType: _hostType }) => {
        return deps.filter(dep => !dep.includes('vendor-charts'));
      }
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          // React 生態系核心 (React, React-DOM) 獨立穩定 Vendor Chunk
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/scheduler/')) {
            return 'vendor-react';
          }
          // Firebase SDK 模組劃分，避免 app 與 core 拆分導致循環相依 TDZ (Cannot access 'L' before initialization)
          if (id.includes('node_modules/firebase/firestore') || id.includes('node_modules/@firebase/firestore')) {
            return 'vendor-firebase-firestore';
          }
          if (id.includes('node_modules/firebase/auth') || id.includes('node_modules/@firebase/auth')) {
            return 'vendor-firebase-auth';
          }
          if (id.includes('node_modules/firebase/database') || id.includes('node_modules/@firebase/database')) {
            return 'vendor-firebase-database';
          }
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
            return 'vendor-firebase-core';
          }
          // 圖表 / D3 視覺化（僅管理後台需要）
          if (id.includes('node_modules/recharts') || id.includes('node_modules/d3')) {
            return 'vendor-charts';
          }
          // 虛擬滾動套件（僅管理後台收銀與會員目錄需要）
          if (id.includes('node_modules/react-virtuoso')) {
            return 'vendor-staff-virtuoso';
          }
          // Lucide 圖示庫（跨 chunk 共用）
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
          // 186KB 菜品多語系大字典獨立切塊，僅在切換非中文語系時動態載入
          if (id.includes('src/utils/i18n/dishTranslationDictionary')) {
            return 'i18n-dish-dict';
          }
          // 多語系翻譯字典（獨立 chunk 避免阻塞首屏與撐爆主入口體積）
          if (id.includes('src/utils/i18n') || id.includes('src/constants/translations')) {
            return 'i18n';
          }
        }
      }
    }
  }
};
});
