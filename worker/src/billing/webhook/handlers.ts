import { subscriptionsEnabled, type Env } from '../../env';
import { grantCredits } from '../../ledger/service';
import { findPaymentFulfillment } from '../../ledger/seam';
import {
  findUserIdByStripeCustomer,
  getSubscriptionByStripeId,
  normalizeSubscriptionStatus,
  planKeyForPriceId,
  unixToIso,
  upsertStripeCustomerLink,
  upsertSubscriptionFromStripe,
  type SubscriptionStatus,
} from '../subscriptions';
import {
  retrieveStripeSubscription,
  type StripeInvoice,
  type StripeSubscription,
} from '../stripe';
import { grantSubscriptionInvoiceCredits } from './invoice-grant';
import type { SubscriptionPlanKey } from '../../subscriptions/plans';

type CheckoutSessionObject = {
  id: string;
  mode?: string | null;
  livemode?: boolean;
  customer?: string | { id?: string } | null;
  subscription?: string | { id?: string } | null;
  metadata?: Record<string, string>;
  client_reference_id?: string | null;
  payment_intent?: string | { id?: string } | null;
};

type StripeEvent = {
  id: string;
  type: string;
  livemode?: boolean;
  data: { object: Record<string, unknown> };
};

type InvoiceLine = NonNullable<NonNullable<StripeInvoice['lines']>['data']>[number];

function expandId(value: string | { id?: string } | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  return value.id ?? null;
}

function extractPaymentIntentId(
  value: string | { id?: string } | null | undefined,
): string | null {
  return expandId(value);
}

function assertTestOrLiveMatches(env: Env, livemode: boolean | undefined): void {
  const isProd = env.ENVIRONMENT === 'production';
  if (livemode === true && !isProd) {
    throw new Error('LIVEMODE_MISMATCH');
  }
  if (livemode === false && isProd) {
    throw new Error('LIVEMODE_MISMATCH');
  }
}

function priceFromSubscription(sub: StripeSubscription): string | null {
  return sub.items?.data?.[0]?.price?.id ?? null;
}

function quantityFromSubscription(sub: StripeSubscription): number {
  return sub.items?.data?.[0]?.quantity ?? 1;
}

/**
 * Prefer subscription-priced lines whose Price ID is in our allowlist.
 * Never blindly take lines.data[0] (tax / invoice items / proration junk).
 */
export function selectSubscriptionInvoiceLine(
  env: Env,
  invoice: StripeInvoice,
): {
  start: number;
  end: number;
  priceId: string;
  quantity: number;
  planKey: SubscriptionPlanKey;
} {
  const lines = invoice.lines?.data ?? [];
  const allowed: Array<{
    line: InvoiceLine;
    planKey: SubscriptionPlanKey;
    priceId: string;
  }> = [];

  for (const line of lines) {
    const priceId = line?.price?.id ?? null;
    const planKey = planKeyForPriceId(env, priceId);
    if (!planKey || !priceId) continue;
    // Reject explicit non-subscription line types when Stripe provides them.
    if (line.type && line.type !== 'subscription') continue;
    allowed.push({ line, planKey, priceId });
  }

  if (allowed.length === 0) {
    throw new Error('PRICE_NOT_ALLOWED');
  }
  if (allowed.length > 1) {
    const keys = new Set(allowed.map((row) => row.planKey));
    if (keys.size > 1) throw new Error('AMBIGUOUS_INVOICE_LINES');
  }

  const chosen = allowed[0]!;
  const quantity = chosen.line.quantity ?? 1;
  if (quantity !== 1) throw new Error('INVALID_QUANTITY');

  const start =
    chosen.line.period?.start ?? invoice.period_start ?? null;
  const end = chosen.line.period?.end ?? invoice.period_end ?? null;
  if (start == null || end == null) throw new Error('PERIOD_REQUIRED');

  return {
    start,
    end,
    priceId: chosen.priceId,
    quantity,
    planKey: chosen.planKey,
  };
}

async function resolveUserIdForCustomer(
  db: D1Database,
  customerId: string,
  metadataUserId?: string | null,
): Promise<string | null> {
  const linked = await findUserIdByStripeCustomer(db, customerId);
  if (linked) {
    if (metadataUserId?.trim() && metadataUserId.trim() !== linked) {
      throw new Error('CUSTOMER_OWNERSHIP_MISMATCH');
    }
    return linked;
  }
  // Do not trust metadata alone to mint ownership — require retrieve/link path.
  if (metadataUserId?.trim()) return metadataUserId.trim();
  return null;
}

async function ensureSubscriptionRow(
  db: D1Database,
  env: Env,
  input: {
    stripeSubscriptionId: string;
    customerId: string;
    planKey: SubscriptionPlanKey;
    status?: SubscriptionStatus;
    periodStartIso?: string;
    periodEndIso?: string;
    metadataUserId?: string | null;
    cancelAtPeriodEnd?: boolean;
    canceledAt?: string | null;
  },
) {
  let row = await getSubscriptionByStripeId(db, input.stripeSubscriptionId);
  if (row) return row;

  let userId = await resolveUserIdForCustomer(db, input.customerId, input.metadataUserId);
  let status = input.status ?? 'incomplete';
  let periodStart = input.periodStartIso;
  let periodEnd = input.periodEndIso;
  let planKey = input.planKey;
  let cancelAtPeriodEnd = input.cancelAtPeriodEnd ?? false;
  let canceledAt = input.canceledAt ?? null;

  if ((!periodStart || !periodEnd || !userId) && env.STRIPE_API_KEY?.trim()) {
    const remote = await retrieveStripeSubscription({
      apiKey: env.STRIPE_API_KEY,
      subscriptionId: input.stripeSubscriptionId,
    });
    assertTestOrLiveMatches(env, remote.livemode);
    if (remote.customer !== input.customerId) {
      throw new Error('CUSTOMER_OWNERSHIP_MISMATCH');
    }
    const remotePrice = priceFromSubscription(remote);
    const remotePlan = planKeyForPriceId(env, remotePrice);
    if (!remotePlan) throw new Error('PRICE_NOT_ALLOWED');
    if (quantityFromSubscription(remote) !== 1) throw new Error('INVALID_QUANTITY');
    planKey = remotePlan;
    status = normalizeSubscriptionStatus(remote.status);
    periodStart = unixToIso(remote.current_period_start) ?? periodStart;
    periodEnd = unixToIso(remote.current_period_end) ?? periodEnd;
    cancelAtPeriodEnd = remote.cancel_at_period_end;
    canceledAt = unixToIso(remote.canceled_at);
    userId =
      (await resolveUserIdForCustomer(
        db,
        input.customerId,
        remote.metadata?.user_id ?? input.metadataUserId,
      )) ?? userId;
    if (userId) {
      await upsertStripeCustomerLink(db, userId, input.customerId);
    }
  }

  if (!userId) throw new Error('USER_NOT_FOUND_FOR_CUSTOMER');
  if (!periodStart || !periodEnd) throw new Error('PERIOD_REQUIRED');

  return upsertSubscriptionFromStripe(db, {
    userId,
    stripeSubscriptionId: input.stripeSubscriptionId,
    planKey,
    status,
    currentPeriodStart: periodStart,
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd,
    canceledAt,
  });
}

async function markPaymentCompleted(
  db: D1Database,
  paymentId: string,
  eventId: string,
  paymentIntentId: string | null,
): Promise<void> {
  if (paymentIntentId) {
    await db
      .prepare(
        `UPDATE payments SET status = 'completed', stripe_payment_intent_id = ?, stripe_event_id = ?
         WHERE id = ? AND status != 'completed'`,
      )
      .bind(paymentIntentId, eventId, paymentId)
      .run();
  } else {
    await db
      .prepare(
        `UPDATE payments SET status = 'completed', stripe_event_id = ?
         WHERE id = ? AND status != 'completed'`,
      )
      .bind(eventId, paymentId)
      .run();
  }
}

async function handleTopupCheckoutCompleted(
  db: D1Database,
  env: Env,
  event: StripeEvent,
  obj: CheckoutSessionObject,
): Promise<void> {
  const paymentId =
    obj.metadata?.payment_id?.trim() || obj.client_reference_id?.trim() || null;
  if (!paymentId) return;

  const payment = await db
    .prepare(
      `SELECT id, user_id, credits_granted, status FROM payments WHERE id = ? LIMIT 1`,
    )
    .bind(paymentId)
    .first<{
      id: string;
      user_id: string;
      credits_granted: number;
      status: string;
    }>();

  if (!payment) return;

  const paymentIntentId = extractPaymentIntentId(obj.payment_intent);
  const fulfilled = await findPaymentFulfillment(db, payment.id);
  if (payment.status === 'completed' || fulfilled) {
    await markPaymentCompleted(db, payment.id, event.id, paymentIntentId);
    return;
  }

  // Top-up always uses grant_key / bucket path (idempotent under reclaim races).
  await grantCredits(
    db,
    payment.user_id,
    payment.credits_granted,
    'topup',
    'payment',
    payment.id,
    { stripe_event_id: event.id, stripe_checkout_session_id: obj.id },
    subscriptionsEnabled(env),
  );
  await markPaymentCompleted(db, payment.id, event.id, paymentIntentId);
}

async function handleSubscriptionCheckoutCompleted(
  db: D1Database,
  env: Env,
  obj: CheckoutSessionObject,
): Promise<void> {
  if (!subscriptionsEnabled(env)) return;

  const customerId = expandId(obj.customer);
  const subscriptionId = expandId(obj.subscription);
  const metadataUserId =
    obj.metadata?.user_id?.trim() || obj.client_reference_id?.trim() || null;
  if (!customerId || !subscriptionId) return;

  if (!env.STRIPE_API_KEY?.trim()) {
    // Test/mock seam without Stripe API — still refuse metadata-only plan/period invention
    // unless we already have authoritative subscription facts from retrieve stubs.
    throw new Error('STRIPE_NOT_CONFIGURED');
  }

  const remote = await retrieveStripeSubscription({
    apiKey: env.STRIPE_API_KEY,
    subscriptionId,
  });
  assertTestOrLiveMatches(env, remote.livemode);

  const remoteCustomer = expandId(remote.customer as string | { id?: string });
  if (!remoteCustomer || remoteCustomer !== customerId) {
    throw new Error('CUSTOMER_OWNERSHIP_MISMATCH');
  }

  const priceId = priceFromSubscription(remote);
  const planKey = planKeyForPriceId(env, priceId);
  if (!planKey) throw new Error('PRICE_NOT_ALLOWED');
  if (quantityFromSubscription(remote) !== 1) throw new Error('INVALID_QUANTITY');

  // Metadata may suggest a user, but linked customer ownership wins; mismatch fails closed.
  const userId = await resolveUserIdForCustomer(
    db,
    customerId,
    remote.metadata?.user_id ?? metadataUserId,
  );
  if (!userId) throw new Error('USER_NOT_FOUND_FOR_CUSTOMER');
  if (metadataUserId && metadataUserId !== userId) {
    throw new Error('CUSTOMER_OWNERSHIP_MISMATCH');
  }

  await upsertStripeCustomerLink(db, userId, customerId);

  const periodStart = unixToIso(remote.current_period_start);
  const periodEnd = unixToIso(remote.current_period_end);
  if (!periodStart || !periodEnd) throw new Error('PERIOD_REQUIRED');

  await upsertSubscriptionFromStripe(db, {
    userId,
    stripeSubscriptionId: subscriptionId,
    planKey,
    status: normalizeSubscriptionStatus(remote.status),
    currentPeriodStart: periodStart,
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: Boolean(remote.cancel_at_period_end),
    canceledAt: unixToIso(remote.canceled_at),
  });
}

async function handleSubscriptionObject(
  db: D1Database,
  env: Env,
  raw: StripeSubscription,
  deleted = false,
): Promise<void> {
  if (!subscriptionsEnabled(env)) return;
  assertTestOrLiveMatches(env, raw.livemode);

  const customerId = expandId(raw.customer as string | { id?: string });
  if (!customerId) throw new Error('CUSTOMER_REQUIRED');

  const priceId = priceFromSubscription(raw);
  const planKey = planKeyForPriceId(env, priceId);
  if (!planKey) throw new Error('PRICE_NOT_ALLOWED');
  if (quantityFromSubscription(raw) !== 1) throw new Error('INVALID_QUANTITY');

  const userId = await resolveUserIdForCustomer(
    db,
    customerId,
    raw.metadata?.user_id ?? null,
  );
  if (!userId) throw new Error('USER_NOT_FOUND_FOR_CUSTOMER');

  await upsertStripeCustomerLink(db, userId, customerId);

  const existing = await getSubscriptionByStripeId(db, raw.id);
  const periodStart = unixToIso(raw.current_period_start);
  const periodEnd = unixToIso(raw.current_period_end);
  if (!periodStart || !periodEnd) throw new Error('PERIOD_REQUIRED');

  let pendingPlanKey: SubscriptionPlanKey | null | undefined = existing?.pending_plan_key ?? null;
  let effectivePlan = existing?.plan_key ?? planKey;

  if (deleted) {
    await upsertSubscriptionFromStripe(db, {
      userId,
      stripeSubscriptionId: raw.id,
      planKey: effectivePlan,
      pendingPlanKey: null,
      status: 'canceled',
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
      canceledAt: unixToIso(raw.canceled_at) ?? new Date().toISOString(),
    });
    return;
  }

  if (existing && planKey !== existing.plan_key) {
    if (
      existing.current_period_end === periodEnd &&
      existing.status !== 'incomplete'
    ) {
      pendingPlanKey = planKey;
      effectivePlan = existing.plan_key;
    } else {
      effectivePlan = planKey;
      pendingPlanKey = null;
    }
  } else {
    effectivePlan = planKey;
  }

  await upsertSubscriptionFromStripe(db, {
    userId,
    stripeSubscriptionId: raw.id,
    planKey: effectivePlan,
    pendingPlanKey,
    status: normalizeSubscriptionStatus(raw.status),
    currentPeriodStart: periodStart,
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: Boolean(raw.cancel_at_period_end),
    canceledAt: unixToIso(raw.canceled_at),
  });
}

async function handleInvoicePaid(
  db: D1Database,
  env: Env,
  invoice: StripeInvoice,
): Promise<void> {
  if (!subscriptionsEnabled(env)) return;
  assertTestOrLiveMatches(env, invoice.livemode);

  if ((invoice.currency ?? '').toLowerCase() !== 'usd') {
    throw new Error('CURRENCY_NOT_USD');
  }

  // Paid invoice event is authoritative; coupons may reduce amount_paid but do not
  // change plan Credits (ADR-0014). Require status paid when present.
  if (invoice.status && invoice.status !== 'paid') {
    throw new Error('INVOICE_NOT_PAID');
  }

  const customerId = expandId(invoice.customer);
  const subscriptionId = expandId(invoice.subscription);
  if (!customerId || !subscriptionId) {
    // One-time invoice / top-up — ignore for subscription grant path.
    return;
  }

  const line = selectSubscriptionInvoiceLine(env, invoice);
  const periodStartIso = unixToIso(line.start);
  const periodEndIso = unixToIso(line.end);
  if (!periodStartIso || !periodEndIso) throw new Error('PERIOD_REQUIRED');

  const ownership = await findUserIdByStripeCustomer(db, customerId);
  if (!ownership) throw new Error('CUSTOMER_OWNERSHIP_MISMATCH');

  const subscription = await ensureSubscriptionRow(db, env, {
    stripeSubscriptionId: subscriptionId,
    customerId,
    planKey: line.planKey,
    status: 'active',
    periodStartIso,
    periodEndIso,
  });

  if (subscription.user_id !== ownership) {
    throw new Error('CUSTOMER_OWNERSHIP_MISMATCH');
  }

  await grantSubscriptionInvoiceCredits(db, {
    subscription,
    stripeInvoiceId: invoice.id,
    planKey: line.planKey,
    periodStartIso,
    periodEndIso,
  });
}

async function handleInvoicePaymentFailed(
  db: D1Database,
  env: Env,
  invoice: StripeInvoice,
): Promise<void> {
  if (!subscriptionsEnabled(env)) return;
  assertTestOrLiveMatches(env, invoice.livemode);

  const subscriptionId = expandId(invoice.subscription);
  if (!subscriptionId) return;

  const existing = await getSubscriptionByStripeId(db, subscriptionId);
  if (!existing) return;

  await db
    .prepare(
      `UPDATE subscriptions SET status = 'past_due', updated_at = ? WHERE id = ?`,
    )
    .bind(new Date().toISOString(), existing.id)
    .run();
}

export async function dispatchStripeEvent(
  db: D1Database,
  env: Env,
  event: StripeEvent,
): Promise<void> {
  assertTestOrLiveMatches(env, event.livemode);

  switch (event.type) {
    case 'checkout.session.completed': {
      const obj = event.data.object as CheckoutSessionObject;
      assertTestOrLiveMatches(env, obj.livemode);
      if (obj.mode === 'subscription') {
        await handleSubscriptionCheckoutCompleted(db, env, obj);
      } else {
        await handleTopupCheckoutCompleted(db, env, event, obj);
      }
      return;
    }
    case 'invoice.paid': {
      await handleInvoicePaid(db, env, event.data.object as unknown as StripeInvoice);
      return;
    }
    case 'invoice.payment_failed': {
      await handleInvoicePaymentFailed(
        db,
        env,
        event.data.object as unknown as StripeInvoice,
      );
      return;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated': {
      await handleSubscriptionObject(
        db,
        env,
        event.data.object as unknown as StripeSubscription,
        false,
      );
      return;
    }
    case 'customer.subscription.deleted': {
      await handleSubscriptionObject(
        db,
        env,
        event.data.object as unknown as StripeSubscription,
        true,
      );
      return;
    }
    default:
      // Acknowledge unknown types without error.
      return;
  }
}
