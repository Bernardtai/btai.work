import { beforeEach, describe, expect, it } from 'vitest';
import { LedgerConflictError } from './errors';
import {
  assertBucketInvariant,
  backfillLegacyWallet,
  captureBucketReservation,
  expireBuckets,
  grantBucket,
  reconcileWalletProjection,
  releaseBucketReservation,
  reserveFromBuckets,
} from './buckets';
import { createTestDatabase, type TestDatabase } from '../test/sqlite-db';

type BucketRow = {
  source_kind: string;
  available_credits: number;
  reserved_credits: number;
  captured_credits: number;
  expired_credits: number;
};

async function buckets(db: TestDatabase): Promise<BucketRow[]> {
  const { results } = await db
    .prepare(
      `SELECT source_kind, available_credits, reserved_credits,
              captured_credits, expired_credits
       FROM credit_buckets
       WHERE user_id = 'test-user-1'
       ORDER BY expires_at IS NULL, expires_at, created_at, id`,
    )
    .all<BucketRow>();
  return results;
}

describe('expiring bucket ledger', () => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    db.sqlite.run(`UPDATE wallets SET balance_credits = 0, reserved_credits = 0`);
  });

  it('reserves FEFO across buckets and consumes non-expiring top-up last', async () => {
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'invoice:later',
      sourceKind: 'subscription',
      amountCredits: 60,
      expiresAt: '2026-10-01T00:00:00.000Z',
    });
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'topup:1',
      sourceKind: 'topup',
      amountCredits: 100,
    });
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'invoice:earlier',
      sourceKind: 'subscription',
      amountCredits: 50,
      expiresAt: '2026-09-01T00:00:00.000Z',
    });

    await reserveFromBuckets(db, {
      userId: 'test-user-1',
      amountCredits: 125,
      referenceType: 'task',
      referenceId: 'task-fefo',
      now: '2026-08-01T00:00:00.000Z',
    });

    const rows = await buckets(db);
    expect(rows.map((row) => [row.source_kind, row.available_credits, row.reserved_credits])).toEqual([
      ['subscription', 0, 50],
      ['subscription', 0, 60],
      ['topup', 85, 15],
    ]);
  });

  it('expires only available subscription Credits and does not roll them over', async () => {
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'invoice:expired',
      sourceKind: 'subscription',
      amountCredits: 100,
      expiresAt: '2026-08-31T23:59:59.000Z',
    });

    await expireBuckets(db, {
      userId: 'test-user-1',
      now: '2026-09-01T00:00:00.000Z',
    });

    expect(await buckets(db)).toEqual([
      {
        source_kind: 'subscription',
        available_credits: 0,
        reserved_credits: 0,
        captured_credits: 0,
        expired_credits: 100,
      },
    ]);
  });

  it('allows capture after an allocated bucket expires', async () => {
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'invoice:capture',
      sourceKind: 'subscription',
      amountCredits: 100,
      expiresAt: '2026-08-31T23:59:59.000Z',
    });
    await reserveFromBuckets(db, {
      userId: 'test-user-1',
      amountCredits: 100,
      referenceType: 'task',
      referenceId: 'task-capture',
      now: '2026-08-01T00:00:00.000Z',
    });
    await expireBuckets(db, {
      userId: 'test-user-1',
      now: '2026-09-01T00:00:00.000Z',
    });

    await captureBucketReservation(db, {
      userId: 'test-user-1',
      referenceType: 'task',
      referenceId: 'task-capture',
      actualCredits: 70,
      now: '2026-09-02T00:00:00.000Z',
    });

    expect(await buckets(db)).toEqual([
      {
        source_kind: 'subscription',
        available_credits: 0,
        reserved_credits: 0,
        captured_credits: 70,
        expired_credits: 30,
      },
    ]);
  });

  it('expires released allocations after the bucket expiry and never revives them', async () => {
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'invoice:release',
      sourceKind: 'subscription',
      amountCredits: 100,
      expiresAt: '2026-08-31T23:59:59.000Z',
    });
    await reserveFromBuckets(db, {
      userId: 'test-user-1',
      amountCredits: 80,
      referenceType: 'task',
      referenceId: 'task-release',
      now: '2026-08-01T00:00:00.000Z',
    });

    await releaseBucketReservation(db, {
      userId: 'test-user-1',
      referenceType: 'task',
      referenceId: 'task-release',
      now: '2026-09-01T00:00:00.000Z',
    });

    expect(await buckets(db)).toEqual([
      {
        source_kind: 'subscription',
        available_credits: 0,
        reserved_credits: 0,
        captured_credits: 0,
        expired_credits: 100,
      },
    ]);
  });

  it('makes grant_key idempotent and rejects a replay with different facts', async () => {
    const input = {
      userId: 'test-user-1',
      grantKey: 'invoice:idem',
      sourceKind: 'subscription' as const,
      amountCredits: 100,
      expiresAt: '2026-09-01T00:00:00.000Z',
    };
    const first = await grantBucket(db, input);
    const replay = await grantBucket(db, input);
    expect(replay.bucketId).toBe(first.bucketId);
    expect(replay.idempotentReplay).toBe(true);

    await expect(grantBucket(db, { ...input, amountCredits: 101 })).rejects.toMatchObject({
      code: 'GRANT_KEY_CONFLICT',
    });
  });

  it('keeps wallet projection equal to bucket sums and can reconcile drift', async () => {
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'topup:projection',
      sourceKind: 'topup',
      amountCredits: 100,
    });
    db.sqlite.run(`UPDATE wallets SET balance_credits = 999 WHERE user_id = 'test-user-1'`);

    await expect(assertBucketInvariant(db, 'test-user-1')).rejects.toMatchObject({
      code: 'WALLET_BUCKET_DRIFT',
    });
    await reconcileWalletProjection(db, 'test-user-1');
    await expect(assertBucketInvariant(db, 'test-user-1')).resolves.toBeUndefined();
  });

  it('backfills historical Wallet Credits as non-expiring legacy_mixed without guessing source', async () => {
    db.sqlite.run(
      `UPDATE wallets SET balance_credits = 321, reserved_credits = 0 WHERE user_id = 'test-user-1'`,
    );

    await backfillLegacyWallet(db, 'test-user-1');
    const rows = await buckets(db);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      source_kind: 'legacy_mixed',
      available_credits: 321,
      reserved_credits: 0,
    });
  });

  it('fails closed when a stale concurrent reserve is retried', async () => {
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'topup:race',
      sourceKind: 'topup',
      amountCredits: 100,
    });

    const attempts = await Promise.allSettled([
      reserveFromBuckets(db, {
        userId: 'test-user-1',
        amountCredits: 80,
        referenceType: 'task',
        referenceId: 'task-race-a',
      }),
      reserveFromBuckets(db, {
        userId: 'test-user-1',
        amountCredits: 80,
        referenceType: 'task',
        referenceId: 'task-race-b',
      }),
    ]);
    expect(attempts.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = attempts.find((result) => result.status === 'rejected');
    expect(rejected).toMatchObject({ reason: expect.any(LedgerConflictError) });
    const winner =
      attempts[0]?.status === 'fulfilled' ? 'task-race-a' : 'task-race-b';

    const replay = await reserveFromBuckets(db, {
      userId: 'test-user-1',
      amountCredits: 80,
      referenceType: 'task',
      referenceId: winner,
    });
    expect(replay.idempotentReplay).toBe(true);
    await expect(assertBucketInvariant(db, 'test-user-1')).resolves.toBeUndefined();
  });

  it('concurrent capture against the same reservation replays safely', async () => {
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'topup:capture-race',
      sourceKind: 'topup',
      amountCredits: 100,
    });
    await reserveFromBuckets(db, {
      userId: 'test-user-1',
      amountCredits: 80,
      referenceType: 'task',
      referenceId: 'task-cap-race',
    });

    const attempts = await Promise.allSettled([
      captureBucketReservation(db, {
        userId: 'test-user-1',
        referenceType: 'task',
        referenceId: 'task-cap-race',
        actualCredits: 50,
      }),
      captureBucketReservation(db, {
        userId: 'test-user-1',
        referenceType: 'task',
        referenceId: 'task-cap-race',
        actualCredits: 50,
      }),
    ]);
    expect(attempts.filter((row) => row.status === 'fulfilled')).toHaveLength(2);
    await expect(assertBucketInvariant(db, 'test-user-1')).resolves.toBeUndefined();
    expect(await buckets(db)).toEqual([
      {
        source_kind: 'topup',
        available_credits: 50,
        reserved_credits: 0,
        captured_credits: 50,
        expired_credits: 0,
      },
    ]);
  });

  it('concurrent release against the same reservation replays safely', async () => {
    await grantBucket(db, {
      userId: 'test-user-1',
      grantKey: 'topup:release-race',
      sourceKind: 'topup',
      amountCredits: 100,
    });
    await reserveFromBuckets(db, {
      userId: 'test-user-1',
      amountCredits: 40,
      referenceType: 'task',
      referenceId: 'task-rel-race',
    });

    const attempts = await Promise.allSettled([
      releaseBucketReservation(db, {
        userId: 'test-user-1',
        referenceType: 'task',
        referenceId: 'task-rel-race',
      }),
      releaseBucketReservation(db, {
        userId: 'test-user-1',
        referenceType: 'task',
        referenceId: 'task-rel-race',
      }),
    ]);
    expect(attempts.filter((row) => row.status === 'fulfilled')).toHaveLength(2);
    await expect(assertBucketInvariant(db, 'test-user-1')).resolves.toBeUndefined();
  });
});
