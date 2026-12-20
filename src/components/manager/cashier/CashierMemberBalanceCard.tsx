import React from 'react';
import { Order } from '../../../types';
import { memberService } from '../../../services/memberService';
import { apiFetch } from '../../../lib/api';
import { getMaskedEmail } from '../ManagerDashboardUtils';

export interface CashierMemberBalanceCardProps {
  cashierSelectedOrder: Order;
  totalDue: number;
  cashierMemberData: any;
  setCashierMemberData: (data: any) => void;
  cashierMemberLoading: boolean;
  setCashierCashReceived: (val: number | ((prev: number) => number)) => void;
}

export const CashierMemberBalanceCard: React.FC<CashierMemberBalanceCardProps> = ({
  cashierSelectedOrder,
  totalDue,
  cashierMemberData,
  setCashierMemberData,
  cashierMemberLoading,
  setCashierCashReceived,
}) => {
  let matchedMember: any = cashierMemberData;
  if (!matchedMember && cashierSelectedOrder?.customerName) {
    matchedMember = memberService.getMemberByName(cashierSelectedOrder.customerName);
  }

  return (
    <div className="bg-[#121824]/80 border border-blue-500/20 p-3.5 rounded-xl flex flex-col gap-3 font-sans mt-2 text-left">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-white/5 pb-2">
        <div className="space-y-0.5 bg-transparent">
          <span className="text-[11px] text-blue-400 font-bold block tracking-wider uppercase">
            ⭐️ 儲值卡結帳與快捷儲值 (Cashier Member Admin)
          </span>
          <p className="text-zinc-400 text-[10px]">
            {cashierSelectedOrder?.isMember
              ? `結帳單已綁定會員：${cashierSelectedOrder.customerName}`
              : '本結帳單尚未在點餐時綁定會員。'}
          </p>
        </div>
      </div>

      {cashierMemberLoading ? (
        <div className="bg-zinc-900/60 p-4 rounded-xl border border-white/5 text-center text-zinc-500 text-xs py-6 animate-pulse">
          🔄 正在從後端驗證會員餘額...
        </div>
      ) : !matchedMember ? (
        <div className="bg-zinc-900/60 p-4 rounded-xl border border-white/5 text-center text-zinc-500 text-xs py-6">
          ⚠️ 本點餐單尚未與任何 Google 會員帳戶綁定，無法使用儲值卡餘額付款。
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Left: Balance Details */}
          <div className="bg-black/40 border border-white/5 p-3 rounded-xl space-y-2.5">
            <span className="text-[10px] text-blue-400 font-extrabold block uppercase tracking-wider">
              💳 餘額扣抵狀態
            </span>
            <div className="space-y-2.5">
              <div className="flex items-center space-x-2.5 bg-white/5 p-2 rounded-lg border border-white/5">
                <img
                  referrerPolicy="no-referrer"
                  src={
                    matchedMember.avatar ||
                    'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&q=80&w=150'
                  }
                  className="w-8 h-8 rounded-full object-cover border border-white/10"
                  alt=""
                />
                <div>
                  <p className="text-xs font-black text-white">{matchedMember.name}</p>
                  <p className="text-[9px] text-zinc-500 font-mono leading-none mt-0.5">
                    {getMaskedEmail(matchedMember.email)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-center">
                <div className="bg-zinc-900 px-1.5 py-1 rounded border border-white/5">
                  <span className="text-[8px] text-zinc-500 block leading-none">當前帳存餘額</span>
                  <span className="text-xs font-mono font-bold text-emerald-400">
                    NT$ {matchedMember.balance || 0}
                  </span>
                </div>
                <div className="bg-zinc-900 px-1.5 py-1 rounded border border-white/5">
                  <span className="text-[8px] text-zinc-500 block leading-none">本次扣除金額</span>
                  <span className="text-xs font-mono font-bold text-rose-400">NT$ {totalDue}</span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] pt-1">
                <span className="text-zinc-400">扣抵後剩餘：</span>
                <span className="font-mono font-bold text-zinc-200">
                  NT$ {Math.max(0, (matchedMember.balance || 0) - totalDue)}
                </span>
              </div>

              {matchedMember.balance < totalDue && (
                <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-2 rounded text-[9px] font-bold">
                  ⚠️ 顧客儲值餘額不足！請先點擊右側進行【快捷現金增值】以補足差額扣抵。
                </div>
              )}
              {cashierMemberData && (
                <div className="flex items-center gap-1.5 bg-emerald-500/5 border border-emerald-500/20 text-emerald-400 p-1.5 rounded text-[9px] font-bold">
                  🔒 後端已驗證餘額 (Server-Verified)
                </div>
              )}
            </div>
          </div>

          {/* Right: Top-up — calls backend API (Tier B) */}
          <div className="bg-black/40 border border-white/5 p-3 rounded-xl space-y-2.5">
            <span className="text-[10px] text-zinc-300 font-extrabold block uppercase tracking-wider">
              💸 收銀台即時儲值 (Top-Up Engine)
            </span>
            <p className="text-[9px] text-zinc-400 leading-normal">
              顧客提供現場代收現金時，收銀員在此一鍵寫入儲值額：
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { amt: 500, lbl: '＋儲值 $500' },
                { amt: 1000, lbl: '＋儲值 $1000' },
                { amt: 2000, lbl: '＋儲值 $2000' },
                { amt: 3000, lbl: '＋儲值 $3000' },
              ].map((choice) => (
                <button
                  key={`cashier-top-${choice.amt}`}
                  type="button"
                  onClick={async () => {
                    if (!matchedMember.email) {
                      alert('⚠️ 找不到會員 Email，無法儲值。');
                      return;
                    }
                    try {
                      const r = await apiFetch(
                        `/api/members/${encodeURIComponent(matchedMember.email)}/topup`,
                        {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ amount: choice.amt }),
                        }
                      );
                      const result = await r.json();
                      if (r.ok && result.member) {
                        setCashierMemberData(result.member);
                        memberService.updateMember(matchedMember.email, {
                          balance: result.member.balance,
                        });
                        setCashierCashReceived((prev) => prev + 1);
                        setTimeout(() => setCashierCashReceived((prev) => prev - 1), 50);
                      } else {
                        alert(`⚠️ 儲值失敗：${result.error || '未知錯誤'}`);
                      }
                    } catch (err) {
                      alert(`⚠️ 網路錯誤，儲值未完成：${err}`);
                    }
                  }}
                  className="py-1.5 text-[10px] font-sans font-black border border-[#E5B453]/20 hover:border-[#E5B453] hover:bg-[#E5B453]/10 bg-zinc-900 text-white rounded-lg transition active:scale-95 cursor-pointer text-center"
                >
                  {choice.lbl}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
