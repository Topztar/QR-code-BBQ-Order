import React, { useState, useCallback } from 'react';
import { Coins, Unlock } from 'lucide-react';
import { useDashboardStore } from '../../stores/dashboard/useDashboardStore';
import { useShallow } from 'zustand/react/shallow';
import { useTableLayout } from '../../hooks/useTableLayout';
import { Language, TableConfig, Order, Reservation } from '../../types';
import { CashierCheckoutPanel } from './cashier/CashierCheckoutPanel';
import { CashierOrderDetailPanel } from './cashier/CashierOrderDetailPanel';
import { CashierOrderSidebar } from './cashier/CashierOrderSidebar';
import { CashierFloorPlan } from './cashier/CashierFloorPlan';
import { GoogleBusinessLinksCard } from './cashier/GoogleBusinessLinksCard';
import { CashierReservationsPanel } from './cashier/CashierReservationsPanel';
import { TakeoutDetailModal } from './cashier/TakeoutDetailModal';
import { useCashierTotals } from './cashier/useCashierTotals';

// ============================================================
// ManagerCashierTab — 收銀結帳系統 Tab
// ============================================================

export interface ManagerCashierTabProps {
  // --- 全域資料 ---
  currentLang: Language;
  orders: Order[];
  menuItems: any[];
  tables: TableConfig[];
  reservations: Reservation[];
  minSpend: number;
  isOpen: boolean;

  // --- 操作 Handler ---
  handleManualOpenDrawer: () => void;
  triggerEditTableMode: (table: TableConfig) => void;
  triggerAddReservationMode: () => void;
  triggerEditReservationMode: (res: Reservation) => void;
  onUpdateTableNumber?: (orderId: string, tableNumber: string) => Promise<{ success: boolean; error?: string }>;
  onDeleteOrder?: (orderId: string) => Promise<{ success: boolean; error?: string }>;
  onUpdateTableStatus?: (id: string, updates: Partial<Omit<TableConfig, 'id' | 'qrCodeUrl'>>) => Promise<{ success: boolean; error?: string }>;
  onEditReservation?: (id: string, updates: Partial<Reservation>) => Promise<{ success: boolean; error?: string }>;
  onDeleteReservation?: (id: string) => Promise<{ success: boolean; error?: string }>;
  onDeleteTable: (id: string) => Promise<{ success: boolean; error?: string }>;
  onUpdateOrderItems?: (orderId: string, items: any[]) => Promise<void>;
  onPayOrder?: (orderId: string, paymentData: any) => Promise<void>;
  onBulkPayOrders?: (
    orderIds: string[],
    checkoutData: {
      paymentMethod?: string;
      subtotal?: number;
      serviceCharge?: number;
      total?: number;
      discount?: number;
      cashTendered?: number;
      changeAmount?: number;
      tableNumbers?: string[];
      checkoutRecord?: any;
    }
  ) => Promise<{ success: boolean }>;

  // --- Computed / Derived ---
  getPanelWidthClass: (w?: number) => string;
  setCheckoutSuccessData?: (data: any) => void;
  setConfirmActionModal?: (modal: any) => void;
  billPrinter?: any;
  posBridgeUrl?: string;
}

export const ManagerCashierTab: React.FC<ManagerCashierTabProps> = (props) => {
  const tableLayout = useTableLayout({
    tables: props.tables,
    onUpdateTableStatus: props.onUpdateTableStatus,
  });

  const {
    currentLang,
    orders,
    menuItems,
    tables,
    reservations,
    minSpend,
    isOpen,
    handleManualOpenDrawer,
    triggerEditTableMode,
    triggerAddReservationMode,
    triggerEditReservationMode,
    onUpdateTableNumber,
    onDeleteOrder,
    onUpdateTableStatus,
    onEditReservation,
    onDeleteReservation,
    onDeleteTable,
    onUpdateOrderItems,
    onPayOrder,
    onBulkPayOrders,
    getPanelWidthClass,
    setCheckoutSuccessData,
    setConfirmActionModal,
  } = props;

  const {
    setSelectedCashierOrderId,
    setTakeoutDetailModalOrder,
    setSimulatedElapsedOrders,
  } = useDashboardStore(
    useShallow((s) => ({
      setSelectedCashierOrderId: s.setSelectedCashierOrderId,
      setTakeoutDetailModalOrder: s.setTakeoutDetailModalOrder,
      setSimulatedElapsedOrders: s.setSimulatedElapsedOrders,
    }))
  );

  const posBridgeUrl = props.posBridgeUrl || 'http://127.0.0.1:8060';
  const [cashierPanelWidth, setCashierPanelWidth] = useState(450);
  const billPrinter: any = props.billPrinter || { cashDrawerEnabled: false, usbPort: '' };

  const handleSelectCashierOrder = useCallback(
    (orderId: string) => {
      setSelectedCashierOrderId(orderId);
    },
    [setSelectedCashierOrderId]
  );

  const handleSimulateElapsedOrder = useCallback(
    (orderId: string) => {
      setSimulatedElapsedOrders((prev) => [...prev, orderId]);
    },
    [setSimulatedElapsedOrders]
  );

  const handleOpenTakeoutDetailModal = useCallback(
    (order: Order) => {
      setTakeoutDetailModalOrder(order);
    },
    [setTakeoutDetailModalOrder]
  );

  const {
    cashierSelectedOrder,
    cashierCandidateOrders,
    cashierMergedOrders,
    cashierCalculatedTotals,
    scheduledTakeoutOrders,
  } = useCashierTotals({ orders, tables, menuItems });

  return (
    <div className="space-y-6 animate-fadeIn" id="subtab-section-cashier">
      {/* Top Banner Alert */}
      <div className="bg-gradient-to-r from-[#E5B453]/15 via-transparent to-transparent border-l-4 border-[#E5B453] p-4 rounded-r-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex-1">
          <h4 className="font-bold text-sm text-[#E5B453] flex items-center gap-1.5">
            <Coins size={18} />
            <span>櫃檯收銀結帳系統 (Cashier Registry Console)</span>
          </h4>
          <p className="text-xs text-white/60 mt-1 max-w-3xl font-sans">
            此功能為櫃檯員工專用，在此操作已出餐之桌席或外帶單進行收銀結帳。支援員工手動設定「折扣減折」與「加成服務費」，設定完畢後可點擊確認完成結帳，變更將同步更新於系統銷售帳目，並即時自動備份至 Cloud Firestore 雲端資料庫。
          </p>
        </div>
        <div className="shrink-0">
          <button
            type="button"
            id="cashier-trigger-drawer-btn"
            onClick={handleManualOpenDrawer}
            className="w-full md:w-auto px-4 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-extrabold rounded-xl transition duration-150 flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-95 text-xs tracking-wider"
          >
            <Unlock size={14} className="animate-pulse" />
            <span>⚡ 開啟現金抽屜 Open Cash Drawer</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" id="cashier-workspace-grid">
        {/* LEFT COLUMN: ACTIVE UNPAID ORDER QUEUE */}
        <CashierOrderSidebar
          orders={orders}
          menuItems={menuItems}
          currentLang={currentLang}
          isOpen={isOpen}
          minSpend={minSpend}
          handleSelectCashierOrder={handleSelectCashierOrder}
          handleSimulateElapsedOrder={handleSimulateElapsedOrder}
          handleOpenTakeoutDetailModal={handleOpenTakeoutDetailModal}
        />

        {cashierSelectedOrder && (
          <div
            className="fixed inset-0 z-50 flex flex-col xl:flex-row items-center justify-center p-4 xl:p-6 bg-black/90 backdrop-blur-md gap-6 overflow-y-auto"
            id="cashier-checkout-details-panel"
          >
            <CashierOrderDetailPanel
              cashierPanelWidth={cashierPanelWidth}
              setCashierPanelWidth={setCashierPanelWidth}
              getPanelWidthClass={getPanelWidthClass}
              cashierSelectedOrder={cashierSelectedOrder}
              cashierCandidateOrders={cashierCandidateOrders}
              cashierMergedOrders={cashierMergedOrders}
              orders={orders}
              menuItems={menuItems}
              tables={tables}
              currentLang={currentLang}
              minSpend={minSpend}
              onUpdateOrderItems={onUpdateOrderItems}
              onDeleteOrder={onDeleteOrder}
              onUpdateTableNumber={onUpdateTableNumber}
              onUpdateTableStatus={onUpdateTableStatus}
              setConfirmActionModal={setConfirmActionModal}
            />

            <CashierCheckoutPanel
              cashierPanelWidth={cashierPanelWidth}
              getPanelWidthClass={getPanelWidthClass}
              orders={orders}
              posBridgeUrl={posBridgeUrl}
              billPrinter={billPrinter}
              cashierSelectedOrder={cashierSelectedOrder}
              cashierMergedOrders={cashierMergedOrders}
              cashierCalculatedTotals={cashierCalculatedTotals}
              onPayOrder={onPayOrder}
              onBulkPayOrders={onBulkPayOrders}
              onUpdateTableStatus={onUpdateTableStatus}
              setCheckoutSuccessData={setCheckoutSuccessData}
            />
          </div>
        )}

        {/* ==================== RESERVATIONS & TABLE MANAGEMENT SECTION ==================== */}
        <div className="lg:col-span-12 space-y-6 mt-6 border-t border-white/10 pt-6">
          <GoogleBusinessLinksCard />

          <CashierReservationsPanel
            reservations={reservations}
            scheduledTakeoutOrders={scheduledTakeoutOrders}
            tables={tables}
            triggerAddReservationMode={triggerAddReservationMode}
            triggerEditReservationMode={triggerEditReservationMode}
            onEditReservation={onEditReservation}
            onDeleteReservation={onDeleteReservation}
            onUpdateTableStatus={onUpdateTableStatus}
            handleOpenTakeoutDetailModal={handleOpenTakeoutDetailModal}
          />

          <CashierFloorPlan
            tables={tables}
            tableLayoutMode={tableLayout.tableLayoutMode}
            setTableLayoutMode={tableLayout.setTableLayoutMode}
            snapToGrid={tableLayout.snapToGrid}
            setSnapToGrid={tableLayout.setSnapToGrid}
            gridSize={tableLayout.gridSize}
            setGridSize={tableLayout.setGridSize}
            isTableLayoutLocked={tableLayout.isTableLayoutLocked}
            setIsTableLayoutLocked={tableLayout.setIsTableLayoutLocked}
            selectedFineTuneTableId={tableLayout.selectedFineTuneTableId}
            setSelectedFineTuneTableId={tableLayout.setSelectedFineTuneTableId}
            localTablePositions={tableLayout.localTablePositions}
            handleTableMouseDown={tableLayout.handleTableMouseDown}
            handleTableTouchStart={tableLayout.handleTableTouchStart}
            handleFineTunePosition={tableLayout.handleFineTunePosition}
            triggerEditTableMode={triggerEditTableMode}
            onUpdateTableStatus={onUpdateTableStatus}
            onDeleteTable={onDeleteTable}
          />
        </div>
      </div>

      <TakeoutDetailModal menuItems={menuItems} currentLang={currentLang} />
    </div>
  );
};
