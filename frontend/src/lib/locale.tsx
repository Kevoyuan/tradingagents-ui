import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { zhCN } from './zh-CN';

type Locale = 'en' | 'zh-CN';
type Values = Readonly<Record<string, string | number>>;
type Translate = (message: string, values?: Values) => string;

function interpolate(message: string, values?: Values): string {
  return values ? message.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.hasOwn(values, key) ? String(values[key]) : match) : message;
}
const languageKey = 'tradingagents:ui-language';

const LocaleContext = createContext<{
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
}>({ locale: 'en', setLocale: () => {}, t: message => message });

function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem(languageKey);
    if (saved === 'en' || saved === 'zh-CN') return saved;
  } catch { /* Storage is optional. */ }
  return /^zh(?:-|$)/i.test(navigator.language) ? 'zh-CN' : 'en';
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState(initialLocale);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  const ctx = useMemo(() => ({
    locale,
    setLocale: (next: Locale) => {
      setLocale(next);
      try { localStorage.setItem(languageKey, next); } catch { /* Storage is optional. */ }
    },
    t: (message: string, values?: Values) =>
      interpolate(locale === 'zh-CN' && Object.hasOwn(zhCN, message) ? zhCN[message] : message, values),
  }), [locale]);
  return <LocaleContext.Provider value={ctx}>{children}</LocaleContext.Provider>;
}

export const useLocale = () => useContext(LocaleContext);

export function LanguageToggle({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { locale, setLocale } = useLocale();
  const next = locale === 'en' ? 'zh-CN' : 'en';
  const label = next === 'zh-CN' ? '中文' : 'English';
  return (
    <button type="button" lang={next} aria-label={label} title={label} className={className}
      onClick={() => setLocale(next)}>
      {compact && next === 'en' ? 'EN' : label}
    </button>
  );
}
