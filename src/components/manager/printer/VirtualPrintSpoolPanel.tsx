import React from 'react';
import { Printer, Download, Trash2 } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { exportPrintLogsToCsv, PrintLogEntry } from '../../../utils/printLogExport';

export interface VirtualPrintSpoolPanelProps {
  printLogs: PrintLogEntry[];
  fetchPrintLogs: () => void;
  setConfirmActionModal: (data: any) => void;
}

export const VirtualPrintSpoolPanel: React.FC<VirtualPrintSpoolPanelProps> = ({
  printLogs,
  fetchPrintLogs,
  setConfirmActionModal,
}) => {
  const handleExportCsv = () => {
    exportPrintLogsToCsv(printLogs, {
      filenamePrefix: 'Sabay_Manager_Print_Export',
      successMessage: '🎉 包含中英雙語客製化字元之歷史熱感出單 CSV 已成功產生並下載！',
    });
  };

  const handleClearSpool = () => {
    setConfirmActionModal({
      isOpen: true,
      title: '🗑️ 清空出單列印緩衝快取確定',
      message:
        '您確定要永久清空實體 / 虛擬收發出單機所有的出單列印日誌與緩衝快取資料嗎？此操作將永久移除歷史單據紀錄，且無法復原。',
      actionLabel: '確定清空 Clear Buffer',
      onConfirm: async () => {
        try {
          const res = await apiFetch('/api/print-logs/clear', { method: 'POST' });
          if (res.ok) {
            fetchPrintLogs();
          }
        } catch (err) {
          console.error(err);
        }
      },
    });
  };

  return (
    <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-white/5 gap-2">
        <div className="flex items-center space-x-2">
          <span className="text-amber-400 text-base">📄</span>
          <div>
            <h5 className="font-bold text-sm text-white">
              虛擬熱感印表即時快取管線 (Live Virtual Receipt Spool &amp; Buffer)
            </h5>
            <p className="text-zinc-500 text-[10px]">
              所有拋送至本機 9100 通訊埠的餐廳交代票與結帳收據，皆會同步寫入此高可靠即時緩衝區。
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-[#E5B453] border border-[#E5B453]/20 hover:border-[#E5B453]/40 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer active:scale-95"
            title="匯出歷史虛擬出單 CSV Excel 報表"
          >
            <Download size={13} className="text-[#E5B453]" />
            <span>匯出 CSV 報表 Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleClearSpool}
            className="px-2.5 py-1.5 bg-zinc-800 hover:bg-rose-500/20 text-white/50 hover:text-rose-400 border border-zinc-700 hover:border-rose-500/30 rounded-lg text-xs font-bold transition flex items-center justify-center cursor-pointer active:scale-95"
            title="清空緩衝區"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {printLogs.length === 0 ? (
        <div className="text-center py-12 bg-black/20 rounded-xl border border-white/5 space-y-2">
          <Printer size={24} className="mx-auto text-zinc-600 animate-pulse" />
          <p className="text-xs text-zinc-500">緩衝通道閒置中，今日尚無列印交單 Spool empty</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-[360px] overflow-y-auto scrollbar-thin p-1">
          {printLogs
            .slice()
            .reverse()
            .map((log: any, idx: number) => (
              <div
                key={log.id || `${log.timestamp}-${log.type}-${idx}`}
                className="bg-black/45 border border-white/10 rounded-xl p-3.5 space-y-2 relative overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span
                      className={`text-[8.5px] font-black tracking-widest px-1.5 py-0.5 rounded font-mono uppercase ${
                        log.type === 'kitchen'
                          ? 'bg-amber-500/10 text-amber-300 border border-[#E5B453]/20'
                          : 'bg-blue-500/10 text-blue-300 border border-blue-500/20'
                      }`}
                    >
                      {log.type === 'kitchen' ? 'KITCHEN' : 'BILL/BILLING'}
                    </span>
                    <span className="text-[9px] text-zinc-500 font-mono">{log.timestamp}</span>
                  </div>
                  <pre className="text-[9px] font-mono leading-tight whitespace-pre-wrap text-zinc-300/90 max-h-[140px] overflow-y-auto select-text scrollbar-thin py-1 bg-black/25 px-2 rounded-lg border border-white/5">
                    {log.content}
                  </pre>
                </div>
                <div className="pt-2 border-t border-white/5 flex items-center justify-between text-[8.5px] text-zinc-500 font-sans">
                  <span>SABAY CORE_V1.2</span>
                  <span className="text-emerald-400 font-bold font-mono">🟢 OK (V_9100)</span>
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
};
