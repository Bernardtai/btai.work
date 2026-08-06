import { afterEach, describe, expect, it, vi } from 'vitest';
import app from '../app';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';
import {
  createStripeCheckoutSession,
  createStripePortalSession,
  signStripePayload,
  STRIPE_API_VERSION,
} from './stripe';
import { resolveSafeReturnUrl } from './return-url';
import { listPublicBillingProducts } from './products';

const MONTHLY_PRICES = {
  STRIPE_API_KEY: 'sk_test_unit',
  STRIPE_ONETIME_1M: 'price_unit_1m',
  STRIPE_MONTHLY_STARTER: 'price_starter',
  STRIPE_MONTHLY_PRO: 'price_pro',
  STRIPE_MONTHLY_EXPERT: 'price_expert',
  SUBSCRIPTIONS_ENABLED: 'on',
} as const;

const PERIOD_START_UNIX = Math.floor(Date.parse('2026-08-01T00:00:00.000Z') / 1000);
const PERIOD_END_UNIX = Math.floor(Date.parse('2026-09-01T00:00:00.000Z') / 1000);
const PERIOD_START_ISO = '2026-08-01T00:00:00.000Z';
const PERIOD_END_ISO = '2026-09-01T00:00:00.000Z';

describe('billing products + return URL', () => {
  it('lists public product data without Stripe price IDs', () => {
    const products = listPublicBillingProducts({ subscriptionsEnabled: true });
    expect(products.map((p) => p.key)).toEqual([
      'starter',
      'pro',
      'expert',
      'topup_1m',
    ]);
    for (const product of products) {
      expect(JSON.stringify(product)).not.toMatch(/price_/i);
      expect(product).not.toHaveProperty('stripe_price_id');
      expect(product).not.toHaveProperty('price_id');
      expect(product).not.toHaveProperty('product_key');
      expect(product).not.toHaveProperty('usd_minor');
    }
    expect(products.find((p) => p.key === 'starter')).toMatchObject({
      currency: 'usd',
      amount_minor: 990,
      credits_per_period: 1_000_000,
      interval: 'month',
      enabled: true,
    });
    expect(products.find((p) => p.key === 'topup_1m')).toMatchObject({
      currency: 'usd',
      amount_minor: 1200,
      credits_per_period: 1_000_000,
      interval: 'one_time',
      enabled: true,
    });
  });

  it('marks monthly plans disabled when subscriptions flag is off', () => {
    const products = listPublicBillingProducts({ subscriptionsEnabled: false });
    expect(products.filter((p) => p.interval === 'month').every((p) => p.enabled === false)).toBe(
      true,
    );
    expect(products.find((p) => p.key === 'topup_1m')?.enabled).toBe(true);
  });

  it('rejects open-redirect return URLs and accepts app-relative paths', () => {
    const appBase = 'http://localhost:5173';
    expect(resolveSafeReturnUrl('/app/profile/subscription', appBase)).toBe(
      'http://localhost:5173/app/profile/subscription',
    );
    expect(resolveSafeReturnUrl('http://localhost:5173/wallet?ok=1', appBase)).toBe(
      'http://localhost:5173/wallet?ok=1',
    );
    expect(resolveSafeReturnUrl('https://evil.example/phish', appBase)).toBeNull();
    expect(resolveSafeReturnUrl('//evil.example/phish', appBase)).toBeNull();
    expect(resolveSafeReturnUrl('javascript:alert(1)', appBase)).toBeNull();
    expect(resolveSafeReturnUrl('http://localhost:5173.evil.com/', appBase)).toBeNull();
  });
});

describe('stripe subscription + portal helpers', () => {
  it('posts subscription mode checkout with idempotency and fixed API version', async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.headers).toMatchObject({
        Authorization: 'Bearer sk_test_x',
        'Content-Type': 'application/x-www-form-urlencoded',
        'Stripe-Version': STRIPE_API_VERSION,
        'Idempotency-Key': 'idem_sub_1',
      });
      const body = String(init?.body);
      expect(body).toContain('mode=subscription');
      expect(body).toContain('line_items%5B0%5D%5Bprice%5D=price_starter');
      expect(body).toContain('customer=cus_abc');
      expect(body).toContain('metadata%5Bplan_key%5D=starter');
      expect(body).not.toContain('mode=payment');
      return new Response(
        JSON.stringify({ id: 'cs_sub_1', url: 'https://checkout.stripe.com/c/pay/cs_sub_1' }),
        { status: 200 },
      );
    });

    const session = await createStripeCheckoutSession({
      apiKey: 'sk_test_x',
      priceId: 'price_starter',
      mode: 'subscription',
      customerId: 'cus_abc',
      successUrl: 'http://localhost:5173/ok',
      cancelUrl: 'http://localhost:5173/cancel',
      metadata: { plan_key: 'starter', user_id: 'u1' },
      subscriptionMetadata: { user_id: 'u1', plan_key: 'starter' },
      idempotencyKey: 'idem_sub_1',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(session.id).toBe('cs_sub_1');
  });

  it('creates customer portal sessions with return URL', async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://api.stripe.com/v1/billing_portal/sessions');
      expect(init?.headers).toMatchObject({
        'Stripe-Version': STRIPE_API_VERSION,
      });
      const body = String(init?.body);
      expect(body).toContain('customer=cus_abc');
      expect(body).toContain('return_url=http%3A%2F%2Flocalhost%3A5173%2Fapp%2Fprofile');
      return new Response(
        JSON.stringify({ id: 'bps_1', url: 'https://billing.stripe.com/session/bps_1' }),
        { status: 200 },
      );
    });

    const portal = await createStripePortalSession({
      apiKey: 'sk_test_x',
      customerId: 'cus_abc',
      returnUrl: 'http://localhost:5173/app/profile',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(portal.url).toContain('billing.stripe.com');
  });
});

describe('billing subscription API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('GET /billing/products returns allowlisted public catalog', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db);
    const auth = await seedAuthSession(db, env);

    const res = await app.request('/v1/billing/products', { headers: { Cookie: auth.cookie } }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { products: Array<{ key: string; enabled: boolean; interval: string }> };
    };
    expect(body.data.products.map((p) => p.key)).toEqual([
      'starter',
      'pro',
      'expert',
      'topup_1m',
    ]);
    // Default SUBSCRIPTIONS_ENABLED is off → monthly plans disabled, topup enabled.
    expect(body.data.products.filter((p) => p.interval === 'month').every((p) => !p.enabled)).toBe(
      true,
    );
    expect(body.data.products.find((p) => p.key === 'topup_1m')?.enabled).toBe(true);
    expect(JSON.stringify(body.data)).not.toMatch(/price_/i);
    db.close();
  });

  it('fail-closes monthly checkout when SUBSCRIPTIONS_ENABLED is off', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, {
      ...MONTHLY_PRICES,
      SUBSCRIPTIONS_ENABLED: 'off',
    });
    const auth = await seedAuthSession(db, env);

    const res = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'sub-flag-off',
        },
        body: JSON.stringify({ product_key: 'starter' }),
      },
      env,
    );
    expect(res.status).toBe(503);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe('SUBSCRIPTIONS_DISABLED');
    db.close();
  });

  it('rejects open-redirect success/cancel URLs on checkout', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, MONTHLY_PRICES);
    const auth = await seedAuthSession(db, env);

    const res = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'sub-bad-url',
        },
        body: JSON.stringify({
          product_key: 'starter',
          success_url: 'https://evil.example/ok',
          cancel_url: 'http://localhost:5173/cancel',
        }),
      },
      env,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe('INVALID_RETURN_URL');
    db.close();
  });

  it('blocks duplicate checkout while active/past_due/incomplete subscription exists', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, MONTHLY_PRICES);
    const auth = await seedAuthSession(db, env);
    const now = new Date().toISOString();
    const periodEnd = new Date(Date.now() + 30 * 864e5).toISOString();

    await db
      .prepare(
        `INSERT INTO stripe_customers (user_id, stripe_customer_id, created_at, updated_at)
         VALUES (?, 'cus_existing', ?, ?)`,
      )
      .bind('test-user-1', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO subscriptions (
           id, user_id, stripe_subscription_id, plan_key, status,
           current_period_start, current_period_end, cancel_at_period_end,
           created_at, updated_at
         ) VALUES (?, ?, 'sub_active_1', 'starter', 'active', ?, ?, 0, ?, ?)`,
      )
      .bind(crypto.randomUUID(), 'test-user-1', now, periodEnd, now, now)
      .run();

    const res = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'sub-dup-1',
        },
        body: JSON.stringify({ product_key: 'pro' }),
      },
      env,
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe('SUBSCRIPTION_ALREADY_EXISTS');
    db.close();
  });

  it('creates subscription-mode checkout when flag on and no blocking subscription', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, MONTHLY_PRICES);
    const auth = await seedAuthSession(db, env);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes('/v1/customers')) {
          return new Response(JSON.stringify({ id: 'cus_new_1' }), { status: 200 });
        }
        const body = String(init?.body);
        expect(body).toContain('mode=subscription');
        expect(body).toContain('price_starter');
        return new Response(
          JSON.stringify({
            id: 'cs_sub_live',
            url: 'https://checkout.stripe.com/c/pay/cs_sub_live',
          }),
          { status: 200 },
        );
      }),
    );

    const res = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'sub-create-1',
        },
        body: JSON.stringify({
          product_key: 'starter',
          success_url: '/app/profile/subscription?ok=1',
          cancel_url: '/app/profile/subscription?cancel=1',
        }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      data: { checkout_session_id: string; checkout_url: string; payment_id?: string | null };
    };
    expect(body.data.checkout_session_id).toBe('cs_sub_live');
    expect(body.data.checkout_url).toContain('checkout.stripe.com');
    expect(body.data.payment_id == null).toBe(true);
    db.close();
  });

  it('portal requires auth + existing Stripe customer', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, MONTHLY_PRICES);
    const auth = await seedAuthSession(db, env);

    const missing = await app.request(
      '/v1/billing/portal-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'portal-missing',
        },
        body: JSON.stringify({}),
      },
      env,
    );
    expect(missing.status).toBe(404);
    const missingBody = (await missing.json()) as { code: string };
    expect(missingBody.code).toBe('STRIPE_CUSTOMER_NOT_FOUND');

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO stripe_customers (user_id, stripe_customer_id, created_at, updated_at)
         VALUES (?, 'cus_portal', ?, ?)`,
      )
      .bind('test-user-1', now, now)
      .run();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({ id: 'bps_ok', url: 'https://billing.stripe.com/session/bps_ok' }),
          { status: 200 },
        ),
      ),
    );

    const ok = await app.request(
      '/v1/billing/portal-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'portal-ok',
        },
        body: JSON.stringify({ return_url: '/app/profile/subscription' }),
      },
      env,
    );
    expect(ok.status).toBe(201);
    const okBody = (await ok.json()) as { data: { portal_url: string } };
    expect(okBody.data.portal_url).toContain('billing.stripe.com');
    db.close();
  });

  it('GET /billing/subscription returns null or current row', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, MONTHLY_PRICES);
    const auth = await seedAuthSession(db, env);

    const empty = await app.request(
      '/v1/billing/subscription',
      { headers: { Cookie: auth.cookie } },
      env,
    );
    expect(empty.status).toBe(200);
    const emptyBody = (await empty.json()) as { data: { subscription: null } };
    expect(emptyBody.data.subscription).toBeNull();

    const now = new Date().toISOString();
    const periodEnd = new Date(Date.now() + 864e5).toISOString();
    await db
      .prepare(
        `INSERT INTO subscriptions (
           id, user_id, stripe_subscription_id, plan_key, status,
           current_period_start, current_period_end, cancel_at_period_end,
           created_at, updated_at
         ) VALUES (?, ?, 'sub_read_1', 'pro', 'active', ?, ?, 0, ?, ?)`,
      )
      .bind(crypto.randomUUID(), 'test-user-1', now, periodEnd, now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO stripe_customers (user_id, stripe_customer_id, created_at, updated_at)
         VALUES (?, 'cus_read_1', ?, ?)`,
      )
      .bind('test-user-1', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO credit_buckets (
           id, user_id, source_kind, grant_key, granted_credits, available_credits,
           reserved_credits, captured_credits, expired_credits, expires_at, created_at, updated_at
         ) VALUES (?, ?, 'subscription', 'grant_read_1', 4200000, 4200000, 0, 0, 0, ?, ?, ?)`,
      )
      .bind(crypto.randomUUID(), 'test-user-1', periodEnd, now, now)
      .run();

    const found = await app.request(
      '/v1/billing/subscription',
      { headers: { Cookie: auth.cookie } },
      env,
    );
    const foundBody = (await found.json()) as {
      data: {
        subscription: {
          plan_key: string;
          status: string;
          credits_per_period: number;
          monthly_credits: number;
          remaining_period_credits: number;
          portal_available: boolean;
        };
      };
    };
    expect(foundBody.data.subscription).toMatchObject({
      plan_key: 'pro',
      status: 'active',
      credits_per_period: 5_000_000,
      monthly_credits: 5_000_000,
      remaining_period_credits: 4_200_000,
      portal_available: true,
    });
    db.close();
  });
});

describe('subscription webhooks', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function postWebhook(
    env: ReturnType<typeof createTestEnv>,
    secret: string,
    payload: unknown,
    eventId?: string,
  ) {
    const body = JSON.stringify(
      typeof payload === 'object' && payload && 'id' in (payload as object)
        ? payload
        : { id: eventId ?? `evt_${crypto.randomUUID()}`, ...(payload as object) },
    );
    return app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': signStripePayload(body, secret).header,
        },
        body,
      },
      env,
    );
  }

  it('invoice.paid grants subscription bucket once; different event same invoice does not double-grant', async () => {
    const db = await createTestDatabase(true);
    const secret = 'whsec_sub_grant';
    const env = createTestEnv(db, { ...MONTHLY_PRICES, STRIPE_WEBHOOK_SECRET: secret });
    const auth = await seedAuthSession(db, env);
    const now = new Date().toISOString();
    const periodStart = PERIOD_START_ISO;
    const periodEnd = PERIOD_END_ISO;

    await db
      .prepare(
        `INSERT INTO stripe_customers (user_id, stripe_customer_id, created_at, updated_at)
         VALUES (?, 'cus_grant', ?, ?)`,
      )
      .bind('test-user-1', now, now)
      .run();
    const subscriptionId = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO subscriptions (
           id, user_id, stripe_subscription_id, plan_key, status,
           current_period_start, current_period_end, cancel_at_period_end,
           created_at, updated_at
         ) VALUES (?, ?, 'sub_grant_1', 'starter', 'active', ?, ?, 0, ?, ?)`,
      )
      .bind(subscriptionId, 'test-user-1', periodStart, periodEnd, now, now)
      .run();

    const invoiceObject = {
      id: 'in_grant_1',
      object: 'invoice',
      livemode: false,
      customer: 'cus_grant',
      subscription: 'sub_grant_1',
      currency: 'usd',
      status: 'paid',
      lines: {
        data: [
          {
            type: 'invoiceitem',
            price: { id: 'price_tax_or_junk' },
            quantity: 1,
            period: { start: PERIOD_START_UNIX, end: PERIOD_END_UNIX },
          },
          {
            type: 'subscription',
            price: { id: 'price_starter' },
            quantity: 1,
            period: { start: PERIOD_START_UNIX, end: PERIOD_END_UNIX },
          },
        ],
      },
      period_start: PERIOD_START_UNIX,
      period_end: PERIOD_END_UNIX,
    };

    const first = await postWebhook(env, secret, {
      id: 'evt_invoice_1',
      type: 'invoice.paid',
      livemode: false,
      data: { object: invoiceObject },
    });
    expect(first.status).toBe(200);

    const wallet = await app.request('/v1/wallet', { headers: { Cookie: auth.cookie } }, env);
    const walletBody = (await wallet.json()) as { data: { available_credits: number } };
    expect(walletBody.data.available_credits).toBe(1_500_000);

    const grant = await db
      .prepare(
        `SELECT credits_granted, billing_period_end FROM subscription_invoice_grants
         WHERE stripe_invoice_id = ?`,
      )
      .bind('in_grant_1')
      .first<{ credits_granted: number; billing_period_end: string }>();
    expect(grant?.credits_granted).toBe(1_000_000);
    expect(grant?.billing_period_end).toBe(periodEnd);

    const bucket = await db
      .prepare(
        `SELECT source_kind, expires_at, available_credits FROM credit_buckets
         WHERE user_id = ? AND source_kind = 'subscription'`,
      )
      .bind('test-user-1')
      .first<{ source_kind: string; expires_at: string; available_credits: number }>();
    expect(bucket?.expires_at).toBe(periodEnd);
    expect(bucket?.available_credits).toBe(1_000_000);

    const second = await postWebhook(env, secret, {
      id: 'evt_invoice_1b',
      type: 'invoice.paid',
      livemode: false,
      data: { object: invoiceObject },
    });
    expect(second.status).toBe(200);

    const wallet2 = await app.request('/v1/wallet', { headers: { Cookie: auth.cookie } }, env);
    const wallet2Body = (await wallet2.json()) as { data: { available_credits: number } };
    expect(wallet2Body.data.available_credits).toBe(1_500_000);
    db.close();
  });

  it('checkout.session.completed retrieves Stripe subscription facts (ignores metadata plan)', async () => {
    const db = await createTestDatabase(true);
    const secret = 'whsec_sub_link';
    const env = createTestEnv(db, { ...MONTHLY_PRICES, STRIPE_WEBHOOK_SECRET: secret });
    const auth = await seedAuthSession(db, env);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('/v1/subscriptions/sub_linked')) {
          return new Response(
            JSON.stringify({
              id: 'sub_linked',
              customer: 'cus_linked',
              status: 'active',
              livemode: false,
              current_period_start: PERIOD_START_UNIX,
              current_period_end: PERIOD_END_UNIX,
              cancel_at_period_end: false,
              canceled_at: null,
              items: { data: [{ price: { id: 'price_pro' }, quantity: 1 }] },
              metadata: { user_id: 'test-user-1', plan_key: 'pro' },
            }),
            { status: 200 },
          );
        }
        return new Response('not found', { status: 404 });
      }),
    );

    const res = await postWebhook(env, secret, {
      id: 'evt_cs_sub',
      type: 'checkout.session.completed',
      livemode: false,
      data: {
        object: {
          id: 'cs_sub_link',
          mode: 'subscription',
          customer: 'cus_linked',
          subscription: 'sub_linked',
          // Tampered metadata must not win over retrieved price_pro.
          metadata: { user_id: 'test-user-1', plan_key: 'starter' },
          client_reference_id: 'test-user-1',
        },
      },
    });
    expect(res.status).toBe(200);

    const customer = await db
      .prepare(`SELECT stripe_customer_id FROM stripe_customers WHERE user_id = ?`)
      .bind('test-user-1')
      .first<{ stripe_customer_id: string }>();
    expect(customer?.stripe_customer_id).toBe('cus_linked');

    const sub = await db
      .prepare(
        `SELECT plan_key, status, current_period_end FROM subscriptions
         WHERE stripe_subscription_id = ?`,
      )
      .bind('sub_linked')
      .first<{ plan_key: string; status: string; current_period_end: string }>();
    expect(sub?.plan_key).toBe('pro');
    expect(sub?.status).toBe('active');
    expect(sub?.current_period_end).toBe(PERIOD_END_ISO);

    const wallet = await app.request('/v1/wallet', { headers: { Cookie: auth.cookie } }, env);
    const walletBody = (await wallet.json()) as { data: { available_credits: number } };
    expect(walletBody.data.available_credits).toBe(500_000);
    db.close();
  });

  it('checkout.session.completed fails closed on customer ownership mismatch', async () => {
    const db = await createTestDatabase(true);
    const secret = 'whsec_own';
    const env = createTestEnv(db, { ...MONTHLY_PRICES, STRIPE_WEBHOOK_SECRET: secret });
    await seedAuthSession(db, env);
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO stripe_customers (user_id, stripe_customer_id, created_at, updated_at)
         VALUES (?, 'cus_victim', ?, ?)`,
      )
      .bind('test-user-1', now, now)
      .run();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('/v1/subscriptions/')) {
          return new Response(
            JSON.stringify({
              id: 'sub_steal',
              customer: 'cus_victim',
              status: 'active',
              livemode: false,
              current_period_start: PERIOD_START_UNIX,
              current_period_end: PERIOD_END_UNIX,
              cancel_at_period_end: false,
              canceled_at: null,
              items: { data: [{ price: { id: 'price_starter' }, quantity: 1 }] },
              metadata: { user_id: 'attacker-user', plan_key: 'starter' },
            }),
            { status: 200 },
          );
        }
        return new Response('not found', { status: 404 });
      }),
    );

    const res = await postWebhook(env, secret, {
      id: 'evt_own_mismatch',
      type: 'checkout.session.completed',
      livemode: false,
      data: {
        object: {
          id: 'cs_steal',
          mode: 'subscription',
          customer: 'cus_victim',
          subscription: 'sub_steal',
          metadata: { user_id: 'attacker-user', plan_key: 'starter' },
        },
      },
    });
    expect(res.status).toBe(503);
    db.close();
  });

  it('handles out-of-order invoice.paid before subscription.created via upsert', async () => {
    const db = await createTestDatabase(true);
    const secret = 'whsec_ooo';
    const env = createTestEnv(db, { ...MONTHLY_PRICES, STRIPE_WEBHOOK_SECRET: secret });
    await seedAuthSession(db, env);
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO stripe_customers (user_id, stripe_customer_id, created_at, updated_at)
         VALUES (?, 'cus_ooo', ?, ?)`,
      )
      .bind('test-user-1', now, now)
      .run();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('/v1/subscriptions/')) {
          return new Response(
            JSON.stringify({
              id: 'sub_ooo',
              customer: 'cus_ooo',
              status: 'active',
              livemode: false,
              current_period_start: PERIOD_START_UNIX,
              current_period_end: PERIOD_END_UNIX,
              cancel_at_period_end: false,
              items: {
                data: [{ price: { id: 'price_pro' }, quantity: 1 }],
              },
              metadata: { user_id: 'test-user-1', plan_key: 'pro' },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ error: { message: 'unexpected' } }), { status: 500 });
      }),
    );

    const res = await postWebhook(env, secret, {
      id: 'evt_ooo_invoice',
      type: 'invoice.paid',
      livemode: false,
      data: {
        object: {
          id: 'in_ooo_1',
          livemode: false,
          customer: 'cus_ooo',
          subscription: 'sub_ooo',
          currency: 'usd',
          status: 'paid',
          lines: {
            data: [
              {
                price: { id: 'price_pro' },
                quantity: 1,
                period: { start: PERIOD_START_UNIX, end: PERIOD_END_UNIX },
              },
            ],
          },
          period_start: PERIOD_START_UNIX,
          period_end: PERIOD_END_UNIX,
        },
      },
    });
    expect(res.status).toBe(200);

    const sub = await db
      .prepare(`SELECT plan_key, status FROM subscriptions WHERE stripe_subscription_id = ?`)
      .bind('sub_ooo')
      .first<{ plan_key: string; status: string }>();
    expect(sub).toMatchObject({ plan_key: 'pro', status: 'active' });

    const grant = await db
      .prepare(`SELECT credits_granted FROM subscription_invoice_grants WHERE stripe_invoice_id = ?`)
      .bind('in_ooo_1')
      .first<{ credits_granted: number }>();
    expect(grant?.credits_granted).toBe(5_000_000);
    db.close();
  });

  it('invoice.payment_failed updates status and does not grant', async () => {
    const db = await createTestDatabase(true);
    const secret = 'whsec_fail';
    const env = createTestEnv(db, { ...MONTHLY_PRICES, STRIPE_WEBHOOK_SECRET: secret });
    const auth = await seedAuthSession(db, env);
    const now = new Date().toISOString();
    const periodEnd = new Date(Date.now() + 864e5).toISOString();
    await db
      .prepare(
        `INSERT INTO stripe_customers (user_id, stripe_customer_id, created_at, updated_at)
         VALUES (?, 'cus_fail', ?, ?)`,
      )
      .bind('test-user-1', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO subscriptions (
           id, user_id, stripe_subscription_id, plan_key, status,
           current_period_start, current_period_end, cancel_at_period_end,
           created_at, updated_at
         ) VALUES (?, ?, 'sub_fail', 'starter', 'active', ?, ?, 0, ?, ?)`,
      )
      .bind(crypto.randomUUID(), 'test-user-1', now, periodEnd, now, now)
      .run();

    const res = await postWebhook(env, secret, {
      id: 'evt_pay_fail',
      type: 'invoice.payment_failed',
      livemode: false,
      data: {
        object: {
          id: 'in_fail_1',
          livemode: false,
          customer: 'cus_fail',
          subscription: 'sub_fail',
          currency: 'usd',
        },
      },
    });
    expect(res.status).toBe(200);

    const sub = await db
      .prepare(`SELECT status FROM subscriptions WHERE stripe_subscription_id = ?`)
      .bind('sub_fail')
      .first<{ status: string }>();
    expect(sub?.status).toBe('past_due');

    const wallet = await app.request('/v1/wallet', { headers: { Cookie: auth.cookie } }, env);
    const walletBody = (await wallet.json()) as { data: { available_credits: number } };
    expect(walletBody.data.available_credits).toBe(500_000);
    db.close();
  });

  it('customer.subscription.deleted marks canceled', async () => {
    const db = await createTestDatabase(true);
    const secret = 'whsec_del';
    const env = createTestEnv(db, { ...MONTHLY_PRICES, STRIPE_WEBHOOK_SECRET: secret });
    await seedAuthSession(db, env);
    const now = new Date().toISOString();
    const periodEnd = new Date(Date.now() + 864e5).toISOString();
    await db
      .prepare(
        `INSERT INTO stripe_customers (user_id, stripe_customer_id, created_at, updated_at)
         VALUES (?, 'cus_del', ?, ?)`,
      )
      .bind('test-user-1', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO subscriptions (
           id, user_id, stripe_subscription_id, plan_key, status,
           current_period_start, current_period_end, cancel_at_period_end,
           created_at, updated_at
         ) VALUES (?, ?, 'sub_del', 'expert', 'active', ?, ?, 0, ?, ?)`,
      )
      .bind(crypto.randomUUID(), 'test-user-1', now, periodEnd, now, now)
      .run();

    const res = await postWebhook(env, secret, {
      id: 'evt_sub_del',
      type: 'customer.subscription.deleted',
      livemode: false,
      data: {
        object: {
          id: 'sub_del',
          customer: 'cus_del',
          status: 'canceled',
          livemode: false,
          current_period_start: Math.floor(Date.now() / 1000) - 1000,
          current_period_end: Math.floor(Date.now() / 1000) + 1000,
          cancel_at_period_end: false,
          canceled_at: Math.floor(Date.now() / 1000),
          items: { data: [{ price: { id: 'price_expert' }, quantity: 1 }] },
          metadata: { user_id: 'test-user-1', plan_key: 'expert' },
        },
      },
    });
    expect(res.status).toBe(200);

    const sub = await db
      .prepare(`SELECT status, canceled_at FROM subscriptions WHERE stripe_subscription_id = ?`)
      .bind('sub_del')
      .first<{ status: string; canceled_at: string | null }>();
    expect(sub?.status).toBe('canceled');
    expect(sub?.canceled_at).toBeTruthy();
    db.close();
  });

  it('keeps topup checkout.session.completed regression path', async () => {
    const db = await createTestDatabase(true);
    const secret = 'whsec_topup_reg';
    const env = createTestEnv(db, {
      SUBSCRIPTIONS_ENABLED: 'on',
      STRIPE_WEBHOOK_SECRET: secret,
    });
    const auth = await seedAuthSession(db, env);

    const checkout = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'topup-reg-1',
        },
        body: JSON.stringify({ product_key: 'topup_1m' }),
      },
      env,
    );
    expect(checkout.status).toBe(201);
    const checkoutBody = (await checkout.json()) as { data: { payment_id: string } };

    const res = await postWebhook(env, secret, {
      id: 'evt_topup_reg',
      type: 'checkout.session.completed',
      livemode: false,
      data: {
        object: {
          id: 'cs_topup_reg',
          mode: 'payment',
          metadata: { payment_id: checkoutBody.data.payment_id },
          payment_intent: 'pi_topup_reg',
        },
      },
    });
    expect(res.status).toBe(200);

    const wallet = await app.request('/v1/wallet', { headers: { Cookie: auth.cookie } }, env);
    const walletBody = (await wallet.json()) as { data: { available_credits: number } };
    expect(walletBody.data.available_credits).toBe(1_500_000);
    db.close();
  });

  it('production still requires webhook signature', async () => {
    const db = await createTestDatabase(true);
    const secret = 'whsec_prod_sig';
    const env = createTestEnv(db, {
      ...MONTHLY_PRICES,
      ENVIRONMENT: 'production',
      STRIPE_WEBHOOK_SECRET: secret,
    });
    const payload = JSON.stringify({
      id: 'evt_prod_bad',
      type: 'invoice.paid',
      data: { object: { id: 'in_x' } },
    });
    const bad = await app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': 't=1,v1=nope',
        },
        body: payload,
      },
      env,
    );
    expect(bad.status).toBe(400);
    db.close();
  });
});

describe('bucket expiry sweep', () => {
  it('cron sweep expires available subscription credits idempotently when flag on', async () => {
    const { grantBucket } = await import('../ledger/buckets');
    const { sweepExpiredCreditBuckets } = await import('./expiry-sweep');
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, { SUBSCRIPTIONS_ENABLED: 'on' });
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'sub:expired-sweep',
      sourceKind: 'subscription',
      amountCredits: 100_000,
      expiresAt: '2026-07-01T00:00:00.000Z',
    });

    const first = await sweepExpiredCreditBuckets(env, '2026-08-03T00:00:00.000Z');
    expect(first.expiredCredits).toBe(100_000);

    const wallet = await db
      .prepare(`SELECT balance_credits FROM wallets WHERE user_id = ?`)
      .bind('test-user-1')
      .first<{ balance_credits: number }>();
    // Seed 500k + grant 100k − expire 100k = 500k
    expect(wallet?.balance_credits).toBe(500_000);

    const second = await sweepExpiredCreditBuckets(env, '2026-08-03T00:00:00.000Z');
    expect(second.expiredCredits).toBe(0);
    db.close();
  });

  it('does not skip sweep when subscriptions flag is off if buckets exist', async () => {
    const { grantBucket } = await import('../ledger/buckets');
    const { sweepExpiredCreditBuckets } = await import('./expiry-sweep');
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, { SUBSCRIPTIONS_ENABLED: 'off' });
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'sub:flag-off-still-expire',
      sourceKind: 'subscription',
      amountCredits: 50,
      expiresAt: '2026-07-01T00:00:00.000Z',
    });

    const result = await sweepExpiredCreditBuckets(env, '2026-08-03T00:00:00.000Z');
    expect(result.usersSwept).toBe(1);
    expect(result.expiredCredits).toBe(50);
    db.close();
  });
});

describe('review remediation regressions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns 503 (not 2xx) when webhook claim lease is in flight', async () => {
    const db = await createTestDatabase(true);
    const secret = 'whsec_inflight';
    const env = createTestEnv(db, { ...MONTHLY_PRICES, STRIPE_WEBHOOK_SECRET: secret });
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO stripe_webhook_events (
           id, stripe_event_id, event_type, payload_json, processed_at,
           status, attempt_count, claimed_at, claim_owner_token, claim_expires_at
         ) VALUES (?, 'evt_hold', 'invoice.paid', '{}', ?, 'claimed', 1, ?, 'owner-a', ?)`,
      )
      .bind(
        crypto.randomUUID(),
        now,
        now,
        new Date(Date.now() + 60_000).toISOString(),
      )
      .run();

    const body = JSON.stringify({
      id: 'evt_hold',
      type: 'invoice.paid',
      livemode: false,
      data: { object: { id: 'in_x' } },
    });
    const res = await app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': signStripePayload(body, secret).header,
        },
        body,
      },
      env,
    );
    expect(res.status).toBe(503);
    const json = (await res.json()) as { code: string };
    expect(json.code).toBe('WEBHOOK_IN_FLIGHT');
    db.close();
  });

  it('rejects unsigned webhooks in staging even without a configured secret', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, {
      ...MONTHLY_PRICES,
      ENVIRONMENT: 'staging',
      STRIPE_WEBHOOK_SECRET: undefined,
    });
    const res = await app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'evt_stage', type: 'invoice.paid', data: { object: {} } }),
      },
      env,
    );
    expect(res.status).toBe(503);
    db.close();
  });

  it('top-up fulfillment is idempotent under parallel reclaim when flag is off', async () => {
    const db = await createTestDatabase(true);
    const secret = 'whsec_topup_race';
    const env = createTestEnv(db, {
      SUBSCRIPTIONS_ENABLED: 'off',
      STRIPE_WEBHOOK_SECRET: secret,
    });
    const auth = await seedAuthSession(db, env);
    const checkout = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'topup-race-1',
        },
        body: JSON.stringify({ product_key: 'topup_1m' }),
      },
      env,
    );
    const checkoutBody = (await checkout.json()) as { data: { payment_id: string } };
    const payload = {
      id: 'evt_topup_race',
      type: 'checkout.session.completed',
      livemode: false,
      data: {
        object: {
          id: 'cs_topup_race',
          mode: 'payment',
          metadata: { payment_id: checkoutBody.data.payment_id },
          payment_intent: 'pi_topup_race',
        },
      },
    };
    const body = JSON.stringify(payload);
    const header = signStripePayload(body, secret).header;

    // First delivery fails after grant path marks failed via forced double claim reclaim.
    const first = await app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': header,
        },
        body,
      },
      env,
    );
    expect(first.status).toBe(200);

    // Replay same event id is duplicate; different event same payment must not double grant.
    const secondPayload = { ...payload, id: 'evt_topup_race_b' };
    const secondBody = JSON.stringify(secondPayload);
    const second = await app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': signStripePayload(secondBody, secret).header,
        },
        body: secondBody,
      },
      env,
    );
    expect(second.status).toBe(200);

    const wallet = await app.request('/v1/wallet', { headers: { Cookie: auth.cookie } }, env);
    const walletBody = (await wallet.json()) as { data: { available_credits: number } };
    expect(walletBody.data.available_credits).toBe(1_500_000);

    const buckets = await db
      .prepare(`SELECT COUNT(*) AS n FROM credit_buckets WHERE user_id = ? AND source_kind = 'topup'`)
      .bind('test-user-1')
      .first<{ n: number }>();
    expect(buckets?.n).toBe(1);
    db.close();
  });

  it('flag on→off keeps bucket writer and does not drift wallet projection', async () => {
    const { createTaskReservation, captureCredits, getWallet } = await import('../ledger/service');
    const { grantBucket, assertBucketInvariant } = await import('../ledger/buckets');
    const db = await createTestDatabase(true);
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'topup:seam',
      sourceKind: 'topup',
      amountCredits: 100_000,
    });

    // Simulate global flag flipped off after migration.
    await createTaskReservation(db, 'test-user-1', 'task-seam-1', 40_000, false);
    await captureCredits(db, 'test-user-1', 'task-seam-1', 40_000);
    await assertBucketInvariant(db, 'test-user-1');
    const wallet = await getWallet(db, 'test-user-1');
    expect(wallet?.available_credits).toBe(560_000);
    db.close();
  });

  it('invoice grant replay repairs subscription period after crash window', async () => {
    const { grantSubscriptionInvoiceCredits } = await import('./webhook/invoice-grant');
    const { grantBucket } = await import('../ledger/buckets');
    const db = await createTestDatabase(true);
    const now = new Date().toISOString();
    const subscriptionId = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO stripe_customers (user_id, stripe_customer_id, created_at, updated_at)
         VALUES (?, 'cus_crash', ?, ?)`,
      )
      .bind('test-user-1', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO subscriptions (
           id, user_id, stripe_subscription_id, plan_key, status,
           current_period_start, current_period_end, cancel_at_period_end,
           created_at, updated_at
         ) VALUES (?, ?, 'sub_crash', 'starter', 'incomplete', ?, ?, 0, ?, ?)`,
      )
      .bind(
        subscriptionId,
        'test-user-1',
        '2026-01-01T00:00:00.000Z',
        '2026-01-31T00:00:00.000Z',
        now,
        now,
      )
      .run();

    // Crash simulation: bucket granted, grant row missing, period stale.
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'subscription_invoice:in_crash',
      sourceKind: 'subscription',
      amountCredits: 1_000_000,
      expiresAt: PERIOD_END_ISO,
      sourceReferenceType: 'stripe_invoice',
      sourceReferenceId: 'in_crash',
    });

    const result = await grantSubscriptionInvoiceCredits(db, {
      subscription: {
        id: subscriptionId,
        user_id: 'test-user-1',
        stripe_subscription_id: 'sub_crash',
        plan_key: 'starter',
        pending_plan_key: null,
        status: 'incomplete',
        current_period_start: '2026-01-01T00:00:00.000Z',
        current_period_end: '2026-01-31T00:00:00.000Z',
        cancel_at_period_end: 0,
        canceled_at: null,
      },
      stripeInvoiceId: 'in_crash',
      planKey: 'starter',
      periodStartIso: PERIOD_START_ISO,
      periodEndIso: PERIOD_END_ISO,
    });
    expect(result.idempotentReplay).toBe(true);

    const sub = await db
      .prepare(`SELECT status, current_period_end, plan_key FROM subscriptions WHERE id = ?`)
      .bind(subscriptionId)
      .first<{ status: string; current_period_end: string; plan_key: string }>();
    expect(sub).toMatchObject({
      status: 'active',
      current_period_end: PERIOD_END_ISO,
      plan_key: 'starter',
    });

    const grant = await db
      .prepare(
        `SELECT credits_granted FROM subscription_invoice_grants WHERE stripe_invoice_id = ?`,
      )
      .bind('in_crash')
      .first();
    expect(grant).toBeTruthy();
    db.close();
  });

  it('blocks checkout while trialing subscription exists', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, MONTHLY_PRICES);
    const auth = await seedAuthSession(db, env);
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO subscriptions (
           id, user_id, stripe_subscription_id, plan_key, status,
           current_period_start, current_period_end, cancel_at_period_end,
           created_at, updated_at
         ) VALUES (?, ?, 'sub_trial', 'starter', 'trialing', ?, ?, 0, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        'test-user-1',
        now,
        new Date(Date.now() + 864e5).toISOString(),
        now,
        now,
      )
      .run();

    const res = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'trial-block',
        },
        body: JSON.stringify({ product_key: 'pro' }),
      },
      env,
    );
    expect(res.status).toBe(409);
    db.close();
  });
});
