import React from 'react';
import { Smartphone, Lock } from 'lucide-react';
import { safeStorage, safeSessionStorage } from '../../lib/safeStorage';
import type { AdminSubTab } from './AppNavbar';

export interface AppFooterProps {
  isAtStaffPath: boolean;
  setActiveTab: React.Dispatch<React.SetStateAction<'customer' | 'kitchen' | 'admin' | 'cashier'>>;
  setAdminSubTab: React.Dispatch<React.SetStateAction<AdminSubTab | undefined>>;
  navigateTo: (path: string, options?: { replace?: boolean }) => void;
}

export const AppFooter: React.FC<AppFooterProps> = ({
  isAtStaffPath,
  setActiveTab,
  setAdminSubTab,
  navigateTo,
}) => {
  return (
    <footer className="bg-[#0A0A0A] border-t border-white/10 text-white/40 py-6 text-center text-xs space-y-1.5 mt-auto shrink-0">
      <p className="italic font-mono font-light tracking-widest text-[10px] sm:text-xs text-[#E5B453]/90 bg-gradient-to-r from-transparent via-white/[0.03] to-transparent py-2 select-none uppercase flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 px-4 mx-auto w-full">
        <span>Designed by</span>
        <span className="font-extrabold text-white/95 tracking-widest drop-shadow-[0_0_8px_rgba(229,180,83,0.3)]">
          <a
            href="https://www.flyshine.net"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#E5B453] transition-colors cursor-pointer"
          >
            FlyShine A.S.R. System Technology.
          </a>
        </span>
      </p>
      {isAtStaffPath && (
        <div className="flex items-center justify-center space-x-4 pt-1">
          <button
            type="button"
            id="footer-customer-portal-link"
            onClick={() => {
              safeStorage.removeItem('sabay-staff-active-tab');
              safeStorage.removeItem('sabay-staff-subtab');
              setActiveTab('customer');
              navigateTo('/', { replace: true });
            }}
            className="text-[#E5B453]/30 hover:text-[#E5B453] text-[9px] font-mono tracking-widest uppercase cursor-pointer transition py-0.5 px-1 rounded flex items-center space-x-1"
          >
            <Smartphone size={11} />
            <span>Customer View</span>
          </button>
        </div>
      )}
      <div className="text-[9px] text-[#E5B453]/20 italic font-mono uppercase tracking-widest pt-1 flex items-center justify-center">
        <span>A.S.R. Cloud Engine v4.2 // Secured Connection Terminal</span>
        <button
          onClick={() => {
            navigateTo('/admin?tab=stats');
            setAdminSubTab('stats');
            safeSessionStorage.setItem('sabay-staff-active-tab', 'admin');
            safeSessionStorage.setItem('sabay-staff-subtab', 'stats');
          }}
          className="text-[#0A0A0A] hover:text-white/20 focus:outline-none cursor-pointer select-none ml-1 inline-flex items-center transition-colors"
          title="Secure Portal"
          id="hidden-backend-portal-trigger"
        >
          <Lock size={8} />
        </button>
      </div>
    </footer>
  );
};
