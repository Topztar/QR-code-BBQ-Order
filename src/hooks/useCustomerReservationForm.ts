import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { TableConfig, Reservation } from '../types';
import { isValidTaiwanPhone, TAIWAN_PHONE_ERROR_MSG, sanitizePhoneDigits } from '../utils/phoneValidator';
import {
  getAvailableReservationSlots,
  getEarliestReservableOption,
  isReservationTimeAllowed,
  calculateReservationAvailability,
  autoSelectOptimalTables,
} from '../utils/reservationValidator';

interface UseCustomerReservationFormParams {
  tables: TableConfig[];
  reservations: Reservation[];
  operatingHours: any[];
  restDays: string[];
  autoOpenReservationModal: boolean;
  entrySourceInfo: { source: string; utm_medium?: string };
  onAddReservation?: (
    reservation: Omit<Reservation, 'id' | 'createdAt'>
  ) => Promise<{ success: boolean; error?: string }>;
}

export function useCustomerReservationForm({
  tables,
  reservations,
  operatingHours,
  restDays,
  autoOpenReservationModal,
  entrySourceInfo,
  onAddReservation,
}: UseCustomerReservationFormParams) {
  const [showReservationModal, setShowReservationModal] = useState(false);
  const [resCustomerName, setResCustomerName] = useState('');
  const [resPhone, setResPhone] = useState('');
  const [resPhoneError, setResPhoneError] = useState(false);
  const [resDate, setResDate] = useState(() => {
    const earliest = getEarliestReservableOption(operatingHours, restDays);
    return earliest.date;
  });
  const [resTime, setResTime] = useState(() => {
    const earliest = getEarliestReservableOption(operatingHours, restDays);
    return earliest.time;
  });
  const [resGuests, setResGuests] = useState(2);
  const [resTableNumbers, setResTableNumbers] = useState<string[]>(['1']);
  const [isManualTableSelection, setIsManualTableSelection] = useState(false);
  const [resNotes, setResNotes] = useState('');
  const [resSubmitting, setResSubmitting] = useState(false);
  const [resFeedback, setResFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  useEffect(() => {
    if (autoOpenReservationModal) {
      setShowReservationModal(true);
    }
  }, [autoOpenReservationModal]);

  useEffect(() => {
    if (showReservationModal) {
      const validSlots = getAvailableReservationSlots(resDate, operatingHours, restDays);
      if (validSlots.length === 0 || !validSlots.includes(resTime)) {
        const earliest = getEarliestReservableOption(operatingHours, restDays);
        if (earliest.date) setResDate(earliest.date);
        if (earliest.time) setResTime(earliest.time);
      }
    }
  }, [showReservationModal, operatingHours, restDays]);

  const todayDateStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }, []);

  const maxNinetyDaysDateStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 90);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }, []);

  const generateCandidateSlots = useCallback(
    (targetDate: string) => {
      return getAvailableReservationSlots(targetDate, operatingHours, restDays);
    },
    [operatingHours, restDays]
  );

  const reservationAvailabilityInfo = useMemo(() => {
    return calculateReservationAvailability(resDate, resTime, tables, reservations);
  }, [resDate, resTime, tables, reservations]);

  useEffect(() => {
    if (
      reservationAvailabilityInfo.availableWindowCapacity > 0 &&
      resGuests > reservationAvailabilityInfo.availableWindowCapacity
    ) {
      setResGuests(reservationAvailabilityInfo.availableWindowCapacity);
    }
  }, [reservationAvailabilityInfo.availableWindowCapacity, resGuests]);

  useEffect(() => {
    if (!showReservationModal || isManualTableSelection || tables.length === 0) return;
    const selected = autoSelectOptimalTables(reservationAvailabilityInfo.availableTables, resGuests);
    setResTableNumbers(selected);
  }, [resGuests, reservationAvailabilityInfo.availableTables, showReservationModal, isManualTableSelection, tables]);

  const designatedTablesCapacity = useMemo(() => {
    return tables
      .filter((t) => resTableNumbers.includes(t.id))
      .reduce((sum, t) => sum + (t.maxCapacity || 4), 0);
  }, [tables, resTableNumbers]);

  const handleResDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newDate = e.target.value;
    setResDate(newDate);
    setIsManualTableSelection(false);
    const slots = getAvailableReservationSlots(newDate, operatingHours, restDays);
    if (!slots.includes(resTime)) {
      setResTime(slots[0] || '');
    }
  };

  const isResTimeValid = useMemo(() => {
    if (!resDate || !resTime) return false;
    if (restDays && restDays.includes(resDate)) return false;
    const timeAllowed = isReservationTimeAllowed(resDate, resTime);
    if (!timeAllowed.allowed) return false;
    const slots = generateCandidateSlots(resDate);
    return slots.includes(resTime);
  }, [resDate, resTime, restDays, generateCandidateSlots]);

  const handleReservationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddReservation) {
      setResFeedback({ type: 'error', msg: '預約功能未就緒，請洽櫃檯人員。' });
      return;
    }

    const cleanPhone = sanitizePhoneDigits(resPhone, 10);
    if (!isValidTaiwanPhone(cleanPhone)) {
      setResPhoneError(true);
      setResFeedback({
        type: 'error',
        msg: `⚠️ ${TAIWAN_PHONE_ERROR_MSG}`,
      });
      return;
    }
    setResPhoneError(false);

    const timeValidation = isReservationTimeAllowed(resDate, resTime);
    if (!timeValidation.allowed) {
      setResFeedback({
        type: 'error',
        msg: `⚠️ ${timeValidation.reason || '預約時間必須為現在時間 4 小時之後，避免與現場顧客發生桌席衝突！'}`,
      });
      return;
    }

    if (!isResTimeValid) {
      setResFeedback({
        type: 'error',
        msg: '⚠️ 所選預約時間不在可用營業時段內，請重新選擇！',
      });
      return;
    }

    setResSubmitting(true);
    try {
      const res = await onAddReservation({
        customerName: resCustomerName,
        phone: cleanPhone,
        date: resDate,
        time: resTime,
        guestCount: resGuests,
        tableNumber: resTableNumbers.join(', '),
        notes: resNotes,
        status: 'pending',
        source: entrySourceInfo.source,
        utm_medium: entrySourceInfo.utm_medium,
      });
      if (res.success) {
        setResFeedback({ type: 'success', msg: '🎉 預約成功！已為您保留座席。' });
        setTimeout(() => {
          setShowReservationModal(false);
          setResFeedback(null);
        }, 1500);
      } else {
        setResFeedback({ type: 'error', msg: res.error || '預約失敗，請重試。' });
      }
    } catch (err: any) {
      setResFeedback({ type: 'error', msg: err?.message || '預約發生錯誤。' });
    } finally {
      setResSubmitting(false);
    }
  };

  return {
    showReservationModal,
    setShowReservationModal,
    resCustomerName,
    setResCustomerName,
    resPhone,
    setResPhone,
    resPhoneError,
    setResPhoneError,
    resDate,
    handleResDateChange,
    todayDateStr,
    maxNinetyDaysDateStr,
    resTime,
    setResTime,
    isResTimeValid,
    generateCandidateSlots,
    resGuests,
    setResGuests,
    reservationAvailabilityInfo,
    designatedTablesCapacity,
    resTableNumbers,
    setResTableNumbers,
    setIsManualTableSelection,
    resNotes,
    setResNotes,
    resFeedback,
    resSubmitting,
    handleReservationSubmit,
  };
}
