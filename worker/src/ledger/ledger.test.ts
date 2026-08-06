import { beforeEach, describe, expect, it } from 'vitest';
import { InsufficientCreditsError } from './errors';
import {
  captureCredits,
  createTaskReservation,
  getWallet,
  releaseCredits,
} from './service';
import { createTestDatabase } from '../test/sqlite-db';
import { assertBucketInvariant } from './buckets';

describe('ledger service', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeEach(async () => {
    db = await createTestDatabase(true);
  });

  it('reserves and captures credits for a task', async () => {
    const taskId = 'task-ledger-1';
    await createTaskReservation(db, 'test-user-1', taskId, 100_000);

    const reserved = await getWallet(db, 'test-user-1');
    expect(reserved?.available_credits).toBe(400_000);
    expect(reserved?.reserved_credits).toBe(100_000);

    await captureCredits(db, 'test-user-1', taskId, 100_000);
    const captured = await getWallet(db, 'test-user-1');
    expect(captured?.available_credits).toBe(400_000);
    expect(captured?.reserved_credits).toBe(0);
  });

  it('releases reserved credits on failure', async () => {
    const taskId = 'task-ledger-2';
    await createTaskReservation(db, 'test-user-1', taskId, 100_000);
    await releaseCredits(db, 'test-user-1', taskId);

    const wallet = await getWallet(db, 'test-user-1');
    expect(wallet?.available_credits).toBe(500_000);
    expect(wallet?.reserved_credits).toBe(0);
  });

  it('allows legal 0-credit reserve (intern / zero-rate) then capture 0', async () => {
    const taskId = 'task-ledger-zero';
    await createTaskReservation(db, 'test-user-1', taskId, 0);

    const reserved = await getWallet(db, 'test-user-1');
    expect(reserved?.available_credits).toBe(500_000);
    expect(reserved?.reserved_credits).toBe(0);

    await captureCredits(db, 'test-user-1', taskId, 0);
    const captured = await getWallet(db, 'test-user-1');
    expect(captured?.available_credits).toBe(500_000);
    expect(captured?.reserved_credits).toBe(0);
  });

  it('rejects reserve when balance is insufficient', async () => {
    await expect(
      createTaskReservation(db, 'test-user-1', 'task-x', 900_000),
    ).rejects.toBeInstanceOf(InsufficientCreditsError);
  });

  it('uses buckets as the only task writer when the subscription seam is enabled', async () => {
    const taskId = 'task-bucket-seam';
    await createTaskReservation(db, 'test-user-1', taskId, 100_000, true);

    const reservation = await db
      .prepare(
        `SELECT status FROM credit_reservations
         WHERE user_id = ? AND reference_type = 'task' AND reference_id = ?`,
      )
      .bind('test-user-1', taskId)
      .first<{ status: string }>();
    expect(reservation?.status).toBe('reserved');

    await captureCredits(db, 'test-user-1', taskId, 80_000);
    expect((await getWallet(db, 'test-user-1'))?.available_credits).toBe(420_000);
    await expect(assertBucketInvariant(db, 'test-user-1')).resolves.toBeUndefined();
  });
});
