import { Hono } from 'hono';
import { subscriptionsEnabled, type HonoEnv } from '../env';
import { getAuthUser, requireAuth } from '../auth/middleware';
import { withIdempotency } from '../http/idempotency';
import { apiError, apiSuccess } from '../http/envelope';
import { maybeExpireUserBuckets } from './expiry-sweep';
import {
  isBillingProductKey,
  isSubscriptionProductKey,
  listPublicBillingProducts,
  TOPUP_PRODUCT,
} from './products';
import { resolveSafeReturnUrl, withQueryParam } from './return-url';
import {
  createStripeCheckoutSession,
  createStripePortalSession,
  StripeApiError,
  stripeCheckoutConfigured,
  stripeSubscriptionPricesConfigured,
} from './stripe';
import {
  ensureStripeCustomer,
  getBlockingSubscription,
  getLatestSubscription,
  getStripeCustomerId,
  monthlyPriceIdForPlan,
  toPublicSubscriptionView,
} from './subscriptions';
import { processStripeWebhook } from './webhook';

export const billingRoutes = new Hono<HonoEnv>();

billingRoutes.get('/billing/products', requireAuth, async (c) => {
  return apiSuccess(c, {
    products: listPublicBillingProducts({
      subscriptionsEnabled: subscriptionsEnabled(c.env),
    }),
  });
});

billingRoutes.get('/billing/subscription', requireAuth, async (c) => {
  const user = getAuthUser(c);
  await maybeExpireUserBuckets(c.env, user.id);
  const row = await getLatestSubscription(c.env.DB, user.id);
  const subscription = await toPublicSubscriptionView({
    db: c.env.DB,
    row,
    subscriptionsEnabled: subscriptionsEnabled(c.env),
  });
  return apiSuccess(c, { subscription });
});

billingRoutes.post('/billing/portal-sessions', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const body = await c.req
    .json<{ return_path?: string; return_url?: string }>()
    .catch(() => ({} as { return_path?: string; return_url?: string }));

  if (!subscriptionsEnabled(c.env)) {
    return apiError(
      c,
      503,
      'SUBSCRIPTIONS_DISABLED',
      'Monthly subscriptions are not enabled.',
    );
  }

  const customerId = await getStripeCustomerId(c.env.DB, user.id);
  if (!customerId) {
    return apiError(
      c,
      404,
      'STRIPE_CUSTOMER_NOT_FOUND',
      'No Stripe customer linked for this account.',
    );
  }

  const returnPath =
    c.env.STRIPE_PORTAL_RETURN_PATH?.trim() || '/app/profile/subscription';
  const returnUrl = resolveSafeReturnUrl(
    body.return_url ?? body.return_path,
    c.env.PUBLIC_APP_URL,
    returnPath,
  );
  if (!returnUrl) {
    return apiError(c, 400, 'INVALID_RETURN_URL', 'return_url failed open-redirect checks.');
  }

  const useRealStripe = Boolean(c.env.STRIPE_API_KEY?.trim());
  if (!useRealStripe && c.env.ENVIRONMENT === 'production') {
    return apiError(c, 503, 'STRIPE_NOT_CONFIGURED', 'Stripe is not configured.');
  }

  try {
    if (!useRealStripe) {
      return apiSuccess(
        c,
        {
          portal_url: `${c.env.PUBLIC_APP_URL.replace(/\/$/, '')}${returnPath}?portal=mock`,
        },
        201,
      );
    }

    const portal = await createStripePortalSession({
      apiKey: c.env.STRIPE_API_KEY!,
      customerId,
      returnUrl,
    });
    return apiSuccess(c, { portal_url: portal.url }, 201);
  } catch (err) {
    if (err instanceof StripeApiError) {
      return apiError(c, 502, 'STRIPE_PORTAL_FAILED', err.message, err.body);
    }
    throw err;
  }
});

billingRoutes.post('/billing/checkout-sessions', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const idempotencyKey = c.req.header('Idempotency-Key');
  const body = await c.req.json<{
    product_key: string;
    return_path?: string;
    success_url?: string;
    cancel_url?: string;
  }>();

  if (!isBillingProductKey(body.product_key)) {
    return apiError(
      c,
      400,
      'PRODUCT_NOT_SUPPORTED',
      'product_key must be starter, pro, expert, or topup_1m.',
    );
  }

  const isSubscription = isSubscriptionProductKey(body.product_key);
  if (isSubscription && !subscriptionsEnabled(c.env)) {
    return apiError(
      c,
      503,
      'SUBSCRIPTIONS_DISABLED',
      'Monthly subscriptions are not enabled.',
    );
  }

  const defaultSuccess = isSubscription
    ? '/app/profile/subscription?checkout=1'
    : '/wallet?checkout=1';
  const defaultCancel = isSubscription
    ? '/app/profile/subscription?checkout=cancel'
    : '/wallet?checkout=cancel';

  // Prefer explicit legacy URLs (Wallet top-up); else derive from return_path; else defaults.
  const successInput = body.success_url
    ? body.success_url
    : body.return_path
      ? withQueryParam(body.return_path, 'checkout', '1')
      : undefined;
  const cancelInput = body.cancel_url
    ? body.cancel_url
    : body.return_path
      ? withQueryParam(body.return_path, 'checkout', 'cancel')
      : undefined;

  const successUrl = resolveSafeReturnUrl(successInput, c.env.PUBLIC_APP_URL, defaultSuccess);
  const cancelUrl = resolveSafeReturnUrl(cancelInput, c.env.PUBLIC_APP_URL, defaultCancel);
  if (!successUrl || !cancelUrl) {
    return apiError(
      c,
      400,
      'INVALID_RETURN_URL',
      'success_url/cancel_url failed open-redirect checks.',
    );
  }

  if (isSubscription) {
    const blocking = await getBlockingSubscription(c.env.DB, user.id);
    if (blocking) {
      return apiError(
        c,
        409,
        'SUBSCRIPTION_ALREADY_EXISTS',
        'An active or incomplete subscription already exists. Use the Customer Portal to change plans.',
      );
    }
  }

  const useRealTopup = stripeCheckoutConfigured(c.env);
  const useRealSubscription = stripeSubscriptionPricesConfigured(c.env);
  const useRealStripe = isSubscription ? useRealSubscription : useRealTopup;

  if (!useRealStripe && c.env.ENVIRONMENT === 'production') {
    return apiError(
      c,
      503,
      'STRIPE_NOT_CONFIGURED',
      'Stripe Checkout is not configured.',
    );
  }

  try {
    const session = await withIdempotency(
      c.env.DB,
      user.id,
      'billing.checkout',
      idempotencyKey,
      body,
      async () => {
        const appBase = c.env.PUBLIC_APP_URL.replace(/\/$/, '');

        if (!isSubscription) {
          const paymentId = crypto.randomUUID();
          const now = new Date().toISOString();
          await c.env.DB.prepare(
            `INSERT INTO payments (id, user_id, amount_minor, currency, credits_granted, status, created_at)
             VALUES (?, ?, ?, 'usd', ?, 'pending', ?)`,
          )
            .bind(
              paymentId,
              user.id,
              TOPUP_PRODUCT.usd_minor,
              TOPUP_PRODUCT.credits,
              now,
            )
            .run();

          if (!useRealStripe) {
            return {
              checkout_session_id: `cs_test_${paymentId}`,
              checkout_url: `${appBase}/wallet?checkout=${paymentId}`,
              payment_id: paymentId,
            };
          }

          const stripeSession = await createStripeCheckoutSession({
            apiKey: c.env.STRIPE_API_KEY!,
            priceId: c.env.STRIPE_ONETIME_1M!,
            mode: 'payment',
            paymentId,
            successUrl,
            cancelUrl,
            idempotencyKey: idempotencyKey ?? undefined,
          });

          return {
            checkout_session_id: stripeSession.id,
            checkout_url: stripeSession.url,
            payment_id: paymentId,
          };
        }

        const planKey = body.product_key;
        if (!useRealStripe) {
          return {
            checkout_session_id: `cs_test_sub_${planKey}_${crypto.randomUUID()}`,
            checkout_url: `${appBase}/app/profile/subscription?checkout=mock_${planKey}`,
            payment_id: null,
          };
        }

        const priceId = monthlyPriceIdForPlan(c.env, planKey);
        if (!priceId) {
          throw new StripeApiError('Monthly price is not configured.', 503, null);
        }

        const customerId = await ensureStripeCustomer({
          db: c.env.DB,
          env: c.env,
          userId: user.id,
          email: user.email,
        });

        const stripeSession = await createStripeCheckoutSession({
          apiKey: c.env.STRIPE_API_KEY!,
          priceId,
          mode: 'subscription',
          customerId,
          clientReferenceId: user.id,
          successUrl,
          cancelUrl,
          metadata: { user_id: user.id, plan_key: planKey },
          subscriptionMetadata: { user_id: user.id, plan_key: planKey },
          idempotencyKey: idempotencyKey ?? undefined,
        });

        return {
          checkout_session_id: stripeSession.id,
          checkout_url: stripeSession.url,
          payment_id: null,
        };
      },
    );

    return apiSuccess(c, session, 201);
  } catch (err) {
    if (err instanceof StripeApiError) {
      return apiError(c, 502, 'STRIPE_CHECKOUT_FAILED', err.message, err.body);
    }
    if (err instanceof Error && err.message === 'IDEMPOTENCY_CONFLICT') {
      return apiError(c, 409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key reused with different body.');
    }
    throw err;
  }
});

billingRoutes.post('/webhooks/stripe', async (c) => {
  const signature = c.req.header('stripe-signature') ?? undefined;
  const rawBody = await c.req.text();
  const result = await processStripeWebhook(c.env, rawBody, signature);

  if (!result.ok) {
    return apiError(c, result.status, result.code, result.message);
  }
  if (result.duplicate) {
    return apiSuccess(c, { duplicate: true });
  }
  return apiSuccess(c, { received: true });
});
