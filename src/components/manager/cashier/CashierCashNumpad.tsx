import React from 'react';

export interface CashierCashNumpadProps {
  totalDue: number;
  cashierCashReceived: number;
  setCashierCashReceived: (val: number | ((prev: number) => number)) => void;
  cashierCashChannel: string;
  setCashierCashChannel: (val: string) => void;
}

export const CashierCashNumpad: React.FC<CashierCashNumpadProps> = ({
  totalDue,
  cashierCashReceived,
  setCashierCashReceived,
  cashierCashChannel,
  setCashierCashChannel,
}) => {
  const appendDigits = (digits: string, zeroWhenReset: boolean) => {
    setCashierCashReceived((prev) => {
      const s = String(prev);
      if (prev === 0 || prev === totalDue) {
        return zeroWhenReset ? 0 : parseFloat(digits) || 0;
      }
      return parseFloat(s + digits) || 0;
    });
  };

  return (
    <div className="bg-black/40 border border-white/12 p-3.5 rounded-xl flex flex-col lg:flex-row gap-4 font-sans mt-2 justify-between">
      {/* Left Panel: Received Cash Calculations */}
      <div className="flex-1 flex flex-col justify-between space-y-3 min-w-0">
        <div className="space-y-1.5">
          <span className="text-[10px] text-[#E5B453] font-bold block tracking-wider uppercase">
            💶 實收大鈔 (Cash Received Option)
          </span>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <span className="absolute left-2.5 top-2 font-bold font-mono text-[#E5B453] text-[13px]">
                NT$
              </span>
              <input
                type="number"
                min="0"
                id="cashier-received-amt-input"
                value={cashierCashReceived === 0 ? '' : cashierCashReceived}
                onChange={(e) =>
                  setCashierCashReceived(parseFloat(e.target.value.replace(/\D/g, '')) || 0)
                }
                className="w-full bg-[#161616] border border-white/10 rounded-lg py-1.5 px-2.5 pl-10 text-white font-mono text-sm font-extrabold focus:outline-none focus:border-[#E5B453] transition"
              />
            </div>
            <button
              type="button"
              onClick={() => setCashierCashReceived(totalDue)}
              className="px-2.5 py-2 text-xs font-sans bg-amber-500/10 border border-amber-500/30 text-[#E5B453] hover:bg-[#E5B453] hover:text-black rounded-lg transition font-black cursor-pointer whitespace-nowrap active:scale-95"
            >
              剛好 Total: NT$ {totalDue}
            </button>
          </div>
        </div>

        {/* Cash Channel */}
        <div className="space-y-1.5 bg-black/30 p-2 rounded-lg border border-white/5">
          <span className="text-[9px] text-zinc-400 block font-bold uppercase tracking-wide">
            📦 選擇現金收銀管道 (Cash Channel)
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'counter', title: '🏢 櫃檯現金', desc: 'Counter' },
              { id: 'kiosk', title: '🏪 自助收銀', desc: 'Self Kiosk' },
              { id: 'delivery', title: '🛵 外送代收', desc: 'Delivery' },
            ].map((chan) => (
              <button
                key={`cash-chan-${chan.id}`}
                type="button"
                onClick={() => setCashierCashChannel(chan.id)}
                className={`py-1 px-1 rounded-lg border text-left cursor-pointer transition flex flex-col justify-center items-center ${
                  cashierCashChannel === chan.id
                    ? 'bg-[#E5B453]/20 border-[#E5B453] text-[#E5B453] font-black'
                    : 'bg-[#121212]/90 border-white/5 text-zinc-400 hover:text-white hover:border-white/10'
                }`}
              >
                <span className="text-[9px] font-extrabold block leading-none">{chan.title}</span>
                <span className="text-[8px] opacity-60 mt-0.5 block leading-none">{chan.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Set Denomination */}
        <div className="space-y-1">
          <span className="text-[9px] text-zinc-500 block font-bold">
            單張面額付鈔 Set Denomination
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {[1000, 500, 100].map((note) => (
              <button
                key={`note-set-${note}`}
                type="button"
                onClick={() => setCashierCashReceived(note)}
                className="py-1.5 text-xs font-mono font-black border border-white/10 hover:border-[#E5B453] hover:bg-[#E5B453]/10 bg-zinc-900 rounded-lg text-white transition cursor-pointer flex flex-col items-center justify-center gap-0.5 active:scale-95"
              >
                <span>NT$ {note}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Add Bill Notes */}
        <div className="space-y-1">
          <span className="text-[9px] text-zinc-500 block font-bold">累加點鈔 Add Bill Notes</span>
          <div className="grid grid-cols-3 gap-1.5">
            {[1000, 500, 100].map((note) => (
              <button
                key={`note-add-${note}`}
                type="button"
                onClick={() => setCashierCashReceived((prev) => (prev || 0) + note)}
                className="py-1 text-xs font-mono font-bold border border-white/5 hover:border-[#E5B453]/40 hover:bg-[#E5B453]/10 bg-zinc-950 rounded-lg text-zinc-300 transition cursor-pointer flex items-center justify-center gap-0.5 active:scale-95"
              >
                <span>＋{note}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Cash Checkout Confirmation Summary Panel */}
        <div className="bg-amber-500/5 border border-amber-500/30 p-2.5 rounded-xl space-y-1.5 mt-1 text-[11px] font-sans">
          <div className="flex items-center justify-between border-b border-white/5 pb-1 flex-wrap">
            <span className="text-[#E5B453] font-black uppercase text-xs">
              📝 櫃檯現金付款確認 (Cashier Checkout Confirmation)
            </span>
            <span className="bg-amber-500/10 text-amber-500 text-[9px] px-1.5 py-0.5 rounded font-black font-mono">
              核收核對
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-zinc-300">
            <div className="space-y-0.5">
              <div className="flex justify-between items-baseline">
                <span className="text-zinc-500">應收總額 Total Due:</span>
                <span className="font-mono text-sm font-black text-white">NT$ {totalDue}</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zinc-500">實收現鈔 Cash Paid:</span>
                <span className="font-mono text-sm font-black text-amber-400">
                  NT$ {cashierCashReceived}
                </span>
              </div>
            </div>
            <div className="space-y-0.5 border-l border-white/5 pl-2.5">
              <div className="flex justify-between items-baseline">
                <span className="text-zinc-500">應找零錢 Change:</span>
                <span className="font-mono text-base font-black text-emerald-400 animate-pulse">
                  NT$ {Math.max(0, cashierCashReceived - totalDue)}
                </span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zinc-500">收銀管道 Channel:</span>
                <span className="font-bold text-blue-400">
                  {cashierCashChannel === 'counter'
                    ? '🏢 櫃檯現金'
                    : cashierCashChannel === 'kiosk'
                      ? '🏪 自助收銀'
                      : '🛵 外送代收'}
                </span>
              </div>
            </div>
          </div>
          {cashierCashReceived < totalDue ? (
            <div className="bg-red-500/10 border border-red-500/20 text-red-400 py-1 px-2 rounded text-[10px] text-center font-bold">
              ⚠️ 實收金額不足！尚差 NT$ {totalDue - cashierCashReceived} 元
            </div>
          ) : (
            <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 py-1 px-2 rounded text-[10px] text-center font-bold">
              ⚡ 現金經現場核對無誤，可安全核可付款並上傳 Firestore 資料庫
            </div>
          )}
        </div>
      </div>

      {/* Right Panel: Compact, touchscreen numeric keypad */}
      <div className="w-full lg:w-48 bg-black/20 p-2 border border-white/5 rounded-xl flex flex-col gap-1.5 self-start">
        <span className="text-[9px] text-zinc-500 font-extrabold block text-center uppercase tracking-wider">
          🎯 觸控快速鍵盤 Touch Keypad
        </span>
        <div className="grid grid-cols-3 gap-1">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
            <button
              key={`keypad-${num}`}
              type="button"
              onClick={() => appendDigits(num, false)}
              className="w-full h-8 flex items-center justify-center font-mono text-xs font-bold text-white hover:text-black bg-[#1c1c1c] hover:bg-[#E5B453] border border-white/5 hover:border-transparent rounded-lg transition active:scale-95 cursor-pointer"
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCashierCashReceived(0)}
            className="w-full h-8 flex items-center justify-center font-bold text-[10px] bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500 hover:text-white rounded-lg transition active:scale-95 cursor-pointer"
            title="清除 Clear"
          >
            C
          </button>
          <button
            type="button"
            onClick={() => appendDigits('0', true)}
            className="w-full h-8 flex items-center justify-center font-mono text-xs font-bold text-white bg-[#1c1c1c] hover:bg-[#E5B453] hover:text-black border border-white/5 rounded-lg transition active:scale-95 cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => {
              setCashierCashReceived((prev) => {
                const s = String(prev);
                if (s.length <= 1) return 0;
                return parseFloat(s.slice(0, -1)) || 0;
              });
            }}
            className="w-full h-8 flex items-center justify-center font-mono text-xs font-bold text-zinc-400 hover:text-white bg-[#1a1a1a] hover:bg-zinc-800 border border-white/5 rounded-lg transition active:scale-95 cursor-pointer"
            title="倒退 Backspace"
          >
            ⌫
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => appendDigits('00', true)}
            className="py-1 flex items-center justify-center font-mono text-[10px] bg-[#1c1c1c] border border-white/5 hover:border-zinc-700 rounded-lg transition active:scale-95 cursor-pointer text-zinc-300 font-bold"
          >
            00
          </button>
          <button
            type="button"
            onClick={() => appendDigits('000', true)}
            className="py-1 flex items-center justify-center font-mono text-[10px] bg-[#1c1c1c] border border-white/5 hover:border-zinc-700 rounded-lg transition active:scale-95 cursor-pointer text-zinc-300 font-bold"
          >
            000
          </button>
        </div>
      </div>
    </div>
  );
};
