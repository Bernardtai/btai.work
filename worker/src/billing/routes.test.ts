import { afterEach, describe, expect, it, vi } from 'vitest';
import app from '../app';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';
import {
  createStripeCheckoutSession,
  signStripePayload,
  stripeCheckoutConfigured,
  verifyStripeSignature,
} from './stripe';

describe('stripe helpers', () => {
  it('stripeCheckoutConfigured requires both key and price', () => {
    expect(stripeCheckoutConfigured({})).toBe(false);
    expect(stripeCheckoutConfigured({ STRIPE_API_KEY: 'sk_test' })).toBe(false);
    expect(stripeCheckoutConfigured({ STRIPE_ONETIME_1M: 'price_x' })).toBe(false);
    expect(
      stripeCheckoutConfigured({ STRIPE_API_KEY: 'sk_test', STRIPE_ONETIME_1M: 'price_x' }),
    ).toBe(true);
  });

  it('verifyStripeSignature accepts valid HMAC and rejects bad/expired', () => {
    const secret = 'whsec_test_secret';
    const payload = '{"id":"evt_1"}';
    const { header, timestamp } = signStripePayload(payload, secret);
    expect(verifyStripeSignature(payload, header, secret)).toBe(true);
    expect(verifyStripeSignature(payload, header, 'wrong')).toBe(false);
    expect(verifyStripeSignature(payload, 't=1,v1=dead', secret)).toBe(false);

    const stale = signStripePayload(payload, secret, timestamp - 10_000);
    expect(verifyStripeSignature(payload, stale.header, secret, 300)).toBe(false);
  });

  it('createStripeCheckoutSession posts form body to Stripe', async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.method).toBe('POST');
      expect(init?.headers).toMatchObject({
        Authorization: 'Bearer sk_test_x',
        'Content-Type': 'application/x-www-form-urlencoded',
      });
      const body = String(init?.body);
      expect(body).toContain('mode=payment');
      expect(body).toContain('line_items%5B0%5D%5Bprice%5D=price_1m');
      expect(body).toContain('metadata%5Bpayment_id%5D=pay_123');
      expect(body).toContain('client_reference_id=pay_123');
      return new Response(
        JSON.stringify({ id: 'cs_test_abc', url: 'https://checkout.stripe.com/c/pay/cs_test_abc' }),
        { status: 200 },
      );
    });

    const session = await createStripeCheckoutSession({
      apiKey: 'sk_test_x',
      priceId: 'price_1m',
      paymentId: 'pay_123',
      successUrl: 'http://localhost:5173/wallet?checkout=1',
      cancelUrl: 'http://localhost:5173/wallet?checkout=cancel',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(session.id).toBe('cs_test_abc');
    expect(session.url).toContain('checkout.stripe.com');
  });
});

describe('billing checkout + webhook', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('mock checkout when Stripe keys absent (non-production)', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db);
    const auth = await seedAuthSession(db, env);

    const checkout = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'billing-mock-1',
        },
        body: JSON.stringify({ product_key: 'topup_1m' }),
      },
      env,
    );
    expect(checkout.status).toBe(201);
    const body = (await checkout.json()) as {
      data: { checkout_session_id: string; checkout_url: string; payment_id: string };
    };
    expect(body.data.checkout_session_id).toMatch(/^cs_test_/);
    expect(body.data.checkout_url).toContain('/wallet?checkout=');
    expect(body.data.payment_id).toBeTruthy();
    db.close();
  });

  it('production without Stripe keys fail-closes', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, { ENVIRONMENT: 'production' });
    const auth = await seedAuthSession(db, env);

    const checkout = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'billing-prod-1',
        },
        body: JSON.stringify({ product_key: 'topup_1m' }),
      },
      env,
    );
    expect(checkout.status).toBe(503);
    const body = (await checkout.json()) as { code: string };
    expect(body.code).toBe('STRIPE_NOT_CONFIGURED');
    db.close();
  });

  it('real checkout uses Stripe when keys present', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, {
      STRIPE_API_KEY: 'sk_test_unit',
      STRIPE_ONETIME_1M: 'price_unit_1m',
    });
    const auth = await seedAuthSession(db, env);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: 'cs_live_shape_1',
            url: 'https://checkout.stripe.com/c/pay/cs_live_shape_1',
          }),
          { status: 200 },
        ),
      ),
    );

    const checkout = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'billing-real-1',
        },
        body: JSON.stringify({
          product_key: 'topup_1m',
          success_url: 'http://localhost:5173/wallet?checkout=1',
          cancel_url: 'http://localhost:5173/wallet?checkout=cancel',
        }),
      },
      env,
    );
    expect(checkout.status).toBe(201);
    const body = (await checkout.json()) as {
      data: { checkout_session_id: string; checkout_url: string; payment_id: string };
    };
    expect(body.data.checkout_session_id).toBe('cs_live_shape_1');
    expect(body.data.checkout_url).toBe('https://checkout.stripe.com/c/pay/cs_live_shape_1');
    expect(body.data.payment_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    db.close();
  });

  it('webhook grants credits once; rejects missing payment_id link; prod requires signature', async () => {
    const db = await createTestDatabase(true);
    const secret = 'whsec_unit_test';
    const env = createTestEnv(db, { STRIPE_WEBHOOK_SECRET: secret });
    const auth = await seedAuthSession(db, env);

    const checkout = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: auth.cookie,
          'Idempotency-Key': 'billing-wh-1',
        },
        body: JSON.stringify({ product_key: 'topup_1m' }),
      },
      env,
    );
    const checkoutBody = (await checkout.json()) as { data: { payment_id: string } };
    const paymentId = checkoutBody.data.payment_id;

    const noMetaPayload = JSON.stringify({
      id: 'evt_no_meta',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_orphan' } },
    });
    const noMeta = await app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': signStripePayload(noMetaPayload, secret).header,
        },
        body: noMetaPayload,
      },
      env,
    );
    expect(noMeta.status).toBe(200);

    const walletBefore = await app.request('/v1/wallet', { headers: { Cookie: auth.cookie } }, env);
    const beforeBody = (await walletBefore.json()) as { data: { available_credits: number } };
    expect(beforeBody.data.available_credits).toBe(500_000);

    const goodPayload = JSON.stringify({
      id: 'evt_good_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_real_1',
          metadata: { payment_id: paymentId },
          payment_intent: 'pi_test_1',
        },
      },
    });
    const goodSig = signStripePayload(goodPayload, secret).header;
    const first = await app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'stripe-signature': goodSig },
        body: goodPayload,
      },
      env,
    );
    expect(first.status).toBe(200);

    const walletAfter = await app.request('/v1/wallet', { headers: { Cookie: auth.cookie } }, env);
    const afterBody = (await walletAfter.json()) as { data: { available_credits: number } };
    expect(afterBody.data.available_credits).toBe(1_500_000);

    const dup = await app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'stripe-signature': goodSig },
        body: goodPayload,
      },
      env,
    );
    expect(dup.status).toBe(200);
    const dupBody = (await dup.json()) as { data: { duplicate?: boolean } };
    expect(dupBody.data.duplicate).toBe(true);

    const walletDup = await app.request('/v1/wallet', { headers: { Cookie: auth.cookie } }, env);
    const dupWallet = (await walletDup.json()) as { data: { available_credits: number } };
    expect(dupWallet.data.available_credits).toBe(1_500_000);

    const prodEnv = createTestEnv(db, {
      ENVIRONMENT: 'production',
      STRIPE_WEBHOOK_SECRET: secret,
    });
    const badSig = await app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': 't=1,v1=nope',
        },
        body: goodPayload,
      },
      prodEnv,
    );
    expect(badSig.status).toBe(400);

    const prodNoSecret = createTestEnv(db, { ENVIRONMENT: 'production' });
    const missingSecret = await app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: goodPayload,
      },
      prodNoSecret,
    );
    expect(missingSecret.status).toBe(503);

    db.close();
  });
});
