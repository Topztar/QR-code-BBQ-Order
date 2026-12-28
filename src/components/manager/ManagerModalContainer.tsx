import React, { useState, useEffect } from 'react';
import { DishFormModal } from './modals/DishFormModal';
import { CategoryFormModal } from './modals/CategoryFormModal';
import { TableSettingModal } from './modals/TableSettingModal';
import { ReservationSettingModal } from './modals/ReservationSettingModal';
import { ConfirmActionModal } from './modals/ConfirmActionModal';
import { AdjustPointsModal } from './modals/AdjustPointsModal';
import { AddMemberModal } from './modals/AddMemberModal';
import { BulkDeleteOrdersModal } from './modals/BulkDeleteOrdersModal';
import { PrintConfirmModal, PrintConfirmData } from '../common/PrintConfirmModal';
import { useDashboardStore } from '../../stores/dashboard/useDashboardStore';
import { useShallow } from 'zustand/react/shallow';
import { Category, Ingredient, TableConfig, Reservation } from '../../types';
import { resolveCategoryId, resolveCategoryMultilingualNames } from '../../utils/i18n';

export interface ManagerModalContainerProps {
  globalRules: any[];
  categories: Category[];
  ingredients: Ingredient[];
  tables: TableConfig[];
  reservations: Reservation[];

  onAddMenuItem?: (item: any) => Promise<void>;
  onEditMenuItem?: (id: string, item: any) => Promise<void>;
  onAddCategory?: (id: string, name: any, showOnCustomerPage?: boolean) => Promise<{ success: boolean; error?: string }>;
  onEditCategory?: (id: string, name: any, showOnCustomerPage?: boolean, previousId?: string) => Promise<{ success: boolean; error?: string }>;
  onAddTable: (id: string, qrCodeUrl?: string, maxCapacity?: number) => Promise<{ success: boolean; error?: string }>;
  onEditTable: (id: string, qrCodeUrl: string, maxCapacity?: number) => Promise<{ success: boolean; error?: string }>;
  onAddReservation?: (reservation: Omit<Reservation, 'id' | 'createdAt'>) => Promise<{ success: boolean; error?: string }>;
  onEditReservation?: (id: string, updates: Partial<Reservation>) => Promise<{ success: boolean; error?: string }>;

  checkoutSuccessData: any;
  setCheckoutSuccessData?: (data: any) => void;
  handleSavePointsAdjustment: (amount: number) => { success: boolean; error?: string } | Promise<{ success: boolean; error?: string }>;
  loadMembers: () => void | Promise<void>;
  handleBulkDeleteOrders: (thresholdDate: string, staffPin?: string) => void | Promise<void>;
  handleExportOrdersReport: () => void;
  isBulkDeleting: boolean;
  printConfirmData?: PrintConfirmData | null;
  setPrintConfirmData?: (data: PrintConfirmData | null) => void;
}

export const ManagerModalContainer: React.FC<ManagerModalContainerProps> = ({
  globalRules, categories, ingredients, tables, reservations,
  onAddMenuItem, onEditMenuItem, onAddCategory, onEditCategory,
  onAddTable, onEditTable, onAddReservation, onEditReservation,
  checkoutSuccessData, setCheckoutSuccessData, handleSavePointsAdjustment, loadMembers,
  handleBulkDeleteOrders, handleExportOrdersReport, isBulkDeleting,
  printConfirmData = null, setPrintConfirmData
}) => {
  const {
    isDishFormOpen, setIsDishFormOpen, editingItem,
    isCatFormOpen, setIsCatFormOpen, editingCategory,
    isTableFormOpen, setIsTableFormOpen, editingTableObj,
    isResFormOpen, setIsResFormOpen, editingResObj,
    confirmActionModal, setConfirmActionModal,
    adjustPointsModal, setAdjustPointsModal,
    addMemberModalOpen, setAddMemberModalOpen,
    showBulkDeleteOrdersModal, setShowBulkDeleteOrdersModal
  } = useDashboardStore(
    useShallow((s) => ({
      isDishFormOpen: s.isDishFormOpen,
      setIsDishFormOpen: s.setIsDishFormOpen,
      editingItem: s.editingItem,
      isCatFormOpen: s.isCatFormOpen,
      setIsCatFormOpen: s.setIsCatFormOpen,
      editingCategory: s.editingCategory,
      isTableFormOpen: s.isTableFormOpen,
      setIsTableFormOpen: s.setIsTableFormOpen,
      editingTableObj: s.editingTableObj,
      isResFormOpen: s.isResFormOpen,
      setIsResFormOpen: s.setIsResFormOpen,
      editingResObj: s.editingResObj,
      confirmActionModal: s.confirmActionModal,
      setConfirmActionModal: s.setConfirmActionModal,
      adjustPointsModal: s.adjustPointsModal,
      setAdjustPointsModal: s.setAdjustPointsModal,
      addMemberModalOpen: s.addMemberModalOpen,
      setAddMemberModalOpen: s.setAddMemberModalOpen,
      showBulkDeleteOrdersModal: s.showBulkDeleteOrdersModal,
      setShowBulkDeleteOrdersModal: s.setShowBulkDeleteOrdersModal,
    }))
  );

  const [catError, setCatError] = useState<string | null>(null);
  const [tableError, setTableError] = useState<string | null>(null);
  const [tableSuccess, setTableSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (isTableFormOpen) {
      setTableError(null);
      setTableSuccess(null);
    }
  }, [isTableFormOpen]);

  const handleSaveItemSubmit = async (formData: any) => {
    try {
      if (editingItem && onEditMenuItem) {
        await onEditMenuItem(editingItem.id, formData);
      } else if (onAddMenuItem) {
        await onAddMenuItem(formData);
      }
      setIsDishFormOpen(false);
    } catch (err) {
      console.error('Failed to save item', err);
      alert('儲存失敗，請重試 (Failed to save item)');
    }
  };

  const handleSaveCatSubmit = async (formData: any) => {
    setCatError(null);
    try {
      const rawCatName = formData.name || formData.names;
      const catName = resolveCategoryMultilingualNames(rawCatName, {
        overwriteExisting: false,
        fallbackToSource: true,
      });
      const showOnCustomer = formData.showOnCustomer !== undefined ? formData.showOnCustomer : formData.showOnCustomerPage;
      const existingHasValidId = Boolean(editingCategory?.id && editingCategory.id.trim().length > 0);
      const finalCategoryId = resolveCategoryId(
        existingHasValidId ? editingCategory!.id : (formData.id || editingCategory?.id)
      );

      if (editingCategory && onEditCategory) {
        const r = await onEditCategory(finalCategoryId, catName, showOnCustomer, editingCategory.id);
        if (r.success) setIsCatFormOpen(false);
        else setCatError(r.error || 'Failed to update category');
      } else if (onAddCategory) {
        const r = await onAddCategory(finalCategoryId, catName, showOnCustomer);
        if (r.success) setIsCatFormOpen(false);
        else setCatError(r.error || 'Failed to add category');
      }
    } catch (err) {
      console.error('Failed to save category', err);
      setCatError('儲存分類失敗，請重試 (Failed to save category)');
    }
  };

  const handleTableSaveSubmit = async (formData: any) => {
    setTableError(null);
    setTableSuccess(null);
    const maxCapacity = formData.maxCapacity ? parseInt(formData.maxCapacity) : undefined;

    if (editingTableObj) {
      const r = await onEditTable(editingTableObj.id, formData.qrCodeUrl, maxCapacity);
      if (r.success) {
        setTableSuccess('Success!');
        setTimeout(() => setIsTableFormOpen(false), 1200);
      } else {
        setTableError(r.error || 'Failed to update table');
      }
    } else {
      const r = await onAddTable(formData.id, formData.qrCodeUrl, maxCapacity);
      if (r.success) {
        setTableSuccess('Success!');
        setTimeout(() => setIsTableFormOpen(false), 1200);
      } else {
        setTableError(r.error || 'Failed to add table');
      }
    }
  };

  return (
    <>
      <DishFormModal
        isOpen={isDishFormOpen}
        onClose={() => setIsDishFormOpen(false)}
        editingItem={editingItem}
        onSave={handleSaveItemSubmit}
        globalRules={globalRules}
        categories={categories}
        ingredients={ingredients}
      />

      <CategoryFormModal
        isOpen={isCatFormOpen}
        onClose={() => setIsCatFormOpen(false)}
        editingCategory={editingCategory}
        onSave={handleSaveCatSubmit}
        catError={catError}
      />

      <TableSettingModal
        isOpen={isTableFormOpen}
        onClose={() => setIsTableFormOpen(false)}
        editingTableObj={editingTableObj}
        onSave={handleTableSaveSubmit}
        tableError={tableError}
        tableSuccess={tableSuccess}
      />

      <ReservationSettingModal
        isOpen={isResFormOpen}
        onClose={() => setIsResFormOpen(false)}
        editingResObj={editingResObj}
        tables={tables}
        reservations={reservations}
        onAddReservation={onAddReservation}
        onEditReservation={onEditReservation}
      />

      {checkoutSuccessData && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 max-w-sm w-full bg-[#121212] border border-emerald-500/40 rounded-2xl p-4 shadow-2xl text-xs font-sans text-left space-y-2"
          id="checkout-success-banner"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-bold text-sm text-emerald-400">
              ✅ 結帳完成 (桌號 {checkoutSuccessData.tableNumber || checkoutSuccessData.id})
            </span>
            <button
              type="button"
              onClick={() => setCheckoutSuccessData?.(null)}
              className="text-white/40 hover:text-white/80 transition text-sm font-mono cursor-pointer"
              aria-label="關閉結帳成功提示"
            >
              ✕
            </button>
          </div>
          {checkoutSuccessData.mergedCount && checkoutSuccessData.mergedCount > 1 && (
            <div className="flex justify-between items-center text-zinc-300 text-[11px]">
              <span className="text-zinc-500 font-sans">結帳模式 Mode:</span>
              <span className="bg-amber-500/15 text-amber-300 font-bold px-2 py-0.5 rounded text-[10px]">
                合併 {checkoutSuccessData.mergedCount} 筆訂單 (
                {checkoutSuccessData.checkoutScope === 'same_table'
                  ? '同桌合併'
                  : checkoutSuccessData.checkoutScope === 'all_merged'
                  ? '跨桌全併'
                  : '自選合併'}
                )
              </span>
            </div>
          )}
          <div className="flex justify-between items-center text-zinc-300 font-mono">
            <span className="text-zinc-500 font-sans">實收金額 Total:</span>
            <span className="font-bold text-emerald-300">NT$ {checkoutSuccessData.total ?? 0}</span>
          </div>
          {typeof checkoutSuccessData.changeProvided === 'number' && checkoutSuccessData.changeProvided > 0 && (
            <div className="flex justify-between items-center text-zinc-300 font-mono">
              <span className="text-zinc-500 font-sans">應找零錢 Change:</span>
              <span className="font-bold text-amber-300">NT$ {checkoutSuccessData.changeProvided}</span>
            </div>
          )}
        </div>
      )}

      <ConfirmActionModal
        config={confirmActionModal}
        onClose={() => setConfirmActionModal(null)}
      />

      <AdjustPointsModal
        config={adjustPointsModal}
        onClose={() => setAdjustPointsModal(null)}
        onConfirm={handleSavePointsAdjustment}
      />

      <AddMemberModal
        isOpen={addMemberModalOpen}
        onClose={() => setAddMemberModalOpen(false)}
        onSuccess={loadMembers}
      />

      <BulkDeleteOrdersModal
        isOpen={showBulkDeleteOrdersModal}
        onClose={() => setShowBulkDeleteOrdersModal(false)}
        onConfirmDelete={handleBulkDeleteOrders}
        onExportReport={handleExportOrdersReport}
        isBulkDeleting={isBulkDeleting}
      />

      <PrintConfirmModal
        printConfirmData={printConfirmData}
        setPrintConfirmData={setPrintConfirmData}
      />
    </>
  );
};
