import React, { useState } from 'react';
import { apiFetch } from '../../../lib/api';

export const StaffPinCard: React.FC = () => {
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [pinChangeError, setPinChangeError] = useState<string | null>(null);
  const [pinChangeSuccess, setPinChangeSuccess] = useState<string | null>(null);
  const [pinChangeLoading, setPinChangeLoading] = useState(false);

  const handlePinChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinChangeError(null);
    setPinChangeSuccess(null);
    if (newPinInput !== confirmPinInput) {
      setPinChangeError('兩次輸入的新金鑰不一致！');
      return;
    }
    if (!/^\d{6}$/.test(newPinInput)) {
      setPinChangeError('新金鑰必須為 6 位半形數字！');
      return;
    }
    setPinChangeLoading(true);
    try {
      const res = await apiFetch('/api/staff/pin', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPin: currentPinInput, newPin: newPinInput }),
      });
      const data = await res.json();
      if (res.ok) {
        setPinChangeSuccess('🎉 員工解鎖金鑰變更成功！');
        setCurrentPinInput('');
        setNewPinInput('');
        setConfirmPinInput('');
      } else {
        setPinChangeError(data.error || '金鑰更新失敗');
      }
    } catch (_err) {
      setPinChangeError('與伺服器連線或程序異常！');
    } finally {
      setPinChangeLoading(false);
    }
  };

  return (
    <div id="pincode-changer-card" className="bg-[#161616] border border-white/10 rounded-xl p-4 space-y-2.5 text-left">
      <div className="border-b border-white/5 pb-1.5">
        <span className="text-[10px] font-bold text-[#E5B453] tracking-widest block uppercase">
          安全鑰控制與系統加密安全
        </span>
        <h4 className="font-bold text-xs mt-0.5">變更 6 位數員工解鎖金鑰 PIN Changer</h4>
      </div>
      <form onSubmit={handlePinChangeSubmit} className="space-y-2 text-[11px]">
        {pinChangeError && (
          <div className="p-1.5 bg-rose-500/10 text-rose-400 text-[10px] font-bold rounded-lg">
            ⚠️ {pinChangeError}
          </div>
        )}
        {pinChangeSuccess && (
          <div className="p-1.5 bg-emerald-500/10 text-emerald-400 text-[10px] font-bold rounded-lg">
            🎯 {pinChangeSuccess}
          </div>
        )}
        <div className="space-y-0.5">
          <label className="text-zinc-500 block text-[10px]">目前解鎖金鑰 Current PIN</label>
          <input
            id="current-pincode-input"
            type="password"
            required
            maxLength={6}
            pattern="\d{6}"
            value={currentPinInput}
            onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, ''))}
            className="w-full bg-black border border-white/10 rounded-lg px-2 py-1 font-mono text-center tracking-widest text-[13px] text-white"
            placeholder="輸入目前 6 碼"
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-0.5">
            <label className="text-zinc-500 block text-[10px]">新 PIN-Key</label>
            <input
              id="new-pincode-input"
              type="password"
              required
              maxLength={6}
              pattern="\d{6}"
              value={newPinInput}
              onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
              className="w-full bg-black border border-white/10 rounded-lg px-2 py-1 font-mono text-center tracking-widest text-[13px] text-white"
              placeholder="全新 6 碼"
            />
          </div>
          <div className="space-y-0.5">
            <label className="text-zinc-500 block text-[10px]">對校新 Key</label>
            <input
              id="confirm-pincode-input"
              type="password"
              required
              maxLength={6}
              pattern="\d{6}"
              value={confirmPinInput}
              onChange={(e) => setConfirmPinInput(e.target.value.replace(/\D/g, ''))}
              className="w-full bg-black border border-white/10 rounded-lg px-2 py-1 font-mono text-center tracking-widest text-[13px] text-white"
              placeholder="確認新 6 碼"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={pinChangeLoading}
          className="w-full py-1.5 mt-1 bg-[#E5B453] hover:bg-amber-400 text-slate-900 font-extrabold rounded-lg active:scale-95 cursor-pointer text-[11px] shadow-sm tracking-wide transition"
        >
          {pinChangeLoading ? '執行中...' : '💾 確認變更解鎖 PIN'}
        </button>
      </form>
    </div>
  );
};
