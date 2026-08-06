import { subscriptionsEnabled, type Env } from '../env';
import { expireBuckets } from '../ledger/buckets';

const SWEEP_BATCH = 50;

/**
 * Expire available Credits on past-due subscription buckets.
 * Runs for any user with expiring available buckets — not gated on the purchase flag.
 */
export async function sweepExpiredCreditBuckets(
  env: Env,
  now = new Date().toISOString(),
): Promise<{ usersSwept: number; expiredCredits: number }> {
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT user_id
     FROM credit_buckets
     WHERE expires_at IS NOT NULL
       AND expires_at <= ?
       AND available_credits > 0
     ORDER BY expires_at
     LIMIT ?`,
  )
    .bind(now, SWEEP_BATCH)
    .all<{ user_id: string }>();

  let usersSwept = 0;
  let expiredCredits = 0;
  for (const row of results) {
    const result = await expireBuckets(env.DB, { userId: row.user_id, now });
    usersSwept += 1;
    expiredCredits += result.expiredCredits;
  }
  return { usersSwept, expiredCredits };
}

/** Lazy per-user expiry before wallet/subscription reads when user has buckets. */
export async function maybeExpireUserBuckets(
  env: Env,
  userId: string,
  now = new Date().toISOString(),
): Promise<void> {
  // Purchase flag off must not freeze expiry for already-migrated bucket ledgers.
  if (!subscriptionsEnabled(env)) {
    const has = await env.DB.prepare(
      `SELECT 1 AS ok FROM credit_buckets
       WHERE user_id = ? AND expires_at IS NOT NULL AND available_credits > 0
       LIMIT 1`,
    )
      .bind(userId)
      .first();
    if (!has) return;
  }
  await expireBuckets(env.DB, { userId, now });
}
