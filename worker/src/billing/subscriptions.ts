import type { Env } from '../env';
import type { SubscriptionPlanKey } from '../subscriptions/plans';
import { SUBSCRIPTION_PLANS } from '../subscriptions/plans';
import { createStripeCustomer } from './stripe';

export type SubscriptionStatus =
  | 'incomplete'
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'paused'
  | 'canceled'
  | 'unpaid';

export type SubscriptionRow = {
  id: string;
  user_id: string;
  stripe_subscription_id: string;
  plan_key: SubscriptionPlanKey;
  pending_plan_key: SubscriptionPlanKey | null;
  status: SubscriptionStatus;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: number;
  canceled_at: string | null;
};

const BLOCKING_STATUSES: SubscriptionStatus[] = [
  'incomplete',
  'trialing',
  'active',
  'past_due',
  'unpaid',
  'paused',
];

export function monthlyPriceIdForPlan(
  env: Pick<Env, 'STRIPE_MONTHLY_STARTER' | 'STRIPE_MONTHLY_PRO' | 'STRIPE_MONTHLY_EXPERT'>,
  planKey: SubscriptionPlanKey,
): string | null {
  const map = {
    starter: env.STRIPE_MONTHLY_STARTER,
    pro: env.STRIPE_MONTHLY_PRO,
    expert: env.STRIPE_MONTHLY_EXPERT,
  } as const;
  return map[planKey]?.trim() || null;
}

export function planKeyForPriceId(
  env: Pick<Env, 'STRIPE_MONTHLY_STARTER' | 'STRIPE_MONTHLY_PRO' | 'STRIPE_MONTHLY_EXPERT'>,
  priceId: string | null | undefined,
): SubscriptionPlanKey | null {
  if (!priceId) return null;
  if (priceId === env.STRIPE_MONTHLY_STARTER?.trim()) return 'starter';
  if (priceId === env.STRIPE_MONTHLY_PRO?.trim()) return 'pro';
  if (priceId === env.STRIPE_MONTHLY_EXPERT?.trim()) return 'expert';
  return null;
}

export async function getStripeCustomerId(
  db: D1Database,
  userId: string,
): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT stripe_customer_id FROM stripe_customers WHERE user_id = ? LIMIT 1`,
    )
    .bind(userId)
    .first<{ stripe_customer_id: string }>();
  return row?.stripe_customer_id ?? null;
}

export async function upsertStripeCustomerLink(
  db: D1Database,
  userId: string,
  stripeCustomerId: string,
  now = new Date().toISOString(),
): Promise<void> {
  const byCustomer = await findUserIdByStripeCustomer(db, stripeCustomerId);
  if (byCustomer && byCustomer !== userId) {
    throw new Error('CUSTOMER_OWNERSHIP_MISMATCH');
  }

  const existingForUser = await getStripeCustomerId(db, userId);
  if (existingForUser && existingForUser !== stripeCustomerId) {
    throw new Error('CUSTOMER_OWNERSHIP_MISMATCH');
  }

  await db
    .prepare(
      `INSERT INTO stripe_customers (user_id, stripe_customer_id, created_at, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         stripe_customer_id = excluded.stripe_customer_id,
         updated_at = excluded.updated_at`,
    )
    .bind(userId, stripeCustomerId, now, now)
    .run();
}

export async function ensureStripeCustomer(opts: {
  db: D1Database;
  env: Env;
  userId: string;
  email?: string | null;
}): Promise<string> {
  const existing = await getStripeCustomerId(opts.db, opts.userId);
  if (existing) return existing;

  const created = await createStripeCustomer({
    apiKey: opts.env.STRIPE_API_KEY!,
    userId: opts.userId,
    email: opts.email,
  });
  await upsertStripeCustomerLink(opts.db, opts.userId, created.id);
  return created.id;
}

export async function findUserIdByStripeCustomer(
  db: D1Database,
  stripeCustomerId: string,
): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT user_id FROM stripe_customers WHERE stripe_customer_id = ? LIMIT 1`,
    )
    .bind(stripeCustomerId)
    .first<{ user_id: string }>();
  return row?.user_id ?? null;
}

export async function getBlockingSubscription(
  db: D1Database,
  userId: string,
): Promise<SubscriptionRow | null> {
  const placeholders = BLOCKING_STATUSES.map(() => '?').join(',');
  return db
    .prepare(
      `SELECT * FROM subscriptions
       WHERE user_id = ? AND status IN (${placeholders})
       ORDER BY updated_at DESC
       LIMIT 1`,
    )
    .bind(userId, ...BLOCKING_STATUSES)
    .first<SubscriptionRow>();
}

export async function getLatestSubscription(
  db: D1Database,
  userId: string,
): Promise<SubscriptionRow | null> {
  return db
    .prepare(
      `SELECT * FROM subscriptions
       WHERE user_id = ?
       ORDER BY
         CASE status
           WHEN 'active' THEN 0
           WHEN 'past_due' THEN 1
           WHEN 'incomplete' THEN 2
           WHEN 'trialing' THEN 3
           ELSE 4
         END,
         updated_at DESC
       LIMIT 1`,
    )
    .bind(userId)
    .first<SubscriptionRow>();
}

export async function getSubscriptionByStripeId(
  db: D1Database,
  stripeSubscriptionId: string,
): Promise<SubscriptionRow | null> {
  return db
    .prepare(`SELECT * FROM subscriptions WHERE stripe_subscription_id = ? LIMIT 1`)
    .bind(stripeSubscriptionId)
    .first<SubscriptionRow>();
}

export type PublicSubscription = {
  plan_key: SubscriptionPlanKey;
  pending_plan_key: SubscriptionPlanKey | null;
  status: SubscriptionStatus;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  canceled_at: string | null;
  credits_per_period: number;
  /** FE alias of credits_per_period (ProfileSubscriptionPage). */
  monthly_credits: number;
  remaining_period_credits: number;
  portal_available: boolean;
};

/** Remaining subscription Credits = available + reserved on subscription buckets. */
export async function sumSubscriptionRemainingCredits(
  db: D1Database,
  userId: string,
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(available_credits + reserved_credits), 0) AS remaining
       FROM credit_buckets
       WHERE user_id = ? AND source_kind = 'subscription'`,
    )
    .bind(userId)
    .first<{ remaining: number }>();
  return row?.remaining ?? 0;
}

export function toPublicSubscription(row: SubscriptionRow | null): PublicSubscription | null {
  if (!row) return null;
  const plan = SUBSCRIPTION_PLANS[row.plan_key];
  return {
    plan_key: row.plan_key,
    pending_plan_key: row.pending_plan_key,
    status: row.status,
    current_period_start: row.current_period_start,
    current_period_end: row.current_period_end,
    cancel_at_period_end: row.cancel_at_period_end === 1,
    canceled_at: row.canceled_at,
    credits_per_period: plan.credits_per_period,
    monthly_credits: plan.credits_per_period,
    remaining_period_credits: 0,
    portal_available: false,
  };
}

export async function toPublicSubscriptionView(opts: {
  db: D1Database;
  row: SubscriptionRow | null;
  subscriptionsEnabled: boolean;
}): Promise<PublicSubscription | null> {
  const base = toPublicSubscription(opts.row);
  if (!base || !opts.row) return null;
  const [remaining, customerId] = await Promise.all([
    sumSubscriptionRemainingCredits(opts.db, opts.row.user_id),
    getStripeCustomerId(opts.db, opts.row.user_id),
  ]);
  return {
    ...base,
    remaining_period_credits: remaining,
    portal_available: opts.subscriptionsEnabled && Boolean(customerId),
  };
}

export function unixToIso(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds)) return null;
  return new Date(seconds * 1000).toISOString();
}

export function normalizeSubscriptionStatus(status: string): SubscriptionStatus {
  switch (status) {
    case 'incomplete':
    case 'trialing':
    case 'active':
    case 'past_due':
    case 'paused':
    case 'canceled':
    case 'unpaid':
      return status;
    case 'incomplete_expired':
      return 'canceled';
    default:
      return 'incomplete';
  }
}

export async function upsertSubscriptionFromStripe(
  db: D1Database,
  input: {
    userId: string;
    stripeSubscriptionId: string;
    planKey: SubscriptionPlanKey;
    pendingPlanKey?: SubscriptionPlanKey | null;
    status: SubscriptionStatus;
    currentPeriodStart: string;
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
    canceledAt?: string | null;
    now?: string;
  },
): Promise<SubscriptionRow> {
  const now = input.now ?? new Date().toISOString();
  const existing = await getSubscriptionByStripeId(db, input.stripeSubscriptionId);
  if (existing) {
    const pending =
      input.pendingPlanKey === undefined
        ? existing.pending_plan_key
        : input.pendingPlanKey;
    await db
      .prepare(
        `UPDATE subscriptions SET
           plan_key = ?,
           pending_plan_key = ?,
           status = ?,
           current_period_start = ?,
           current_period_end = ?,
           cancel_at_period_end = ?,
           canceled_at = ?,
           updated_at = ?
         WHERE stripe_subscription_id = ?`,
      )
      .bind(
        input.planKey,
        pending,
        input.status,
        input.currentPeriodStart,
        input.currentPeriodEnd,
        input.cancelAtPeriodEnd ? 1 : 0,
        input.canceledAt ?? null,
        now,
        input.stripeSubscriptionId,
      )
      .run();
    return (await getSubscriptionByStripeId(db, input.stripeSubscriptionId))!;
  }

  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO subscriptions (
         id, user_id, stripe_subscription_id, plan_key, pending_plan_key, status,
         current_period_start, current_period_end, cancel_at_period_end, canceled_at,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.userId,
      input.stripeSubscriptionId,
      input.planKey,
      input.pendingPlanKey ?? null,
      input.status,
      input.currentPeriodStart,
      input.currentPeriodEnd,
      input.cancelAtPeriodEnd ? 1 : 0,
      input.canceledAt ?? null,
      now,
      now,
    )
    .run();
  return (await getSubscriptionByStripeId(db, input.stripeSubscriptionId))!;
}
