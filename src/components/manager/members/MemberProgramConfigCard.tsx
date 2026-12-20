import React, { useState, useEffect } from 'react';
import { getLocalizedText } from '../../../utils/i18n';
import { apiFetch } from '../../../lib/api';

export interface MemberProgramConfigCardProps {
  tempPointsRatio: number;
  setTempPointsRatio: React.Dispatch<React.SetStateAction<number>>;
  tempVipThreshold: number;
  setTempVipThreshold: React.Dispatch<React.SetStateAction<number>>;
  tempVipDiscountRate: number;
  setTempVipDiscountRate: React.Dispatch<React.SetStateAction<number>>;
  tempEnablePointsDiscount: boolean;
  setTempEnablePointsDiscount: React.Dispatch<React.SetStateAction<boolean>>;
  tempPointsRedeemRate: number;
  setTempPointsRedeemRate: React.Dispatch<React.SetStateAction<number>>;
  memberRewards: any[];
  menuItems: any[];
  onUpdateMemberConfig?: () => Promise<void>;
}

const DEFAULT_REWARDS = [
  { id: 'rew-01', menuItemId: 'sk-02', cost: 900, enabled: true },
  { id: 'rew-02', menuItemId: 'vg-01', cost: 800, enabled: true },
  { id: 'rew-03', menuItemId: 'dr-01', cost: 1800, enabled: true },
  { id: 'rew-04', menuItemId: 'sw-01', cost: 900, enabled: true },
  { id: 'rew-05', menuItemId: 'ty-01', cost: 2600, enabled: true },
];

export const MemberProgramConfigCard: React.FC<MemberProgramConfigCardProps> = ({
  tempPointsRatio,
  setTempPointsRatio,
  tempVipThreshold,
  setTempVipThreshold,
  tempVipDiscountRate,
  setTempVipDiscountRate,
  tempEnablePointsDiscount,
  setTempEnablePointsDiscount,
  tempPointsRedeemRate,
  setTempPointsRedeemRate,
  memberRewards,
  menuItems,
  onUpdateMemberConfig,
}) => {
  const [tempRewards, setTempRewards] = useState<any[]>(() =>
    memberRewards && memberRewards.length > 0 ? memberRewards : DEFAULT_REWARDS
  );
  const [memberConfigSaveError, setMemberConfigSaveError] = useState<string | null>(null);
  const [memberConfigSaveSuccess, setMemberConfigSaveSuccess] = useState<string | null>(null);
  const [isSavingMemberConfig, setIsSavingMemberConfig] = useState<boolean>(false);

  useEffect(() => {
    if (memberRewards && memberRewards.length > 0) {
      setTempRewards(memberRewards);
    }
  }, [memberRewards]);

  const handleSaveMemberConfig = async () => {
    setIsSavingMemberConfig(true);
    setMemberConfigSaveError(null);
    setMemberConfigSaveSuccess(null);
    try {
      const response = await apiFetch('/api/settings/members-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pointsRatio: tempPointsRatio,
          vipThreshold: tempVipThreshold,
          vipDiscountRate: tempVipDiscountRate,
          enablePointsDiscount: tempEnablePointsDiscount,
          pointsRedeemRate: tempPointsRedeemRate,
          rewards: tempRewards,
        }),
      });
      if (response.ok) {
        setMemberConfigSaveSuccess('成功儲存會員點數級距與贈送品項設定！');
        if (onUpdateMemberConfig) {
          await onUpdateMemberConfig();
        }
      } else {
        const errText = await response.text();
        setMemberConfigSaveError(`儲存失敗: ${errText}`);
      }
    } catch (err: any) {
      setMemberConfigSaveError(`發生錯誤: ${err?.message || err}`);
    } finally {
      setIsSavingMemberConfig(false);
    }
  };

  return (
    <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4 font-sans text-left">
      <div className="border-b border-white/5 pb-2">
        <span className="text-[10px] font-bold text-[#E5B453] tracking-widest block uppercase">
          會員點數與贈品機制設定
        </span>
        <h4 className="font-bold text-sm mt-0.5">
          點數贈送調整與贈送品項自訂 Member Points &amp; Rewards Config
        </h4>
      </div>
      <div className="space-y-4 text-xs">
        {memberConfigSaveError && (
          <div className="p-2 bg-rose-500/10 text-rose-400 text-[11px] font-bold rounded-lg border border-rose-500/20">
            ⚠️ {memberConfigSaveError}
          </div>
        )}
        {memberConfigSaveSuccess && (
          <div className="p-2 bg-emerald-500/10 text-emerald-400 text-[11px] font-bold rounded-lg border border-emerald-500/20">
            🎯 {memberConfigSaveSuccess}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-zinc-400 block font-semibold">
            📈 消費積點比例：每消費多少元贈送 1 點會員積分？
          </label>
          <div className="flex items-center space-x-2">
            <span className="text-zinc-500 text-xs">每消費</span>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={tempPointsRatio}
              onChange={(e) =>
                setTempPointsRatio(Math.max(1, parseInt(e.target.value.replace(/\D/g, ''), 10) || 1))
              }
              className="w-24 bg-black border border-white/10 rounded-lg px-2.5 py-1 font-mono text-center text-white tracking-wide text-xs"
              placeholder="20"
            />
            <span className="text-zinc-400 text-xs">元，獲得 1 點</span>
          </div>
          <p className="text-[10px] text-zinc-500 italic">
            預設為 20 元 1 點，可自由調整為 10 元、50 元等任意大於 1 的正整數值。
          </p>
        </div>

        <div className="space-y-3 pt-3 border-t border-white/5">
          <label className="text-amber-400 block font-semibold text-xs uppercase tracking-wider flex items-center gap-1.5">
            <span>👑 VIP 貴賓自動升級門檻與專屬折扣 (VIP Auto-Upgrade &amp; Perks)</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-black/40 border border-amber-500/20 rounded-lg p-3">
            <div className="space-y-1">
              <span className="text-zinc-400 text-[11px] block font-semibold">
                VIP 升級門檻 (累積點數達到)
              </span>
              <div className="flex items-center space-x-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={tempVipThreshold}
                  onChange={(e) =>
                    setTempVipThreshold(Math.max(1, parseInt(e.target.value.replace(/\D/g, ''), 10) || 1))
                  }
                  className="w-28 bg-black border border-amber-500/30 rounded-lg px-2 py-1 font-mono text-center text-[#E5B453] font-bold text-xs"
                  placeholder="1000"
                />
                <span className="text-zinc-400 text-xs">點</span>
              </div>
              <p className="text-[10px] text-zinc-500">會員點數 ≥ 此門檻自動升級 VIP</p>
            </div>
            <div className="space-y-1">
              <span className="text-zinc-400 text-[11px] block font-semibold">VIP 專屬結帳折扣率</span>
              <div className="flex items-center space-x-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={Math.round(tempVipDiscountRate * 100)}
                  onChange={(e) => {
                    const val = Math.min(
                      100,
                      Math.max(10, parseInt(e.target.value.replace(/\D/g, ''), 10) || 90)
                    );
                    setTempVipDiscountRate(val / 100);
                  }}
                  className="w-24 bg-black border border-amber-500/30 rounded-lg px-2 py-1 font-mono text-center text-[#E5B453] font-bold text-xs"
                  placeholder="90"
                />
                <span className="text-zinc-400 text-xs">
                  % (等於{' '}
                  {Math.round(tempVipDiscountRate * 100) % 10 === 0
                    ? `${Math.round(tempVipDiscountRate * 100) / 10} 折`
                    : `${Math.round(tempVipDiscountRate * 100)} 折`}
                  )
                </span>
              </div>
              <p className="text-[10px] text-zinc-500">例: 90% 即結帳打 9 折 (享 10% OFF)</p>
            </div>
          </div>
        </div>

        <div className="space-y-3 pt-3 border-t border-white/5">
          <div className="flex items-center justify-between">
            <label className="text-blue-400 block font-semibold text-xs uppercase tracking-wider flex items-center gap-1.5">
              <span>🪙 結帳點數折抵現金設定 (Points-to-Cash Redemption)</span>
            </label>
            <label className="flex items-center space-x-1.5 cursor-pointer text-zinc-400 hover:text-white select-none">
              <input
                type="checkbox"
                checked={tempEnablePointsDiscount}
                onChange={(e) => setTempEnablePointsDiscount(e.target.checked)}
                className="rounded text-blue-500 bg-zinc-950 border-zinc-700 focus:ring-0 focus:ring-offset-0"
              />
              <span className="text-[11px] font-bold text-white">啟用點數折抵現金功能</span>
            </label>
          </div>

          {tempEnablePointsDiscount && (
            <div className="bg-black/40 border border-blue-500/20 rounded-lg p-3 space-y-1.5">
              <div className="flex items-center space-x-2">
                <span className="text-zinc-400 text-xs">每</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={tempPointsRedeemRate}
                  onChange={(e) =>
                    setTempPointsRedeemRate(
                      Math.max(1, parseInt(e.target.value.replace(/\D/g, ''), 10) || 1)
                    )
                  }
                  className="w-20 bg-black border border-blue-500/30 rounded-lg px-2 py-1 font-mono text-center text-blue-400 font-bold text-xs"
                  placeholder="1"
                />
                <span className="text-zinc-400 text-xs">點積分，可直接折抵消費金額 NT$ 1 元</span>
              </div>
              <p className="text-[10px] text-zinc-500">
                預設為 1 點折抵 NT$ 1 元。顧客/櫃檯結帳時可使用點數抵扣訂單金額。
              </p>
            </div>
          )}
        </div>

        <div className="space-y-3 pt-2 border-t border-white/5">
          <label className="text-zinc-400 block font-semibold text-xs uppercase tracking-wider">
            🎁 回饋贈餐品項與點數自訂
          </label>

          <div className="space-y-3">
            {tempRewards.map((reward, index) => (
              <div
                key={reward.id || `reward-${reward.name || index}`}
                className="bg-black/40 border border-white/5 rounded-lg p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-zinc-500 uppercase">
                    選項 {index + 1} ({reward.id})
                  </span>
                  <label className="flex items-center space-x-1.5 cursor-pointer text-zinc-400 hover:text-white select-none">
                    <input
                      type="checkbox"
                      checked={reward.enabled !== false}
                      onChange={(e) => {
                        const updated = [...tempRewards];
                        updated[index] = { ...updated[index], enabled: e.target.checked };
                        setTempRewards(updated);
                      }}
                      className="rounded text-[#E5B453] bg-zinc-950 border-zinc-700 focus:ring-0 focus:ring-offset-0"
                    />
                    <span className="text-[11px]">啟用此項贈品</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-0.5 text-left">
                    <span className="text-zinc-500 text-[10px] block">
                      對應單品餐點 Corresponding Item
                    </span>
                    <select
                      value={reward.menuItemId}
                      onChange={(e) => {
                        const updated = [...tempRewards];
                        const selectedId = e.target.value;
                        const matchItem = menuItems.find((m) => m.id === selectedId);
                        updated[index] = {
                          ...updated[index],
                          menuItemId: selectedId,
                          fallbackPrice: matchItem ? matchItem.price : 100,
                          fallbackName: matchItem
                            ? matchItem.name
                            : { zh: '贈送項目', en: 'Complimentary Item' },
                        };
                        setTempRewards(updated);
                      }}
                      className="w-full bg-black border border-white/10 rounded-lg px-2 py-1 text-xs text-white"
                    >
                      {menuItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {getLocalizedText(item.name, 'zh') || item.name} (NT$ {item.price})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-0.5 text-left">
                    <span className="text-zinc-500 text-[10px] block font-sans">
                      兌換所需點數 Reward Points Required
                    </span>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={reward.cost !== undefined ? reward.cost : 900}
                        onChange={(e) => {
                          const updated = [...tempRewards];
                          updated[index] = {
                            ...updated[index],
                            cost: Math.max(0, parseInt(e.target.value.replace(/\D/g, ''), 10) || 0),
                          };
                          setTempRewards(updated);
                        }}
                        className="w-full bg-black border border-white/10 rounded-lg pl-2 py-1 font-mono text-white text-xs"
                        placeholder="900"
                      />
                      <span className="absolute right-2 text-[10px] font-bold text-amber-500 block uppercase">
                        PTS
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveMemberConfig}
          disabled={isSavingMemberConfig}
          className="w-full py-2 bg-[#E5B453] hover:bg-amber-400 text-slate-900 font-extrabold rounded-lg active:scale-95 cursor-pointer text-xs shadow-md tracking-wide transition uppercase"
        >
          {isSavingMemberConfig ? '儲存中...' : '💾 儲存會員機制自訂設定 Save VIP Config'}
        </button>
      </div>
    </div>
  );
};
