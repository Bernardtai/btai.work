import { LedgerConflictError } from './errors';
import {
  captureCredits as captureCreditsCore,
  getWallet,
  releaseCredits as releaseCreditsCore,
  reserveCredits as reserveCreditsCore,
  type WalletSnapshot,
} from './ledger';
import {
  backfillLegacyWallet,
  captureBucketReservation,
  grantBucket,
  hasBucketReservation,
  releaseBucketReservation,
  reserveFromBuckets,
} from './buckets';
import {
  findPaymentFulfillment,
  recordPaymentFulfillment,
  topupGrantKey,
  userUsesBucketLedger,
} from './seam';

export { getWallet, userUsesBucketLedger };
export type { WalletSnapshot };

export async function reserveCredits(
  db: D1Database,
  userId: string,
  amount: number,
  referenceType: string,
  referenceId: string,
): Promise<WalletSnapshot> {
  const result = await reserveCreditsCore(db, {
    userId,
    amountCredits: amount,
    referenceType,
    referenceId,
  });
  return result.wallet;
}

export async function createTaskReservation(
  db: D1Database,
  userId: string,
  taskId: string,
  amount: number,
  subscriptionsFlagOn = false,
): Promise<void> {
  const useBuckets = await userUsesBucketLedger(db, userId, subscriptionsFlagOn);
  if (useBuckets) {
    await backfillLegacyWallet(db, userId);
    await reserveFromBuckets(db, {
      userId,
      amountCredits: amount,
      referenceType: 'task',
      referenceId: taskId,
      mirrorTaskReservation: true,
    });
    return;
  }

  await reserveCreditsCore(db, {
    userId,
    amountCredits: amount,
    referenceType: 'task',
    referenceId: taskId,
  });

  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO task_reservations (task_id, user_id, reserved_credits, status, created_at, updated_at)
       VALUES (?, ?, ?, 'reserved', ?, ?)`,
    )
    .bind(taskId, userId, amount, now, now)
    .run();
}

export async function captureCredits(
  db: D1Database,
  userId: string,
  taskId: string,
  actualCredits: number,
): Promise<WalletSnapshot> {
  if (await hasBucketReservation(db, userId, 'task', taskId)) {
    const result = await captureBucketReservation(db, {
      userId,
      referenceType: 'task',
      referenceId: taskId,
      actualCredits,
      mirrorTaskReservation: true,
    });
    return result.wallet;
  }

  const reservation = await db
    .prepare(
      `SELECT reserved_credits, status
       FROM task_reservations
       WHERE task_id = ? AND user_id = ?
       LIMIT 1`,
    )
    .bind(taskId, userId)
    .first<{ reserved_credits: number; status: string }>();

  if (!reservation) {
    throw new LedgerConflictError('RESERVATION_NOT_FOUND', 'Task reservation not found.');
  }

  const result = await captureCreditsCore(db, {
    userId,
    reservedAmount: reservation.reserved_credits,
    actualCredits,
    referenceType: 'task',
    referenceId: taskId,
  });

  if (!result.idempotent_replay) {
    const now = new Date().toISOString();
    await db
      .prepare(
        `UPDATE task_reservations
         SET status = 'captured', captured_credits = ?, updated_at = ?
         WHERE task_id = ? AND user_id = ? AND status = 'reserved'`,
      )
      .bind(actualCredits, now, taskId, userId)
      .run();
  }

  return result.wallet;
}

export async function releaseCredits(
  db: D1Database,
  userId: string,
  taskId: string,
): Promise<WalletSnapshot> {
  if (await hasBucketReservation(db, userId, 'task', taskId)) {
    const result = await releaseBucketReservation(db, {
      userId,
      referenceType: 'task',
      referenceId: taskId,
      mirrorTaskReservation: true,
    });
    return result.wallet;
  }

  const reservation = await db
    .prepare(
      `SELECT reserved_credits, status
       FROM task_reservations
       WHERE task_id = ? AND user_id = ?
       LIMIT 1`,
    )
    .bind(taskId, userId)
    .first<{ reserved_credits: number; status: string }>();

  if (!reservation) {
    throw new LedgerConflictError('RESERVATION_NOT_FOUND', 'Task reservation not found.');
  }

  if (reservation.status === 'released') {
    const wallet = await getWallet(db, userId);
    if (!wallet) {
      throw new LedgerConflictError('WALLET_NOT_FOUND', 'Wallet not found.');
    }
    return wallet;
  }

  const result = await releaseCreditsCore(db, {
    userId,
    reservedAmount: reservation.reserved_credits,
    referenceType: 'task',
    referenceId: taskId,
  });

  if (!result.idempotent_replay) {
    const now = new Date().toISOString();
    await db
      .prepare(
        `UPDATE task_reservations
         SET status = 'released', updated_at = ?
         WHERE task_id = ? AND user_id = ? AND status = 'reserved'`,
      )
      .bind(now, taskId, userId)
      .run();
  }

  return result.wallet;
}

/**
 * Grant credits. Top-up always uses grant_key / bucket path for idempotency
 * (even when the global subscriptions flag is off).
 */
export async function grantCredits(
  db: D1Database,
  userId: string,
  amount: number,
  entryType: 'trial_grant' | 'topup' | 'adjustment',
  referenceType: string,
  referenceId: string,
  metadata: Record<string, unknown> = {},
  subscriptionsFlagOn = false,
): Promise<WalletSnapshot> {
  const useBuckets =
    entryType === 'topup' ||
    (await userUsesBucketLedger(db, userId, subscriptionsFlagOn));

  if (entryType === 'topup' && referenceType === 'payment') {
    const existing = await findPaymentFulfillment(db, referenceId);
    if (existing) {
      const wallet = await getWallet(db, userId);
      if (!wallet) {
        throw new LedgerConflictError('WALLET_NOT_FOUND', 'Wallet not found.');
      }
      return wallet;
    }
  }

  if (useBuckets) {
    await backfillLegacyWallet(db, userId);
    const grantKey =
      entryType === 'topup'
        ? topupGrantKey(referenceType, referenceId)
        : `${entryType}:${referenceType}:${referenceId}`;
    const result = await grantBucket(db, {
      userId,
      grantKey,
      sourceKind:
        entryType === 'topup'
          ? 'topup'
          : entryType === 'trial_grant'
            ? 'trial'
            : 'adjustment',
      amountCredits: amount,
      sourceReferenceType: referenceType,
      sourceReferenceId: referenceId,
      metadata,
    });

    if (entryType === 'topup' && referenceType === 'payment') {
      await recordPaymentFulfillment(db, {
        paymentId: referenceId,
        userId,
        creditsGranted: amount,
        grantKey,
      });
    }

    return result.wallet;
  }

  const wallet = await getWallet(db, userId);
  if (!wallet) {
    throw new LedgerConflictError('WALLET_NOT_FOUND', 'Wallet not found.');
  }

  const now = new Date().toISOString();
  const newAvailable = wallet.available_credits + amount;
  const newRevision = wallet.revision + 1;

  const statements = [
    db
      .prepare(
        `UPDATE wallets
         SET balance_credits = ?, revision = ?, updated_at = ?
         WHERE user_id = ? AND revision = ?`,
      )
      .bind(newAvailable, newRevision, now, userId, wallet.revision),
    db
      .prepare(
        `INSERT INTO ledger_entries (
           id, user_id, entry_type, amount_credits, balance_after_credits,
           reference_type, reference_id, metadata_json, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        userId,
        entryType,
        amount,
        newAvailable,
        referenceType,
        referenceId,
        JSON.stringify(metadata),
        now,
      ),
  ];

  const results = await db.batch(statements);
  if (
    results.some(
      (result) =>
        !result.success ||
        (typeof result.meta?.changes === 'number' && result.meta.changes < 1),
    )
  ) {
    throw new LedgerConflictError('WALLET_UPDATE_FAILED', 'Failed to grant credits.');
  }

  return {
    available_credits: newAvailable,
    reserved_credits: wallet.reserved_credits,
    revision: newRevision,
  };
}
