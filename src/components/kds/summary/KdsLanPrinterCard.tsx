import React, { useState } from 'react';
import {
  Printer,
  Edit,
  RefreshCw,
  Download,
  Trash2,
  Wifi,
} from 'lucide-react';
import { isPrintLogFailure } from '@sabay/shared';
import { InlineRetryMessage } from '../../InlineRetryMessage';
import { exportPrintLogsToCsv } from '../../../utils/printLogExport';

export interface KdsLanPrinterCardProps {
  printerIp: string;
  onUpdatePrinterIp: (ip: string) => Promise<{ success: boolean; error?: string }>;
  pingState: {
    reachable: boolean;
    loading: boolean;
    error?: string | null;
    lastChecked?: string;
    skipped?: boolean;
  };
  triggerPrinterPing: (ip: string) => Promise<void>;
  handleRetryPing: () => Promise<void>;
  handleSkipPing: () => void;
  printLogs: any[];
  onClearPrintLogs: () => void;
  onPrintTestPage: (type?: any, customSettings?: any) => Promise<any>;
  setPrintConfirmData: (data: any) => void;
}

export const KdsLanPrinterCard: React.FC<KdsLanPrinterCardProps> = ({
  printerIp,
  onUpdatePrinterIp,
  pingState,
  triggerPrinterPing,
  handleRetryPing,
  handleSkipPing,
  printLogs,
  onClearPrintLogs,
  onPrintTestPage,
  setPrintConfirmData,
}) => {
  const [isEditingIp, setIsEditingIp] = useState(false);
  const [ipInput, setIpInput] = useState(printerIp);
  const [printerError, setPrinterError] = useState<string | null>(null);
  const [printerSuccess, setPrinterSuccess] = useState<string | null>(null);
  const [testLoading, setTestLoading] = useState(false);
  const [showAllPrintLogs, setShowAllPrintLogs] = useState(false);

  return (
    <div className="bg-[#161616] border border-white/10 text-white rounded-xl p-5 shadow-lg space-y-4">
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <div className="flex items-center space-x-2 flex-1 mr-2">
          <Printer className="text-[#E5B453] shrink-0 font-bold" size={18} />
          <div className="text-left w-full">
            <span className="text-[10px] text-white/40 block font-mono">LAN KITCHEN PRINTER</span>
            {isEditingIp ? (
              <div className="flex items-center space-x-1.5 mt-0.5">
                <input
                  type="text"
                  className="bg-black border border-white/20 text-white font-mono text-[11px] font-bold rounded px-1.5 py-0.5 w-28 focus:outline-none focus:border-[#E5B453]"
                  value={ipInput}
                  onChange={(e) => setIpInput(e.target.value)}
                />
                <button
                  onClick={async () => {
                    setPrinterError(null);
                    setPrinterSuccess(null);
                    const res = await onUpdatePrinterIp(ipInput);
                    if (res.success) {
                      setPrinterSuccess('位址設定成功！');
                      setIsEditingIp(false);
                    } else {
                      setPrinterError(res.error || '儲存失敗');
                    }
                  }}
                  className="bg-[#E5B453] text-[#0F0F0F] hover:bg-amber-400 font-extrabold text-[9px] px-1.5 py-0.5 rounded cursor-pointer transition active:scale-95"
                >
                  儲存
                </button>
                <button
                  onClick={() => {
                    setIpInput(printerIp);
                    setIsEditingIp(false);
                  }}
                  className="bg-white/15 h-5 text-white/75 hover:bg-white/25 text-[9px] px-1.5 py-0.5 rounded cursor-pointer transition active:scale-95"
                >
                  取消
                </button>
              </div>
            ) : (
              <div className="flex flex-col space-y-1">
                <div className="flex items-center space-x-1 mt-0.5">
                  <span className="text-xs font-bold font-mono text-zinc-300">{printerIp}</span>
                  <button
                    onClick={() => setIsEditingIp(true)}
                    className="text-white/40 hover:text-[#E5B453] transition rounded p-0.5 cursor-pointer active:scale-95"
                    title="修改印表機位址"
                  >
                    <Edit size={11} />
                  </button>
                </div>

                <div className="flex items-center space-x-1.5 flex-wrap gap-y-1 pt-0.5">
                  {pingState.loading ? (
                    <span className="inline-flex items-center gap-1 text-[9px] bg-white/5 text-zinc-400 border border-white/10 px-1.5 py-0.5 rounded font-bold">
                      <RefreshCw size={8} className="animate-spin text-zinc-400" />
                      偵測中...
                    </span>
                  ) : pingState.reachable ? (
                    <span
                      className="inline-flex items-center gap-1 text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded font-extrabold"
                      title={
                        pingState.lastChecked
                          ? `連線狀態: 本機與實體印表機連線正常 (最後偵測: ${pingState.lastChecked})`
                          : ''
                      }
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      在線 🟢
                    </span>
                  ) : (
                    <span
                      className="inline-flex items-center gap-1 text-[9px] bg-rose-500/10 text-rose-400 border border-rose-500/20 px-1.5 py-0.5 rounded font-extrabold"
                      title={
                        pingState.error
                          ? `連線錯誤原因: ${pingState.error}`
                          : '無法通訊，請檢查網路配置、實體印表機電源及區域網路插口'
                      }
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                      離線 🔴
                    </span>
                  )}

                  <button
                    onClick={() => triggerPrinterPing(printerIp)}
                    disabled={pingState.loading}
                    className="text-[9px] text-[#E5B453] hover:text-white bg-white/5 border border-white/5 px-1 py-0.5 rounded flex items-center gap-0.5 cursor-pointer hover:bg-white/10 transition active:scale-95 disabled:opacity-45"
                    title="立即重新測試與印表機的實體網路通訊"
                  >
                    <RefreshCw size={8} />
                    <span>測通</span>
                  </button>
                </div>
                {pingState.error && !pingState.skipped && (
                  <div className="w-full mt-1">
                    <InlineRetryMessage
                      message={`印表機連線失敗 (${pingState.error})`}
                      onRetry={handleRetryPing}
                      onSkip={handleSkipPing}
                      isRetrying={pingState.loading}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center space-x-1 shrink-0">
          <button
            id="export-print-logs-csv-btn"
            onClick={() =>
              exportPrintLogsToCsv(printLogs, {
                filenamePrefix: 'Sabay_Thermal_Print_History',
                includeTimeInFilename: true,
                emptyMessage: '⚠️ 目前尚無任何虛擬出單記錄可供匯出！',
              })
            }
            className="text-white/45 hover:text-[#E5B453] p-1 rounded hover:bg-white/5 transition flex items-center gap-1 text-[10px] select-none font-bold shrink-0 cursor-pointer"
            title="匯出近期虛擬熱感印表記錄為 CSV 檔案 (Export Print Logs to CSV)"
          >
            <Download size={13} />
            <span className="hidden xl:inline">匯出 CSV</span>
          </button>

          <button
            id="clear-print-logs-btn"
            onClick={onClearPrintLogs}
            className="text-white/45 hover:text-red-400 p-1 rounded hover:bg-white/5 transition shrink-0 cursor-pointer"
            title="清除虛擬管線日誌 Clear Virtual Buffer"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* Print Test Action Card */}
      <div className="bg-black/25 rounded-lg border border-white/5 p-2.5 flex flex-col space-y-2 text-left">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span className="text-[10px] text-white/50 font-sans flex items-center space-x-1.5">
            <Wifi
              size={10}
              className={pingState.reachable ? 'text-emerald-400 animate-pulse' : 'text-rose-400'}
            />
            <span className="font-mono">
              {pingState.reachable
                ? `端點 ${printerIp}:9100 在線`
                : `端點 ${printerIp}:9100 離線`}
            </span>
          </span>
          <button
            id="kitchen-print-test-btn"
            disabled={testLoading}
            onClick={() => {
              setPrintConfirmData({
                title: '列印測試頁 Test Page',
                ip: printerIp,
                onConfirm: async () => {
                  setTestLoading(true);
                  setPrinterSuccess(null);
                  setPrinterError(null);
                  const res = await onPrintTestPage('kitchen');
                  setTestLoading(false);
                  if (res.success) {
                    setPrinterSuccess('列印測試頁成功發送！');
                  } else {
                    setPrinterError(res.error || '列印失敗');
                  }
                },
              });
            }}
            className={`active:scale-95 border text-xs py-1 px-2.5 rounded transition flex items-center space-x-1 cursor-pointer disabled:opacity-45 font-bold ${
              pingState.reachable
                ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-400 hover:text-emerald-300'
                : 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/30 text-rose-400 hover:text-orange-400'
            }`}
          >
            {testLoading ? (
              <RefreshCw size={11} className="animate-spin text-white" />
            ) : (
              <Printer size={11} />
            )}
            <span>測試紙 Test Page</span>
          </button>
        </div>

        {printerSuccess && (
          <p className="text-[9.5px] text-emerald-400 font-sans font-bold">
            ✓ {printerSuccess}
          </p>
        )}
        {printerError && (
          <p className="text-[9.5px] text-rose-400 font-sans font-bold">
            ⚠️ {printerError}
          </p>
        )}
      </div>

      <div className="bg-black/40 text-[11px] font-mono p-3.5 rounded-xl overflow-y-auto max-h-[450px] space-y-4 border border-white/5 text-left scrollbar-thin">
        {printLogs.length === 0 ? (
          <div className="text-white/20 text-center py-16 space-y-2">
            <Printer size={25} className="mx-auto text-white/10" />
            <p className="text-xs">列印管線管道閒置中</p>
            <p className="text-[9px] text-white/30 leading-relaxed font-sans max-w-[200px] mx-auto">
              當點擊加入購物車或完成付款時，系統將模擬 LAN 熱感印表機出單拋送至此。
            </p>
          </div>
        ) : (
          (() => {
            const reversedLogs = [...printLogs].reverse();
            const visibleLogs = showAllPrintLogs ? reversedLogs : reversedLogs.slice(0, 5);
            return (
              <>
                {printLogs.length > 5 && (
                  <div className="flex items-center justify-between text-[10px] font-sans text-white/50 pb-1 border-b border-white/10">
                    <span>
                      顯示最新 {visibleLogs.length} / 共 {printLogs.length} 筆列印紀錄
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllPrintLogs((prev) => !prev)}
                      className="text-[#E5B453] hover:text-[#f2c66d] font-bold cursor-pointer"
                    >
                      {showAllPrintLogs ? '收合歷史紀錄 (僅看最新 5 筆)' : `顯示全部 (${printLogs.length})`}
                    </button>
                  </div>
                )}
                {visibleLogs.map((log, index) => {
                  const failed = isPrintLogFailure(log);
                  return (
                    <div
                      key={log.id || `${log.timestamp}-${index}`}
                      className={`bg-[#1C1C1C] text-white p-3.5 rounded-lg border shadow-sm relative overflow-hidden ${
                        failed ? 'border-rose-500/40' : 'border-white/10'
                      }`}
                    >
                      <div className="absolute top-0 right-0 bg-[#E5B453] text-[#0F0F0F] text-[8px] font-black px-1.5 py-0.5 rounded-bl uppercase tracking-wider">
                        {log.type === 'kitchen' ? 'KITCHEN_TKT' : 'CLIENT_BILL'}
                      </div>
                      <div className="text-white/40 text-[9px] mb-2 font-sans flex justify-between">
                        <span>時間: {log.timestamp}</span>
                      </div>
                      <pre className="whitespace-pre font-mono leading-relaxed overflow-x-auto text-[9px] text-white/90">
                        {log.content}
                      </pre>
                      <div className="mt-3 border-t border-dashed border-white/10 pt-1 flex justify-between text-[8px] text-white/30 font-sans">
                        <span>sabay_boca_v1.2</span>
                        {failed ? (
                          <span className="text-rose-400 font-bold">❌ 傳送失敗 (逾時/離線)</span>
                        ) : (
                          <span className="text-[#00C300]">100% 傳送正常</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </>
            );
          })()
        )}
      </div>
    </div>
  );
};
