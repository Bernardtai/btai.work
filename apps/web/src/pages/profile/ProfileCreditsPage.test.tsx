import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileCreditsPage } from './ProfileCreditsPage';
import { t } from '../../i18n';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
}));

vi.mock('../../hooks/useBootstrap', () => ({
  useBootstrap: () => ({
    wallet: {
      available_credits: 420000,
      reserved_credits: 1000,
      revision: 1,
    },
    loading: false,
    refresh: vi.fn(),
  }),
}));

vi.mock('../../hooks/useCreditsTopUp', () => ({
  useCreditsTopUp: () => ({
    checkoutLoading: false,
    startTopUp: vi.fn(),
    handleCheckoutReturn: vi.fn(),
  }),
}));

vi.mock('../../components/showcase/ShowcaseToast', () => ({
  useShowcaseToast: () => ({ toast: vi.fn() }),
}));

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api')>('../../lib/api');
  return {
    ...actual,
    api: {
      getLedger: vi.fn(async () => ({
        entries: [
          {
            id: 'led_1',
            entry_type: 'capture',
            amount_credits: -12000,
            balance_after_credits: 400000,
            created_at: new Date().toISOString(),
            reference_type: 'task',
            reference_id: 'task_1',
            task_id: 'task_1',
            crew_id: 'crew_snow',
            crew_title: 'Snow Scene Short',
          },
        ],
        next_cursor: null,
      })),
    },
  };
});

describe('ProfileCreditsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders summary, chart, activity, and top-up CTA', async () => {
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(ProfileCreditsPage)),
    );

    expect(html).toContain(t('en', 'profile.credits.title'));
    expect(html).toContain(t('en', 'profile.credits.topUp'));
    expect(html).toContain(t('en', 'profile.credits.chartTitle'));
    expect(html).toContain(t('en', 'wallet.available'));
    expect(html).toContain('app-credits-summary-topup');
  });
});
