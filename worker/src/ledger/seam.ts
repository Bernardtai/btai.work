/**
 * Per-user one-way bucket ledger seam.
 * Global SUBSCRIPTIONS_ENABLED only gates purchase/UI; migrated users stay on buckets.
 */
export async function userUsesBucketLedger(
  db: D1Database,
  userId: string,
  subscriptionsFlagOn: boolean,
): Promise<boolean> {
  if (subscriptionsFlagOn) return true;

  const bucket = await db
    .prepare(`SELECT 1 AS ok FROM credit_buckets WHERE user_id = ? LIMIT 1`)
    .bind(userId)
    .first<{ ok: number }>();
  if (bucket) return true;

  const subscription = await db
    .prepare(`SELECT 1 AS ok FROM subscriptions WHERE user_id = ? LIMIT 1`)
    .bind(userId)
    .first<{ ok: number }>();
  if (subscription) return true;

  const fulfillment = await db
    .prepare(`SELECT 1 AS ok FROM payment_fulfillments WHERE user_id = ? LIMIT 1`)
    .bind(userId)
    .first<{ ok: number }>();
  return Boolean(fulfillment);
}

export function topupGrantKey(referenceType: string, referenceId: string): string {
  return `topup:${referenceType}:${referenceId}`;
}

export async function recordPaymentFulfillment(
  db: D1Database,
  input: {
    paymentId: string;
    userId: string;
    creditsGranted: number;
    grantKey: string;
    now?: string;
  },
): Promise<{ inserted: boolean }> {
  const now = input.now ?? new Date().toISOString();
  try {
    const result = await db
      .prepare(
        `INSERT INTO payment_fulfillments (
           payment_id, user_id, credits_granted, grant_key, created_at
         ) VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(
        input.paymentId,
        input.userId,
        input.creditsGranted,
        input.grantKey,
        now,
      )
      .run();
    const changes =
      typeof result.meta?.changes === 'number'
        ? result.meta.changes
        : ((result as { changes?: number }).changes ?? 1);
    return { inserted: changes === 1 };
  } catch {
    return { inserted: false };
  }
}

export async function findPaymentFulfillment(
  db: D1Database,
  paymentId: string,
): Promise<{ payment_id: string; grant_key: string } | null> {
  return db
    .prepare(
      `SELECT payment_id, grant_key FROM payment_fulfillments
       WHERE payment_id = ? LIMIT 1`,
    )
    .bind(paymentId)
    .first<{ payment_id: string; grant_key: string }>();
}
