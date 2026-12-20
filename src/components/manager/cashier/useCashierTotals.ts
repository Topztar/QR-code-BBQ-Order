import { useMemo, useEffect } from 'react';
import { orderCalculationService } from '@sabay/shared';
import { useDashboardStore } from '../../../stores/dashboard/useDashboardStore';
import { useShallow } from 'zustand/react/shallow';
import { isTakeoutOrder } from '../../../utils/orderUtils';
import { Order, TableConfig } from '../../../types';

export interface UseCashierTotalsParams {
  orders: Order[];
  tables: TableConfig[];
  menuItems: any[];
}

export function useCashierTotals({ orders, tables, menuItems }: UseCashierTotalsParams) {
  const {
    selectedCashierOrderId,
    cashierCheckoutScope,
    setCashierCheckoutScope,
    cashierDiscountType,
    setCashierDiscountType,
    cashierDiscountFlat,
    setCashierDiscountFlat,
    cashierDiscountRate,
    setCashierDiscountRate,
    cashierSurchargeType,
    setCashierSurchargeType,
    cashierSurchargeFlat,
    setCashierSurchargeFlat,
    cashierSurchargeRate,
    setCashierSurchargeRate,
    cashierPaymentMethod,
    setCashierPaymentMethod,
    setCashierCashReceived,
    cashierSelectedMergeOrderIds,
    setCashierSelectedMergeOrderIds,
    setIsAdjustingDiscount,
    setIsAdjustingSurcharge,
  } = useDashboardStore(
    useShallow((s) => ({
      selectedCashierOrderId: s.selectedCashierOrderId,
      cashierCheckoutScope: s.cashierCheckoutScope,
      setCashierCheckoutScope: s.setCashierCheckoutScope,
      cashierDiscountType: s.cashierDiscountType,
      setCashierDiscountType: s.setCashierDiscountType,
      cashierDiscountFlat: s.cashierDiscountFlat,
      setCashierDiscountFlat: s.setCashierDiscountFlat,
      cashierDiscountRate: s.cashierDiscountRate,
      setCashierDiscountRate: s.setCashierDiscountRate,
      cashierSurchargeType: s.cashierSurchargeType,
      setCashierSurchargeType: s.setCashierSurchargeType,
      cashierSurchargeFlat: s.cashierSurchargeFlat,
      setCashierSurchargeFlat: s.setCashierSurchargeFlat,
      cashierSurchargeRate: s.cashierSurchargeRate,
      setCashierSurchargeRate: s.setCashierSurchargeRate,
      cashierPaymentMethod: s.cashierPaymentMethod,
      setCashierPaymentMethod: s.setCashierPaymentMethod,
      setCashierCashReceived: s.setCashierCashReceived,
      cashierSelectedMergeOrderIds: s.cashierSelectedMergeOrderIds,
      setCashierSelectedMergeOrderIds: s.setCashierSelectedMergeOrderIds,
      setIsAdjustingDiscount: s.setIsAdjustingDiscount,
      setIsAdjustingSurcharge: s.setIsAdjustingSurcharge,
    }))
  );

  const cashierSelectedOrder = useMemo(() => {
    if (!selectedCashierOrderId) return null;
    return orders.find((o) => o.id === selectedCashierOrderId) || null;
  }, [orders, selectedCashierOrderId]);

  useEffect(() => {
    if (cashierSelectedOrder) {
      setCashierDiscountRate(0);
      setCashierDiscountFlat(0);
      setCashierDiscountType('percent');
      setIsAdjustingDiscount(false);
      setIsAdjustingSurcharge(false);
      setCashierCheckoutScope('single');
      setCashierSelectedMergeOrderIds([cashierSelectedOrder.id]);

      const method =
        cashierSelectedOrder.paymentMethod === 'credit'
          ? 'credit'
          : cashierSelectedOrder.paymentMethod === 'member'
            ? 'member'
            : cashierSelectedOrder.paymentMethod === 'twqr'
              ? 'twqr'
              : 'cash';
      setCashierPaymentMethod(method);

      if (method === 'credit' || method === 'twqr') {
        setCashierSurchargeRate(10);
        setCashierSurchargeFlat(0);
        setCashierSurchargeType('percent');
      } else {
        setCashierSurchargeRate(0);
        setCashierSurchargeFlat(0);
        setCashierSurchargeType('percent');
      }
    }
  }, [selectedCashierOrderId]);

  const cashierCandidateOrders = useMemo(() => {
    if (!cashierSelectedOrder) {
      return {
        sameTableOrders: [] as Order[],
        allConnectedOrders: [] as Order[],
        hasMergedTables: false,
      };
    }

    const curTableId = cashierSelectedOrder.tableNumber;
    if (!curTableId || isTakeoutOrder(cashierSelectedOrder)) {
      return {
        sameTableOrders: [cashierSelectedOrder],
        allConnectedOrders: [cashierSelectedOrder],
        hasMergedTables: false,
      };
    }

    const sameTable = orders.filter(
      (o) =>
        !o.isPaid &&
        o.status !== 'cancelled' &&
        String(o.tableNumber).trim() === String(curTableId).trim()
    );

    const curTableObj = tables.find((t) => String(t.id).trim() === String(curTableId).trim());
    const leadTableId = curTableObj?.mergedWith || curTableId;

    const mergedTableIds = tables
      .filter(
        (t) =>
          String(t.id).trim() === String(leadTableId).trim() ||
          (t.mergedWith && String(t.mergedWith).trim() === String(leadTableId).trim())
      )
      .map((t) => String(t.id).trim());

    const allConnected = orders.filter(
      (o) =>
        !o.isPaid &&
        o.status !== 'cancelled' &&
        o.tableNumber &&
        mergedTableIds.includes(String(o.tableNumber).trim())
    );

    const hasMerged =
      mergedTableIds.length > 1 ||
      (curTableObj?.mergedWith !== undefined && curTableObj.mergedWith !== '');

    return {
      sameTableOrders: sameTable.length > 0 ? sameTable : [cashierSelectedOrder],
      allConnectedOrders: allConnected.length > 0 ? allConnected : [cashierSelectedOrder],
      hasMergedTables: hasMerged,
    };
  }, [cashierSelectedOrder, orders, tables]);

  const cashierMergedOrders = useMemo(() => {
    if (!cashierSelectedOrder) return [];

    const curTableId = cashierSelectedOrder.tableNumber;
    if (!curTableId || isTakeoutOrder(cashierSelectedOrder)) {
      return [cashierSelectedOrder];
    }

    if (cashierCheckoutScope === 'single') {
      return [cashierSelectedOrder];
    }

    if (cashierCheckoutScope === 'same_table') {
      return cashierCandidateOrders.sameTableOrders;
    }

    if (cashierCheckoutScope === 'all_merged') {
      return cashierCandidateOrders.allConnectedOrders;
    }

    if (cashierCheckoutScope === 'custom') {
      const selectedSet = new Set(cashierSelectedMergeOrderIds);
      if (!selectedSet.has(cashierSelectedOrder.id)) {
        selectedSet.add(cashierSelectedOrder.id);
      }
      const customList = cashierCandidateOrders.allConnectedOrders.filter((o) =>
        selectedSet.has(o.id)
      );
      return customList.length > 0 ? customList : [cashierSelectedOrder];
    }

    return [cashierSelectedOrder];
  }, [
    cashierSelectedOrder,
    cashierCheckoutScope,
    cashierSelectedMergeOrderIds,
    cashierCandidateOrders,
  ]);

  const cashierCalculatedTotals = useMemo(() => {
    if (!cashierSelectedOrder) return { subtotal: 0, discount: 0, surcharge: 0, total: 0 };

    const sub = cashierMergedOrders.reduce((sum, o) => {
      const itemsSub = orderCalculationService.computeOrderItemsSubtotal(o.items || [], menuItems);
      return sum + (itemsSub > 0 ? itemsSub : o.subtotal || 0);
    }, 0);

    let manualDiscount = 0;
    if (cashierDiscountType === 'percent') {
      manualDiscount = Math.round(sub * (cashierDiscountRate / 100));
    } else {
      manualDiscount = Math.round(cashierDiscountFlat);
    }

    let surcharge = 0;
    const isCreditOrTwqr = cashierPaymentMethod === 'credit' || cashierPaymentMethod === 'twqr';
    if (cashierSurchargeType === 'percent') {
      const effectiveRate =
        isCreditOrTwqr && cashierSurchargeRate === 0 && cashierSurchargeFlat === 0
          ? 10
          : cashierSurchargeRate;
      surcharge = Math.round(sub * (effectiveRate / 100));
    } else {
      surcharge = Math.round(cashierSurchargeFlat);
    }
    if (surcharge < 0) surcharge = 0;

    const autoDiscount = cashierMergedOrders.reduce((sum, o) => sum + (o.discount || 0), 0);

    let totalDiscount = manualDiscount + autoDiscount;
    if (totalDiscount > sub) totalDiscount = sub;
    if (totalDiscount < 0) totalDiscount = 0;

    const finalTotal = Math.max(0, sub - totalDiscount + surcharge);

    return {
      subtotal: sub,
      discount: totalDiscount,
      surcharge,
      total: finalTotal,
    };
  }, [
    cashierSelectedOrder,
    cashierMergedOrders,
    cashierDiscountType,
    cashierDiscountRate,
    cashierDiscountFlat,
    cashierSurchargeType,
    cashierSurchargeRate,
    cashierSurchargeFlat,
    cashierPaymentMethod,
    menuItems,
  ]);

  // Req 4 Option B (SSOT Read-Side Projection): project scheduled online takeout orders from orders SSOT
  const scheduledTakeoutOrders = useMemo(() => {
    return (orders || [])
      .filter(
        (o) =>
          o.isDeleted !== true &&
          o.status !== 'cancelled' &&
          isTakeoutOrder(o) &&
          Boolean(
            o.takeoutInfo?.customerName ||
              o.takeoutInfo?.phone ||
              o.takeoutInfo?.pickupTime ||
              o.pickupTime
          )
      )
      .sort((a, b) => {
        const dateA =
          a.takeoutInfo?.pickupDate || a.pickupDate || (a.createdAt ? a.createdAt.slice(0, 10) : '');
        const dateB =
          b.takeoutInfo?.pickupDate || b.pickupDate || (b.createdAt ? b.createdAt.slice(0, 10) : '');
        if (dateA !== dateB) return dateB.localeCompare(dateA);
        const timeA = a.takeoutInfo?.pickupTime || a.pickupTime || '';
        const timeB = b.takeoutInfo?.pickupTime || b.pickupTime || '';
        return timeA.localeCompare(timeB);
      });
  }, [orders]);

  useEffect(() => {
    if (cashierCalculatedTotals) {
      setCashierCashReceived(cashierCalculatedTotals.total);
    }
  }, [cashierCalculatedTotals.total]);

  return {
    cashierSelectedOrder,
    cashierCandidateOrders,
    cashierMergedOrders,
    cashierCalculatedTotals,
    scheduledTakeoutOrders,
  };
}
