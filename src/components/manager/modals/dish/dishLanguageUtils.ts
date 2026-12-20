import { Language } from '../../../../types';

export const ALL_LANGUAGES: Language[] = ['zh', 'en', 'th', 'ja', 'ko', 'vi', 'ru', 'es'];

export const LANG_CONFIG: Record<
  Language,
  { label: string; namePlaceholder: string; descPlaceholder: string; flag: string; short: string }
> = {
  zh: {
    label: '正體中文 (繁體中文) *必填',
    namePlaceholder: '例如：特選泰式烤牛肉串',
    descPlaceholder: '例如：主廚特調泰式香料醃製，炭火直烤香氣四溢，附獨家秘醬。',
    flag: '🇹🇼',
    short: 'TW',
  },
  en: {
    label: '英文 (English)',
    namePlaceholder: 'e.g. Thai Grilled Beef Skewers',
    descPlaceholder: 'e.g. Marinated with authentic Thai spices, charcoal-grilled to perfection.',
    flag: '🇺🇸',
    short: 'EN',
  },
  th: {
    label: '泰文 (ภาษาไทย)',
    namePlaceholder: 'เช่น เนื้อย่างสมุนไพรไทย',
    descPlaceholder: 'เช่น หมักด้วยสมุนไพรสูตรพิเศษ ย่างบนเตาถ่านหอมกรุ่น เสิร์ฟพร้อมน้ำจิ้มรสเด็ด',
    flag: '🇹🇭',
    short: 'TH',
  },
  ja: {
    label: '日文 (日本語)',
    namePlaceholder: '例：特製タイ風牛串焼き',
    descPlaceholder: '例：厳選されたスパイスで漬け込み、炭火で香ばしく焼き上げました。特製タレ付き。',
    flag: '🇯🇵',
    short: 'JP',
  },
  ko: {
    label: '韓文 (한국어)',
    namePlaceholder: '예: 태국식 특제 소고기 꼬치구이',
    descPlaceholder: '예: 특제 타이 향신료로 숙성하여 숯불에 구워낸 고소하고 부드러운 소고기 꼬치구이.',
    flag: '🇰🇷',
    short: 'KR',
  },
  vi: {
    label: '越南文 (Tiếng Việt)',
    namePlaceholder: 'Ví dụ: Bò xiên nướng kiểu Thái',
    descPlaceholder: 'Ví dụ: Thịt bò ướp gia vị Thái đặc trưng nướng than thơm lừng, kèm nước chấm đặc biệt.',
    flag: '🇻🇳',
    short: 'VN',
  },
  ru: {
    label: '俄文 (Русский)',
    namePlaceholder: 'Например: Шашлык из говядины по-тайски',
    descPlaceholder: 'Например: Маринованная говядина в тайских специях, обжаренная на углях с фирменным соусом.',
    flag: '🇷🇺',
    short: 'RU',
  },
  es: {
    label: '西班牙文 (Español)',
    namePlaceholder: 'Ej: Brochetas de ternera tailandesa',
    descPlaceholder: 'Ej: Ternera marinada con especias tailandesas a la parrilla de carbón, servida con salsa especial.',
    flag: '🇪🇸',
    short: 'ES',
  },
};

export const EMPTY_LANG_MAP: Record<Language, string> = {
  zh: '',
  en: '',
  th: '',
  ja: '',
  ko: '',
  vi: '',
  ru: '',
  es: '',
};

export const normalizeLanguageMap = (
  primaryInput: any,
  secondaryInput?: any
): Record<Language, string> => {
  const result: Record<Language, string> = { ...EMPTY_LANG_MAP };

  const extractObject = (val: any): Record<string, any> => {
    if (!val) return {};
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed;
          }
        } catch {
          // not valid json
        }
      }
      return { zh: val };
    }
    if (typeof val === 'object' && !Array.isArray(val)) {
      return val;
    }
    return { zh: String(val) };
  };

  const pObj = extractObject(primaryInput);
  const sObj = extractObject(secondaryInput);

  ALL_LANGUAGES.forEach((lang) => {
    let candidate = pObj[lang];
    if (
      candidate === undefined ||
      candidate === null ||
      (typeof candidate === 'object' && !Array.isArray(candidate))
    ) {
      candidate = sObj[lang];
    }
    if (typeof candidate === 'string') {
      result[lang] = candidate;
    } else if (typeof candidate === 'number' || typeof candidate === 'boolean') {
      result[lang] = String(candidate);
    } else {
      result[lang] = '';
    }
  });

  if (!result.zh) {
    if (typeof primaryInput === 'string' && !primaryInput.startsWith('{')) {
      result.zh = primaryInput;
    } else if (typeof secondaryInput === 'string' && !secondaryInput.startsWith('{')) {
      result.zh = secondaryInput;
    }
  }

  return result;
};
