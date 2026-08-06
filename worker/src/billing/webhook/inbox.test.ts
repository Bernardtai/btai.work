import { beforeEach, describe, expect, it } from 'vitest';
import {
  claimStripeWebhookEvent,
  markStripeWebhookFailed,
  markStripeWebhookProcessed,
  WEBHOOK_CLAIM_LEASE_MS,
} from './inbox';
import { createTestDatabase, type TestDatabase } from '../../test/sqlite-db';

describe('stripe webhook inbox lease', () => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(true);
  });

  it('returns in_flight while claim lease is fresh', async () => {
    const now = '2026-08-03T12:00:00.000Z';
    const first = await claimStripeWebhookEvent(db, {
      stripeEventId: 'evt_lease_1',
      eventType: 'invoice.paid',
      payloadJson: '{}',
      now,
      leaseMs: WEBHOOK_CLAIM_LEASE_MS,
    });
    expect(first.outcome).toBe('claimed');

    const second = await claimStripeWebhookEvent(db, {
      stripeEventId: 'evt_lease_1',
      eventType: 'invoice.paid',
      payloadJson: '{}',
      now: '2026-08-03T12:00:30.000Z',
      leaseMs: WEBHOOK_CLAIM_LEASE_MS,
    });
    expect(second).toEqual({ outcome: 'in_flight' });
  });

  it('reclaims stale claimed rows with a new owner token', async () => {
    const claimedAt = '2026-08-03T12:00:00.000Z';
    const first = await claimStripeWebhookEvent(db, {
      stripeEventId: 'evt_stale_1',
      eventType: 'invoice.paid',
      payloadJson: '{}',
      now: claimedAt,
      leaseMs: 1_000,
    });
    expect(first.outcome).toBe('claimed');
    if (first.outcome !== 'claimed') return;

    const staleNow = '2026-08-03T12:00:02.000Z';
    const second = await claimStripeWebhookEvent(db, {
      stripeEventId: 'evt_stale_1',
      eventType: 'invoice.paid',
      payloadJson: '{"retry":1}',
      now: staleNow,
      leaseMs: 60_000,
    });
    expect(second.outcome).toBe('claimed');
    if (second.outcome !== 'claimed') return;
    expect(second.claimOwnerToken).not.toBe(first.claimOwnerToken);
    expect(second.attemptCount).toBe(2);

    const markedByStaleOwner = await markStripeWebhookProcessed(
      db,
      first.inboxId,
      first.claimOwnerToken,
      staleNow,
    );
    expect(markedByStaleOwner).toBe(false);

    const markedByOwner = await markStripeWebhookProcessed(
      db,
      second.inboxId,
      second.claimOwnerToken,
      staleNow,
    );
    expect(markedByOwner).toBe(true);
  });

  it('failed reclaim is atomic — only one winner when two CAS race', async () => {
    const now = '2026-08-03T12:00:00.000Z';
    const first = await claimStripeWebhookEvent(db, {
      stripeEventId: 'evt_fail_race',
      eventType: 'invoice.paid',
      payloadJson: '{}',
      now,
    });
    expect(first.outcome).toBe('claimed');
    if (first.outcome !== 'claimed') return;

    await markStripeWebhookFailed(
      db,
      first.inboxId,
      first.claimOwnerToken,
      'boom',
      now,
    );

    const [a, b] = await Promise.all([
      claimStripeWebhookEvent(db, {
        stripeEventId: 'evt_fail_race',
        eventType: 'invoice.paid',
        payloadJson: '{"a":1}',
        now: '2026-08-03T12:01:00.000Z',
      }),
      claimStripeWebhookEvent(db, {
        stripeEventId: 'evt_fail_race',
        eventType: 'invoice.paid',
        payloadJson: '{"b":1}',
        now: '2026-08-03T12:01:00.000Z',
      }),
    ]);

    const claimed = [a, b].filter((r) => r.outcome === 'claimed');
    const blocked = [a, b].filter((r) => r.outcome === 'in_flight');
    expect(claimed).toHaveLength(1);
    expect(blocked).toHaveLength(1);
  });

  it('only claim owner can mark failed or processed', async () => {
    const now = '2026-08-03T12:00:00.000Z';
    const claim = await claimStripeWebhookEvent(db, {
      stripeEventId: 'evt_owner_only',
      eventType: 'invoice.paid',
      payloadJson: '{}',
      now,
    });
    expect(claim.outcome).toBe('claimed');
    if (claim.outcome !== 'claimed') return;

    expect(
      await markStripeWebhookFailed(
        db,
        claim.inboxId,
        'not-the-owner',
        'nope',
        now,
      ),
    ).toBe(false);

    expect(
      await markStripeWebhookProcessed(
        db,
        claim.inboxId,
        claim.claimOwnerToken,
        now,
      ),
    ).toBe(true);
  });
});
