export const SUBSCRIPTION_PLANS = {
  starter: {
    usd_minor: 990,
    credits_per_period: 1_000_000,
  },
  pro: {
    usd_minor: 2_990,
    credits_per_period: 5_000_000,
  },
  expert: {
    usd_minor: 9_900,
    credits_per_period: 20_000_000,
  },
} as const;

export type SubscriptionPlanKey = keyof typeof SUBSCRIPTION_PLANS;
