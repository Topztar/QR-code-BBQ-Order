import React from 'react';
import { TableConfig, Language } from '../../../types';
import { isTakeoutTable, formatTableDisplayLabel } from '@sabay/shared';
import { TRANSLATIONS } from '../../../data';
import { getMappedTableId } from '../../../utils/tableUtils';

export interface TableAndGuestBarProps {
  currentLang: Language;
  selectedTable: string;
  setSelectedTable: (table: string) => void;
  isTableFixed: boolean;
  tables: TableConfig[];
  validUrlReservationParams?: any;
  urlReservationParams?: any;
  isOrderRoute: boolean;
  minSpend: number;
  guestCount: number;
  setGuestCount: React.Dispatch<React.SetStateAction<number>>;
}

export const TableAndGuestBar: React.FC<TableAndGuestBarProps> = ({
  currentLang,
  selectedTable,
  setSelectedTable,
  isTableFixed,
  tables,
  validUrlReservationParams,
  urlReservationParams,
  isOrderRoute,
  minSpend,
  guestCount,
  setGuestCount,
}) => {
  const isSelectedTableTakeout = isTakeoutTable(selectedTable);
  const formattedTableLabel = formatTableDisplayLabel(selectedTable);
  const takeoutBadgeSuffix = formattedTableLabel.replace(/^外帶\s*/, '').trim();

  return (
    <>
      {/* Table QR Simulation indicator Bar */}
      <div className="bg-thai-charcoal border border-thai-gold/20 text-white rounded-3xl p-3 sm:p-4 flex flex-row items-center justify-between gap-2.5 sm:gap-4 shadow-xl select-none">
        <div className="flex items-center space-x-2.5 sm:space-x-3.5 flex-1 min-w-0">
          <div className="w-10 h-10 sm:w-12 sm:h-12 bg-thai-gold/10 border border-thai-gold rounded-2xl flex flex-col items-center justify-center animate-pulse text-center shrink-0">
            {isSelectedTableTakeout ? (
              <div className="flex flex-col items-center justify-center leading-none text-center">
                <span
                  className={`${
                    takeoutBadgeSuffix ? 'text-[9px] sm:text-[11px]' : 'text-xs sm:text-sm'
                  } font-bold text-thai-gold font-sans leading-tight`}
                >
                  外帶
                </span>
                {takeoutBadgeSuffix && (
                  <span className="text-xs sm:text-xs font-extrabold font-mono text-thai-gold mt-0.5 leading-tight">
                    {takeoutBadgeSuffix}
                  </span>
                )}
              </div>
            ) : (
              <>
                <span className="text-[8px] sm:text-[9px] text-thai-gold uppercase font-bold tracking-wider font-sans">
                  TABLE
                </span>
                <span className="text-sm sm:text-lg font-bold font-mono text-thai-gold leading-none">
                  {selectedTable}
                </span>
              </>
            )}
          </div>
          <div className="text-left min-w-0">
            <h4 className="font-extrabold text-[#f8fafc] text-[11px] sm:text-sm md:text-base flex items-center gap-1.5 sm:gap-2 font-display whitespace-nowrap">
              <span className="truncate max-w-[85px] min-[360px]:max-w-[110px] sm:max-w-none">
                {currentLang === 'zh'
                  ? isTableFixed
                    ? '沙貝燒烤 泰式烤肉'
                    : '沙貝燒烤'
                  : isTableFixed
                    ? TRANSLATIONS.sabayBBQ?.[currentLang] || 'Sabay BBQ'
                    : 'Sabay BBQ'}
              </span>
            </h4>
            <p className="text-slate-400 text-xs hidden sm:block truncate">
              {TRANSLATIONS.slogan?.[currentLang] || 'Thai BBQ & Street Food'}
            </p>
          </div>
        </div>

        {/* Change Table Simulation Selector / Fixed display */}
        <div className="flex items-center justify-end shrink-0">
          {isTableFixed ? (
            <div className="h-10 sm:h-12 px-3 sm:px-4 bg-thai-gold/10 border border-thai-gold/30 rounded-2xl flex items-center justify-center space-x-1.5 sm:space-x-2 shadow-inner whitespace-nowrap text-xs sm:text-sm font-bold font-sans text-thai-gold">
              <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-[#00C300] animate-pulse"></span>
              <span className="flex flex-col items-end leading-none">
                <span className="text-xs sm:text-sm font-black">
                  {isSelectedTableTakeout ? formattedTableLabel : `${selectedTable} 桌`}
                </span>
                {tables &&
                  !tables.some((t) => t.id === selectedTable) &&
                  !isSelectedTableTakeout && (
                    <span className="text-[9px] text-slate-300 font-normal mt-0.5">
                      對應 {getMappedTableId(selectedTable, tables)} 桌
                    </span>
                  )}
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-end space-x-1 sm:space-x-2 bg-thai-dark/50 p-1 sm:p-1.5 rounded-2xl border border-slate-700 h-10 sm:h-12 pl-2">
              <span className="text-[10px] sm:text-xs text-slate-400 font-medium pl-1 sm:pl-2">
                {TRANSLATIONS.table?.[currentLang] || '桌號'}
              </span>
              <select
                id="table-selection-selector"
                value={selectedTable}
                onChange={(e) => setSelectedTable(e.target.value)}
                className="bg-thai-charcoal text-thai-gold border-none font-bold text-xs sm:text-sm px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-xl focus:ring-0 cursor-pointer h-full"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.id} 桌
                  </option>
                ))}
                {!tables.some((t) => t.id === selectedTable) && (
                  <option value={selectedTable}>
                    {isSelectedTableTakeout
                      ? `${formattedTableLabel} (Takeout)`
                      : `${selectedTable} 號 (Custom)`}
                  </option>
                )}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* 預約專屬連結點餐模式 Banner */}
      {validUrlReservationParams?.reservationNo && (
        <div className="bg-gradient-to-r from-amber-950/80 via-zinc-900 to-amber-950/80 border border-amber-500/50 rounded-2xl p-3.5 sm:p-4 text-left space-y-1.5 shadow-xl animate-fade-in my-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-amber-400 text-xs sm:text-sm flex items-center gap-1.5 font-display">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
              ✨ 預約訂位點餐專屬通道 (單號: {validUrlReservationParams.reservationNo})
            </span>
            <span className="text-[10px] bg-amber-500/20 text-amber-300 font-bold px-2 py-0.5 rounded border border-amber-500/30 shrink-0">
              無受營業時間限制 (24H Pre-order)
            </span>
          </div>
          <p className="text-zinc-300 text-[11px] sm:text-xs leading-relaxed font-sans">
            歡迎
            {validUrlReservationParams.resName ? (
              <strong className="text-white"> {validUrlReservationParams.resName} </strong>
            ) : (
              ''
            )}
            進入點餐！您已取得店家核發之預約點餐專屬連結（預約日期：
            <span className="font-mono text-amber-300">
              {validUrlReservationParams.resDate || '指定日期'}{' '}
              {validUrlReservationParams.resTime || ''}
            </span>
            ）。您可自由瀏覽菜單並下單，訂單送出後將在廚房KDS保留，待預約當天營業時間正式開放備餐。
          </p>
        </div>
      )}

      {urlReservationParams?.reservationNo && !validUrlReservationParams?.reservationNo && (
        <div className="bg-rose-950/80 border border-rose-500/50 rounded-2xl p-3.5 sm:p-4 text-left space-y-1.5 shadow-xl animate-fade-in my-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-rose-400 text-xs sm:text-sm flex items-center gap-1.5 font-display">
              <span className="w-2 h-2 rounded-full bg-rose-500"></span>
              ⚠️ 預約訂位點餐專屬通道已失效或已被刪除 (單號: {urlReservationParams.reservationNo})
            </span>
          </div>
          <p className="text-rose-200 text-[11px] sm:text-xs leading-relaxed font-sans">
            此預約專屬通道已由店家取消、數據已刪除或訂單已結帳完成。為保障系統安全，此專屬通道已自動關閉失效，無法再使用此通道進行點餐。
          </p>
        </div>
      )}

      {/* Google Place Actions Online Ordering Banner */}
      {isOrderRoute && !validUrlReservationParams?.reservationNo && (
          <div className="bg-gradient-to-r from-cyan-950/80 via-zinc-900 to-blue-950/80 border border-cyan-500/40 rounded-2xl p-3.5 sm:p-4 text-left space-y-1.5 shadow-xl animate-fade-in my-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-cyan-400 text-xs sm:text-sm flex items-center gap-1.5 font-display">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping"></span>
                🛍️ Google 商家線上點餐專用通道 (Google Place Actions Online Ordering)
              </span>
              <span className="text-[10px] bg-cyan-500/20 text-cyan-300 font-bold px-2 py-0.5 rounded border border-cyan-500/30 shrink-0">
                審查合格獨立通道 • 線上預訂自取
              </span>
            </div>
            <p className="text-zinc-300 text-[11px] sm:text-xs leading-relaxed font-sans">
              歡迎使用 Google
              商家線上點餐！您可直接瀏覽即時菜單、選購餐點，送出訂單後系統將即時發送至廚房製餐並提供取餐編號。
            </p>
          </div>
        )}

      {/* Table Status Alerts Banner */}
      {(() => {
        const matchingTable = tables?.find((t) => t.id === selectedTable);
        if (!matchingTable) return null;

        return (
          <div className="space-y-3 mb-3">
            {matchingTable.status === 'preserved' && (
              <div className="bg-rose-500/10 border border-rose-500/30 rounded-3xl p-4 text-left flex items-start gap-3 shadow-lg select-none animate-fadeIn">
                <span className="text-xl shrink-0">⚠️</span>
                <div className="space-y-1">
                  <h5 className="font-bold text-rose-400 text-sm">
                    此桌位已被設定為 【預約座席保留】
                  </h5>
                  <p className="text-[11px] text-zinc-300 leading-relaxed">
                    本桌次目前已被保留（預約保留客：
                    {matchingTable.preservedFor || '現場保留客'}）。
                    若您已就座，請通知現場服務人員為您登錄，或改選其他桌次進行點餐。
                  </p>
                </div>
              </div>
            )}

            {matchingTable.mergedWith && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-3xl p-4 text-left flex items-start gap-3 shadow-lg select-none animate-fadeIn">
                <span className="text-xl shrink-0">🔗</span>
                <div className="space-y-1">
                  <h5 className="font-bold text-amber-400 text-sm">
                    此桌號已與 【{matchingTable.mergedWith} 桌】 進行合併
                  </h5>
                  <p className="text-[11px] text-zinc-300 leading-relaxed">
                    服務人員已將您的桌位與 {matchingTable.mergedWith} 桌進行合併。
                    您在此處點購的消費將一併累計置於 【{matchingTable.mergedWith} 桌】
                    帳款中，結帳時請至 {matchingTable.mergedWith} 桌統一核對就座買單。
                  </p>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {!isSelectedTableTakeout && (
        <div className="bg-thai-charcoal border border-white/5 text-white rounded-3xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-lg select-none">
          <div className="flex items-center space-x-3 text-left">
            <div className="w-10 h-10 bg-thai-gold/10 border border-thai-gold/30 rounded-2xl flex items-center justify-center text-[#E5B453]">
              <span className="text-lg font-bold">👤</span>
            </div>
            <div>
              <h5 className="font-bold text-white text-sm">
                {TRANSLATIONS.guestCountLabel?.[currentLang] || '用餐人數'}
              </h5>
              <p className="text-[11px] text-white/50">
                {(
                  TRANSLATIONS.minSpendPerPerson?.[currentLang] ||
                  '內用低消 NT$ {minSpend}/人 (每桌低消依人數累計)'
                ).replace('{minSpend}', String(minSpend))}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-3 bg-thai-dark/50 p-1.5 rounded-2xl border border-slate-700">
            <button
              onClick={() => setGuestCount((prev) => Math.max(1, prev - 1))}
              className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 transition flex items-center justify-center font-bold text-white text-lg"
            >
              -
            </button>
            <span className="w-12 text-center text-sm font-extrabold font-mono text-thai-gold">
              {guestCount} {TRANSLATIONS.peopleUnit?.[currentLang] || '人'}
            </span>
            <button
              onClick={() => {
                const maxCap = tables?.find((t) => t.id === selectedTable)?.maxCapacity || 20;
                setGuestCount((prev) => Math.min(maxCap, prev + 1));
              }}
              className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 transition flex items-center justify-center font-bold text-white text-lg"
            >
              +
            </button>
          </div>
        </div>
      )}
    </>
  );
};