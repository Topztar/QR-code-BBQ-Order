import React from 'react';
import { PrinterConfig } from '../../types';
import { PrintConfirmData } from '../common/PrintConfirmModal';
import { PosBridgeStatusCard } from './printer/PosBridgeStatusCard';
import { PrinterProfileCard } from './printer/PrinterProfileCard';
import { VirtualPrintSpoolPanel } from './printer/VirtualPrintSpoolPanel';

export interface ManagerPrinterTabProps {
  printerSaveSuccess: string | null;
  posBridgeStatus: { online: boolean; checking: boolean };
  checkBridgeStatus: () => void;
  posBridgeUrl: string;
  setPosBridgeUrl: (url: string) => void;
  billPrinter: PrinterConfig;
  setBillPrinter: React.Dispatch<React.SetStateAction<PrinterConfig>>;
  kitchenPrinter: PrinterConfig;
  setKitchenPrinter: React.Dispatch<React.SetStateAction<PrinterConfig>>;
  posBridgeTesting: boolean;
  handleTestBridgeOpenDrawer: () => void;
  handleTestBridgePrintLPT1: () => void;
  posBridgeTestResult: string | null;
  onPrintTestPage?: (
    target?: 'kitchen' | 'bill' | 'all',
    settings?: { kitchen?: any; bill?: any }
  ) => Promise<{ success: boolean; error?: string; message?: string }>;
  setPrintConfirmData: (data: PrintConfirmData | null) => void;
  handleManualOpenDrawer: () => void;
  handleSavePrinters: () => void;
  printLogs: any[];
  fetchPrintLogs: () => void;
  setConfirmActionModal: (data: any) => void;
}

export const ManagerPrinterTab: React.FC<ManagerPrinterTabProps> = ({
  printerSaveSuccess,
  posBridgeStatus,
  checkBridgeStatus,
  posBridgeUrl,
  setPosBridgeUrl,
  billPrinter,
  setBillPrinter,
  kitchenPrinter,
  setKitchenPrinter,
  posBridgeTesting,
  handleTestBridgeOpenDrawer,
  handleTestBridgePrintLPT1,
  posBridgeTestResult,
  onPrintTestPage,
  setPrintConfirmData,
  handleManualOpenDrawer,
  handleSavePrinters,
  printLogs,
  fetchPrintLogs,
  setConfirmActionModal,
}) => {
  return (
    <div className="space-y-6 animate-fadeIn text-left font-sans" id="subtab-section-printer">
      <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex items-center space-x-2 border-b border-white/5 pb-2">
          <span className="text-xl">🖨️</span>
          <div>
            <h4 className="font-bold text-sm text-white">
              印表機與硬體規格管理器 (Printer Setup Center)
            </h4>
            <p className="text-white/40 text-xs">
              分離設置廚房KDS備餐印表機與前台帳單收銀印表機，不同模組各司其職，隨寬度自適應縮放字體大小。
            </p>
          </div>
        </div>

        {printerSaveSuccess && (
          <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-bold rounded-xl text-center text-xs">
            {printerSaveSuccess}
          </div>
        )}

        <PosBridgeStatusCard
          posBridgeStatus={posBridgeStatus}
          checkBridgeStatus={checkBridgeStatus}
          posBridgeUrl={posBridgeUrl}
          setPosBridgeUrl={setPosBridgeUrl}
          billPrinter={billPrinter}
          setBillPrinter={setBillPrinter}
          posBridgeTesting={posBridgeTesting}
          handleTestBridgeOpenDrawer={handleTestBridgeOpenDrawer}
          handleTestBridgePrintLPT1={handleTestBridgePrintLPT1}
          posBridgeTestResult={posBridgeTestResult}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <PrinterProfileCard
            role="kitchen"
            printer={kitchenPrinter}
            setPrinter={setKitchenPrinter}
            kitchenPrinter={kitchenPrinter}
            billPrinter={billPrinter}
            onPrintTestPage={onPrintTestPage}
            setPrintConfirmData={setPrintConfirmData}
          />
          <PrinterProfileCard
            role="bill"
            printer={billPrinter}
            setPrinter={setBillPrinter}
            kitchenPrinter={kitchenPrinter}
            billPrinter={billPrinter}
            onPrintTestPage={onPrintTestPage}
            setPrintConfirmData={setPrintConfirmData}
            handleManualOpenDrawer={handleManualOpenDrawer}
          />
        </div>

        <div className="pt-4 border-t border-white/5 flex gap-2">
          <button
            type="button"
            onClick={handleSavePrinters}
            className="flex-1 py-3 bg-[#E5B453] hover:bg-amber-400 text-black font-black rounded-lg text-xs tracking-wider transition active:scale-95 cursor-pointer text-center"
          >
            💾 儲存並同步雙模組印表機設定 Store Printer Profiles
          </button>
        </div>
      </div>

      <VirtualPrintSpoolPanel
        printLogs={printLogs}
        fetchPrintLogs={fetchPrintLogs}
        setConfirmActionModal={setConfirmActionModal}
      />
    </div>
  );
};
