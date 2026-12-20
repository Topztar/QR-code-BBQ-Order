import React from 'react';
import { Coins } from 'lucide-react';
import { Order } from '../../../../types';
import { memberService } from '../../../../services/memberService';
import { getMaskedEmail } from '../../ManagerDashboardUtils';

export interface OrderCounterCheckoutCardProps {
  order: Order;
  setSelectedOrder: (order: Order | null) => void;
  cashReceivedInput: number;
  setCashReceivedInput: (val: number) => void;
  handleProcessCheckout: () => Promise<void> | void;
}

export const OrderCounterCheckoutCard: React.FC<OrderCounterCheckoutCardProps> = ({
  order,
  setSelectedOrder,
  cashReceivedInput,
  setCashReceivedInput,
  handleProcessCheckout,
}) => {
  return (
    <div className="mt-4 pt-1 font-sans">
      <div className="bg-gradient-to-br from-[#1a1a1a] via-[#121212] to-[#0a0a0a] border border-[#E5B453]/20 rounded-xl p-4.5 space-y-3.5">
        <div className="flex items-center space-x-2 border-b border-white/5 pb-2">
          <Coins className="text-[#E5B453]" size={16} />
          <h4 className="text-xs font-black text-white uppercase tracking-wider">
            櫃檯現收收款結帳 Counter Checkout
          </h4>
          <span className="bg-amber-500/10 text-amber-400 font-extrabold px-1.5 py-0.5 rounded text-[8px] animate-pulse">
            待結帳 Unpaid
          </span>
        </div>

        <div className="text-xs space-y-3">
          <div className="flex justify-between items-center text-zinc-400">
            <span>應收總計 Final Total:</span>
            <span className="font-mono font-black text-[#E5B453] text-[15px]">
              NT$ {(order.total || 0).toLocaleString()}
            </span>
          </div>

          <div className="space-y-1.5">
            <span className="text-[10px] text-zinc-400 block font-bold">
              自選結帳管道 Payment Method
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['cash', 'credit', 'member'] as const).map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setSelectedOrder({ ...order, paymentMethod: m })}
                  className={`py-1.5 rounded-lg font-bold text-[10px] uppercase border transition cursor-pointer text-center ${
                    order.paymentMethod === m
                      ? 'bg-[#E5B453]/20 border-[#E5B453] text-[#E5B453]'
                      : 'bg-black/30 border-white/5 text-zinc-400 hover:border-white/10'
                  }`}
                >
                  {m === 'cash' ? '💵 現金' : m === 'credit' ? '💳 刷卡' : '⭐️ 會員儲值'}
                </button>
              ))}
            </div>
          </div>

          {order.paymentMethod === 'cash' && (
            <div className="space-y-2 pt-1 font-sans border-t border-[#ffffff08]">
              <div className="flex justify-between items-center">
                <span className="text-[10px] text-zinc-400 block font-bold">
                  顧客支付現鈔 Received Bill (NT$)
                </span>
                <span className="text-[9px] text-zinc-500">(請點選下方快選或手動輸入)</span>
              </div>
              <div className="flex gap-1 justify-between">
                {[order.total, 500, 1000, 2000].map((amt, i) => (
                  <button
                    type="button"
                    key={`${amt}-${i}`}
                    onClick={() => setCashReceivedInput(Math.max(order.total, amt))}
                    className="bg-white/5 hover:bg-white/10 border border-white/5 px-2 py-1 rounded text-[10px] text-white font-mono transition cursor-pointer flex-1 text-center"
                  >
                    ${amt}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={order.total}
                value={cashReceivedInput || ''}
                onChange={(e) => setCashReceivedInput(parseInt(e.target.value, 10) || 0)}
                className="w-full bg-[#1b1b1b] border border-white/10 rounded-lg p-2 text-white font-mono text-xs focus:border-[#E5B453]/40 outline-none leading-none"
              />
              <div className="bg-amber-500/5 border border-amber-500/30 p-2.5 rounded-xl space-y-2 mt-2 text-[10px] font-sans">
                <div className="flex items-center justify-between border-b border-white/5 pb-1 flex-wrap">
                  <span className="text-[#E5B453] font-black uppercase text-[10.5px]">
                    📝 現場付訖核算確認 (Checkout Confirmation)
                  </span>
                  <span className="bg-amber-500/10 text-amber-500 text-[8px] px-1 py-0.5 rounded font-black font-mono">
                    現金收款
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-zinc-300">
                  <div className="space-y-0.5">
                    <div className="flex justify-between items-baseline">
                      <span className="text-zinc-500">應付金額 Final:</span>
                      <span className="font-mono text-xs font-black text-white">NT$ {order.total}</span>
                    </div>
                    <div className="flex justify-between items-baseline">
                      <span className="text-zinc-500">實收金額 Received:</span>
                      <span className="font-mono text-xs font-black text-amber-400">NT$ {cashReceivedInput}</span>
                    </div>
                  </div>
                  <div className="space-y-0.5 border-l border-white/5 pl-2">
                    <div className="flex justify-between items-baseline">
                      <span className="text-zinc-500">找零金額 Change:</span>
                      <span className="font-mono text-sm font-black text-emerald-400 animate-pulse">
                        NT$ {Math.max(0, cashReceivedInput - order.total)}
                      </span>
                    </div>
                    <div className="flex justify-between items-baseline">
                      <span className="text-zinc-500">狀態 Status:</span>
                      <span className="font-bold text-zinc-300">款項確認中</span>
                    </div>
                  </div>
                </div>
                {cashReceivedInput < order.total ? (
                  <div className="bg-red-500/10 border border-red-500/20 text-red-400 py-1 px-2 rounded text-[9px] text-center font-bold">
                    ⚠️ 實收金額不足！尚差 NT$ {order.total - cashReceivedInput} 元
                  </div>
                ) : (
                  <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 py-1 px-2 rounded text-[9px] text-center font-bold">
                    ⚡ 現金經核算正確，可安全核可付款並上傳 Firestore 資料庫
                  </div>
                )}
              </div>
            </div>
          )}

          {order.paymentMethod === 'member' && (
            <div className="bg-[#121824]/80 border border-blue-500/20 p-3 rounded-lg font-sans space-y-2.5 text-left">
              <span className="text-[10px] text-blue-400 font-extrabold block uppercase tracking-wider">
                👤 會員餘額扣扣狀態 (Member Status)
              </span>
              {(() => {
                const member = order.customerName
                  ? memberService.getMemberByName(order.customerName)
                  : null;
                if (member) {
                  const hasEnough = member.balance >= order.total;
                  return (
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center space-x-2 bg-white/5 p-2 rounded border border-white/5">
                        <img
                          referrerPolicy="no-referrer"
                          src={
                            member.avatar ||
                            'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&q=80&w=150'
                          }
                          className="w-6 h-6 rounded-full object-cover"
                          alt=""
                        />
                        <div>
                          <p className="text-[11px] font-bold text-white leading-none">{member.name}</p>
                          <p className="text-[8px] text-zinc-500 font-mono leading-none mt-0.5">
                            {getMaskedEmail(member.email)}
                          </p>
                        </div>
                      </div>
                      <div className="flex justify-between font-mono bg-zinc-950 p-1.5 rounded">
                        <span className="text-zinc-500 text-[10px]">儲值餘額 Balance:</span>
                        <span className="text-emerald-400 font-black">NT$ {member.balance || 0}</span>
                      </div>
                      {!hasEnough && (
                        <p className="text-[9px] text-red-400">
                          ⚠️ 餘額不足，請先往收銀台為會員儲值再回到這裡或改為其他付費方式。
                        </p>
                      )}
                    </div>
                  );
                }
                return <p className="text-[10px] text-zinc-500">查無對應 Google 會員</p>;
              })()}
            </div>
          )}

          <div className="pt-2">
            <button
              type="button"
              onClick={handleProcessCheckout}
              className="w-full bg-[#E5B453] hover:bg-[#e4cd91] text-black font-extrabold py-2.5 rounded-xl transition font-sans text-xs active:scale-95 cursor-pointer text-center"
            >
              🛒 確定現場付款收款，並將結帳紀錄上傳 Cloud Firestore 資料庫
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
