import React, { useState, useEffect, useRef } from 'react';
import { ShieldCheck, ArrowLeft, KeyRound, AlertCircle, Clock } from 'lucide-react';
import { isValidStaffRole, type StaffRole } from '@sabay/shared';
import { sessionAuth } from '../lib/sessionAuth';
import { authenticateFirebaseCustomToken } from '../lib/firebase';

import { useSecureCooldown } from '../hooks/useSecureCooldown';

interface StaffLoginGateProps {
  onLoginSuccess: (role?: StaffRole) => void;
  onCancel: () => void;
  defaultRole?: StaffRole;
}

const ROLE_OPTIONS: Array<{ value: StaffRole; label: string; emoji: string }> = [
  { value: 'admin', label: '店長管理', emoji: '👑' },
  { value: 'cashier', label: '櫃檯收銀', emoji: '🛎️' },
  { value: 'kitchen', label: '後廚 KDS', emoji: '🍳' },
  { value: 'staff', label: '外場店員', emoji: '👤' },
];

// 🛡️ 迴圈熔斷器：監控 10 秒內之重複驗證失效次數
const RECENT_EXPIRY_WINDOW_MS = 10 * 1000;
const MAX_EXPIRY_EVENTS_THRESHOLD = 3;
let authExpiryTimestamps: number[] = [];

export const StaffLoginGate: React.FC<StaffLoginGateProps> = ({ onLoginSuccess, onCancel, defaultRole }) => {
  const [pin, setPin] = useState('');
  const [selectedRole, setSelectedRole] = useState<StaffRole>(() => {
    if (defaultRole && isValidStaffRole(defaultRole)) return defaultRole;
    if (typeof window !== 'undefined') {
      const path = window.location.pathname.toLowerCase();
      if (path.startsWith('/kitchen')) return 'kitchen';
      if (path.startsWith('/cashier')) return 'cashier';
    }
    return 'admin';
  });
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [hasManualInput, setHasManualInput] = useState(false);
  const isSubmittingRef = useRef(false);

  // 🛡️ 牆鐘時間倒數計時鉤子：抵禦 iOS WebKit 背景節流凍結
  const { remainingSeconds: cooldownSeconds, triggerCooldown } = useSecureCooldown('sabay_staff_lock_until');

  // 1. 掛載時強制清除任何殘留憑證，徹底封鎖任何自動靜默登入
  useEffect(() => {
    sessionAuth.clear();

    const handleAuthExpiredEvent = () => {
      const now = Date.now();
      authExpiryTimestamps = authExpiryTimestamps.filter(t => now - t < RECENT_EXPIRY_WINDOW_MS);
      authExpiryTimestamps.push(now);

      if (authExpiryTimestamps.length >= MAX_EXPIRY_EVENTS_THRESHOLD) {
        console.warn('[StaffLoginGate] Circuit breaker triggered: too many rapid auth expiry events. Activating 10s cooldown.');
        triggerCooldown(10);
      }
    };

    window.addEventListener('sabay_auth_expired', handleAuthExpiredEvent);
    return () => {
      window.removeEventListener('sabay_auth_expired', handleAuthExpiredEvent);
    };
  }, [triggerCooldown]);

  const handleNumberClick = (num: string) => {
    if (cooldownSeconds > 0) return;
    if (pin.length < 6) {
      setHasManualInput(true);
      setPin(prev => prev + num);
      setErrorMessage('');
    }
  };

  const handleBackspace = () => {
    if (cooldownSeconds > 0) return;
    setPin(prev => prev.slice(0, -1));
    setErrorMessage('');
  };

  const handleClear = () => {
    setPin('');
    setErrorMessage('');
    setHasManualInput(false);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!hasManualInput || pin.length < 6 || loading || isVerifying || cooldownSeconds > 0 || isSubmittingRef.current) {
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setIsVerifying(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/staff/pin/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pin,
          role: selectedRole,
          deviceId: sessionAuth.getDeviceId(),
          tabId: sessionAuth.getTabId(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.access_token) {
        const resolvedRole: StaffRole = isValidStaffRole(data?.role) ? data.role : selectedRole;
        sessionAuth.setToken(data.access_token, resolvedRole);
        if (data?.firebase_custom_token) {
          await authenticateFirebaseCustomToken(data.firebase_custom_token);
        }
        onLoginSuccess(resolvedRole);
      } else {
        if (res.status === 429 && (data?.locked || data?.remainingMinutes)) {
          const lockSeconds = Math.max(10, (Number(data.remainingMinutes) || 1) * 60);
          triggerCooldown(lockSeconds);
        }
        setErrorMessage(data?.error || '解鎖金鑰錯誤！(請輸入正確的 6 位數金鑰)');
        setPin('');
        setHasManualInput(false);
      }
    } catch (err) {
      console.error('[Verify error]', err);
      setErrorMessage('網路連線或伺服器驗證失敗，請稍後再試');
      setPin('');
      setHasManualInput(false);
    } finally {
      setLoading(false);
      setIsVerifying(false);
      isSubmittingRef.current = false;
    }
  };

  const handleCancelNavigation = () => {
    try {
      window.history.replaceState({}, '', '/');
    } catch {}
    onCancel();
  };

  return (
    <div className="max-w-md mx-auto mt-28 mb-10 bg-[#161616] border border-white/10 rounded-3xl overflow-hidden shadow-2xl p-5 text-center text-white" id="secure-gate-container">
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          id="staff-gate-return-btn"
          onClick={handleCancelNavigation}
          className="flex items-center space-x-1 text-xs text-white/55 hover:text-white transition cursor-pointer"
        >
          <ArrowLeft size={14} />
          <span>返回點餐前台</span>
        </button>
        <span className="text-[10px] uppercase font-bold text-[#E5B453] bg-[#E5B453]/10 border border-[#E5B453]/25 px-2.5 py-0.5 rounded-full">
          Staff Only Gate
        </span>
      </div>

      <div className="space-y-1.5 mb-4">
        <div className="w-10 h-10 bg-[#E5B453]/10 mx-auto rounded-xl flex items-center justify-center text-[#E5B453]">
          <KeyRound size={20} className="animate-pulse" />
        </div>
        <h3 className="text-base font-bold font-serif text-[#E5B453]">經營管理後台登入</h3>
        <p className="text-[11px] text-white/50 leading-relaxed max-w-xs mx-auto">
          此區域為餐飲管理、廚房配單及數據庫存後端。請輸入 6 位數員工金鑰以完成安全驗證。
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        {/* 多角色選擇器（若輸入角色專屬 PIN，後端將以該 PIN 對應角色為準） */}
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="選擇登入角色">
          {ROLE_OPTIONS.map((opt) => {
            const active = selectedRole === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                id={`role-select-${opt.value}`}
                aria-checked={active}
                role="radio"
                disabled={loading || isVerifying || cooldownSeconds > 0}
                onClick={() => setSelectedRole(opt.value)}
                className={`py-1.5 px-1 rounded-xl text-[11px] font-bold transition cursor-pointer border ${
                  active
                    ? 'bg-[#E5B453]/20 border-[#E5B453] text-[#E5B453]'
                    : 'bg-white/5 border-white/10 text-white/55 hover:text-white hover:bg-white/10'
                }`}
              >
                <span className="block text-sm leading-none mb-0.5">{opt.emoji}</span>
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Dots representing passcode */}
        <div className="flex justify-center space-x-3.5 py-1.5" role="status" aria-label={`已輸入 ${pin.length} 位密碼`}>
          {[0, 1, 2, 3, 4, 5].map(i => (
            <div
              key={i}
              className={`w-3 h-3 rounded-full border-2 transition-all duration-150 ${
                pin.length > i
                  ? 'bg-[#E5B453] border-[#E5B453] scale-110'
                  : 'bg-transparent border-white/20'
              }`}
            />
          ))}
        </div>

        {/* 🛡️ 視覺層級：熔斷器冷卻提示優先於一般錯誤，杜絕雙重衝突訊息困擾 */}
        {cooldownSeconds > 0 ? (
          <div className="bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs py-2 px-3 rounded-xl flex items-center justify-center space-x-2">
            <Clock size={14} className="shrink-0 animate-spin" />
            <span>驗證重試過於頻繁，系統保護中。請稍候 {cooldownSeconds} 秒再輸入。</span>
          </div>
        ) : errorMessage ? (
          <div className="bg-red-500/15 border border-red-500/20 text-red-400 text-[11px] py-1.5 px-3 rounded-xl flex items-center justify-center space-x-1.5 animate-bounce">
            <AlertCircle size={13} className="shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {/* Pin Numeric Pad with iOS WebKit gesture hardening */}
        <div className="grid grid-cols-3 gap-2 max-w-[260px] mx-auto py-1">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(num => (
            <button
              key={num}
              type="button"
              id={`pinpad-${num}`}
              aria-label={num}
              style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
              disabled={loading || isVerifying || cooldownSeconds > 0}
              onClick={() => handleNumberClick(num)}
              className="bg-white/5 hover:bg-white/10 active:bg-white/15 h-12 rounded-2xl text-lg font-bold font-mono transition cursor-pointer select-none disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            id="pinpad-clear"
            aria-label="清除密碼"
            style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
            disabled={loading || isVerifying || cooldownSeconds > 0}
            onClick={handleClear}
            className="text-xs text-white/45 bg-white/2 hover:bg-white/5 rounded-2xl hover:text-white font-semibold cursor-pointer transition select-none disabled:opacity-40 disabled:cursor-not-allowed"
          >
            清除
          </button>
          <button
            type="button"
            id="pinpad-0"
            aria-label="0"
            style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
            disabled={loading || isVerifying || cooldownSeconds > 0}
            onClick={() => handleNumberClick('0')}
            className="bg-white/5 hover:bg-white/10 active:bg-white/15 h-12 rounded-2xl text-lg font-bold font-mono transition cursor-pointer select-none disabled:opacity-40 disabled:cursor-not-allowed"
          >
            0
          </button>
          <button
            type="button"
            id="pinpad-back"
            aria-label="刪除最後一位密碼"
            style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
            disabled={loading || isVerifying || cooldownSeconds > 0}
            onClick={handleBackspace}
            className="text-xs text-white/45 bg-white/2 hover:bg-white/5 rounded-2xl hover:text-white font-semibold cursor-pointer transition select-none disabled:opacity-40 disabled:cursor-not-allowed"
          >
            刪除
          </button>
        </div>

        <button
          type="submit"
          disabled={pin.length < 6 || !hasManualInput || loading || isVerifying || cooldownSeconds > 0}
          id="pin-submit-button"
          style={{ touchAction: 'manipulation' }}
          className={`w-full font-bold py-3 px-6 rounded-2xl transition-all duration-150 flex items-center justify-center space-x-1.5 cursor-pointer text-xs ${
            pin.length === 6 && hasManualInput && !loading && !isVerifying && cooldownSeconds === 0
              ? 'bg-[#E5B453] text-[#0F0F0F] font-black'
              : 'bg-white/5 text-white/30 border border-white/5 cursor-not-allowed'
          }`}
        >
          <ShieldCheck size={14} />
          <span>{loading || isVerifying ? '驗證中...' : '解鎖進入後台系統'}</span>
        </button>
      </form>
    </div>
  );
};
