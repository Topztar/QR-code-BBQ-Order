import { MenuItem, Category, Language } from '../../types';
import { evaluateDishAvailability } from '../../utils/menuAvailability';
import { INITIAL_MENU, INITIAL_CATEGORIES } from '../../data';
import { getTaiwanDateString } from '../../utils/dateUtils';

/**
 * Pure frontend calculation for whether a reservation is "upcoming",
 * avoiding high-frequency client-side mutation polling.
 */
export const isReservationUpcoming = (res: { status: string; date?: string; time?: string }): boolean => {
  if (res.status === 'upcoming') return true;
  if (res.status !== 'confirmed') return false;
  if (!res.date || !res.time) return false;
  const [year, month, day] = res.date.split('-').map(Number);
  const [hour, minute] = res.time.split(':').map(Number);
  if (isNaN(year) || isNaN(month) || isNaN(day) || isNaN(hour) || isNaN(minute)) return false;
  const resDateTime = new Date(year, month - 1, day, hour, minute);
  const diffMinutes = (resDateTime.getTime() - Date.now()) / (1000 * 60);
  return diffMinutes > -120 && diffMinutes <= 60;
};

// Deterministic orderIndex comparator (nulls/undefined pushed to bottom, tie-break by id)
export const sortByOrderIndex = <T extends { id?: string; orderIndex?: number }>(items: T[]): T[] => {
  return [...items].sort((a, b) => {
    const idxA = typeof a.orderIndex === 'number' && Number.isFinite(a.orderIndex) ? a.orderIndex : 999999;
    const idxB = typeof b.orderIndex === 'number' && Number.isFinite(b.orderIndex) ? b.orderIndex : 999999;
    if (idxA !== idxB) return idxA - idxB;
    return String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });
};

// Helper to enrich menu items with missing translations and enforce deterministic orderIndex sorting
export const enrichMenuItems = (items: MenuItem[]): MenuItem[] => {
  if (!Array.isArray(items)) return [];
  const defaults = INITIAL_MENU || [];
  const enriched = items.map(item => {
    const todayStr = getTaiwanDateString();
    let processedItem = item;
    const defaultItem = defaults.find(x => x.id === item.id);

    if (defaultItem) {
      const cleanName = { ...item.name };
      const cleanDesc = { ...item.description };
      ['ko', 'ja', 'th', 'vi', 'ru', 'es'].forEach(lang => {
        if (cleanName[lang as Language] === cleanName['zh']) delete cleanName[lang as Language];
        if (cleanDesc[lang as Language] === cleanDesc['zh']) delete cleanDesc[lang as Language];
      });
      const name = { ...defaultItem.name, ...cleanName };
      const description = { ...defaultItem.description, ...cleanDesc };
      processedItem = { ...item, name, description };
    }

    const { isAvailable, effectiveSoldOutType } = evaluateDishAvailability(processedItem, todayStr);
    return {
      ...processedItem,
      available: isAvailable,
      soldOutType: effectiveSoldOutType,
    };
  });
  return sortByOrderIndex(enriched);
};

// Helper to enrich categories with missing translations and enforce deterministic orderIndex sorting
export const enrichCategories = (cats: Category[]): Category[] => {
  if (!Array.isArray(cats)) return [];
  const defaults = INITIAL_CATEGORIES || [];
  const enriched = cats.map(cat => {
    const defaultCat = defaults.find(c => c.id === cat.id);
    if (defaultCat) {
      const name = { ...defaultCat.name, ...cat.name };
      return { ...cat, name };
    }
    return cat;
  });
  return sortByOrderIndex(enriched);
};
