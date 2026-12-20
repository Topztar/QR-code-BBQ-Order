import React, { useState } from 'react';
import { Language } from '../../../../types';
import { translateTextToLanguage } from '../../../../utils/i18n';
import { ALL_LANGUAGES, LANG_CONFIG } from './dishLanguageUtils';

export interface DishMultilingualEditorProps {
  names: Record<Language, string>;
  descs: Record<Language, string>;
  setItemNames: React.Dispatch<React.SetStateAction<Record<Language, string>>>;
  setItemDescs: React.Dispatch<React.SetStateAction<Record<Language, string>>>;
}

export const DishMultilingualEditor: React.FC<DishMultilingualEditorProps> = ({
  names,
  descs,
  setItemNames,
  setItemDescs,
}) => {
  const [activeLangTab, setActiveLangTab] = useState<Language>('zh');
  const [viewMode, setViewMode] = useState<'tabs' | 'all'>('tabs');
  const [isTranslatingAll, setIsTranslatingAll] = useState(false);
  const [translatingLang, setTranslatingLang] = useState<Language | null>(null);

  const handleNameChange = (lang: Language, value: string) => {
    setItemNames((prev) => ({ ...prev, [lang]: value }));
  };

  const handleDescChange = (lang: Language, value: string) => {
    setItemDescs((prev) => ({ ...prev, [lang]: value }));
  };

  const handleAutoTranslateAll = async () => {
    const rawZhName = typeof names.zh === 'string' ? names.zh : '';
    const rawEnName = typeof names.en === 'string' ? names.en : '';
    const rawZhDesc = typeof descs.zh === 'string' ? descs.zh : '';
    const rawEnDesc = typeof descs.en === 'string' ? descs.en : '';

    const sourceName = (rawZhName || rawEnName).trim();
    const sourceDesc = (rawZhDesc || rawEnDesc).trim();
    const sourceLang: Language = rawZhName.trim() ? 'zh' : 'en';

    if (!sourceName && !sourceDesc) {
      alert('請先填寫正體中文或英文的餐點名稱或說明，即可自動翻譯補齊其他 7 國語言！');
      return;
    }

    setIsTranslatingAll(true);
    try {
      const updatedNames = { ...names };
      const updatedDescs = { ...descs };

      await Promise.all(
        ALL_LANGUAGES.map(async (lang) => {
          if (lang === sourceLang) return;
          const curName = typeof updatedNames[lang] === 'string' ? updatedNames[lang].trim() : '';
          if (sourceName && (!curName || curName === sourceName)) {
            const transName = await translateTextToLanguage(sourceName, lang, sourceLang);
            if (transName) updatedNames[lang] = transName;
          }
          const curDesc = typeof updatedDescs[lang] === 'string' ? updatedDescs[lang].trim() : '';
          if (sourceDesc && (!curDesc || curDesc === sourceDesc)) {
            const transDesc = await translateTextToLanguage(sourceDesc, lang, sourceLang);
            if (transDesc) updatedDescs[lang] = transDesc;
          }
        })
      );

      setItemNames(updatedNames);
      setItemDescs(updatedDescs);
    } catch (err) {
      console.error('Auto translate error:', err);
    } finally {
      setIsTranslatingAll(false);
    }
  };

  const handleTranslateSingleLang = async (targetLang: Language) => {
    const rawZhName = typeof names.zh === 'string' ? names.zh : '';
    const rawEnName = typeof names.en === 'string' ? names.en : '';
    const rawZhDesc = typeof descs.zh === 'string' ? descs.zh : '';
    const rawEnDesc = typeof descs.en === 'string' ? descs.en : '';

    const sourceName = (rawZhName || rawEnName).trim();
    const sourceDesc = (rawZhDesc || rawEnDesc).trim();
    const sourceLang: Language = rawZhName.trim() ? 'zh' : 'en';

    if (!sourceName && !sourceDesc) {
      alert('請先填寫正體中文或英文餐點名稱或說明！');
      return;
    }

    setTranslatingLang(targetLang);
    try {
      if (sourceName) {
        const transName = await translateTextToLanguage(sourceName, targetLang, sourceLang);
        if (transName) handleNameChange(targetLang, transName);
      }
      if (sourceDesc) {
        const transDesc = await translateTextToLanguage(sourceDesc, targetLang, sourceLang);
        if (transDesc) handleDescChange(targetLang, transDesc);
      }
    } catch (err) {
      console.error('Translate single lang error:', err);
    } finally {
      setTranslatingLang(null);
    }
  };

  return (
    <div className="space-y-3 border border-amber-500/20 bg-amber-500/[0.03] p-3.5 rounded-xl text-left">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-2.5">
        <div>
          <div className="flex items-center space-x-1.5">
            <span className="text-sm">🌐</span>
            <label className="text-amber-400 font-bold text-xs tracking-wide">
              多國語言餐點設定 Multilingual Details
            </label>
            <span className="bg-amber-400/10 text-amber-400 text-[10px] px-1.5 py-0.5 rounded font-mono font-bold">
              8 Languages
            </span>
          </div>
          <p className="text-[10px] text-zinc-400 mt-0.5">
            完整對齊 Firestore 8 國語系標準格式，顧客切換語言時即可正確顯示。
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            type="button"
            disabled={isTranslatingAll}
            onClick={handleAutoTranslateAll}
            className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold rounded-lg text-[10.5px] flex items-center space-x-1 shadow transition active:scale-95 cursor-pointer"
            title="依據正體中文/英文內容，自動翻譯補齊其餘 7 國語言"
          >
            <span>{isTranslatingAll ? '🔄' : '✨'}</span>
            <span>{isTranslatingAll ? '多語系翻譯中...' : '一鍵自動翻譯'}</span>
          </button>

          <div className="flex rounded-lg bg-black/40 p-0.5 border border-white/10 text-[10px]">
            <button
              type="button"
              onClick={() => setViewMode('tabs')}
              className={`px-2 py-0.5 rounded transition cursor-pointer ${
                viewMode === 'tabs'
                  ? 'bg-zinc-750 bg-zinc-700 text-white font-bold shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              分頁模式
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`px-2 py-0.5 rounded transition cursor-pointer ${
                viewMode === 'all'
                  ? 'bg-zinc-750 bg-zinc-700 text-white font-bold shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              全部展開
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'tabs' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1 bg-black/30 p-1 rounded-xl border border-white/5">
            {ALL_LANGUAGES.map((lang) => {
              const cfg = LANG_CONFIG[lang];
              const isCurrent = activeLangTab === lang;
              const hasName =
                typeof names[lang] === 'string' ? !!names[lang].trim() : !!String(names[lang] || '').trim();
              const hasDesc =
                typeof descs[lang] === 'string' ? !!descs[lang].trim() : !!String(descs[lang] || '').trim();
              const isComplete = hasName && hasDesc;
              const isPartial = hasName || hasDesc;

              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setActiveLangTab(lang)}
                  className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-[11px] transition cursor-pointer ${
                    isCurrent
                      ? 'bg-amber-500 text-slate-950 font-bold shadow-md'
                      : 'text-zinc-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <span>{cfg.flag}</span>
                  <span>{cfg.short}</span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isComplete
                        ? isCurrent ? 'bg-slate-950' : 'bg-emerald-400'
                        : isPartial
                          ? isCurrent ? 'bg-slate-900' : 'bg-amber-400'
                          : isCurrent ? 'bg-slate-800/40' : 'bg-zinc-600'
                    }`}
                    title={isComplete ? '已填妥名稱與說明' : isPartial ? '部分填寫' : '尚未填寫'}
                  />
                </button>
              );
            })}
          </div>

          <div className="bg-black/40 border border-white/5 p-3 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="text-base">{LANG_CONFIG[activeLangTab].flag}</span>
                <span className="font-bold text-white text-xs">{LANG_CONFIG[activeLangTab].label}</span>
              </div>
              {activeLangTab !== 'zh' && (
                <button
                  type="button"
                  disabled={translatingLang === activeLangTab}
                  onClick={() => handleTranslateSingleLang(activeLangTab)}
                  className="text-[10px] text-amber-400 hover:text-amber-300 bg-amber-400/10 hover:bg-amber-400/20 px-2 py-0.5 rounded border border-amber-400/20 transition flex items-center space-x-1 active:scale-95 cursor-pointer"
                >
                  <span>{translatingLang === activeLangTab ? '🔄' : '⚡'}</span>
                  <span>{translatingLang === activeLangTab ? '翻譯中...' : '從中文自動翻譯此語言'}</span>
                </button>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-zinc-400 block text-[11px]">
                餐點名稱 Dish Name ({LANG_CONFIG[activeLangTab].short})
                {activeLangTab === 'zh' && <span className="text-rose-400 font-bold ml-1">*</span>}
              </label>
              <input
                type="text"
                value={typeof names[activeLangTab] === 'string' ? names[activeLangTab] : ''}
                onChange={(e) => handleNameChange(activeLangTab, e.target.value)}
                placeholder={LANG_CONFIG[activeLangTab].namePlaceholder}
                className="w-full bg-[#1e1e1e] border border-white/10 rounded px-2.5 py-1.5 text-white text-xs focus:border-amber-400/50 outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-zinc-400 block text-[11px]">
                餐點描述說明 Description ({LANG_CONFIG[activeLangTab].short})
              </label>
              <textarea
                rows={2}
                value={typeof descs[activeLangTab] === 'string' ? descs[activeLangTab] : ''}
                onChange={(e) => handleDescChange(activeLangTab, e.target.value)}
                placeholder={LANG_CONFIG[activeLangTab].descPlaceholder}
                className="w-full bg-[#1e1e1e] border border-white/10 rounded px-2.5 py-1.5 text-white text-xs focus:border-amber-400/50 outline-none"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <span className="text-[11px] font-bold text-amber-300 block">🍜 各國語言餐點名稱 Dish Names</span>
            <div className="grid grid-cols-2 gap-2.5">
              {ALL_LANGUAGES.map((lang) => (
                <div key={`name-${lang}`} className="space-y-1 bg-black/30 p-2 rounded-lg border border-white/5">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-zinc-300 flex items-center gap-1 font-medium">
                      <span>{LANG_CONFIG[lang].flag}</span>
                      <span>
                        {LANG_CONFIG[lang].short} - {LANG_CONFIG[lang].label.split(' ')[0]}
                      </span>
                    </span>
                    {lang !== 'zh' && (
                      <button
                        type="button"
                        onClick={() => handleTranslateSingleLang(lang)}
                        className="text-amber-400 hover:text-amber-300 text-[9.5px] cursor-pointer"
                        title="從中文翻譯"
                      >
                        ⚡翻譯
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={typeof names[lang] === 'string' ? names[lang] : ''}
                    onChange={(e) => handleNameChange(lang, e.target.value)}
                    placeholder={LANG_CONFIG[lang].namePlaceholder}
                    className="w-full bg-[#1e1e1e] border border-white/10 rounded px-2 py-1 text-white text-xs focus:border-amber-400/50 outline-none"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-white/5 pt-3">
            <span className="text-[11px] font-bold text-amber-300 block">📝 各國語言餐點描述 Descriptions</span>
            <div className="grid grid-cols-2 gap-2.5">
              {ALL_LANGUAGES.map((lang) => (
                <div key={`desc-${lang}`} className="space-y-1 bg-black/30 p-2 rounded-lg border border-white/5">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-zinc-300 flex items-center gap-1 font-medium">
                      <span>{LANG_CONFIG[lang].flag}</span>
                      <span>
                        {LANG_CONFIG[lang].short} - {LANG_CONFIG[lang].label.split(' ')[0]}
                      </span>
                    </span>
                    {lang !== 'zh' && (
                      <button
                        type="button"
                        onClick={() => handleTranslateSingleLang(lang)}
                        className="text-amber-400 hover:text-amber-300 text-[9.5px] cursor-pointer"
                        title="從中文翻譯名稱與說明"
                      >
                        ⚡翻譯
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    value={typeof descs[lang] === 'string' ? descs[lang] : ''}
                    onChange={(e) => handleDescChange(lang, e.target.value)}
                    placeholder={LANG_CONFIG[lang].descPlaceholder}
                    className="w-full bg-[#1e1e1e] border border-white/10 rounded px-2 py-1 text-white text-xs focus:border-amber-400/50 outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
