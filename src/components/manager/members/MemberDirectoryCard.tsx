import React from 'react';
import { Coins, Plus } from 'lucide-react';
import { TableVirtuoso } from 'react-virtuoso';
import { getMaskedEmail } from '../ManagerDashboardUtils';
import { isVipMember } from '../../../types/points';

export interface MemberDirectoryCardProps {
  membersList: any[];
  setAddMemberModalOpen: (open: boolean) => void;
  handleAdjustPoints: (email: string) => void;
  handleDeleteMember: (email: string) => void;
  vipThreshold: number;
  vipDiscountRate: number;
  enablePointsDiscount: boolean;
  pointsRedeemRate: number;
}

export const MemberDirectoryCard: React.FC<MemberDirectoryCardProps> = ({
  membersList,
  setAddMemberModalOpen,
  handleAdjustPoints,
  handleDeleteMember,
  vipThreshold,
  vipDiscountRate,
  enablePointsDiscount,
  pointsRedeemRate,
}) => {
  return (
    <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/5 pb-3">
        <div className="flex items-center space-x-2">
          <Coins className="text-[#E5B453] shrink-0" size={17} />
          <div>
            <h4 className="font-bold text-sm text-white font-serif tracking-wide">
              店內顧客會員與儲值金系統 (Store Member &amp; Balance System)
            </h4>
            <p className="text-white/40 text-xs">
              詳實登錄實體貴賓與儲值金會員記錄。收銀員可在結算時手動輸入儲值、扣款或調整點數。
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setAddMemberModalOpen(true)}
          className="self-start sm:self-center bg-[#E5B453] hover:bg-[#d6a546] text-black font-extrabold px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 transition active:scale-95 text-xs cursor-pointer shadow-md shadow-[#E5B453]/10"
        >
          <Plus size={14} />
          <span>新增顧客會員 Add Member</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-black/30 border border-white/5 rounded-xl p-4">
          <span className="text-[10px] text-zinc-500 font-bold tracking-widest uppercase block mb-1">
            已核定會員
          </span>
          <p className="text-2xl font-black text-white font-mono leading-none">
            {membersList.length}{' '}
            <span className="text-xs font-semibold text-zinc-400 font-sans">位</span>
          </p>
        </div>
        <div className="bg-black/30 border border-amber-500/20 bg-amber-500/5 rounded-xl p-4">
          <span className="text-[10px] text-[#E5B453] font-bold tracking-widest uppercase block mb-1">
            👑 VIP 貴賓人數
          </span>
          <p className="text-2xl font-black text-[#E5B453] font-mono leading-none">
            {membersList.filter((m) => isVipMember(m.points, vipThreshold)).length}{' '}
            <span className="text-xs font-semibold text-amber-300 font-sans">
              位 (滿 {vipThreshold} 點)
            </span>
          </p>
        </div>
        <div className="bg-black/30 border border-white/5 rounded-xl p-4">
          <span className="text-[10px] text-zinc-500 font-bold tracking-widest uppercase block mb-1">
            累存流通點數
          </span>
          <p className="text-2xl font-black text-amber-400 font-mono leading-none">
            {membersList.reduce((acc, cur) => acc + (cur.points || 0), 0).toLocaleString()}{' '}
            <span className="text-xs font-semibold text-zinc-400 font-sans">點</span>
          </p>
        </div>
        <div className="bg-black/30 border border-white/5 rounded-xl p-4">
          <span className="text-[10px] text-zinc-500 font-bold tracking-widest uppercase block mb-1">
            點數折抵現金匯率
          </span>
          <p className="text-2xl font-black text-blue-400 font-mono leading-none">
            {enablePointsDiscount ? `每 ${pointsRedeemRate || 1} 點` : '未開啟'}{' '}
            <span className="text-xs font-semibold text-zinc-400 font-sans">
              {enablePointsDiscount ? '折抵 NT$ 1 元' : ''}
            </span>
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-white/5 bg-black/20">
        <TableVirtuoso
          data={membersList}
          style={{ height: '500px' }}
          components={{
            Table: (props) => <table {...props} className="w-full text-xs text-left text-zinc-300" />,
            TableHead: React.forwardRef((props, ref) => <thead {...props} ref={ref} />),
            TableRow: (props) => <tr {...props} className="hover:bg-white/[2%] border-b border-white/5" />,
            TableBody: React.forwardRef((props, ref) => (
              <tbody {...props} ref={ref} className="divide-y divide-white/5" />
            )),
          }}
          fixedHeaderContent={() => (
            <tr className="bg-[#1a1a1a] text-white/50 border-b border-white/5 shadow-md">
              <th className="py-3 px-4 text-[10px] uppercase font-bold tracking-wider">成員頭像/名稱</th>
              <th className="py-3 px-4 text-[10px] uppercase font-bold tracking-wider">綁定電子郵箱 Email</th>
              <th className="py-3 px-4 text-[10px] uppercase font-bold tracking-wider text-center">登載註冊時間</th>
              <th className="py-3 px-4 text-[10px] uppercase font-bold tracking-wider text-right">當前統計儲值點數</th>
              <th className="py-3 px-4 text-[10px] uppercase font-bold tracking-wider text-center">手動消點累點變更</th>
            </tr>
          )}
          itemContent={(_index, m) => (
            <>
              <td className="py-3.5 px-4 flex items-center space-x-3 text-white font-bold">
                <img
                  src={m.avatar}
                  alt="member-avatar"
                  className="w-8 h-8 rounded-full border border-blue-500/20 object-cover"
                  referrerPolicy="no-referrer"
                />
                <div className="flex flex-col text-left">
                  <div className="flex items-center gap-1.5">
                    <span>{m.name}</span>
                    {isVipMember(m.points, vipThreshold) ? (
                      <span className="bg-amber-500/20 text-[#E5B453] border border-amber-500/40 text-[9px] font-black px-1.5 py-0.2 rounded-full">
                        👑 VIP 貴賓 ({Math.round(vipDiscountRate * 100)}% 結帳)
                      </span>
                    ) : (
                      <span className="bg-zinc-800 text-zinc-400 text-[9px] font-normal px-1.5 py-0.2 rounded-full">
                        一般會員
                      </span>
                    )}
                  </div>
                </div>
              </td>
              <td className="py-3.5 px-4 font-mono text-zinc-400">{getMaskedEmail(m.email)}</td>
              <td className="py-3.5 px-4 text-center font-mono text-zinc-500">{m.joinedAt || '2026-06-01'}</td>
              <td className="py-3.5 px-4 text-right font-mono text-amber-400 font-black text-sm">
                {(m.points || 0).toLocaleString()} 點
              </td>
              <td className="py-3.5 px-4 text-center">
                <div className="flex justify-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => handleAdjustPoints(m.email)}
                    className="bg-blue-600/10 hover:bg-blue-600/20 border border-blue-500/20 text-blue-400 px-2.5 py-1 rounded transition text-[10px] cursor-pointer"
                  >
                    加減消點
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteMember(m.email)}
                    className="bg-rose-600/10 hover:bg-rose-600/20 border border-rose-500/20 text-rose-450 rounded transition text-[10px] cursor-pointer"
                  >
                    移除帳戶
                  </button>
                </div>
              </td>
            </>
          )}
        />
      </div>
    </div>
  );
};
