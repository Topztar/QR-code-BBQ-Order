import React from 'react';
import { canStaffRoleAccessTab, type StaffRole } from '@sabay/shared';
import { Language } from '../../types';
import { TRANSLATIONS } from '../../data';
import { LanguageSelector } from '../LanguageSelector';
import {
  ChefHat,
  Smartphone,
  BarChart3,
  UtensilsCrossed,
  LogOut,
  Eye,
  EyeOff,
  Coins,
  Monitor,
} from 'lucide-react';

export type AdminSubTab =
  | 'stats'
  | 'orders'
  | 'inventory'
  | 'menu'
  | 'members'
  | 'cashier'
  | 'printer'
  | 'options'
  | 'notifications'
  | 'eod'
  | 'terminal';

export interface AppNavbarProps {
  activeTab: 'customer' | 'kitchen' | 'admin' | 'cashier';
  adminSubTab: AdminSubTab | undefined;
  isAtStaffPath: boolean;
  isStaff: boolean;
  staffRole?: StaffRole;
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  onStaffTabSwitch: (
    targetPath: string,
    targetTab: 'kitchen' | 'admin' | 'cashier' | 'customer',
    subTab?: AdminSubTab
  ) => void;
  onStaffLogout: () => void;
  systemVersion: string;
  showContactDetails: boolean;
  setShowContactDetails: (val: boolean) => void;
}

const ROLE_BADGE_LABELS: Record<StaffRole, string> = {
  admin: '👑 店長',
  cashier: '🛎️ 收銀',
  kitchen: '🍳 後廚',
  staff: '👤 店員',
};

export const AppNavbar: React.FC<AppNavbarProps> = ({
  activeTab,
  adminSubTab,
  isAtStaffPath,
  isStaff,
  staffRole = 'admin',
  lang,
  onLanguageChange,
  onStaffTabSwitch,
  onStaffLogout,
  systemVersion,
  showContactDetails,
  setShowContactDetails,
}) => {
  return (
    <>
      {/* 1. COMPREHENSIVE NAVBAR */}
      <nav className="bg-[#161616] border-b border-white/10 text-white shrink-0 sticky top-0 z-40 transition-colors shadow-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-18">
            {/* Logo area */}
            <div className="flex items-center space-x-2 sm:space-x-3 text-left min-w-0 flex-1 sm:flex-none">
              <div className="bg-[#E5B453] text-[#0F0F0F] p-1.5 sm:p-2 rounded-xl flex items-center justify-center shadow-md shadow-[#E5B453]/15 shrink-0">
                <UtensilsCrossed size={15} className="rotate-45 sm:size-[18px]" />
              </div>
              <div className="min-w-0">
                <h1 className="text-[10px] min-[360px]:text-[11px] min-[395px]:text-xs sm:text-sm md:text-base font-bold sm:tracking-widest font-serif flex items-center text-[#E5B453]">
                  <span className="block whitespace-normal break-words leading-tight max-w-[120px] min-[360px]:max-w-[150px] min-[395px]:max-w-[180px] sm:max-w-none">
                    {isAtStaffPath
                      ? '沙貝泰式燒烤 經營管理中心'
                      : (lang === 'zh'
                          ? '沙貝燒烤'
                          : (TRANSLATIONS.sabayBBQ?.[lang] || 'Sabay BBQ'))}
                  </span>
                </h1>
                <span className="text-[10px] text-white/50 hidden sm:block font-sans tracking-wide truncate">
                  {isAtStaffPath
                    ? '🛡️ 員工專屬隔離安全驗證終端 (Autonomous Admin Terminal)'
                    : '桃園市大園區高鐵北路二段198號1樓 · 電話: 0966626408'}
                </span>
              </div>
            </div>

            {/* Viewport switch tabs — visible whenever staff is logged in, regardless of current tab */}
            <div className="hidden lg:flex items-center space-x-2">
              {isStaff ? (
                <div className="flex bg-white/5 p-1 rounded-2xl border border-white/10 space-x-1 overflow-x-hidden shrink-0" id="desktop-tab-selector">
                  <span
                    id="staff-role-badge"
                    className="flex items-center px-2.5 py-1.5 rounded-xl text-[11px] font-black bg-[#E5B453]/15 text-[#E5B453] border border-[#E5B453]/30 whitespace-nowrap"
                  >
                    {ROLE_BADGE_LABELS[staffRole] || '👑 店長'}
                  </span>
                  {canStaffRoleAccessTab(staffRole, 'cashier') && (
                    <button
                      id="tab-btn-cashier-main"
                      onClick={() => onStaffTabSwitch('/cashier', 'cashier', 'cashier')}
                      className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
                        activeTab === 'cashier'
                          ? 'bg-[#E5B453] text-[#0F0F0F] shadow-md shadow-[#E5B453]/15'
                          : 'text-white/50 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <Coins size={14} />
                      <span className="whitespace-nowrap">🛎️ 櫃檯收銀台 <kbd className="ml-1 bg-black/30 text-[10px] px-1 py-0.5 rounded border border-white/10">Ctrl+1</kbd></span>
                    </button>
                  )}

                  {canStaffRoleAccessTab(staffRole, 'kitchen') && (
                    <button
                      id="tab-btn-kitchen"
                      onClick={() => onStaffTabSwitch('/kitchen', 'kitchen')}
                      className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
                        activeTab === 'kitchen'
                          ? 'bg-[#E5B453] text-[#0F0F0F] shadow-md shadow-[#E5B453]/15'
                          : 'text-white/50 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <ChefHat size={14} />
                      <span className="whitespace-nowrap">🍳 廚房監控 (KDS) <kbd className="ml-1 bg-black/30 text-[10px] px-1 py-0.5 rounded border border-white/10">Ctrl+2</kbd></span>
                    </button>
                  )}

                  {canStaffRoleAccessTab(staffRole, 'admin') && (
                    <button
                      id="tab-btn-admin"
                      onClick={() => onStaffTabSwitch('/admin?tab=stats', 'admin', 'stats')}
                      className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
                        activeTab === 'admin'
                          ? 'bg-[#E5B453] text-[#0F0F0F] shadow-md shadow-[#E5B453]/15'
                          : 'text-white/50 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <BarChart3 size={14} />
                      <span className="whitespace-nowrap">📊 經營分析與上架 <kbd className="ml-1 bg-black/30 text-[10px] px-1 py-0.5 rounded border border-white/10">Ctrl+3</kbd></span>
                    </button>
                  )}

                  <button
                    id="tab-btn-customer-from-staff"
                    onClick={() => onStaffTabSwitch('/', 'customer')}
                    className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl cursor-pointer transition text-xs font-black whitespace-nowrap ${
                      activeTab === 'customer'
                        ? 'bg-[#E5B453] text-[#0F0F0F] shadow-md shadow-[#E5B453]/15'
                        : 'text-white/50 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Smartphone size={14} />
                    <span className="whitespace-nowrap">📱 顧客前台 <kbd className="ml-1 bg-black/30 text-[10px] px-1 py-0.5 rounded border border-white/10">Ctrl+4</kbd></span>
                  </button>

                  {canStaffRoleAccessTab(staffRole, 'admin') && (
                    <button
                      id="tab-btn-eod-main"
                      onClick={() => onStaffTabSwitch('/admin?tab=eod', 'admin', 'eod')}
                      className={`flex items-center space-x-1 px-3.5 py-2 font-black text-xs rounded-xl cursor-pointer transition ml-1 shrink-0 whitespace-nowrap ${
                        activeTab === 'admin' && adminSubTab === 'eod'
                          ? 'bg-[#E5B453] text-[#0F0F0F] shadow-md shadow-[#E5B453]/15'
                          : 'text-amber-500 bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/25'
                      }`}
                    >
                      <span className="text-sm select-none">🏁</span>
                      <span className="whitespace-nowrap">每日關帳結算 <kbd className="ml-1 bg-black/30 text-[10px] px-1 py-0.5 rounded border border-amber-500/30">Ctrl+5</kbd></span>
                    </button>
                  )}

                  {canStaffRoleAccessTab(staffRole, 'cashier') && (
                    <button
                      id="tab-btn-cashier-nav-right"
                      onClick={() => onStaffTabSwitch('/cashier', 'cashier', 'cashier')}
                      className={`flex items-center space-x-1 px-3.5 py-2 font-black text-xs rounded-xl cursor-pointer transition ml-1 shrink-0 whitespace-nowrap ${
                        activeTab === 'cashier'
                          ? 'bg-[#E5B453] text-[#0F0F0F] shadow-md shadow-[#E5B453]/15'
                          : 'text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/25 animate-pulse'
                      }`}
                    >
                      <Coins size={13} />
                      <span className="whitespace-nowrap">現正收銀結帳 Terminal</span>
                    </button>
                  )}

                  <button
                    id="tab-btn-logout-staff"
                    onClick={onStaffLogout}
                    className="flex items-center space-x-1 px-3.5 py-2 text-rose-400 hover:text-rose-300 font-bold text-xs hover:bg-white/5 rounded-xl cursor-pointer transition ml-1 whitespace-nowrap"
                  >
                    <LogOut size={13} />
                    <span className="whitespace-nowrap">員工登出</span>
                  </button>
                </div>
              ) : isAtStaffPath ? (
                <div className="flex items-center space-x-2 text-xs text-[#E5B453]/80 bg-[#E5B453]/5 border border-[#E5B453]/10 px-3.5 py-1.5 rounded-xl font-bold font-mono">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>SECURE AUTH PORTAL MODE</span>
                </div>
              ) : null}
            </div>

            {/* Language Selector */}
            <div className="flex items-center space-x-3">
              <LanguageSelector currentLang={lang} onLanguageChange={onLanguageChange} />
            </div>
          </div>
        </div>
      </nav>

      {/* Contact Info Reveal Bar */}
      {!isAtStaffPath && (
        <div className="bg-[#121212] border-b border-white/5 py-1.5 px-4" id="contact-info-reveal-bar">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-center space-x-2 text-white/35 text-[11px] font-sans font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E5B453]/80 animate-pulse" />
              <span>沙貝餐飲聯盟店鋪資訊 Branch & Contact</span>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 flex-1">
              <div className="min-h-6 flex items-center">
                {showContactDetails ? (
                  <div className="text-white/90 text-xs font-medium">
                    System version: {systemVersion}
                  </div>
                ) : (
                  <span className="text-[10px] text-white/20 italic font-mono tracking-widest bg-black/10 px-2 py-0.5 rounded">
                    •••• 聯絡細節與物理地址已安全隱蔽 ••••
                  </span>
                )}
              </div>

              <button
                type="button"
                id="toggle-contact-reveal-btn"
                onClick={() => setShowContactDetails(!showContactDetails)}
                className="flex items-center space-x-1 px-2.5 py-1 text-[10px] font-black uppercase text-[#E5B453] hover:text-[#f3cd78] hover:bg-white/5 bg-white/2 rounded-lg border border-[#E5B453]/25 transition cursor-pointer active:scale-95 shrink-0"
              >
                {showContactDetails ? (
                  <>
                    <EyeOff size={10.5} />
                    <span>隱藏隱私 Hide Info</span>
                  </>
                ) : (
                  <>
                    <Eye size={10.5} />
                    <span>Version</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Sticky Tab selectors — visible whenever staff is logged in, regardless of current tab */}
      {isStaff && (
        <div className="lg:hidden bg-[#121212] border-b border-white/10 p-2 flex justify-around sticky top-18 z-30 shadow-md" id="mobile-tab-selector">
          <button
            id="m-tab-btn-terminal"
            onClick={() => onStaffTabSwitch('/admin?tab=terminal', 'admin', 'terminal')}
            className={`flex-1 py-1.5 text-center text-[10px] font-bold transition flex flex-col items-center gap-1 cursor-pointer ${
              activeTab === 'admin' && adminSubTab === 'terminal' ? 'text-[#E5B453]' : 'text-white/40'
            }`}
          >
            <Monitor size={15} />
            <span>點餐終端</span>
          </button>

          <button
            id="m-tab-btn-cashier"
            onClick={() => onStaffTabSwitch('/cashier', 'cashier', 'cashier')}
            className={`flex-1 py-1.5 text-center text-[10px] font-bold transition flex flex-col items-center gap-1 cursor-pointer ${
              activeTab === 'cashier' ? 'text-[#E5B453]' : 'text-white/40'
            }`}
          >
            <Coins size={15} />
            <span>櫃檯收銀</span>
          </button>

          <button
            id="m-tab-btn-kitchen"
            onClick={() => onStaffTabSwitch('/kitchen', 'kitchen')}
            className={`flex-1 py-1.5 text-center text-[10px] font-bold transition flex flex-col items-center gap-1 cursor-pointer ${
              activeTab === 'kitchen' ? 'text-[#E5B453]' : 'text-white/40'
            }`}
          >
            <ChefHat size={15} />
            <span>廚房 KDS</span>
          </button>

          <button
            id="m-tab-btn-admin"
            onClick={() => onStaffTabSwitch('/admin?tab=stats', 'admin', 'stats')}
            className={`flex-1 py-1.5 text-center text-[10px] font-bold transition flex flex-col items-center gap-1 cursor-pointer ${
              activeTab === 'admin' && adminSubTab !== 'eod' && adminSubTab !== 'terminal' ? 'text-[#E5B453]' : 'text-white/40'
            }`}
          >
            <BarChart3 size={15} />
            <span>數據庫存</span>
          </button>

          <button
            id="m-tab-btn-eod"
            onClick={() => onStaffTabSwitch('/admin?tab=eod', 'admin', 'eod')}
            className={`flex-1 py-1.5 text-center text-[10px] font-bold transition flex flex-col items-center gap-1 cursor-pointer ${
              activeTab === 'admin' && adminSubTab === 'eod' ? 'text-[#E5B453]' : 'text-white/40'
            }`}
          >
            <span className="text-sm select-none leading-none h-[15px] flex items-center">🏁</span>
            <span>每日結帳</span>
          </button>

          <button
            id="m-tab-btn-customer"
            onClick={() => onStaffTabSwitch('/', 'customer')}
            className={`flex-1 py-1.5 text-center text-[10px] font-bold transition flex flex-col items-center gap-1 cursor-pointer ${
              activeTab === 'customer' ? 'text-[#E5B453]' : 'text-white/40'
            }`}
          >
            <Smartphone size={15} />
            <span>顧客前台</span>
          </button>

          <button
            onClick={onStaffLogout}
            className="flex-1 py-1.5 text-center text-[10px] text-rose-400 font-bold flex flex-col items-center gap-1 cursor-pointer"
          >
            <LogOut size={15} />
            <span>登出員工</span>
          </button>
        </div>
      )}
    </>
  );
};
