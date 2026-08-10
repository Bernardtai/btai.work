import { describe, expect, it } from 'vitest';
import { t, type Locale } from '../i18n';
import { mapDependencyUnavailableError } from './quoteErrorMapping';

describe('P0-E · quote.dependencyUnavailable i18n key', () => {
  it.each(['en', 'zh-TW', 'zh-CN'] as Locale[])(
    'exists in locale %s',
    (locale) => {
      const value = t(locale, 'quote.dependencyUnavailable');
      // Should not be the raw key — must resolve to a translated string.
      expect(value).not.toBe('quote.dependencyUnavailable');
      expect(value.length).toBeGreaterThan(5);
    },
  );

  it('en copy mentions Credits are untouched', () => {
    const en = t('en', 'quote.dependencyUnavailable');
    expect(en).toMatch(/Credits/i);
    expect(en.toLowerCase()).not.toMatch(/runware|openai|openrouter|model|api\s*key/i);
  });

  it('zh-TW copy mentions Credits', () => {
    const zhTW = t('zh-TW', 'quote.dependencyUnavailable');
    expect(zhTW).toMatch(/Credits/);
  });

  it('zh-CN copy mentions Credits', () => {
    const zhCN = t('zh-CN', 'quote.dependencyUnavailable');
    expect(zhCN).toMatch(/Credits/);
  });
});

describe('P0-E · mapDependencyUnavailableError', () => {
  it.each(['en', 'zh-TW', 'zh-CN'] as Locale[])(
    'returns localized copy for DEPENDENCY_UNHEALTHY in %s',
    (locale) => {
      const result = mapDependencyUnavailableError(locale, 'DEPENDENCY_UNHEALTHY');
      expect(result).not.toBeNull();
      expect(result).toBe(t(locale, 'quote.dependencyUnavailable'));
    },
  );

  it('returns null for unrelated error codes', () => {
    expect(mapDependencyUnavailableError('en', 'QUOTE_INVALID')).toBeNull();
    expect(mapDependencyUnavailableError('en', null)).toBeNull();
    expect(mapDependencyUnavailableError('en', undefined)).toBeNull();
  });

  it('is case-insensitive', () => {
    const result = mapDependencyUnavailableError('en', 'dependency_unhealthy');
    expect(result).not.toBeNull();
  });
});
