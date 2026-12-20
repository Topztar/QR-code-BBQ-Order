import React from 'react';
import { Flag, AlertTriangle, Mic, X } from 'lucide-react';
import { Order } from '../../../types';

export interface KdsTicketFlagAndNotesProps {
  order: Order;
  toggleFlagState: (orderId: string, currentFlagged: boolean, reason: string) => void;
  flaggingOrderId: string | null;
  setFlaggingOrderId: (val: string | null) => void;
  flagReasonInput: string;
  setFlagReasonInput: (val: string) => void;
  flagError: string | null;
  setFlagError: (val: string | null) => void;
  submitFlagReason: (orderId: string) => void;
  startDictation: (orderId: string) => void;
  dictatingOrderId: string | null;
  isDictating: boolean;
  dictatedText: string;
  setDictatedText: (val: string) => void;
  noteError: string | null;
  cancelDictation: () => void;
  stopRecordingAndParse: () => void;
  saveDictatedNote: (orderId: string) => void;
  clearQuickNote: (orderId: string) => void;
}

export const KdsTicketFlagAndNotes: React.FC<KdsTicketFlagAndNotesProps> = ({
  order,
  toggleFlagState,
  flaggingOrderId,
  setFlaggingOrderId,
  flagReasonInput,
  setFlagReasonInput,
  flagError,
  setFlagError,
  submitFlagReason,
  startDictation,
  dictatingOrderId,
  isDictating,
  dictatedText,
  setDictatedText,
  noteError,
  cancelDictation,
  stopRecordingAndParse,
  saveDictatedNote,
  clearQuickNote,
}) => {
  return (
    <>
      {/* Special Attention Flag Section */}
      {(flaggingOrderId === order.id || order.isFlagged) && (
        <div className="mt-4 pt-3 border-t border-dashed border-white/5 space-y-2">
          {flaggingOrderId === order.id && (
            <div
              className="bg-red-950/40 border border-red-500/30 rounded-lg p-2.5 space-y-2 text-left"
              id={`flag-editor-${order.id}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-red-400 font-bold flex items-center gap-1.5 uppercase tracking-wide">
                  <Flag size={10} className="text-red-500 fill-red-500" />
                  特別關注原因 (Attention Reason)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFlaggingOrderId(null);
                    setFlagError(null);
                  }}
                  className="text-white/40 hover:text-white p-0.5"
                >
                  <X size={11} />
                </button>
              </div>

              <input
                type="text"
                value={flagReasonInput || ''}
                onChange={(e) => setFlagReasonInput(e.target.value)}
                placeholder="請輸入關注原因（例如：餐點特製少鹽、急催出餐、湯少...）"
                className="w-full bg-black/60 border border-red-500/20 text-xs text-white px-2 py-1.5 rounded focus:outline-none focus:border-red-500 font-sans"
              />

              {flagError && (
                <p className="text-[9px] text-red-400 font-mono text-left">{flagError}</p>
              )}

              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setFlaggingOrderId(null);
                    setFlagError(null);
                  }}
                  className="bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/5 text-[10px] px-2 py-0.5 rounded transition font-bold"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => submitFlagReason(order.id)}
                  className="bg-red-500 hover:bg-red-600 text-white text-[10px] px-2.5 py-0.5 rounded transition font-black"
                >
                  確定標記
                </button>
              </div>
            </div>
          )}

          {order.isFlagged && (
            <div
              className="bg-red-500/10 border-2 border-red-500/30 rounded-lg p-3 space-y-1 text-left animate-pulse"
              id={`active-flag-${order.id}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-red-500 font-extrabold flex items-center gap-1.5 uppercase tracking-wider">
                  <AlertTriangle size={12} className="text-red-500" />
                  🛑 特別關注 ORDER FLAGGED
                </span>
                <button
                  type="button"
                  onClick={() => toggleFlagState(order.id, true, '')}
                  className="text-zinc-400 hover:text-red-500 text-[10px] font-bold border border-red-500/20 px-1.5 py-0.2 rounded hover:bg-red-500/10"
                >
                  取消關注
                </button>
              </div>
              <p className="text-xs text-red-400 font-bold bg-black/30 p-2 rounded border border-red-500/15 mt-1 font-sans">
                ⚠️ 原因：{order.flagReason || '店員未備註具體原因'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Quick Notes Section */}
      <div className="mt-4 pt-3 border-t border-dashed border-white/5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-white/40 font-bold flex items-center gap-1">
            <Mic size={10} className="text-[#E5B453]" />
            KDS 快速備註 (Quick Notes/Dictations)
          </span>
          <button
            type="button"
            onClick={() => startDictation(order.id)}
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border flex items-center gap-1 transition-all cursor-pointer ${
              dictatingOrderId === order.id && isDictating
                ? 'bg-red-500/20 text-red-500 border-red-500/40 animate-pulse font-black'
                : 'bg-white/5 text-[#E5B453] border-white/10 hover:bg-white/10'
            }`}
          >
            {dictatingOrderId === order.id && isDictating ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
                <span>正在錄音...</span>
              </>
            ) : (
              <>
                <Mic size={10} />
                <span>🎙️ 語音輸入</span>
              </>
            )}
          </button>
        </div>

        {dictatingOrderId === order.id && (
          <div className="bg-black/40 border border-[#E5B453]/20 rounded-lg p-2 space-y-2">
            {isDictating && (
              <div className="flex items-center gap-1 justify-center py-1">
                <span className="w-1 h-3 bg-red-400 rounded animate-bounce [animation-delay:-0.3s]" />
                <span className="w-1 h-5 bg-red-500 rounded animate-bounce [animation-delay:-0.15s]" />
                <span className="w-1 h-4 bg-red-400 rounded animate-bounce" />
                <span className="w-1 h-2 bg-red-300 rounded animate-bounce [animation-delay:-0.45s]" />
              </div>
            )}

            <textarea
              className="w-full bg-black/60 border border-white/10 text-xs text-white p-1.5 rounded focus:outline-none focus:border-[#E5B453] text-left font-sans h-12 resize-none"
              placeholder={
                isDictating
                  ? '正在傾聽並將語音轉換成文字...'
                  : '請按下方按鈕或在此輸入備註/口頭指令...'
              }
              value={dictatedText}
              onChange={(e) => setDictatedText(e.target.value)}
            />

            {noteError && (
              <p className="text-[9px] text-red-400 text-left font-mono">{noteError}</p>
            )}

            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={cancelDictation}
                className="bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/5 text-[10px] px-2 py-0.5 rounded transition font-bold"
              >
                取消
              </button>
              {isDictating && (
                <button
                  type="button"
                  onClick={stopRecordingAndParse}
                  className="bg-[#E5B453] hover:bg-[#F0C46B] text-[#0F0F0F] text-[10px] px-2 py-0.5 rounded transition font-black"
                >
                  停止/解析
                </button>
              )}
              <button
                type="button"
                onClick={() => saveDictatedNote(order.id)}
                className="bg-[#00C300] hover:bg-[#00E500] text-black text-[10px] px-2 py-0.5 rounded transition font-black"
              >
                儲存備註
              </button>
            </div>
          </div>
        )}

        {order.quickNotes ? (
          <div className="bg-[#E5B453]/5 border border-[#E5B453]/25 rounded-lg p-2 flex items-start justify-between gap-1.5 text-left">
            <div className="space-y-1">
              <p className="text-[11px] text-[#E5B453] font-bold font-sans">
                📝 {order.quickNotes}
              </p>
              <span className="text-[8px] text-zinc-500 font-mono">經 KDS Dictate 語音處理</span>
            </div>
            <button
              type="button"
              onClick={() => clearQuickNote(order.id)}
              className="text-zinc-500 hover:text-[#FF4D4D] p-0.5 transition cursor-pointer"
              title="清除備註"
            >
              <X size={12} />
            </button>
          </div>
        ) : (
          !dictatingOrderId && (
            <p className="text-[9px] text-zinc-500 italic block text-left">
              暫無臨時備註，可使用麥克風錄製或口述
            </p>
          )
        )}
      </div>
    </>
  );
};
