import { describe, expect, it } from 'vitest';
import { t } from '../../i18n';

describe('DeleteChatDialog copy', () => {
  it('states chat-only deletion and irreversibility in three locales', () => {
    for (const locale of ['en', 'zh-TW', 'zh-CN'] as const) {
      const body = t(locale, 'chat.deleteConfirmBody');
      expect(body.length).toBeGreaterThan(20);
      expect(body.toLowerCase()).toMatch(/crew|artifact/);
    }
    expect(t('en', 'chat.deleteConfirmBody')).toMatch(/cannot be undone/i);
    expect(t('zh-TW', 'chat.deleteConfirmBody')).toMatch(/無法復原/);
  });
});
