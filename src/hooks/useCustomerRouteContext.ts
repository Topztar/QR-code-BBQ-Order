import { useState, useEffect, useMemo } from 'react';
import { apiFetch } from '../lib/api';
import { isTakeoutTable, isValidTableFormat } from '@sabay/shared';

const normalizeCustomerPath = (pathname: string): string =>
  pathname.replace(/\/+$/, '').toLowerCase() || '/';

export function useCustomerRouteContext(isOrderRoute: boolean) {
  const [selectedTable, setSelectedTable] = useState(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const tableParam = searchParams.get('table') || searchParams.get('tableNumber');
      if (tableParam && isValidTableFormat(tableParam)) {
        return tableParam;
      }
      const path = normalizeCustomerPath(window.location.pathname);
      if (
        isOrderRoute ||
        path === '/order' ||
        searchParams.get('mode') === 'order' ||
        searchParams.get('action') === 'order'
      ) {
        const nextNum = Math.floor(100 + Math.random() * 900);
        return `外帶 ${nextNum}`;
      }
    }
    return '5';
  });

  const [isTableFixed, setIsTableFixed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return isOrderRoute;
    const searchParams = new URLSearchParams(window.location.search);
    const tableParam = searchParams.get('table') || searchParams.get('tableNumber');
    const path = normalizeCustomerPath(window.location.pathname);
    return Boolean(
      (tableParam && isValidTableFormat(tableParam)) ||
        isOrderRoute ||
        path === '/order' ||
        searchParams.get('mode') === 'order' ||
        searchParams.get('action') === 'order'
    );
  });

  const [urlReservationParams, setUrlReservationParams] = useState<any>(null);
  const [validUrlReservationParams, setValidUrlReservationParams] = useState<any>(null);
  const [urlReservationCheckDone, setUrlReservationCheckDone] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const searchParams = new URLSearchParams(window.location.search);
    const tableParam = searchParams.get('table') || searchParams.get('tableNumber');
    const reserveNoParam = searchParams.get('reservationNo') || searchParams.get('resNo');
    const resDateParam = searchParams.get('resDate') || searchParams.get('date');
    const resTimeParam = searchParams.get('resTime') || searchParams.get('time');
    const resNameParam = searchParams.get('resName') || searchParams.get('name');

    if (reserveNoParam) {
      setUrlReservationParams({
        reservationNo: reserveNoParam,
        resDate: resDateParam,
        resTime: resTimeParam,
        resName: resNameParam,
      });
    } else {
      setUrlReservationParams(null);
      setValidUrlReservationParams(null);
      setUrlReservationCheckDone(true);
    }

    if (tableParam && isValidTableFormat(tableParam)) {
      setSelectedTable(tableParam);
      setIsTableFixed(true);
    } else if (isOrderRoute) {
      setSelectedTable((prev) =>
        isTakeoutTable(prev) ? prev : `外帶 ${Math.floor(100 + Math.random() * 900)}`
      );
      setIsTableFixed(true);
    }
  }, [isOrderRoute]);

  useEffect(() => {
    const reservationNo = urlReservationParams?.reservationNo;
    if (!reservationNo) return;

    let cancelled = false;
    setUrlReservationCheckDone(false);

    apiFetch(`/api/reservations/verify?no=${encodeURIComponent(reservationNo)}`, {
      skipAuth: true,
    })
      .then(async (res) => {
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (data && data.valid === true) {
            setValidUrlReservationParams({
              ...urlReservationParams,
              resDate: data.reservationDate || urlReservationParams.resDate,
              resTime: data.reservationTime || urlReservationParams.resTime,
              tableNumber: data.tableNumber || urlReservationParams.tableNumber,
            });
            setUrlReservationCheckDone(true);
            return;
          }
        }
        setValidUrlReservationParams(null);
        setUrlReservationCheckDone(true);
      })
      .catch(() => {
        if (cancelled) return;
        setValidUrlReservationParams(null);
        setUrlReservationCheckDone(true);
      });

    return () => {
      cancelled = true;
    };
  }, [urlReservationParams]);

  const entrySourceInfo = useMemo(() => {
    if (typeof window === 'undefined') {
      return { source: isOrderRoute ? 'google_business' : 'direct', utm_medium: undefined };
    }
    const params = new URLSearchParams(window.location.search);
    const src = params.get('source');
    const utmMedium = params.get('utm_medium') || undefined;
    const defaultSource = isOrderRoute ? 'google_business' : 'direct';
    return {
      source: src === 'google_business' ? 'google_business' : (src || defaultSource),
      utm_medium: utmMedium,
    };
  }, [isOrderRoute]);

  return {
    selectedTable,
    setSelectedTable,
    isTableFixed,
    urlReservationParams,
    validUrlReservationParams,
    urlReservationCheckDone,
    entrySourceInfo,
  };
}
