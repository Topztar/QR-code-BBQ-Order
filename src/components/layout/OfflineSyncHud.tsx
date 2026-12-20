import React from 'react';
import { clearOfflineQueue, QueuedRequest } from '../../lib/offlineQueue';

export interface OfflineSyncHudProps {
  isNetworkOnline: boolean;
  offlineQueue: QueuedRequest[];
  isSyncing: boolean;
  syncProgressMsg: string;
  onForceSync: () => Promise<void>;
}

export const OfflineSyncHud: React.FC<OfflineSyncHudProps> = ({
  isNetworkOnline,
  offlineQueue,
  isSyncing,
  syncProgressMsg,
  onForceSync,
}) => {
  if (isNetworkOnline && offlineQueue.length === 0) return null;

  return (
    <div
      className="mb-6 rounded-2xl bg-zinc-950/90 border border-[#E5B453]/20 shadow-2xl p-4 md:p-5 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-5 backdrop-blur-md"
      id="offline-sync-hud"
    >
      {/* Connection State */}
      <div className="flex items-center space-x-3.5 shrink-0">
        <div className="relative">
          <span className={`block h-4 w-4 rounded-full ${isNetworkOnline ? 'bg-emerald-500 animate-ping' : 'bg-rose-500 animate-pulse'}`} />
          <span className={`absolute top-0 left-0 rounded-full h-4 w-4 ${isNetworkOnline ? 'bg-emerald-400' : 'bg-rose-400'}`} />
        </div>
        <div>
          <h4 className="text-sm font-sans font-bold text-white tracking-wide">
            {isNetworkOnline ? '📡 網路連線已恢復 Online' : '📡 離線排隊保護中 Offline Mode'}
          </h4>
          <p className="text-xs text-white/40 mt-1">
            {isNetworkOnline
              ? `已自動偵測在線 • 有 ${offlineQueue.length} 筆暫存待上傳`
              : `無網路狀態下點餐或狀態調整將自動入庫 • ${offlineQueue.length} 筆待同步作業`}
          </p>
        </div>
      </div>

      {/* Queue Item List */}
      {offlineQueue.length > 0 && (
        <div className="flex-1 max-h-24 overflow-y-auto bg-white/5 border border-white/5 rounded-xl p-3 scrollbar-thin scrollbar-thumb-white/10">
          <p className="text-[10px] text-white/30 uppercase tracking-widest font-mono mb-1.5 flex justify-between">
            <span>待同步離線任務佇列 (FIFO Queue)</span>
            <span>{offlineQueue.length} 項變更</span>
          </p>
          <div className="space-y-1.5">
            {offlineQueue.map((item) => (
              <div key={item.id} className="flex justify-between items-center bg-white/2 border border-white/5 py-1 px-2.5 rounded-lg text-xs hover:border-white/10 transition">
                <span className="text-white/85 flex items-center gap-1.5 truncate">
                  <span className="text-[10px] bg-[#E5B453]/10 text-[#E5B453] px-1 py-0.2 rounded font-mono font-bold">{item.method}</span>
                  <span className="truncate">{item.description}</span>
                </span>
                <span className="font-mono text-[10px] text-white/30 shrink-0 select-none">
                  {new Date(item.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sync Action & Control */}
      <div className="flex items-center gap-2.5 shrink-0 sm:self-end lg:self-center">
        {offlineQueue.length > 0 && (
          <button
            type="button"
            id="btn-clear-offline-queue"
            onClick={() => {
              if (window.confirm('確定要清除所有未同步的離線操作與點餐快取嗎？這會清除此視窗目前的未送出變更。')) {
                clearOfflineQueue();
              }
            }}
            className="px-3 py-2 text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border border-rose-500/20 hover:border-rose-500/30 rounded-xl cursor-pointer transition active:scale-95"
          >
            清除暫存
          </button>
        )}
        <button
          type="button"
          id="btn-trigger-offline-sync"
          disabled={isSyncing || offlineQueue.length === 0}
          onClick={onForceSync}
          className="px-4 py-2 text-xs font-black bg-[#E5B453] hover:bg-[#ebd59b] disabled:bg-[#343434] disabled:text-white/30 text-[#0F0F0F] rounded-xl flex items-center space-x-1.5 shadow-md shadow-[#E5B453]/5 border border-transparent transition cursor-pointer active:scale-95"
        >
          {isSyncing ? (
            <>
              <div className="w-3.5 h-3.5 border-2 border-[#0F0F0F] border-t-transparent rounded-full animate-spin shrink-0"></div>
              <span className="truncate text-[11px]">{syncProgressMsg || '同步中...'}</span>
            </>
          ) : (
            <span>🔄 立即重試同步</span>
          )}
        </button>
      </div>
    </div>
  );
};
