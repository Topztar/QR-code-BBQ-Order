import React from 'react';
import { TableConfig, Order, Language, Reservation } from '../../types';
import { TRANSLATIONS } from '../../data';
import { QrCode, X, Calendar, Check, AlertTriangle } from 'lucide-react';
import { QRScannerSimulator } from './QRScannerSimulator';
import { StoreStatusBanners } from './header/StoreStatusBanners';
import { TableAndGuestBar } from './header/TableAndGuestBar';
import { OrderSuccessModal } from './header/OrderSuccessModal';
export interface CustomerHeaderProps {
  toasts: any[];
  setToasts: React.Dispatch<React.SetStateAction<any[]>>;
  customerNotice?: string;
  isStoreCurrentlyOpen: boolean;
  effectiveIsStoreCurrentlyOpen?: boolean;
  isTakeoutMode?: boolean;
  isStaffAuthenticated?: boolean;
  staffTestOrderingMode?: boolean;
  onToggleStaffTestOrderingMode?: () => void;
  isTaiwanRestDay: boolean;
  isCurrentSlotReservableOnly: boolean;
  isHasReservation: boolean;
  operatingHours?: any[];
  isOpen?: boolean;
  servicePaused?: boolean;
  isSimplifiedMode: boolean;
  setIsSimplifiedMode: (val: boolean) => void;
  currentLang: Language;
  selectedTable: string;
  setSelectedTable: (table: string) => void;
  isTableFixed: boolean;
  tables: TableConfig[];
  validUrlReservationParams?: any;
  urlReservationParams?: any;
  isOrderRoute?: boolean;
  minSpend?: number;
  guestCount: number;
  setGuestCount: React.Dispatch<React.SetStateAction<number>>;
  handleSimulateScan: (tableId: string) => void;
  qrScannedInfo: string | null;
  setQrScannedInfo: (info: string | null) => void;

  orderSentSuccess: string | null;
  setOrderSentSuccess: (val: string | null) => void;
  activeOrders: Order[];
  orderError: string | null;
  activeCustomerReservation: Reservation | null;
  setShowReservationModal: (val: boolean) => void;
}

const CustomerHeaderBase: React.FC<CustomerHeaderProps> = ({
  toasts,
  setToasts,
  customerNotice,
  isStoreCurrentlyOpen,
  isTakeoutMode = false,
  isStaffAuthenticated = false,
  staffTestOrderingMode = false,
  onToggleStaffTestOrderingMode,
  isTaiwanRestDay,
  isCurrentSlotReservableOnly,
  isHasReservation,
  operatingHours = [],
  isOpen: _isOpen = true,
  servicePaused = false,
  isSimplifiedMode,
  setIsSimplifiedMode,
  currentLang,
  selectedTable,
  setSelectedTable,
  isTableFixed,
  tables,
  validUrlReservationParams,
  urlReservationParams,
  isOrderRoute = false,
  minSpend = 200,
  guestCount,
  setGuestCount,
  handleSimulateScan,
  qrScannedInfo,
  setQrScannedInfo,
  orderSentSuccess,
  setOrderSentSuccess,
  activeOrders,
  orderError,
  activeCustomerReservation,
  setShowReservationModal,
}) => {
  return (
    <>
      <StoreStatusBanners
        toasts={toasts}
        setToasts={setToasts}
        customerNotice={customerNotice}
        isStoreCurrentlyOpen={isStoreCurrentlyOpen}
        isTakeoutMode={isTakeoutMode}
        isStaffAuthenticated={isStaffAuthenticated}
        staffTestOrderingMode={staffTestOrderingMode}
        onToggleStaffTestOrderingMode={onToggleStaffTestOrderingMode}
        isTaiwanRestDay={isTaiwanRestDay}
        isCurrentSlotReservableOnly={isCurrentSlotReservableOnly}
        isHasReservation={isHasReservation}
        operatingHours={operatingHours}
        servicePaused={servicePaused}
        validUrlReservationParams={validUrlReservationParams}
        isOrderRoute={isOrderRoute}
      />
      {/* Simplified Mode Toggle Action Ribbon */}
      <div
        className={`rounded-3xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-lg transition-all duration-300 ${
          isSimplifiedMode
            ? 'bg-[#FFFFFF] border-4 border-[#FFA500] text-black'
            : 'bg-gradient-to-r from-thai-gold/20 via-[#E5B453]/10 to-transparent border border-thai-gold/30 text-white'
        }`}
      >
        <div className="text-left space-y-1">
          <h4
            className={`font-extrabold flex items-center gap-2 ${
              isSimplifiedMode ? 'text-black text-lg' : 'text-sm sm:text-base'
            }`}
          >
            <span>
              {isSimplifiedMode
                ? TRANSLATIONS.seniorModeTitleActive?.[currentLang] ||
                  '👵👴 尊長大字/高對比點餐模式中'
                : TRANSLATIONS.seniorModeTitleStandard?.[currentLang] ||
                  '✨ 首選沙貝尊長大字點餐模式'}
            </span>
            <span className="bg-amber-500 text-slate-950 font-extrabold text-[10px] px-2 py-0.5 rounded-full animate-pulse animate-duration-1000">
              {TRANSLATIONS.seniorFriendlyBadge?.[currentLang] || '老年友善'}
            </span>
          </h4>
          <p
            className={`${
              isSimplifiedMode
                ? 'text-black font-extrabold text-sm'
                : 'text-zinc-400 text-xs font-medium'
            }`}
          >
            {isSimplifiedMode
              ? TRANSLATIONS.seniorModeDescActive?.[currentLang] ||
                '已為您自動放大字體、啟用高對比高清晰底色，呈現超大型方塊，並移除冗餘介紹。'
              : TRANSLATIONS.seniorModeDescStandard?.[currentLang] ||
                '一鍵開啟最溫馨、高清晰大字體、極簡潔且不含廣告簡介的點餐介面。誠邀銀髮長輩品嚐。'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsSimplifiedMode(!isSimplifiedMode);
            const topPanel = document.getElementById('customer-order-panel');
            if (topPanel) topPanel.scrollIntoView({ behavior: 'smooth' });
          }}
          className={`px-5 py-2.5 rounded-2xl font-black text-xs sm:text-sm shadow-md active:scale-95 transition-all cursor-pointer whitespace-nowrap ${
            isSimplifiedMode
              ? 'bg-black hover:bg-zinc-800 text-white border-2 border-black hover:scale-[1.02]'
              : 'bg-white hover:bg-slate-100 text-[#0F0F0F]'
          }`}
        >
          {isSimplifiedMode
            ? TRANSLATIONS.seniorModeBtnActive?.[currentLang] || '🔄 返回標準夜色模式'
            : TRANSLATIONS.seniorModeBtnStandard?.[currentLang] || '👵👴 切換簡單/尊長大字模式'}
        </button>
      </div>
      <TableAndGuestBar
        currentLang={currentLang}
        selectedTable={selectedTable}
        setSelectedTable={setSelectedTable}
        isTableFixed={isTableFixed}
        tables={tables}
        validUrlReservationParams={validUrlReservationParams}
        urlReservationParams={urlReservationParams}
        isOrderRoute={isOrderRoute}
        minSpend={minSpend}
        guestCount={guestCount}
        setGuestCount={setGuestCount}
      />
      {/* QR Code Simulator */}
      <QRScannerSimulator
        isTableFixed={isTableFixed}
        isOrderRoute={isOrderRoute}
        isStaffAuthenticated={isStaffAuthenticated}
        tables={tables}
        handleSimulateScan={handleSimulateScan}
      />

      {/* Scanned table notification banner */}
      {qrScannedInfo && (
        <div className="bg-amber-500/10 border border-[#E5B453]/30 text-[#E5B453] text-[11px] rounded-2xl py-3 px-4 flex items-center justify-between shadow-lg text-left">
          <span className="flex items-center space-x-2">
            <QrCode size={15} className="text-[#E5B453] shrink-0" />
            <span className="font-sans font-bold text-white/90">{qrScannedInfo}</span>
          </span>
          <button
            type="button"
            onClick={() => setQrScannedInfo(null)}
            className="text-white/40 hover:text-white/80 p-0.5 ml-2 cursor-pointer active:scale-90"
          >
            <X size={14} />
          </button>
        </div>
      )}
      <OrderSuccessModal
        orderSentSuccess={orderSentSuccess}
        setOrderSentSuccess={setOrderSentSuccess}
        activeOrders={activeOrders}
        isSimplifiedMode={isSimplifiedMode}
        currentLang={currentLang}
      />
      {orderError && (
        <div
          className="bg-rose-50 border-2 border-rose-400 text-rose-900 rounded-3xl p-5 text-left shadow-lg flex items-start space-x-3"
          id="order-error-indicator"
        >
          <AlertTriangle className="text-rose-600 shrink-0 mt-0.5" size={20} />
          <div>
            <h5 className="font-extrabold text-sm">點餐受阻 Notice</h5>
            <p className="text-xs text-rose-800/80 mt-1">{orderError}</p>
          </div>
        </div>
      )}

      {/* Reservation Banner */}
      {!urlReservationParams?.reservationNo && (
        <div
          id="reservation-order-banner"
          className="bg-gradient-to-r from-amber-950/30 via-zinc-900/60 to-black border border-amber-500/25 rounded-3xl p-5 text-left flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 animate-fade-in shadow-xl shadow-amber-500/5 mt-4"
        >
          <div className="flex items-center space-x-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0 shadow-inner">
              <Calendar size={22} />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h5 className="text-white font-extrabold text-sm sm:text-base font-serif tracking-wide">
                  📅 預約訂位點餐
                </h5>
                <span className="bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                  客席保留與線上點餐
                </span>
              </div>
              <p className="text-zinc-400 text-xs leading-relaxed">
                提前預約專屬用餐時段與席位，系統將為您即時連線櫃檯「餐廳預約訂位與客席保留管理系統」，現場席位優先保留！
              </p>
              {activeCustomerReservation && (
                <div className="mt-2 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1.5 rounded-xl flex items-center gap-2 font-mono font-bold">
                  <Check size={14} className="shrink-0" />
                  <span>
                    已成功綁定預約：{activeCustomerReservation.customerName} (
                    {activeCustomerReservation.date} {activeCustomerReservation.time}) — 【
                    {activeCustomerReservation.tableNumber} 桌】
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowReservationModal(true)}
            className="bg-gradient-to-r from-[#E5B453] to-amber-500 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs px-5 py-3 rounded-2xl cursor-pointer transition-all active:scale-95 shadow-lg shadow-amber-500/20 font-sans shrink-0 flex items-center gap-2 border border-amber-300/30"
          >
            <Calendar size={16} />
            <span>
              {activeCustomerReservation ? '修改 / 查看預約資料' : '立即預約訂位點餐'}
            </span>
          </button>
        </div>
      )}
    </>
  );
};

export const CustomerHeader = React.memo(CustomerHeaderBase);