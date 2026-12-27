import { Language } from '../types';
import {
  CATEGORY_I18N_PRESETS,
  type CategoryI18nPreset,
  normalizeCategoryId,
  generateRandomCategoryId,
  resolveCategoryId,
  getCategoryPreset as getSharedCategoryPreset,
  resolveCategoryMultilingualNames as resolveSharedCategoryMultilingualNames,
} from '@sabay/shared';
export const TRANSLATION_DICTIONARY: Record<string, Partial<Record<Language, string>>> = {};

let dishDictLoadPromise: Promise<void> | null = null;
let dishDictLoaded = false;

export function ensureDishTranslationDictionary(): Promise<void> {
  if (dishDictLoaded) return Promise.resolve();
  if (dishDictLoadPromise) return dishDictLoadPromise;
  dishDictLoadPromise = import('./i18n/dishTranslationDictionary')
    .then((mod) => {
      Object.assign(TRANSLATION_DICTIONARY, mod.TRANSLATION_DICTIONARY);
      dishDictLoaded = true;
    })
    .catch((err) => {
      dishDictLoadPromise = null;
      console.warn('[i18n] Failed to dynamically load dish translation dictionary:', err);
    });
  return dishDictLoadPromise;
}

export {
  CATEGORY_I18N_PRESETS,
  type CategoryI18nPreset,
  normalizeCategoryId,
  generateRandomCategoryId,
  resolveCategoryId,
};

/**
 * Safely resolves localized text from a potentially malformed or string-only object.
 * Intelligently falls back to dictionary translation or alternative languages if current language is unavailable or identical to Chinese.
 */
export const getLocalizedText = (
  textObj: { [key in Language]?: string } | string | undefined | null,
  currentLang: Language
): string => {
  if (!textObj) return '';

  let parsedObj: { [key in Language]?: string } | any | null = null;
  let rawStr = '';

  if (typeof textObj === 'string') {
    const trimmed = textObj.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        parsedObj = JSON.parse(trimmed);
      } catch {
        rawStr = textObj;
      }
    } else {
      rawStr = textObj;
    }
  } else if (typeof textObj === 'object') {
    parsedObj = textObj;
  }

  // 1. Direct match if parsedObj exists
  if (parsedObj) {
    const dRaw = parsedObj[currentLang];
    const zRaw = parsedObj['zh'];
    const directVal = typeof dRaw === 'string' ? dRaw.trim() : (dRaw ? String(dRaw).trim() : undefined);
    const zhVal = typeof zRaw === 'string' ? zRaw.trim() : (zRaw ? String(zRaw).trim() : '');

    // If directVal exists and is NOT identical to zhVal (or if currentLang is zh), return it!
    if (directVal && (currentLang === 'zh' || directVal !== zhVal)) {
      return directVal;
    }

    // Check dictionary using zhVal or any available value
    const lookupKey = zhVal || (parsedObj['en'] ? String(parsedObj['en']).trim() : '');
    if (lookupKey && TRANSLATION_DICTIONARY[lookupKey]?.[currentLang]) {
      return TRANSLATION_DICTIONARY[lookupKey]![currentLang]!;
    }

    // Fallback to English if currentLang is not zh/en and en is distinct from zh
    if (currentLang !== 'en' && parsedObj['en'] && parsedObj['en'] !== zhVal) {
      return parsedObj['en'];
    }

    // Fallback to zh or first non-empty value
    return zhVal || parsedObj['en'] || parsedObj['ru'] || parsedObj['es'] || parsedObj['th'] || parsedObj['ja'] || parsedObj['ko'] || parsedObj['vi'] || '';
  }

  // 2. If textObj was a raw string
  if (rawStr) {
    // Check dictionary
    if (TRANSLATION_DICTIONARY[rawStr]?.[currentLang]) {
      return TRANSLATION_DICTIONARY[rawStr]![currentLang]!;
    }

    // Check for "Chinese / English" split format
    if (rawStr.includes('/')) {
      const parts = rawStr.split('/').map(s => s.trim());
      if (parts.length >= 2) {
        if (currentLang === 'zh') return parts[0];
        return parts[1] || parts[0];
      }
    }

    // Check for "Chinese (English)" format
    const match = rawStr.match(/^(.+?)\s*\((.+?)\)$/);
    if (match) {
      if (currentLang === 'zh') return match[1].trim();
      return match[2].trim();
    }

    return rawStr;
  }

  return '';
};

/**
 * Universal translation helper by key and language
 */
export const translateKey = (key: string, currentLang: Language = 'zh'): string => {
  if (!key) return '';
  return TRANSLATION_DICTIONARY[key]?.[currentLang] || key;
};

export const SUPPORTED_LANGUAGES: { code: Language; name: string; nativeName: string; short: string }[] = [
  { code: 'zh', name: '正體中文', nativeName: '繁體中文', short: 'TW' },
  { code: 'en', name: '英文', nativeName: 'English', short: 'EN' },
  { code: 'th', name: '泰文', nativeName: 'ไทย', short: 'TH' },
  { code: 'ja', name: '日文', nativeName: '日本語', short: 'JP' },
  { code: 'ko', name: '韓文', nativeName: '한국어', short: 'KR' },
  { code: 'vi', name: '越南文', nativeName: 'Tiếng Việt', short: 'VN' },
  { code: 'ru', name: '俄文', nativeName: 'Русский', short: 'RU' },
  { code: 'es', name: '西班牙文', nativeName: 'Español', short: 'ES' },
];

const GOOGLE_LANG_MAP: Record<Language, string> = {
  zh: 'zh-TW',
  en: 'en',
  th: 'th',
  ja: 'ja',
  ko: 'ko',
  vi: 'vi',
  ru: 'ru',
  es: 'es',
};

export const translateTextToLanguage = async (
  text: string,
  targetLang: Language,
  sourceLang: Language = 'zh'
): Promise<string> => {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (targetLang === sourceLang) return trimmed;

  // 1. Check built-in dictionary
  if (TRANSLATION_DICTIONARY[trimmed]?.[targetLang]) {
    return TRANSLATION_DICTIONARY[trimmed]![targetLang]!;
  }

  // 2. Fetch via Google Translate public API
  try {
    const sl = GOOGLE_LANG_MAP[sourceLang] || 'auto';
    const tl = GOOGLE_LANG_MAP[targetLang] || targetLang;
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=${encodeURIComponent(trimmed)}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.[0])) {
        const translated = data[0].map((item: any) => item?.[0] || '').join('').trim();
        if (translated) return translated;
      }
    }
  } catch (err) {
    console.warn(`[AutoTranslate] Failed to translate "${trimmed}" to ${targetLang}:`, err);
  }

  return '';
};

// Ensure all CATEGORY_I18N_PRESETS are registered in TRANSLATION_DICTIONARY
Object.entries(CATEGORY_I18N_PRESETS).forEach(([zhKey, preset]) => {
  if (!TRANSLATION_DICTIONARY[zhKey]) {
    TRANSLATION_DICTIONARY[zhKey] = {
      zh: zhKey,
      en: preset.en,
      th: preset.th,
      ja: preset.ja,
      ko: preset.ko,
      vi: preset.vi,
      ru: preset.ru,
      es: preset.es,
    };
  }
});

/**
 * Looks up a category preset by Traditional Chinese name (or dictionary match).
 */
export const getCategoryPreset = (zhName?: string | null): CategoryI18nPreset | null => {
  return getSharedCategoryPreset(zhName, TRANSLATION_DICTIONARY);
};

/**
 * Synchronously resolves multilingual category names using CATEGORY_I18N_PRESETS and TRANSLATION_DICTIONARY.
 */
export const resolveCategoryMultilingualNames = (
  input: Partial<Record<Language, string>> | string | null | undefined,
  options?: { overwriteExisting?: boolean; fallbackToSource?: boolean }
): Record<Language, string> => {
  return resolveSharedCategoryMultilingualNames(input, {
    ...options,
    customDictionary: TRANSLATION_DICTIONARY,
  });
};

/**
 * Asynchronously populates missing (or all, when overwriteExisting=true) multilingual category names.
 * 1. Synchronously resolves via CATEGORY_I18N_PRESETS / TRANSLATION_DICTIONARY (zero latency, zero cost).
 * 2. Falls back to translateTextToLanguage for any remaining empty language fields.
 * 3. When fallbackToSource=true, ensures no language field remains empty if zh is provided.
 */
export const autoFillCategoryTranslations = async (
  input: Partial<Record<Language, string>>,
  options?: { overwriteExisting?: boolean; fallbackToSource?: boolean }
): Promise<Record<Language, string>> => {
  const overwrite = Boolean(options?.overwriteExisting);
  const fallbackToSource = Boolean(options?.fallbackToSource);

  const resolved = resolveCategoryMultilingualNames(input, {
    overwriteExisting: overwrite,
    fallbackToSource: false,
  });

  const zhText = resolved.zh.trim();
  if (!zhText) return resolved;

  const preset = getCategoryPreset(zhText);
  const targetLangs: Exclude<Language, 'zh'>[] = ['en', 'th', 'ja', 'ko', 'vi', 'ru', 'es'];

  const langsToFetch = targetLangs.filter((lang) => {
    if (!resolved[lang]) return true;
    if (overwrite && !preset?.[lang]) return true;
    return false;
  });

  if (langsToFetch.length > 0) {
    await Promise.all(
      langsToFetch.map(async (lang) => {
        const translated = await translateTextToLanguage(zhText, lang, 'zh');
        if (translated) {
          resolved[lang] = translated;
        }
      })
    );
  }

  if (fallbackToSource) {
    const fallbackText = resolved.en || zhText;
    for (const lang of targetLangs) {
      if (!resolved[lang]) {
        resolved[lang] = fallbackText;
      }
    }
  }

  return resolved;
};
