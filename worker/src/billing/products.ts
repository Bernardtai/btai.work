import { SUBSCRIPTION_PLANS, type SubscriptionPlanKey } from '../subscriptions/plans';

export const TOPUP_PRODUCT = {
  product_key: 'topup_1m' as const,
  kind: 'topup' as const,
  usd_minor: 1200,
  credits: 1_000_000,
};

export type BillingProductKey = SubscriptionPlanKey | typeof TOPUP_PRODUCT.product_key;

/** Public catalog shape consumed by apps/web Profile + Wallet (no Stripe Price IDs). */
export type PublicBillingProduct = {
  key: BillingProductKey;
  currency: 'usd';
  amount_minor: number;
  credits_per_period: number;
  interval: 'month' | 'one_time';
  enabled: boolean;
};

export function listPublicBillingProducts(opts?: {
  subscriptionsEnabled?: boolean;
}): PublicBillingProduct[] {
  const subscriptionsOn = opts?.subscriptionsEnabled === true;
  return [
    {
      key: 'starter',
      currency: 'usd',
      amount_minor: SUBSCRIPTION_PLANS.starter.usd_minor,
      credits_per_period: SUBSCRIPTION_PLANS.starter.credits_per_period,
      interval: 'month',
      enabled: subscriptionsOn,
    },
    {
      key: 'pro',
      currency: 'usd',
      amount_minor: SUBSCRIPTION_PLANS.pro.usd_minor,
      credits_per_period: SUBSCRIPTION_PLANS.pro.credits_per_period,
      interval: 'month',
      enabled: subscriptionsOn,
    },
    {
      key: 'expert',
      currency: 'usd',
      amount_minor: SUBSCRIPTION_PLANS.expert.usd_minor,
      credits_per_period: SUBSCRIPTION_PLANS.expert.credits_per_period,
      interval: 'month',
      enabled: subscriptionsOn,
    },
    {
      key: TOPUP_PRODUCT.product_key,
      currency: 'usd',
      amount_minor: TOPUP_PRODUCT.usd_minor,
      credits_per_period: TOPUP_PRODUCT.credits,
      interval: 'one_time',
      enabled: true,
    },
  ];
}

export function isSubscriptionProductKey(key: string): key is SubscriptionPlanKey {
  return key === 'starter' || key === 'pro' || key === 'expert';
}

export function isBillingProductKey(key: string): key is BillingProductKey {
  return isSubscriptionProductKey(key) || key === 'topup_1m';
}
