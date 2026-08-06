export type WebhookInboxStatus = 'claimed' | 'processed' | 'failed';

export type WebhookInboxRow = {
  id: string;
  stripe_event_id: string;
  event_type: string;
  status: WebhookInboxStatus;
  attempt_count: number;
  claim_owner_token: string | null;
  claim_expires_at: string | null;
};

/** Default claim lease — stale claimed rows may be reclaimed after this. */
export const WEBHOOK_CLAIM_LEASE_MS = 60_000;

export type ClaimStripeWebhookResult =
  | { outcome: 'duplicate' }
  | { outcome: 'in_flight' }
  | {
      outcome: 'claimed';
      inboxId: string;
      attemptCount: number;
      claimOwnerToken: string;
    };

type InboxSelectRow = {
  id: string;
  status: string;
  attempt_count: number;
  claim_owner_token: string | null;
  claim_expires_at: string | null;
};

function addMs(iso: string, ms: number): string {
  return new Date(new Date(iso).getTime() + ms).toISOString();
}

function isLeaseExpired(
  claimExpiresAt: string | null | undefined,
  now: string,
): boolean {
  if (!claimExpiresAt) return true;
  return claimExpiresAt <= now;
}

async function readInbox(
  db: D1Database,
  stripeEventId: string,
): Promise<InboxSelectRow | null> {
  return db
    .prepare(
      `SELECT id, status, attempt_count, claim_owner_token, claim_expires_at
       FROM stripe_webhook_events
       WHERE stripe_event_id = ? LIMIT 1`,
    )
    .bind(stripeEventId)
    .first<InboxSelectRow>();
}

async function changesOf(
  result: { meta?: { changes?: number }; changes?: number } | null | undefined,
): Promise<number> {
  if (!result) return 0;
  if (typeof result.meta?.changes === 'number') return result.meta.changes;
  if (typeof result.changes === 'number') return result.changes;
  return 0;
}

/**
 * Claim an event for processing. Returns:
 * - `duplicate` if already processed
 * - `claimed` with owner token when this caller owns processing (new, failed retry, or stale lease)
 * - `in_flight` if another claim lease is still open
 */
export async function claimStripeWebhookEvent(
  db: D1Database,
  input: {
    stripeEventId: string;
    eventType: string;
    payloadJson: string;
    now?: string;
    leaseMs?: number;
  },
): Promise<ClaimStripeWebhookResult> {
  const now = input.now ?? new Date().toISOString();
  const leaseMs = input.leaseMs ?? WEBHOOK_CLAIM_LEASE_MS;
  const claimExpiresAt = addMs(now, leaseMs);
  const claimOwnerToken = crypto.randomUUID();

  const existing = await readInbox(db, input.stripeEventId);

  if (existing) {
    if (existing.status === 'processed') {
      return { outcome: 'duplicate' };
    }

    if (existing.status === 'claimed') {
      if (!isLeaseExpired(existing.claim_expires_at, now)) {
        return { outcome: 'in_flight' };
      }
      const nextAttempt = (existing.attempt_count ?? 1) + 1;
      const stale = await db
        .prepare(
          `UPDATE stripe_webhook_events
           SET status = 'claimed',
               event_type = ?,
               payload_json = ?,
               last_error = NULL,
               attempt_count = ?,
               claimed_at = ?,
               claim_owner_token = ?,
               claim_expires_at = ?,
               processed_at = ?
           WHERE id = ?
             AND status = 'claimed'
             AND (claim_expires_at IS NULL OR claim_expires_at <= ?)`,
        )
        .bind(
          input.eventType,
          input.payloadJson,
          nextAttempt,
          now,
          claimOwnerToken,
          claimExpiresAt,
          now,
          existing.id,
          now,
        )
        .run();
      if ((await changesOf(stale)) === 1) {
        return {
          outcome: 'claimed',
          inboxId: existing.id,
          attemptCount: nextAttempt,
          claimOwnerToken,
        };
      }
      const raced = await readInbox(db, input.stripeEventId);
      if (raced?.status === 'processed') return { outcome: 'duplicate' };
      return { outcome: 'in_flight' };
    }

    // failed → reclaim for retry (atomic CAS)
    const nextAttempt = (existing.attempt_count ?? 1) + 1;
    const reclaimed = await db
      .prepare(
        `UPDATE stripe_webhook_events
         SET status = 'claimed',
             event_type = ?,
             payload_json = ?,
             last_error = NULL,
             attempt_count = ?,
             claimed_at = ?,
             claim_owner_token = ?,
             claim_expires_at = ?,
             processed_at = ?
         WHERE id = ? AND status = 'failed'`,
      )
      .bind(
        input.eventType,
        input.payloadJson,
        nextAttempt,
        now,
        claimOwnerToken,
        claimExpiresAt,
        now,
        existing.id,
      )
      .run();

    if ((await changesOf(reclaimed)) === 1) {
      return {
        outcome: 'claimed',
        inboxId: existing.id,
        attemptCount: nextAttempt,
        claimOwnerToken,
      };
    }

    const after = await readInbox(db, input.stripeEventId);
    if (after?.status === 'processed') return { outcome: 'duplicate' };
    if (
      after?.status === 'claimed' &&
      !isLeaseExpired(after.claim_expires_at, now)
    ) {
      return { outcome: 'in_flight' };
    }
    // Rare: flipped back to failed or lease expired mid-flight — treat as in_flight
    return { outcome: 'in_flight' };
  }

  const inboxId = crypto.randomUUID();
  try {
    await db
      .prepare(
        `INSERT INTO stripe_webhook_events (
           id, stripe_event_id, event_type, payload_json, processed_at,
           status, attempt_count, claimed_at, claim_owner_token, claim_expires_at
         ) VALUES (?, ?, ?, ?, ?, 'claimed', 1, ?, ?, ?)`,
      )
      .bind(
        inboxId,
        input.stripeEventId,
        input.eventType,
        input.payloadJson,
        now,
        now,
        claimOwnerToken,
        claimExpiresAt,
      )
      .run();
    return {
      outcome: 'claimed',
      inboxId,
      attemptCount: 1,
      claimOwnerToken,
    };
  } catch {
    const raced = await readInbox(db, input.stripeEventId);
    if (raced?.status === 'processed') return { outcome: 'duplicate' };
    if (
      raced?.status === 'claimed' &&
      isLeaseExpired(raced.claim_expires_at, now)
    ) {
      // Recurse once into stale reclaim path
      return claimStripeWebhookEvent(db, input);
    }
    return { outcome: 'in_flight' };
  }
}

export async function markStripeWebhookProcessed(
  db: D1Database,
  inboxId: string,
  claimOwnerToken: string,
  now = new Date().toISOString(),
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE stripe_webhook_events
       SET status = 'processed',
           last_error = NULL,
           processed_at = ?,
           claim_expires_at = NULL
       WHERE id = ?
         AND claim_owner_token = ?
         AND status = 'claimed'`,
    )
    .bind(now, inboxId, claimOwnerToken)
    .run();
  return (await changesOf(result)) === 1;
}

export async function markStripeWebhookFailed(
  db: D1Database,
  inboxId: string,
  claimOwnerToken: string,
  error: string,
  now = new Date().toISOString(),
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE stripe_webhook_events
       SET status = 'failed',
           last_error = ?,
           processed_at = ?,
           claim_expires_at = NULL
       WHERE id = ?
         AND claim_owner_token = ?
         AND status = 'claimed'`,
    )
    .bind(error.slice(0, 2000), now, inboxId, claimOwnerToken)
    .run();
  return (await changesOf(result)) === 1;
}
