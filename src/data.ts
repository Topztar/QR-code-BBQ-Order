import { Language } from './types';
import { INITIAL_TRANSLATIONS } from './constants/translations';

// Pre-populated synchronous master translations store
export let TRANSLATIONS: { [key: string]: { [lang in Language]?: string } } = { ...INITIAL_TRANSLATIONS };
export let INITIAL_CATEGORIES: any[] = [];
export let INITIAL_MENU: any[] = [];
export async function loadData() {
  try {
    const response = await fetch('/data.json');
    if (!response.ok) return;
    const data = await response.json();
    if (data.TRANSLATIONS && Object.keys(data.TRANSLATIONS).length > 0) {
      Object.assign(TRANSLATIONS, data.TRANSLATIONS);
    }
    if (data.INITIAL_CATEGORIES) INITIAL_CATEGORIES = data.INITIAL_CATEGORIES;
    if (data.INITIAL_MENU) INITIAL_MENU = data.INITIAL_MENU;
  } catch (err) {
    console.warn('loadData fallback to synchronous store:', err);
  }
}
