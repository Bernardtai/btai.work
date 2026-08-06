import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { detectLocale, type Locale } from '../i18n';
import { syncLocaleToServer } from '../lib/syncClient';
import { useAuth } from './useAuth';
import { useBootstrap } from './useBootstrap';

const LOCALE_KEY = 'btai_locale';
const LOCALES: Locale[] = ['en', 'zh-TW', 'zh-CN'];

function readStoredLocale(): Locale | null {
  const stored = localStorage.getItem(LOCALE_KEY);
  if (stored === 'en' || stored === 'zh-TW' || stored === 'zh-CN') {
    return stored;
  }
  return null;
}

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  cycleLocale: () => void;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { snapshot } = useBootstrap();
  const [override, setOverride] = useState<Locale | null>(readStoredLocale);

  useEffect(() => {
    if (override || !snapshot?.preferences.locale) return;
    const serverLocale = snapshot.preferences.locale;
    if (serverLocale === 'en' || serverLocale === 'zh-TW' || serverLocale === 'zh-CN') {
      localStorage.setItem(LOCALE_KEY, serverLocale);
    }
  }, [snapshot?.preferences.locale, override]);

  const locale = useMemo(() => {
    if (override) {
      return override;
    }
    if (snapshot?.preferences.locale) {
      const prefLocale = snapshot.preferences.locale;
      if (prefLocale === 'en' || prefLocale === 'zh-TW' || prefLocale === 'zh-CN') {
        return prefLocale;
      }
    }
    if (session?.user.locale) {
      const userLocale = session.user.locale;
      if (userLocale === 'en' || userLocale === 'zh-TW' || userLocale === 'zh-CN') {
        return userLocale;
      }
    }
    return detectLocale(navigator.language);
  }, [override, snapshot?.preferences.locale, session?.user.locale]);

  const setLocale = useCallback(
    (next: Locale) => {
      localStorage.setItem(LOCALE_KEY, next);
      setOverride(next);
      void syncLocaleToServer(next, snapshot?.preferences.revision);
    },
    [snapshot?.preferences.revision],
  );

  const cycleLocale = useCallback(() => {
    const index = LOCALES.indexOf(locale);
    const next = LOCALES[(index + 1) % LOCALES.length];
    setLocale(next);
  }, [locale, setLocale]);

  const value = useMemo(
    () => ({ locale, setLocale, cycleLocale }),
    [locale, setLocale, cycleLocale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error('useLocale must be used within LocaleProvider');
  }
  return context.locale;
}

export function useLocaleActions() {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error('useLocaleActions must be used within LocaleProvider');
  }
  return { setLocale: context.setLocale, cycleLocale: context.cycleLocale };
}
