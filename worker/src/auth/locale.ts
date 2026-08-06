import type { Locale } from './types';

const SUPPORTED_LOCALES = new Set<Locale>(['en', 'zh-TW', 'zh-CN']);

export function normalizeLocale(value: string | null | undefined): Locale | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (SUPPORTED_LOCALES.has(trimmed as Locale)) {
    return trimmed as Locale;
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'zh-tw' || lower === 'zh-hant' || lower === 'zh-hant-tw' || lower === 'zh-hant-hk') {
    return 'zh-TW';
  }
  if (lower === 'zh-cn' || lower === 'zh-hans' || lower === 'zh-hans-cn') {
    return 'zh-CN';
  }
  if (lower.startsWith('zh')) {
    return 'zh-TW';
  }
  if (lower.startsWith('en')) {
    return 'en';
  }
  return null;
}

export function parseLocaleFromAcceptLanguage(header: string | null | undefined): Locale {
  if (!header) return 'en';

  const parts = header
    .split(',')
    .map((part) => part.trim().split(';')[0]?.trim())
    .filter(Boolean);

  for (const part of parts) {
    const locale = normalizeLocale(part);
    if (locale) return locale;
  }

  return 'en';
}
