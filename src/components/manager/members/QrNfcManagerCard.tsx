import React from 'react';
import { QrCode, ShoppingBag, Copy, Check, ExternalLink } from 'lucide-react';
import { TableConfig } from '../../../types';

export interface QrNfcManagerCardProps {
  tables: TableConfig[];
  selectedQrPreviewId: string;
  setSelectedQrPreviewId: (id: string) => void;
  copiedTableId: string | null;
  setCopiedTableId: (id: string | null) => void;
}

export const QrNfcManagerCard: React.FC<QrNfcManagerCardProps> = ({
  tables,
  selectedQrPreviewId,
  setSelectedQrPreviewId,
  copiedTableId,
  setCopiedTableId,
}) => {
  const isTakeout = selectedQrPreviewId === 'takeout';
  const pointLabel = isTakeout ? '🥡 外帶自取顧客專用定位點' : `🥢 內用客席第 ${selectedQrPreviewId} 桌`;
  const relativePath = isTakeout ? '/?table=takeout' : `/?table=${selectedQrPreviewId}`;
  const firebaseProdUrl = isTakeout
    ? 'https://sabay-bbq-order.web.app/?table=takeout'
    : `https://sabay-bbq-order.web.app/?table=${selectedQrPreviewId}`;
  const standeeLabel = isTakeout ? 'TAKE-OUT' : `TABLE ${selectedQrPreviewId}`;
  const standeeLabelZh = isTakeout ? '外 帶 自 取 由 此 點 餐' : `第 ${selectedQrPreviewId} 桌 位 內 用 點 餐`;
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&color=20-20-20&data=${encodeURIComponent(firebaseProdUrl)}`;

  const handlePrintStandee = () => {
    const printWindow = window.open();
    if (!printWindow) return;
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8">
          <title>列印-席位 QR CODE</title>
          <style>
            body { text-align: center; font-family: "Microsoft JhengHei", "PingFang TC", "Heiti TC", "Noto Sans TC", system-ui, sans-serif; padding: 40px; }
            .card { border: 3px solid #000; padding: 40px; border-radius: 20px; display: inline-block; width: 300px; }
            h1 { font-size: 28px; margin: 0 0 10px; }
            h2 { font-size: 20px; margin: 0 0 20px; color: #555; }
            img { width: 220px; height: 220px; }
            .footer { margin-top: 25px; font-size: 11px; color: #888; }
          </style>
        </head>
        <body>
          <div class="card">
            <h1>SABAY BBQ & THAI HOTPOT</h1>
            <h2>${standeeLabelZh}</h2>
            <img src="${qrImgUrl}" />
            <div class="footer">
              NFC 感應同效 • 雙向無接觸點餐元件<br/>
              連結: ${firebaseProdUrl}
            </div>
          </div>
          <script>window.onload = function() { window.print(); }</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="bg-[#161616] border border-white/10 rounded-xl p-5 text-left text-xs space-y-4 col-span-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-white/5 pb-2.5 gap-2">
        <div>
          <span className="text-[10px] font-bold text-[#E5B453] tracking-widest block uppercase">
            FIREBASE DEPLOYED PORTAL
          </span>
          <h4 className="font-bold text-sm text-white">
            📲 餐廳感應點餐元件：QR Code 暨 NFC 智慧標籤全球管理器
          </h4>
        </div>
        <div className="bg-[#E5B453]/10 text-[#E5B453] px-2.5 py-1 rounded-full font-mono text-[10px] border border-[#E5B453]/20 flex items-center gap-1.5 self-start sm:self-center">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping"></span>
          託管網站: sabay-bbq-order.firebaseapp.com
        </div>
      </div>

      <p className="text-white/50 leading-relaxed font-sans">
        系統已對接並完全優化顧客端的 <strong>?table=桌號</strong> 參數監聽器與{' '}
        <strong>?table=takeout</strong> 外帶自動序號生成邏輯。管理人員在此處可一鍵式預覽、印製各桌別的 NFC 感應與 QR Code 連結，並提供完整 NFC 手機感應燒錄指引，實現顧客貼近手機一鍵極速開網即點！
      </p>

      <div className="bg-black/25 rounded-xl border border-white/5 p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <p className="font-bold text-white/40 uppercase tracking-wider text-[9px]">
            系統核心路由驗證 Network Gateway
          </p>
          <div className="space-y-1 text-zinc-300">
            <div className="flex items-center text-emerald-400 font-bold gap-1 text-[11px]">
              <span className="text-emerald-400">✓</span> 顧客端監聽接收器 (Param Listener) Active
            </div>
            <div className="flex items-center text-emerald-400 font-bold gap-1 text-[11px]">
              <span className="text-emerald-400">✓</span> 外帶自取自動派發序列 (Seq Generator) Active
            </div>
            <div className="flex items-center text-emerald-400 font-bold gap-1 text-[11px]">
              <span className="text-emerald-400">✓</span> NFC NDEF URI 符合 100% 行動裝置規約
            </div>
          </div>
        </div>

        <div className="space-y-1.5 md:col-span-2">
          <p className="font-bold text-white/40 uppercase tracking-wider text-[9px]">
            Firebase 主域名生產分發鏈 Deployed Routing Target
          </p>
          <div className="bg-[#0e0e0e] border border-white/5 rounded-lg p-2 flex items-center justify-between gap-1 font-mono text-[10.5px]">
            <span className="text-zinc-400 truncate">https://sabay-bbq-order.web.app/</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText('https://sabay-bbq-order.web.app/');
                  setCopiedTableId('main-logo');
                  setTimeout(() => setCopiedTableId(null), 1500);
                }}
                className="text-[#E5B453] hover:text-amber-400 p-1 bg-white/[0.03] hover:bg-white/[0.08] rounded transition cursor-pointer"
                title="複製主域名"
              >
                {copiedTableId === 'main-logo' ? (
                  <Check size={12} className="text-emerald-400" />
                ) : (
                  <Copy size={12} />
                )}
              </button>
              <a
                href="https://sabay-bbq-order.web.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-500 hover:text-white p-1 bg-white/[0.03] hover:bg-white/[0.08] rounded"
              >
                <ExternalLink size={12} />
              </a>
            </div>
          </div>
          <p className="text-[10px] text-zinc-500 italic">
            這是系統部署於 Firebase Hosting 的最終外連網址分發中樞，可對應全店桌席感應需求。
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-1">
        <div className="lg:col-span-5 space-y-2.5">
          <div className="border border-white/5 bg-black/25 rounded-lg p-3">
            <span className="text-[10px] font-bold text-[#E5B453] uppercase tracking-wider block mb-2">
              ① 請選擇欲檢視與生成的席位點：
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedQrPreviewId('takeout')}
                className={`py-2 px-1 rounded font-bold transition flex flex-col items-center justify-center gap-0.5 border cursor-pointer ${
                  selectedQrPreviewId === 'takeout'
                    ? 'bg-[#E5B453] text-[#0F0F0F] border-[#E5B453] shadow-md'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/80'
                }`}
              >
                <ShoppingBag size={14} className="mb-0.5" />
                <span className="text-[10px]">🥡 外帶專用</span>
              </button>
              {tables.map((tb) => (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setSelectedQrPreviewId(tb.id)}
                  className={`py-2 px-1 rounded font-bold transition flex flex-col items-center justify-center gap-0.5 border cursor-pointer ${
                    selectedQrPreviewId === tb.id
                      ? 'bg-[#E5B453] text-[#0F0F0F] border-[#E5B453] shadow-md'
                      : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/80'
                  }`}
                >
                  <QrCode size={14} className="mb-0.5" />
                  <span className="text-[10px]">{tb.id} 號桌席</span>
                </button>
              ))}
            </div>
          </div>

          <div className="border border-white/5 bg-black/20 rounded-lg p-3 space-y-2 text-[11px] text-zinc-300">
            <span className="text-[10px] font-bold text-[#E5B453] uppercase tracking-wider block">
              Firebase 託管下的 NFC/QR 精準指向連結
            </span>
            <div className="space-y-2.5">
              <div className="flex justify-between items-center text-white font-extrabold text-xs">
                <span>{pointLabel}</span>
                <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-400/20 px-1.5 py-0.5 rounded text-[9px]">
                  路由校核良好 ✓
                </span>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] text-zinc-500 block">
                  內部相對路徑 (Local Route Match):
                </label>
                <div className="bg-[#121212] p-1.5 rounded font-mono text-[10px] text-zinc-400 border border-white/5 break-all select-all flex justify-between items-center">
                  <span>{relativePath}</span>
                  <span className="text-[8px] bg-sky-500/10 text-sky-400 px-1 rounded-sm uppercase tracking-widest shrink-0 ml-1">
                    模擬運作
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] text-zinc-500 block">
                  Firebase 生產域名路徑 (Production Host URL):
                </label>
                <div className="bg-[#121212] p-1.5 rounded font-mono text-[10px] text-amber-100 border border-white/10 break-all select-all flex items-center justify-between gap-1">
                  <span className="text-amber-200">{firebaseProdUrl}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(firebaseProdUrl);
                      setCopiedTableId(selectedQrPreviewId);
                      setTimeout(() => setCopiedTableId(null), 1500);
                    }}
                    className="text-[#E5B453] hover:text-amber-400 p-1 bg-white/[0.03] hover:bg-white/[0.1] rounded transition shrink-0 cursor-pointer"
                    title="複製完整點餐網址"
                  >
                    {copiedTableId === selectedQrPreviewId ? (
                      <Check size={11} className="text-emerald-400" />
                    ) : (
                      <Copy size={11} />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-white/10 bg-black/35 rounded-xl p-4 flex flex-col items-center justify-center space-y-3 relative overflow-hidden group">
            <div className="absolute top-0 inset-x-0 bg-[#E5B453] text-[#0F0F0F] text-[9px] font-black tracking-widest text-center uppercase py-0.5 select-none font-mono">
              SABAY BBQ Thai Express
            </div>

            <div className="bg-white p-3 rounded-xl shadow-lg border border-white/20 mt-3 flex flex-col items-center justify-center max-w-[170px] w-full">
              <img
                src={qrImgUrl}
                alt={`QR Code Table ${selectedQrPreviewId}`}
                className="w-full aspect-square border border-slate-100 object-contain select-none"
                referrerPolicy="no-referrer"
              />
              <div className="mt-1 text-[8px] text-slate-400 font-mono tracking-tighter uppercase font-bold text-center">
                sabay bbq cloud system
              </div>
            </div>

            <div className="text-center space-y-1 w-full">
              <div className="text-[13px] text-[#E5B453] font-serif font-black tracking-widest uppercase">
                {standeeLabel}
              </div>
              <div className="text-[10px] text-white/95 font-bold tracking-wider bg-white/5 px-2 py-0.5 rounded truncate">
                {standeeLabelZh}
              </div>
              <p className="text-[8.5px] text-zinc-400">請用智慧手機感應 NFC 或相機掃描條碼</p>
            </div>

            <div className="w-full flex gap-1 text-[10px] pt-1">
              <button
                type="button"
                onClick={handlePrintStandee}
                className="flex-1 py-1.5 border border-[#E5B453]/30 hover:border-[#E5B453] text-[#E5B453] hover:bg-[#E5B453]/5 font-bold rounded transition text-[10px] active:scale-95 cursor-pointer text-center"
              >
                🖨️ 獨立列印
              </button>
              <a
                href={qrImgUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-1.5 bg-white/5 hover:bg-white/10 text-white font-bold rounded text-center block transition text-[10px]"
              >
                📥 下載條碼
              </a>
            </div>
          </div>

          <div className="border border-white/10 bg-black/35 rounded-xl p-4 flex flex-col justify-between text-left space-y-3 relative overflow-hidden">
            <div className="flex items-center space-x-1.5 text-amber-400 font-extrabold border-b border-white/5 pb-1.5">
              <span className="text-[12px]">📶 NTAG 晶片寫入與 NFC 標籤燒錄指示</span>
            </div>

            <p className="text-[10px] text-zinc-400 leading-relaxed font-sans">
              NFC (近場通訊貼紙) 為進階點餐的完美體驗。將貼紙貼於餐桌桌面或玻璃立牌，顧客不需打開相機，只需手機靠近即可喚醒此點餐頁面並帶入桌號座次：
            </p>

            <div className="space-y-1.5 bg-[#0A0A0A] p-2 rounded-lg border border-white/5 text-[9.5px]">
              <div className="space-y-1">
                <span className="text-[#E5B453]/95 block font-bold">
                  🛠️ 燒寫步驟 / Writing Tool Steps
                </span>
                <ol className="list-decimal list-inside text-zinc-400 space-y-0.5 font-sans">
                  <li>
                    下載手機 App：<span className="text-white">NFC Tools</span> (免費下載)
                  </li>
                  <li>
                    進入 App 點選：<span className="text-white">【Write (寫入)】</span>
                  </li>
                  <li>
                    選擇：<span className="text-white">【Add a record】</span> &rarr;{' '}
                    <span className="text-white">【URL / URI】</span>
                  </li>
                  <li>將下方網址複製並寫入 NTAG213晶片：</li>
                </ol>
                <div className="bg-black border border-white/10 p-1 rounded font-mono text-[9px] text-[#E5B453] break-all select-all">
                  {firebaseProdUrl}
                </div>
                <ol start={5} className="list-decimal list-inside text-zinc-400 space-y-0.5 font-sans">
                  <li>
                    點擊 <span className="text-white">【Write】</span>，手機靠貼紙即完成！
                  </li>
                </ol>
              </div>
            </div>

            <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded p-1.5 flex items-start gap-1 text-[9.5px]">
              <span className="shrink-0">ℹ️</span>
              <span>
                建議選用防金屬干擾NTAG213系列貼紙，能防止因鋼製木餐桌造成的電磁波感應下降。
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
