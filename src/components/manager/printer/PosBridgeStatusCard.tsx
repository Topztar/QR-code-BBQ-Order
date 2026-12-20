import React from 'react';
import { Cpu, RefreshCw, Unlock, Printer } from 'lucide-react';
import { safeStorage } from '../../../lib/safeStorage';
import { PrinterConfig } from '../../../types';

export interface PosBridgeStatusCardProps {
  posBridgeStatus: { online: boolean; checking: boolean };
  checkBridgeStatus: () => void;
  posBridgeUrl: string;
  setPosBridgeUrl: (url: string) => void;
  billPrinter: PrinterConfig;
  setBillPrinter: React.Dispatch<React.SetStateAction<PrinterConfig>>;
  posBridgeTesting: boolean;
  handleTestBridgeOpenDrawer: () => void;
  handleTestBridgePrintLPT1: () => void;
  posBridgeTestResult: string | null;
}

export const PosBridgeStatusCard: React.FC<PosBridgeStatusCardProps> = ({
  posBridgeStatus,
  checkBridgeStatus,
  posBridgeUrl,
  setPosBridgeUrl,
  billPrinter,
  setBillPrinter,
  posBridgeTesting,
  handleTestBridgeOpenDrawer,
  handleTestBridgePrintLPT1,
  posBridgeTestResult,
}) => {
  return (
    <div className="bg-gradient-to-r from-zinc-950 via-zinc-900 to-black border border-cyan-500/30 rounded-xl p-4.5 space-y-3.5 shadow-lg relative overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center space-x-2.5">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
            <Cpu size={16} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-black text-cyan-400 tracking-wider">
                🖨️ 本機 Windows POS 橋接器服務 (LOCAL-PRINTER-POS-BRIDGE)
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  posBridgeStatus.online
                    ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-500/20 border border-rose-500/40 text-rose-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    posBridgeStatus.online ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                  }`}
                ></span>
                {posBridgeStatus.online ? '🟢 橋接服務連線正常' : '🔴 未偵測到橋接服務'}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              提供 Windows 瀏覽器端穿透安全沙盒，直接控制{' '}
              <span className="text-cyan-300 font-mono">LPT1:</span> /{' '}
              <span className="text-cyan-300 font-mono">COM</span> 實體印表機出單與開錢箱脈衝。
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={checkBridgeStatus}
            disabled={posBridgeStatus.checking}
            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 active:scale-95 border border-white/10 text-zinc-300 font-bold rounded-lg text-xs transition cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw
              size={12}
              className={posBridgeStatus.checking ? 'animate-spin text-cyan-400' : 'text-zinc-400'}
            />
            <span>{posBridgeStatus.checking ? '探測中...' : '重新偵測 (Probe)'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div>
          <label className="text-zinc-400 block mb-1">橋接服務位址 (Bridge URL)</label>
          <input
            type="text"
            value={posBridgeUrl}
            onChange={(e) => {
              setPosBridgeUrl(e.target.value);
              safeStorage.setItem('pos-bridge-url', e.target.value);
            }}
            className="w-full bg-zinc-950 border border-white/10 rounded-lg p-2 text-cyan-300 font-mono text-xs"
            placeholder="http://127.0.0.1:8060"
          />
        </div>

        <div>
          <label className="text-zinc-400 block mb-1">預設實體硬體埠 (Target Hardware Port)</label>
          <input
            type="text"
            value={billPrinter.usbPort || 'LPT1:'}
            onChange={(e) => setBillPrinter({ ...billPrinter, usbPort: e.target.value })}
            className="w-full bg-zinc-950 border border-white/10 rounded-lg p-2 text-white font-mono text-xs"
            placeholder="例如: LPT1: 或 COM1"
          />
        </div>

        <div className="flex flex-col justify-end">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleTestBridgeOpenDrawer}
              disabled={posBridgeTesting}
              className="flex-1 py-2 bg-rose-500/15 hover:bg-rose-500/25 active:scale-95 border border-rose-500/30 text-rose-300 font-extrabold rounded-lg text-xs transition cursor-pointer flex items-center justify-center gap-1"
            >
              <Unlock size={12} className="text-rose-400" />
              <span>⚡ 測試開錢箱</span>
            </button>
            <button
              type="button"
              onClick={handleTestBridgePrintLPT1}
              disabled={posBridgeTesting}
              className="flex-1 py-2 bg-cyan-500/15 hover:bg-cyan-500/25 active:scale-95 border border-cyan-500/30 text-cyan-300 font-extrabold rounded-lg text-xs transition cursor-pointer flex items-center justify-center gap-1"
            >
              <Printer size={12} className="text-cyan-400" />
              <span>🖨️ 測試 LPT1 出單</span>
            </button>
          </div>
        </div>
      </div>

      {posBridgeTestResult && (
        <div
          className={`p-2.5 rounded-lg border text-xs font-mono transition animate-fadeIn ${
            posBridgeTestResult.startsWith('✓')
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {posBridgeTestResult}
        </div>
      )}

      {!posBridgeStatus.online && (
        <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-lg text-[11px] text-amber-300/90 leading-relaxed">
          💡 <strong>小提示</strong>：若要在本機 Windows 點餐機控制 LPT1: 熱感應印表機與收銀抽屜，請至{' '}
          <code className="text-white bg-black/60 px-1 py-0.5 rounded font-mono">
            LOCAL-PRINTER-POS-BRIDGE
          </code>{' '}
          目錄下啟動{' '}
          <code className="text-white bg-black/60 px-1 py-0.5 rounded font-mono">pos_bridge.exe</code>
          （或執行{' '}
          <code className="text-white bg-black/60 px-1 py-0.5 rounded font-mono">
            python pos_bridge.py
          </code>
          ），服務將自動常駐於 <code className="text-cyan-300 font-mono">127.0.0.1:8060</code>。
        </div>
      )}
    </div>
  );
};
