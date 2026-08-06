import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  formatCredits,
  formatMoneyFromMinor,
  formatPeriodDate,
  t,
  type Locale,
} from '../../i18n';
import type { BillingProduct, BillingSubscription } from '../../lib/api';
import {
  isManagedSubscription,
  parseCheckoutReturn,
  ProfileSubscriptionView,
  type ProfileSubscriptionViewProps,
} from './ProfileSubscriptionPage';

const PRODUCTS: BillingProduct[] = [
  {
    key: 'starter',
    currency: 'usd',
    amount_minor: 990,
    credits_per_period: 1_000_000,
    interval: 'month',
    enabled: true,
  },
  {
    key: 'pro',
    currency: 'usd',
    amount_minor: 2_990,
    credits_per_period: 5_000_000,
    interval: 'month',
    enabled: true,
  },
  {
    key: 'expert',
    currency: 'usd',
    amount_minor: 9_900,
    credits_per_period: 20_000_000,
    interval: 'month',
    enabled: true,
  },
  {
    key: 'topup_1m',
    currency: 'usd',
    amount_minor: 1_200,
    credits_per_period: 1_000_000,
    interval: 'one_time',
    enabled: true,
  },
];

const ACTIVE_PRO: BillingSubscription = {
  plan_key: 'pro',
  status: 'active',
  cancel_at_period_end: false,
  current_period_start: '2026-08-01T00:00:00.000Z',
  current_period_end: '2026-09-01T00:00:00.000Z',
  monthly_credits: 5_000_000,
  remaining_period_credits: 4_200_000,
  portal_available: true,
};

function renderView(overrides: Partial<ProfileSubscriptionViewProps> = {}) {
  const props: ProfileSubscriptionViewProps = {
    locale: 'en',
    walletAvailable: 420_000,
    walletReserved: 1_000,
    walletLoading: false,
    productsLoading: false,
    loadError: null,
    products: PRODUCTS,
    subscription: null,
    confirming: false,
    checkoutLoadingKey: null,
    portalLoading: false,
    onRetry: vi.fn(),
    onUseCredits: vi.fn(),
    onSubscribe: vi.fn(),
    onOpenPortal: vi.fn(),
    ...overrides,
  };
  return renderToStaticMarkup(createElement(ProfileSubscriptionView, props));
}

describe('parseCheckoutReturn', () => {
  it('treats success query as pending confirmation signal only', () => {
    expect(parseCheckoutReturn('success')).toBe('success');
    expect(parseCheckoutReturn('1')).toBe('success');
  });

  it('does not treat cancel return as success', () => {
    expect(parseCheckoutReturn('cancel')).toBe('cancel');
    expect(parseCheckoutReturn(null)).toBeNull();
  });
});

describe('isManagedSubscription', () => {
  it('treats active and past_due as managed; canceled as open to re-subscribe', () => {
    expect(isManagedSubscription(ACTIVE_PRO)).toBe(true);
    expect(
      isManagedSubscription({
        ...ACTIVE_PRO,
        status: 'past_due',
      }),
    ).toBe(true);
    expect(
      isManagedSubscription({
        ...ACTIVE_PRO,
        status: 'canceled',
      }),
    ).toBe(false);
    expect(isManagedSubscription(null)).toBe(false);
  });
});

describe('ProfileSubscriptionView', () => {
  it('renders three monthly plans with API-driven prices and subscribe CTAs', () => {
    const html = renderView();
    expect(html).toContain(t('en', 'profile.subscription.plans.starter.name'));
    expect(html).toContain(t('en', 'profile.subscription.plans.pro.name'));
    expect(html).toContain(t('en', 'profile.subscription.plans.expert.name'));
    expect(html).toContain(formatMoneyFromMinor('en', 990, 'usd'));
    expect(html).toContain(formatMoneyFromMinor('en', 2990, 'usd'));
    expect(html).toContain(formatMoneyFromMinor('en', 9900, 'usd'));
    expect(html).toContain(formatCredits('en', 1_000_000));
    expect(html).toContain(formatCredits('en', 5_000_000));
    expect(html).toContain(formatCredits('en', 20_000_000));
    expect(html.split(t('en', 'profile.subscription.subscribe')).length - 1).toBe(3);
    expect(html).toContain(t('en', 'profile.subscription.topupHeading'));
    expect(html).toContain(t('en', 'profile.subscription.upgrade'));
    expect(html).toContain(t('en', 'profile.subscription.noRollover'));
    expect(html).not.toContain('Phase 2');
    expect(html).not.toContain('Coming soon');
  });

  it('shows independent loading on a single plan card', () => {
    const html = renderView({ checkoutLoadingKey: 'starter' });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('ref-spinning-icon');
    // Other plan subscribe labels remain; only one spinner for card loading.
    expect(html.split('ref-spinning-icon').length - 1).toBe(1);
  });

  it('marks the active plan as current and routes other plan CTAs to Portal', () => {
    const html = renderView({ subscription: ACTIVE_PRO });
    expect(html).toContain('app-profile-subscription-plan-current');
    expect(html).toContain(t('en', 'profile.subscription.currentBadge'));
    expect(html).toContain(formatCredits('en', 4_200_000));
    expect(html).toContain(
      t('en', 'profile.subscription.periodEnd').replace(
        '{date}',
        formatPeriodDate('en', ACTIVE_PRO.current_period_end),
      ),
    );
    expect(html).toContain(t('en', 'profile.subscription.manage'));
    expect(html).not.toContain('>' + t('en', 'profile.subscription.subscribe') + '<');
  });

  it('shows past_due payment warning and update-payment CTA', () => {
    const html = renderView({
      subscription: {
        ...ACTIVE_PRO,
        status: 'past_due',
      },
    });
    expect(html).toContain(t('en', 'profile.subscription.pastDueWarning'));
    expect(html).toContain(t('en', 'profile.subscription.updatePayment'));
    expect(html).toContain('role="alert"');
  });

  it('shows cancel_at_period_end terminate date', () => {
    const html = renderView({
      subscription: {
        ...ACTIVE_PRO,
        cancel_at_period_end: true,
      },
    });
    expect(html).toContain(
      t('en', 'profile.subscription.cancelsOn').replace(
        '{date}',
        formatPeriodDate('en', ACTIVE_PRO.current_period_end),
      ),
    );
    expect(html).toContain(t('en', 'profile.subscription.manage'));
  });

  it('shows portal manage CTA when portal_available', () => {
    const html = renderView({ subscription: ACTIVE_PRO });
    expect(html).toContain(t('en', 'profile.subscription.manage'));
  });

  it('shows pending confirmation banner after success return without claiming active plan', () => {
    const html = renderView({ confirming: true, subscription: null, productsLoading: false });
    expect(html).toContain(t('en', 'profile.subscription.confirming'));
    expect(html).toContain(t('en', 'profile.subscription.confirmHint'));
    expect(html).toContain(t('en', 'profile.subscription.confirmFailed'));
    expect(html).toContain(t('en', 'profile.subscription.paygName'));
    expect(html).not.toContain('app-profile-subscription-plan-current');
  });

  it('shows API error with retry', () => {
    const html = renderView({
      products: [],
      loadError: 'network down',
      productsLoading: false,
    });
    expect(html).toContain(t('en', 'profile.subscription.loadError'));
    expect(html).toContain('network down');
    expect(html).toContain(t('en', 'profile.subscription.retry'));
  });

  it('restores subscribe CTAs when subscription is canceled', () => {
    const html = renderView({
      subscription: {
        ...ACTIVE_PRO,
        status: 'canceled',
      },
    });
    expect(html.split(t('en', 'profile.subscription.subscribe')).length - 1).toBe(3);
    expect(html).toContain(t('en', 'profile.subscription.paygName'));
  });

  it('hides monthly plans when API marks them disabled (SUBSCRIPTIONS_ENABLED off)', () => {
    const html = renderView({
      products: PRODUCTS.map((p) =>
        p.interval === 'month' ? { ...p, enabled: false } : p,
      ),
    });
    expect(html).toContain(t('en', 'profile.subscription.emptyProducts'));
    expect(html).not.toContain('>' + t('en', 'profile.subscription.subscribe') + '<');
    expect(html).toContain(t('en', 'profile.subscription.upgrade'));
  });
});

describe('ProfileSubscription i18n', () => {
  const locales: Locale[] = ['en', 'zh-TW', 'zh-CN'];
  const keys = [
    'profile.subscription.title',
    'profile.subscription.plansHeading',
    'profile.subscription.topupHeading',
    'profile.subscription.subscribe',
    'profile.subscription.manage',
    'profile.subscription.updatePayment',
    'profile.subscription.portal',
    'profile.subscription.noRollover',
    'profile.subscription.pendingPlan',
    'profile.subscription.periodEnd',
    'profile.subscription.cancelsOn',
    'profile.subscription.pastDueWarning',
    'profile.subscription.confirming',
    'profile.subscription.confirmHint',
    'profile.subscription.checkoutCancel',
    'profile.subscription.loadError',
    'profile.subscription.retry',
    'profile.subscription.plans.starter.name',
    'profile.subscription.plans.pro.name',
    'profile.subscription.plans.expert.name',
  ] as const;

  it('resolves subscription keys in en / zh-TW / zh-CN without Phase 2 copy', () => {
    for (const locale of locales) {
      for (const key of keys) {
        const value = t(locale, key);
        expect(value).not.toBe(key);
        expect(value.toLowerCase()).not.toContain('phase 2');
      }
    }
    expect(t('en', 'profile.subscription.comingSoonBadge')).toBe(
      'profile.subscription.comingSoonBadge',
    );
  });
});
