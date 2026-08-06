/**
 * API contract: worker billing responses must match apps/web Billing* shapes.
 * Keep field names here in sync with apps/web/src/lib/api.ts.
 */
import { describe, expect, it, afterEach, vi } from 'vitest';
import app from '../app';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';

/** Mirrors apps/web BillingProduct (exact public fields). */
type FeBillingProduct = {
  key: 'starter' | 'pro' | 'expert' | 'topup_1m';
  currency: string;
  amount_minor: number;
  credits_per_period: number;
  interval: 'month' | 'one_time' | string;
  enabled: boolean;
};

/** Mirrors apps/web BillingSubscription. */
type FeBillingSubscription = {
  plan_key: 'starter' | 'pro' | 'expert';
  status: string;
  cancel_at_period_end: boolean;
  current_period_start: string;
  current_period_end: string;
  monthly_credits: number;
  remaining_period_credits: number;
  portal_available: boolean;
};

type FeCheckoutSession = {
  checkout_url: string;
  checkout_session_id: string;
  payment_id?: string | null;
};

type FePortalSession = {
  portal_url: string;
};

function assertFeProduct(p: FeBillingProduct) {
  expect(typeof p.key).toBe('string');
  expect(typeof p.currency).toBe('string');
  expect(typeof p.amount_minor).toBe('number');
  expect(typeof p.credits_per_period).toBe('number');
  expect(['month', 'one_time']).toContain(p.interval);
  expect(typeof p.enabled).toBe('boolean');
  expect(p).not.toHaveProperty('product_key');
  expect(p).not.toHaveProperty('usd_minor');
  expect(p).not.toHaveProperty('stripe_price_id');
  expect(p).not.toHaveProperty('price_id');
}

describe('billing FE/BE contract (exact JSON shape)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('GET products + subscription match frontend envelope consumers', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, { SUBSCRIPTIONS_ENABLED: 'on' });
    const auth = await seedAuthSession(db, env);

    const productsRes = await app.request(
      '/v1/billing/products',
      { headers: { Cookie: auth.cookie } },
      env,
    );
    expect(productsRes.status).toBe(200);
    const productsBody = (await productsRes.json()) as {
      data: { products: FeBillingProduct[] };
      request_id: string;
    };
    expect(productsBody).toHaveProperty('data');
    expect(productsBody).toHaveProperty('request_id');
    expect(Array.isArray(productsBody.data.products)).toBe(true);
    expect(productsBody.data.products).toHaveLength(4);
    for (const p of productsBody.data.products) assertFeProduct(p);
    expect(productsBody.data.products.every((p) => p.enabled)).toBe(true);
    expect(JSON.stringify(productsBody.data)).not.toMatch(/price_/i);
    expect(JSON.stringify(productsBody.data)).not.toMatch(/sk_test/i);

    const emptySub = await app.request(
      '/v1/billing/subscription',
      { headers: { Cookie: auth.cookie } },
      env,
    );
    const emptySubBody = (await emptySub.json()) as {
      data: { subscription: FeBillingSubscription | null };
    };
    expect(emptySubBody.data).toEqual({ subscription: null });

    const now = new Date().toISOString();
    const periodEnd = new Date(Date.now() + 864e5).toISOString();
    await db
      .prepare(
        `INSERT INTO stripe_customers (user_id, stripe_customer_id, created_at, updated_at)
         VALUES (?, 'cus_contract', ?, ?)`,
      )
      .bind('test-user-1', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO subscriptions (
           id, user_id, stripe_subscription_id, plan_key, status,
           current_period_start, current_period_end, cancel_at_period_end,
           created_at, updated_at
         ) VALUES (?, ?, 'sub_contract', 'starter', 'active', ?, ?, 0, ?, ?)`,
      )
      .bind(crypto.randomUUID(), 'test-user-1', now, periodEnd, now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO credit_buckets (
           id, user_id, source_kind, grant_key, granted_credits, available_credits,
           reserved_credits, captured_credits, expired_credits, expires_at, created_at, updated_at
         ) VALUES (?, ?, 'subscription', 'grant_contract', 850000, 800000, 50000, 0, 0, ?, ?, ?)`,
      )
      .bind(crypto.randomUUID(), 'test-user-1', periodEnd, now, now)
      .run();

    const subRes = await app.request(
      '/v1/billing/subscription',
      { headers: { Cookie: auth.cookie } },
      env,
    );
    const subBody = (await subRes.json()) as { data: { subscription: FeBillingSubscription } };
    const sub = subBody.data.subscription;
    expect(sub).toMatchObject({
      plan_key: 'starter',
      status: 'active',
      cancel_at_period_end: false,
      monthly_credits: 1_000_000,
      remaining_period_credits: 850_000,
      portal_available: true,
    });
    expect(typeof sub.current_period_start).toBe('string');
    expect(typeof sub.current_period_end).toBe('string');
    expect(JSON.stringify(sub)).not.toMatch(/cus_|sub_contract|price_/);

    const portal = await app.request(
      '/v1/billing/portal-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'contract-portal',
        },
        body: JSON.stringify({ return_path: '/app/profile/subscription' }),
      },
      env,
    );
    expect(portal.status).toBe(201);
    const portalBody = (await portal.json()) as { data: FePortalSession };
    expect(typeof portalBody.data.portal_url).toBe('string');
    expect(portalBody.data.portal_url).toContain('/app/profile/subscription');
    expect(JSON.stringify(portalBody.data)).not.toMatch(/sk_test|cus_/);

    db.close();
  });

  it('subscription checkout returns payment_id null and honors return_path', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, { SUBSCRIPTIONS_ENABLED: 'on' });
    const auth = await seedAuthSession(db, env);

    const res = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'contract-sub-return',
        },
        body: JSON.stringify({
          product_key: 'pro',
          return_path: '/app/profile/subscription',
        }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: FeCheckoutSession };
    expect(body.data.payment_id).toBeNull();
    expect(body.data.checkout_url).toContain('/app/profile/subscription');
    expect(body.data.checkout_session_id).toMatch(/^cs_test_sub_pro_/);
    db.close();
  });

  it('legacy Wallet success_url/cancel_url still work for top-up', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db);
    const auth = await seedAuthSession(db, env);

    const res = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'contract-wallet-legacy',
        },
        body: JSON.stringify({
          product_key: 'topup_1m',
          success_url: 'http://localhost:5173/wallet?checkout=1',
          cancel_url: 'http://localhost:5173/wallet',
        }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: FeCheckoutSession };
    expect(body.data.payment_id).toBeTruthy();
    expect(body.data.checkout_url).toContain('/wallet?checkout=');
    db.close();
  });

  it('top-up via return_path still grants payment_id', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db);
    const auth = await seedAuthSession(db, env);

    const res = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'contract-topup-return-path',
        },
        body: JSON.stringify({
          product_key: 'topup_1m',
          return_path: '/wallet',
        }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: FeCheckoutSession };
    expect(typeof body.data.payment_id).toBe('string');
    expect(body.data.checkout_url).toContain('/wallet?checkout=');
    db.close();
  });
});
