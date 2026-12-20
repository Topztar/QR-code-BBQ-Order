import React from 'react';
import { PRINTER_CONSTANTS } from '@sabay/shared';
import { Printer, Unlock } from 'lucide-react';
import { PrinterConfig } from '../../../types';
import { PrintConfirmData } from '../../common/PrintConfirmModal';

export interface PrinterProfileCardProps {
  role: 'kitchen' | 'bill';
  printer: PrinterConfig;
  setPrinter: React.Dispatch<React.SetStateAction<PrinterConfig>>;
  kitchenPrinter: PrinterConfig;
  billPrinter: PrinterConfig;
  onPrintTestPage?: (
    target?: 'kitchen' | 'bill' | 'all',
    settings?: { kitchen?: any; bill?: any }
  ) => Promise<{ success: boolean; error?: string; message?: string }>;
  setPrintConfirmData: (data: PrintConfirmData | null) => void;
  handleManualOpenDrawer?: () => void;
}

export const PrinterProfileCard: React.FC<PrinterProfileCardProps> = ({
  role,
  printer,
  setPrinter,
  kitchenPrinter,
  billPrinter,
  onPrintTestPage,
  setPrintConfirmData,
  handleManualOpenDrawer,
}) => {
  const isKitchen = role === 'kitchen';

  const handleTriggerTestPrint = () => {
    const title = isKitchen
      ? `🍳 KDS 廚房印表機測試列印 (${printer.restaurantName})`
      : `🧾 前台收銀印表機測試列印 (${printer.restaurantName})`;
    const ip = isKitchen
      ? printer.ip || PRINTER_CONSTANTS.DEFAULT_IP
      : printer.connectionType === 'IP'
        ? printer.ip || '192.168.123.102'
        : printer.usbPort || 'LPT1:';

    setPrintConfirmData({
      title,
      ip,
      receiptType: isKitchen ? 'kitchen' : 'bill',
      onConfirm: async () => {
        if (onPrintTestPage) {
          try {
            const res = await onPrintTestPage(role, { kitchen: kitchenPrinter, bill: billPrinter });
            if (res.success) {
              alert(
                isKitchen
                  ? `✓ 🍳 廚房測試列印請求已成功送出！\n${res.message || ''}`
                  : `✓ 🧾 前台收銀測試列印請求已成功送出！\n${res.message || ''}`
              );
            } else {
              alert(
                `⚠️ 列印失敗:\n${
                  res.error ||
                  (isKitchen
                    ? '無法存取設備，請確認本機 POS 橋接器 (127.0.0.1:8060) 或印表機 IP 連線'
                    : '無法存取設備，請確認本機 POS 橋接器 (127.0.0.1:8060) 或 LPT 埠口連線')
                }`
              );
            }
          } catch (_err) {
            alert('⚠️ 列印失敗，連線異常');
          }
        } else {
          alert(
            isKitchen
              ? '✓ 🍳 廚房測試列印頁已成功產生！'
              : '✓ 🧾 前台收銀測試列印頁已成功產生！'
          );
        }
      },
    });
  };

  return (
    <div
      className={`bg-black/40 border ${
        isKitchen ? 'border-[#E5B453]/20' : 'border-blue-500/20'
      } p-4 rounded-xl space-y-4`}
    >
      <span
        className={`text-xs ${
          isKitchen ? 'text-[#E5B453]' : 'text-blue-400'
        } font-extrabold block uppercase tracking-wider`}
      >
        {isKitchen ? '🍳 廚房 KDS 工作票印表機' : '🧾 前台帳單與收銀明細印表機'}
      </span>

      <div className="space-y-3 text-xs">
        <div>
          <label className="text-zinc-400 block mb-1">連接方式 Connection Type</label>
          <div className="grid grid-cols-3 gap-2">
            {(['USB', 'IP', 'LPT'] as const).map((type) => (
              <button
                key={`${role}-conn-${type}`}
                type="button"
                onClick={() => setPrinter({ ...printer, connectionType: type })}
                className={`py-1.5 rounded-lg border font-bold text-center cursor-pointer text-xs ${
                  printer.connectionType === type
                    ? isKitchen
                      ? 'bg-[#E5B453]/20 border-[#E5B453] text-[#E5B453]'
                      : 'bg-blue-500/20 border-blue-400 text-blue-300'
                    : 'bg-zinc-900 border-white/5 text-zinc-400'
                }`}
              >
                {type === 'USB' ? '🔌 USB' : type === 'IP' ? '🌐 網路 IP' : '🖨️ LPT 埠'}
              </button>
            ))}
          </div>
        </div>

        {printer.connectionType === 'IP' ? (
          <div>
            <label className="text-zinc-400 block mb-1">印表機固定 IP 位址</label>
            <input
              type="text"
              value={printer.ip}
              onChange={(e) => setPrinter({ ...printer, ip: e.target.value })}
              className="w-full bg-zinc-900 border border-white/10 rounded-lg p-2 text-white font-mono"
              placeholder={isKitchen ? '例如: 192.168.123.100' : '例如: 192.168.123.102'}
            />
          </div>
        ) : printer.connectionType === 'LPT' ? (
          <div>
            <label className="text-zinc-400 block mb-1">Parallel LPT 埠位置 (LPT1, LPT2...)</label>
            <input
              type="text"
              value={printer.usbPort}
              onChange={(e) => setPrinter({ ...printer, usbPort: e.target.value })}
              className={`w-full ${
                isKitchen ? 'bg-zinc-900' : 'bg-zinc-950'
              } border border-white/10 rounded-lg p-2 text-white font-mono`}
              placeholder="例如: LPT1"
            />
          </div>
        ) : (
          <div>
            <label className="text-zinc-400 block mb-1">USB 埠位置 USB Port (ComPath)</label>
            <input
              type="text"
              value={printer.usbPort}
              onChange={(e) => setPrinter({ ...printer, usbPort: e.target.value })}
              className={`w-full ${
                isKitchen ? 'bg-zinc-900' : 'bg-zinc-950'
              } border border-white/10 rounded-lg p-2 text-white font-mono`}
              placeholder={
                isKitchen ? '例如: USB001, /dev/usb/lp0' : '例如: USB002, /dev/usb/lp1'
              }
            />
          </div>
        )}

        <div>
          <label className="text-zinc-400 block mb-1">紙張出單寬度 Width Specs</label>
          <div className="grid grid-cols-2 gap-2">
            {(['58mm', '80mm'] as const).map((w) => (
              <button
                key={`${role}-w-${w}`}
                type="button"
                onClick={() =>
                  setPrinter({
                    ...printer,
                    width: w,
                    fontSizeFactor: w === '58mm' ? 0.8 : 1.0,
                  })
                }
                className={`py-1.5 rounded-lg border font-bold text-center cursor-pointer ${
                  printer.width === w
                    ? isKitchen
                      ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                      : 'bg-blue-400/20 border-blue-400 text-blue-300'
                    : 'bg-zinc-900 border-white/5 text-zinc-400'
                }`}
              >
                {w} {w === '58mm' ? '(縮放 0.8x)' : '(標準 1.0x)'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-zinc-400 block mb-1">出單字體縮放比例 Font Scale</label>
          <input
            type="range"
            min="0.5"
            max="2.0"
            step="0.1"
            value={printer.fontSizeFactor}
            onChange={(e) => setPrinter({ ...printer, fontSizeFactor: parseFloat(e.target.value) })}
            className={`w-full ${isKitchen ? 'accent-[#E5B453]' : 'accent-blue-500'}`}
          />
          <div className="flex justify-between font-mono text-[10px] text-zinc-500 mt-1">
            <span>最小(0.5x)</span>
            <span className={`${isKitchen ? 'text-[#E5B453]' : 'text-blue-400'} font-bold`}>
              當前: {printer.fontSizeFactor}x
            </span>
            <span>最大(2.0x)</span>
          </div>
        </div>

        <div>
          <label className="text-zinc-400 block mb-1">
            {isKitchen ? '自訂列印抬頭 (廚房名稱)' : '抬頭餐廳名稱 Restaurant Name'}
          </label>
          <input
            type="text"
            value={printer.restaurantName}
            onChange={(e) => setPrinter({ ...printer, restaurantName: e.target.value })}
            className="w-full bg-zinc-900 border border-white/10 rounded-lg p-2 text-white"
          />
        </div>

        {!isKitchen && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-zinc-400 block mb-1">電話 Tel</label>
                <input
                  type="text"
                  value={printer.printTelephone}
                  onChange={(e) => setPrinter({ ...printer, printTelephone: e.target.value })}
                  className="w-full bg-zinc-900 border border-white/10 rounded-lg p-2 text-white text-[11px]"
                />
              </div>
              <div>
                <label className="text-zinc-400 block mb-1">開啟出單時間戳</label>
                <div className="flex items-center h-9 pl-1">
                  <input
                    type="checkbox"
                    id="bill-checkbox-time"
                    checked={printer.printTimeEnabled}
                    onChange={(e) =>
                      setPrinter({ ...printer, printTimeEnabled: e.target.checked })
                    }
                    className="w-4 h-4 text-blue-500 bg-[#161616] border-white/10 rounded focus:ring-0"
                  />
                  <label
                    htmlFor="bill-checkbox-time"
                    className="text-[11px] text-zinc-300 ml-2 cursor-pointer font-bold"
                  >
                    列印時標記精確時間
                  </label>
                </div>
              </div>
            </div>

            <div>
              <label className="text-zinc-400 block mb-1">列印餐廳地址 Address</label>
              <input
                type="text"
                value={printer.printAddress}
                onChange={(e) => setPrinter({ ...printer, printAddress: e.target.value })}
                className="w-full bg-zinc-900 border border-white/10 rounded-lg p-2 text-white font-sans text-[11px]"
              />
            </div>
          </>
        )}

        <div>
          <label className="text-zinc-400 block mb-1">
            {isKitchen ? '表頭自訂引言 Pre-title Message' : '表頭促銷首語 Header Slogan'}
          </label>
          <input
            type="text"
            value={printer.headerPrefix}
            onChange={(e) => setPrinter({ ...printer, headerPrefix: e.target.value })}
            className="w-full bg-zinc-900 border border-white/10 rounded-lg p-2 text-white"
          />
        </div>

        <div>
          <label className="text-zinc-400 block mb-1">
            {isKitchen ? '表尾注意事項 Footer Warning' : '副聯結尾致謝辭 Thank You Message'}
          </label>
          <input
            type="text"
            value={printer.footerSuffix}
            onChange={(e) => setPrinter({ ...printer, footerSuffix: e.target.value })}
            className="w-full bg-zinc-900 border border-white/10 rounded-lg p-2 text-white"
          />
        </div>

        {!isKitchen && (
          <div className="bg-zinc-950 p-4 rounded-xl border border-white/5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="text-rose-400">🔓</span>
                <span className="font-bold text-xs text-white">
                  連動開啟現金收銀抽屜 Interlock Drawer
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={printer.cashDrawerEnabled}
                  onChange={(e) =>
                    setPrinter({ ...printer, cashDrawerEnabled: e.target.checked })
                  }
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-zinc-400 after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-rose-600 peer-checked:after:bg-white"></div>
              </label>
            </div>

            {printer.cashDrawerEnabled && (
              <div className="space-y-3 pt-2 border-t border-white/5 text-[11px] animate-fadeIn">
                <div>
                  <label className="text-zinc-400 block mb-1">
                    ESC/POS 脈衝開鎖指令 (HEX 16進制碼)
                  </label>
                  <input
                    type="text"
                    value={printer.cashDrawerEscPosCommand}
                    onChange={(e) =>
                      setPrinter({
                        ...printer,
                        cashDrawerEscPosCommand: e.target.value.toUpperCase().replace(/\s/g, ''),
                      })
                    }
                    className="w-full bg-zinc-900 border border-white/10 rounded-lg p-2 text-white font-mono"
                    placeholder="例如: 1B700019FA"
                  />
                  <div className="flex gap-1.5 mt-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPrinter({ ...printer, cashDrawerEscPosCommand: '1B700019FA' })
                      }
                      className={`px-2 py-1 rounded text-[10px] border transition ${
                        printer.cashDrawerEscPosCommand === '1B700019FA'
                          ? 'bg-rose-500/25 border-rose-500/50 text-rose-300'
                          : 'bg-zinc-900 border-white/5 text-zinc-400 hover:text-white'
                      }`}
                    >
                      引腳 2 預設 (1B 70 00 19 FA)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPrinter({ ...printer, cashDrawerEscPosCommand: '1B700119FA' })
                      }
                      className={`px-2 py-1 rounded text-[10px] border transition ${
                        printer.cashDrawerEscPosCommand === '1B700119FA'
                          ? 'bg-rose-500/25 border-rose-500/50 text-rose-300'
                          : 'bg-zinc-900 border-white/5 text-zinc-400 hover:text-white'
                      }`}
                    >
                      引腳 5 預設 (1B 70 01 19 FA)
                    </button>
                  </div>
                </div>

                {handleManualOpenDrawer && (
                  <div className="pt-1.5">
                    <button
                      type="button"
                      onClick={handleManualOpenDrawer}
                      className="w-full py-1.5 bg-rose-500/10 hover:bg-rose-500/20 active:scale-95 border border-rose-500/30 text-rose-300 font-extrabold rounded-lg text-[10px] transition cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Unlock size={10} className="text-rose-400" />
                      <span>測試開啟現金抽屜 (Direct Open Test)</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="pt-2">
          <button
            type="button"
            onClick={handleTriggerTestPrint}
            className={`w-full py-2 ${
              isKitchen
                ? 'bg-[#E5B453]/10 hover:bg-[#E5B453]/20 border-[#E5B453]/30 text-amber-300'
                : 'bg-blue-500/10 hover:bg-blue-500/20 border-blue-500/30 text-blue-300'
            } active:scale-95 border font-extrabold rounded-lg text-xs transition cursor-pointer flex items-center justify-center gap-1.5`}
          >
            <Printer
              size={12}
              className={`${isKitchen ? 'text-amber-400' : 'text-blue-400'} animate-pulse`}
            />
            <span>
              {isKitchen ? '發送 KDS 測試頁 Test KDS Page' : '發送前台測試頁 Test Cashier Page'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
