import { describe, expect, it } from 'vitest';
import { subscriptionsEnabled } from '../env';
import { SUBSCRIPTION_PLANS } from './plans';

describe('subscription foundation contract', () => {
  it('locks the approved USD monthly plans and Credit grants', () => {
    expect(SUBSCRIPTION_PLANS).toEqual({
      starter: { usd_minor: 990, credits_per_period: 1_000_000 },
      pro: { usd_minor: 2_990, credits_per_period: 5_000_000 },
      expert: { usd_minor: 9_900, credits_per_period: 20_000_000 },
    });
  });

  it('keeps subscriptions disabled unless explicitly set to on', () => {
    expect(subscriptionsEnabled({})).toBe(false);
    expect(subscriptionsEnabled({ SUBSCRIPTIONS_ENABLED: 'off' })).toBe(false);
    expect(subscriptionsEnabled({ SUBSCRIPTIONS_ENABLED: 'true' })).toBe(false);
    expect(subscriptionsEnabled({ SUBSCRIPTIONS_ENABLED: 'on' })).toBe(true);
  });
});
