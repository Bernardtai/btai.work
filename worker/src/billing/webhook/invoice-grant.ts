import { backfillLegacyWallet, grantBucket } from '../../ledger/buckets';
import { SUBSCRIPTION_PLANS, type SubscriptionPlanKey } from '../../subscriptions/plans';
import type { SubscriptionRow } from '../subscriptions';

async function reconcileSubscriptionAfterInvoiceGrant(
  db: D1Database,
  input: {
    subscriptionId: string;
    planKey: SubscriptionPlanKey;
    periodStartIso: string;
    periodEndIso: string;
    now: string;
  },
): Promise<void> {
  await db
    .prepare(
      `UPDATE subscriptions SET
         plan_key = ?,
         pending_plan_key = CASE
           WHEN pending_plan_key = ? THEN NULL
           ELSE pending_plan_key
         END,
         current_period_start = ?,
         current_period_end = ?,
         status = CASE
           WHEN status IN ('incomplete', 'trialing', 'past_due', 'unpaid') THEN 'active'
           WHEN status = 'canceled' THEN status
           ELSE 'active'
         END,
         updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      input.planKey,
      input.planKey,
      input.periodStartIso,
      input.periodEndIso,
      input.now,
      input.subscriptionId,
    )
    .run();
}

async function insertGrantRow(
  db: D1Database,
  input: {
    stripeInvoiceId: string;
    subscriptionId: string;
    bucketId: string;
    periodStartIso: string;
    periodEndIso: string;
    credits: number;
  },
): Promise<'inserted' | 'exists'> {
  try {
    await db
      .prepare(
        `INSERT INTO subscription_invoice_grants (
           id, stripe_invoice_id, subscription_id, bucket_id,
           billing_period_start, billing_period_end, credits_granted
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.stripeInvoiceId,
        input.subscriptionId,
        input.bucketId,
        input.periodStartIso,
        input.periodEndIso,
        input.credits,
      )
      .run();
    return 'inserted';
  } catch {
    const raced = await db
      .prepare(
        `SELECT bucket_id FROM subscription_invoice_grants WHERE stripe_invoice_id = ? LIMIT 1`,
      )
      .bind(input.stripeInvoiceId)
      .first<{ bucket_id: string }>();
    if (raced) return 'exists';
    throw new Error('SUBSCRIPTION_INVOICE_GRANT_INSERT_FAILED');
  }
}

/**
 * Grant subscription Credits for a paid invoice exactly once.
 * Unique stripe_invoice_id + grant_key; replay always reconciles subscription period/plan.
 */
export async function grantSubscriptionInvoiceCredits(
  db: D1Database,
  input: {
    subscription: SubscriptionRow;
    stripeInvoiceId: string;
    planKey: SubscriptionPlanKey;
    periodStartIso: string;
    periodEndIso: string;
    now?: string;
  },
): Promise<{ granted: boolean; bucketId: string | null; idempotentReplay: boolean }> {
  const now = input.now ?? new Date().toISOString();
  const credits = SUBSCRIPTION_PLANS[input.planKey].credits_per_period;
  const grantKey = `subscription_invoice:${input.stripeInvoiceId}`;

  const existing = await db
    .prepare(
      `SELECT id, bucket_id FROM subscription_invoice_grants
       WHERE stripe_invoice_id = ? LIMIT 1`,
    )
    .bind(input.stripeInvoiceId)
    .first<{ id: string; bucket_id: string }>();

  if (existing) {
    await reconcileSubscriptionAfterInvoiceGrant(db, {
      subscriptionId: input.subscription.id,
      planKey: input.planKey,
      periodStartIso: input.periodStartIso,
      periodEndIso: input.periodEndIso,
      now,
    });
    return { granted: false, bucketId: existing.bucket_id, idempotentReplay: true };
  }

  await backfillLegacyWallet(db, input.subscription.user_id);

  const grant = await grantBucket(db, {
    userId: input.subscription.user_id,
    grantKey,
    sourceKind: 'subscription',
    amountCredits: credits,
    expiresAt: input.periodEndIso,
    sourceReferenceType: 'stripe_invoice',
    sourceReferenceId: input.stripeInvoiceId,
    metadata: {
      plan_key: input.planKey,
      subscription_id: input.subscription.id,
      billing_period_start: input.periodStartIso,
      billing_period_end: input.periodEndIso,
    },
    now,
  });

  const linked = await insertGrantRow(db, {
    stripeInvoiceId: input.stripeInvoiceId,
    subscriptionId: input.subscription.id,
    bucketId: grant.bucketId,
    periodStartIso: input.periodStartIso,
    periodEndIso: input.periodEndIso,
    credits,
  });

  // Always reconcile — covers crash between grant-row insert and prior period update.
  await reconcileSubscriptionAfterInvoiceGrant(db, {
    subscriptionId: input.subscription.id,
    planKey: input.planKey,
    periodStartIso: input.periodStartIso,
    periodEndIso: input.periodEndIso,
    now,
  });

  return {
    granted: !grant.idempotentReplay && linked === 'inserted',
    bucketId: grant.bucketId,
    idempotentReplay: grant.idempotentReplay || linked === 'exists',
  };
}
