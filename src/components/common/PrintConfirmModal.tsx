import React from 'react';
import { Printer } from 'lucide-react';

export interface PrintConfirmData {
  title: string;
  ip?: string;
  receiptType?: 'kitchen' | 'customer' | 'eod' | 'bill' | string;
  receiptBody?: string;
  onConfirm?: () => void | Promise<void>;
  onDirectPrint?: () => void | Promise<void>;
}

export interface PrintConfirmModalProps {
  printConfirmData: PrintConfirmData | null;
  onClose?: () => void;
  setPrintConfirmData?: (data: PrintConfirmData | null) => void;
  id?: string;
}

function openBrowserReceiptPrintWindow(title: string, receiptBody: string) {
  if (typeof window === 'undefined') return;
  const pWin = window.open('', '_blank', 'width=460,height=680');
  if (!pWin) return;

  const escapedBody = receiptBody
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const escapedTitle = (title || 'SABAY 熱感出單預覽')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  pWin.document.write(`<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8">
    <title>${escapedTitle}</title>
    <style>
      body {
        font-family: "Microsoft JhengHei", "PingFang TC", "Heiti TC", "Noto Sans TC", "Segoe UI", sans-serif, monospace;
        background: #fff;
        color: #000;
        padding: 20px;
        font-size: 13px;
        max-width: 380px;
        margin: 0 auto;
        white-space: pre-wrap;
        word-break: break-all;
      }
    </style>
  </head>
  <body>
    <pre style="font-family: inherit;">${escapedBody}</pre>
    <script>window.onload = function() { window.print(); }</script>
  </body>
</html>`);
  pWin.document.close();
}

export const PrintConfirmModal: React.FC<PrintConfirmModalProps> = ({
  printConfirmData,
  onClose,
  setPrintConfirmData,
  id = 'print-confirmation-dialog',
}) => {
  if (!printConfirmData) return null;

  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      setPrintConfirmData?.(null);
    }
  };

  const handleConfirm = async () => {
    const action = printConfirmData.onConfirm ?? printConfirmData.onDirectPrint;
    if (action) {
      await action();
    } else if (printConfirmData.receiptBody) {
      openBrowserReceiptPrintWindow(printConfirmData.title, printConfirmData.receiptBody);
    }
    handleClose();
  };

  const formatReceiptTypeLabel = (receiptType?: string) => {
    if (receiptType === 'kitchen') return '餐廳工作交代票 (Kitchen Ticket)';
    if (receiptType === 'eod') return '每日營業結算日報表 (EOD Report)';
    return '前台客戶收據 (Billing Receipt)';
  };

  return (
    <div
      className="fixed inset-0 bg-black/85 backdrop-blur-xs z-[60] flex items-center justify-center p-4 text-xs font-sans animate-fadeIn"
      id={id}
      onClick={handleClose}
    >
      <div
        className={`bg-[#121212] border border-white/10 rounded-2xl w-full ${
          printConfirmData.receiptBody ? 'max-w-2xl' : 'max-w-sm'
        } overflow-hidden shadow-2xl text-left transition-all duration-300`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 pb-3 border-b border-white/5 flex items-center justify-between">
          <h3 className="font-bold text-sm text-amber-400 flex items-center gap-1.5">
            <Printer size={14} className="text-amber-400" />
            <span>
              {printConfirmData.receiptBody ? '🖨️ 熱感出單預覽 Print Preview' : '確認執行列印任務？'}
            </span>
          </h3>
          <button
            type="button"
            onClick={handleClose}
            className="text-white/40 hover:text-white/80 transition text-sm font-mono cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div
          className={`p-5 ${
            printConfirmData.receiptBody
              ? 'grid grid-cols-1 md:grid-cols-2 gap-5'
              : 'space-y-4'
          }`}
        >
          <div className="space-y-4">
            <div className="bg-black/30 p-3 rounded-xl border border-white/5 space-y-2">
              <div className="flex justify-between text-zinc-500 text-[10px]">
                <span>任務名稱 Task</span>
                <span className="text-white/70 font-bold">{printConfirmData.title}</span>
              </div>
              <div className="flex justify-between text-zinc-500 text-[10px]">
                <span>印表機 IP Address</span>
                <span className="text-amber-400 font-mono font-bold tracking-wider">
                  {printConfirmData.ip || 'LOCAL / BROWSER'}
                </span>
              </div>
            </div>
            <p className="text-white/60 text-[11px] leading-relaxed">
              請確認您已與本機熱感印硬體連線至同一區域網路內（WiFi），並確認印表機開機且狀態正常。
            </p>

            <div className="bg-amber-500/5 border border-amber-500/10 p-3 rounded-xl text-[10px] space-y-1.5 font-mono text-amber-400/80">
              <span className="text-[9px] font-black tracking-widest text-[#E5B453] uppercase block">
                🟢 virtual queue live
              </span>
              <p>✔ 出單格式: {formatReceiptTypeLabel(printConfirmData.receiptType)}</p>
              <p>✔ 支援本機熱感寬度 80mm / 58mm</p>
            </div>
          </div>

          {printConfirmData.receiptBody && (
            <div className="space-y-2">
              <span className="text-[10px] font-bold text-zinc-400 tracking-wider block uppercase">
                📄 虛擬熱感列印預覽 Thermal Receipt Preview:
              </span>
              <div className="relative bg-[#FAF9F5] text-zinc-900 p-5 font-mono border-t-[8px] border-b-[8px] border-dashed border-zinc-300 shadow-inner rounded max-h-[280px] overflow-y-auto text-[9.5px] leading-normal select-text scrollbar-thin">
                <div className="absolute top-0 inset-x-0 h-0.5 bg-zinc-200"></div>
                <pre className="whitespace-pre-wrap font-mono uppercase text-zinc-800 tracking-tight font-medium">
                  {printConfirmData.receiptBody}
                </pre>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end space-x-2 p-5 border-t border-white/5 bg-zinc-900/40 text-xs">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-1.5 hover:bg-white/5 border border-white/10 rounded font-bold transition active:scale-95 cursor-pointer text-white"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="px-4 py-1.5 bg-[#E5B453] hover:bg-amber-400 text-slate-900 font-extrabold rounded transition active:scale-95 cursor-pointer shadow-sm flex items-center gap-1"
          >
            <Printer size={12} />
            <span>確定執行列印</span>
          </button>
        </div>
      </div>
    </div>
  );
};
