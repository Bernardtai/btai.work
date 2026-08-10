import { describe, it, expect } from 'vitest';
import { t, type Locale } from '../i18n';

const LOCALES: Locale[] = ['en', 'zh-TW', 'zh-CN'];
const GEO_KEYS = ['remapAlternative', 'unavailableSuggest', 'capacityWaiting', 'requestNewQuote'] as const;

describe('i18n geo keys', () => {
  it('has all geo keys in every locale', () => {
    for (const locale of LOCALES) {
      for (const key of GEO_KEYS) {
        const fullKey = `geo.${key}`;
        const value = t(locale, fullKey);
        expect(value).toBeDefined();
        expect(value).not.toBe(fullKey); // Should not fall back to raw key
        expect(typeof value).toBe('string');
        expect(value.length).toBeGreaterThan(0);
      }
    }
  });
});
