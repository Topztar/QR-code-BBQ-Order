import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { memberService } from '../../../services/memberService';

export const SystemSanitizeCard: React.FC = () => {
  const [sanitizePin, setSanitizePin] = useState('');
  const [clearLocalMembers, setClearLocalMembers] = useState(false);
  const [sanitizeError, setSanitizeError] = useState<string | null>(null);
  const [sanitizeSuccess, setSanitizeSuccess] = useState<string | null>(null);
  const [sanitizeLoading, setSanitizeLoading] = useState(false);

  const handleSanitizeSystemData = async () => {
    setSanitizeError(null);
    setSanitizeSuccess(null);
    setSanitizeLoading(true);
    try {
      const pinToVerify = sanitizePin.trim();
      if (!pinToVerify) {
        setSanitizeError('請輸入員工解鎖 PIN 碼以確認執行安全簽核。');
        setSanitizeLoading(false);
        return;
      }

      const response = await apiFetch('/api/admin/clear-test-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinToVerify }),
      });

      const resData = await response.json();
      if (!response.ok) {
        setSanitizeError(resData.error || '清除測試數據失敗，請檢查安全 PIN 碼是否正確。');
        setSanitizeLoading(false);
        return;
      }

      if (clearLocalMembers) {
        memberService.clearAllMembers();
      }

      setSanitizeSuccess(
        '🎯 ' + (resData.message || '已成功清除系統內所有測試用歷史單據及暫存日誌！')
      );
      setSanitizePin('');

      setTimeout(() => {
        if (typeof window !== 'undefined') {
          window.location.reload();
        }
      }, 1500);
    } catch (err: any) {
      setSanitizeError('系統清洗失敗: ' + (err.message || err));
    } finally {
      setSanitizeLoading(false);
    }
  };

  return (
    <div className="bg-[#161616] border border-rose-500/20 rounded-xl p-5 space-y-4 font-sans text-left">
      <div className="border-b border-rose-500/10 pb-2">
        <span className="text-[10px] font-bold text-rose-500 tracking-widest block uppercase">
          資料清洗與測試單據重置 Sanitize Data
        </span>
        <h4 className="font-bold text-sm mt-0.5 text-white">
          刪除系統測試用歷史單據及暫存資料 System Data Sanitize
        </h4>
      </div>
      <div className="space-y-3.5 text-xs">
        <p className="text-[11px] text-zinc-400 leading-normal">
          此功能將永久刪除系統中預載的測試性歷史訂單單據、廚房出單日誌、以及庫存調整流水帳。重置後，系統將進入乾淨的初始運行狀態。
          <strong>此操作需要員工安全 PIN 碼，且無法撤銷！</strong>
        </p>

        <div className="space-y-1">
          <label className="text-zinc-400 block font-semibold">
            🔑 安全驗證：請輸入 6 位數員工安全 PIN 碼以授權：
          </label>
          <input
            type="password"
            maxLength={6}
            placeholder="請輸入解鎖 PIN"
            className="w-full bg-black border border-white/10 rounded-lg px-2.5 py-1.5 font-mono text-center tracking-widest text-[14px] text-white focus:outline-none focus:border-rose-500"
            value={sanitizePin}
            onChange={(e) => setSanitizePin(e.target.value.replace(/\D/g, ''))}
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="sanitize-members-checkbox"
            checked={clearLocalMembers}
            onChange={(e) => setClearLocalMembers(e.target.checked)}
            className="rounded bg-black border-white/10 text-rose-500 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
          />
          <label
            htmlFor="sanitize-members-checkbox"
            className="text-zinc-300 text-[11px] select-none cursor-pointer"
          >
            同時清空瀏覽器 LocalStorage 中的 Google 會員列表。
          </label>
        </div>

        {sanitizeError && (
          <div className="p-2 bg-rose-500/10 text-rose-400 text-[11px] font-bold rounded-lg border border-rose-500/20">
            ⚠️ {sanitizeError}
          </div>
        )}
        {sanitizeSuccess && (
          <div className="p-2 bg-emerald-500/10 text-emerald-400 text-[11px] font-bold rounded-lg border border-emerald-500/20">
            🎯 {sanitizeSuccess}
          </div>
        )}

        <button
          type="button"
          disabled={sanitizeLoading}
          onClick={handleSanitizeSystemData}
          className="w-full py-2 bg-rose-600 hover:bg-rose-500 text-white font-extrabold rounded-lg active:scale-95 cursor-pointer text-[12px] shadow-sm tracking-wide transition flex items-center justify-center gap-1.5 align-middle"
        >
          <Trash2 size={13} />
          <span>
            {sanitizeLoading ? '資料清除中...' : '🚨 確認清除所有測試單據及暫存日誌'}
          </span>
        </button>
      </div>
    </div>
  );
};
