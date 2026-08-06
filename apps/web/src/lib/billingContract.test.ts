/**
 * Frontend-side exact shape assert for billing products/subscription
 * (mirrors worker billing-contract.test.ts).
 */
import { describe, expect, it } from 'vitest';
import type { BillingProduct, BillingSubscription, CheckoutSession, PortalSession } from '../api';

const REQUIRED_PRODUCT_KEYS = [
  'key',
  'currency',
  'amount_minor',
  'credits_per_period',
  'interval',
  'enabled',
] as const;

const REQUIRED_SUBSCRIPTION_KEYS = [
  'plan_key',
  'status',
  'cancel_at_period_end',
  'current_period_start',
  'current_period_end',
  'monthly_credits',
  'remaining_period_credits',
  'portal_available',
] as const;

describe('billing FE contract shape', () => {
  it('documents product fields ProfileSubscriptionPage consumes', () => {
    const sample: BillingProduct = {
      key: 'starter',
      currency: 'usd',
      amount_minor: 990,
      credits_per_period: 1_000_000,
      interval: 'month',
      enabled: true,
    };
    for (const k of REQUIRED_PRODUCT_KEYS) {
      expect(sample).toHaveProperty(k);
    }
    expect(sample).not.toHaveProperty('product_key');
    expect(sample).not.toHaveProperty('usd_minor');
    expect(sample).not.toHaveProperty('price_id');
  });

  it('documents subscription null-or-object wrapper fields', () => {
    const sample: BillingSubscription = {
      plan_key: 'pro',
      status: 'active',
      cancel_at_period_end: false,
      current_period_start: '2026-08-01T00:00:00.000Z',
      current_period_end: '2026-09-01T00:00:00.000Z',
      monthly_credits: 5_000_000,
      remaining_period_credits: 4_200_000,
      portal_available: true,
    };
    for (const k of REQUIRED_SUBSCRIPTION_KEYS) {
      expect(sample).toHaveProperty(k);
    }
    const wrapper: { subscription: BillingSubscription | null } = { subscription: null };
    expect(wrapper.subscription).toBeNull();
    wrapper.subscription = sample;
    expect(wrapper.subscription.plan_key).toBe('pro');
  });

  it('allows null payment_id for subscription checkout and requires portal_url', () => {
    const subCheckout: CheckoutSession = {
      checkout_url: 'https://example.test/c',
      checkout_session_id: 'cs_test',
      payment_id: null,
    };
    expect(subCheckout.payment_id).toBeNull();
    const portal: PortalSession = { portal_url: 'https://example.test/p' };
    expect(portal.portal_url).toBeTruthy();
  });
});
