import { InsufficientCreditsError, LedgerConflictError } from './errors';
import type { WalletSnapshot } from './ledger';

export type CreditBucketSource =
  | 'subscription'
  | 'topup'
  | 'trial'
  | 'adjustment'
  | 'legacy_mixed';

type WalletRow = {
  balance_credits: number;
  reserved_credits: number;
  revision: number;
};

type BucketRow = {
  id: string;
  user_id: string;
  source_kind: CreditBucketSource;
  grant_key: string;
  source_reference_type: string | null;
  source_reference_id: string | null;
  granted_credits: number;
  available_credits: number;
  reserved_credits: number;
  captured_credits: number;
  expired_credits: number;
  expires_at: string | null;
  created_at: string;
};

type ReservationRow = {
  id: string;
  amount_credits: number;
  captured_credits: number;
  released_credits: number;
  status: 'reserved' | 'captured' | 'released';
};

type AllocationRow = {
  id: string;
  bucket_id: string;
  allocated_credits: number;
  expires_at: string | null;
};

export type BucketOperationResult = {
  wallet: WalletSnapshot;
  idempotentReplay: boolean;
};

function assertCredits(value: number, name: string, allowZero = true): void {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new LedgerConflictError('INVALID_CREDITS', `${name} must be a non-negative integer.`);
  }
}

function walletSnapshot(row: WalletRow): WalletSnapshot {
  return {
    available_credits: row.balance_credits,
    reserved_credits: row.reserved_credits,
    revision: row.revision,
  };
}

async function getWalletRow(db: D1Database, userId: string): Promise<WalletRow> {
  const row = await db
    .prepare(
      `SELECT balance_credits, reserved_credits, revision
       FROM wallets WHERE user_id = ? LIMIT 1`,
    )
    .bind(userId)
    .first<WalletRow>();
  if (!row) {
    throw new LedgerConflictError('WALLET_NOT_FOUND', 'Wallet not found.');
  }
  return row;
}

function operationGuard(
  db: D1Database,
  input: {
    operationKey: string;
    userId: string;
    kind: string;
    wallet: WalletRow;
    now: string;
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO credit_ledger_operations (
         operation_key, user_id, operation_kind, guard_value, created_at
       )
       SELECT ?, ?, ?,
         CASE WHEN EXISTS (
           SELECT 1 FROM wallets
           WHERE user_id = ? AND revision = ?
             AND balance_credits = ? AND reserved_credits = ?
         ) THEN 1 ELSE 0 END,
         ?`,
    )
    .bind(
      input.operationKey,
      input.userId,
      input.kind,
      input.userId,
      input.wallet.revision,
      input.wallet.balance_credits,
      input.wallet.reserved_credits,
      input.now,
    );
}

function statementChanges(result: {
  success: boolean;
  meta?: { changes?: number };
  changes?: number;
}): number {
  if (typeof result.meta?.changes === 'number') return result.meta.changes;
  if (typeof result.changes === 'number') return result.changes;
  // D1 may omit changes on some adapters — treat success-without-meta as 1.
  return result.success ? 1 : 0;
}

async function runBatch(
  db: D1Database,
  statements: D1PreparedStatement[],
  code: string,
  message: string,
): Promise<void> {
  try {
    const results = await db.batch(statements);
    if (
      results.some(
        (result) => !result.success || statementChanges(result) < 1,
      )
    ) {
      throw new Error('D1_BATCH_FAILED');
    }
  } catch (error) {
    if (error instanceof LedgerConflictError) throw error;
    throw new LedgerConflictError(code, message);
  }
}

async function findBucketByGrantKey(
  db: D1Database,
  grantKey: string,
): Promise<BucketRow | null> {
  return db
    .prepare(`SELECT * FROM credit_buckets WHERE grant_key = ? LIMIT 1`)
    .bind(grantKey)
    .first<BucketRow>();
}

function sameGrant(
  row: BucketRow,
  input: {
    userId: string;
    sourceKind: CreditBucketSource;
    amountCredits: number;
    expiresAt?: string | null;
    sourceReferenceType?: string | null;
    sourceReferenceId?: string | null;
  },
): boolean {
  return (
    row.user_id === input.userId &&
    row.source_kind === input.sourceKind &&
    row.granted_credits === input.amountCredits &&
    row.expires_at === (input.expiresAt ?? null) &&
    row.source_reference_type === (input.sourceReferenceType ?? null) &&
    row.source_reference_id === (input.sourceReferenceId ?? null)
  );
}

export async function grantBucket(
  db: D1Database,
  input: {
    userId: string;
    grantKey: string;
    sourceKind: CreditBucketSource;
    amountCredits: number;
    expiresAt?: string | null;
    sourceReferenceType?: string | null;
    sourceReferenceId?: string | null;
    metadata?: Record<string, unknown>;
    now?: string;
  },
): Promise<BucketOperationResult & { bucketId: string }> {
  assertCredits(input.amountCredits, 'amountCredits');
  if (!input.grantKey.trim()) {
    throw new LedgerConflictError('GRANT_KEY_REQUIRED', 'grantKey is required.');
  }
  if (input.sourceKind === 'subscription' && !input.expiresAt) {
    throw new LedgerConflictError('BUCKET_EXPIRY_REQUIRED', 'Subscription bucket must expire.');
  }
  if (
    (input.sourceKind === 'topup' || input.sourceKind === 'legacy_mixed') &&
    input.expiresAt
  ) {
    throw new LedgerConflictError('BUCKET_EXPIRY_INVALID', 'This bucket must not expire.');
  }

  const existing = await findBucketByGrantKey(db, input.grantKey);
  if (existing) {
    if (!sameGrant(existing, input)) {
      throw new LedgerConflictError(
        'GRANT_KEY_CONFLICT',
        'grantKey was already used with different grant facts.',
      );
    }
    return {
      bucketId: existing.id,
      wallet: walletSnapshot(await getWalletRow(db, input.userId)),
      idempotentReplay: true,
    };
  }

  const wallet = await getWalletRow(db, input.userId);
  const now = input.now ?? new Date().toISOString();
  const bucketId = crypto.randomUUID();
  const operationKey = `grant:${input.grantKey}`;
  const nextAvailable = wallet.balance_credits + input.amountCredits;
  const nextRevision = wallet.revision + 1;
  const entryType =
    input.sourceKind === 'topup'
      ? 'topup'
      : input.sourceKind === 'trial'
        ? 'trial_grant'
        : input.sourceKind === 'subscription'
          ? 'subscription_grant'
          : 'adjustment';

  const statements: D1PreparedStatement[] = [
    operationGuard(db, {
      operationKey,
      userId: input.userId,
      kind: 'grant',
      wallet,
      now,
    }),
    db
      .prepare(
        `INSERT INTO credit_buckets (
           id, user_id, source_kind, grant_key, source_reference_type,
           source_reference_id, granted_credits, available_credits,
           reserved_credits, captured_credits, expired_credits, expires_at,
           created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?)`,
      )
      .bind(
        bucketId,
        input.userId,
        input.sourceKind,
        input.grantKey,
        input.sourceReferenceType ?? null,
        input.sourceReferenceId ?? null,
        input.amountCredits,
        input.amountCredits,
        input.expiresAt ?? null,
        now,
        now,
      ),
    db
      .prepare(
        `UPDATE wallets
         SET balance_credits = ?, revision = ?, updated_at = ?
         WHERE user_id = ? AND revision = ?
           AND balance_credits = ? AND reserved_credits = ?`,
      )
      .bind(
        nextAvailable,
        nextRevision,
        now,
        input.userId,
        wallet.revision,
        wallet.balance_credits,
        wallet.reserved_credits,
      ),
    db
      .prepare(
        `INSERT INTO ledger_entries (
           id, user_id, entry_type, amount_credits, balance_after_credits,
           reference_type, reference_id, metadata_json, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.userId,
        entryType,
        input.amountCredits,
        nextAvailable,
        input.sourceReferenceType ?? 'credit_bucket',
        input.sourceReferenceId ?? bucketId,
        JSON.stringify({ ...input.metadata, grant_key: input.grantKey, bucket_id: bucketId }),
        now,
      ),
  ];

  try {
    await runBatch(db, statements, 'GRANT_CONFLICT', 'Credit grant conflicted.');
  } catch (error) {
    const raced = await findBucketByGrantKey(db, input.grantKey);
    if (raced && sameGrant(raced, input)) {
      return {
        bucketId: raced.id,
        wallet: walletSnapshot(await getWalletRow(db, input.userId)),
        idempotentReplay: true,
      };
    }
    throw error;
  }

  return {
    bucketId,
    wallet: {
      available_credits: nextAvailable,
      reserved_credits: wallet.reserved_credits,
      revision: nextRevision,
    },
    idempotentReplay: false,
  };
}

export async function backfillLegacyWallet(
  db: D1Database,
  userId: string,
): Promise<BucketOperationResult & { bucketId: string | null }> {
  const existing = await db
    .prepare(`SELECT id FROM credit_buckets WHERE user_id = ? LIMIT 1`)
    .bind(userId)
    .first<{ id: string }>();

  if (existing) {
    const wallet = await getWalletRow(db, userId);
    const sums = await bucketSums(db, userId);
    const availableGap = wallet.balance_credits - sums.available;
    const reservedGap = wallet.reserved_credits - sums.reserved;
    if (availableGap === 0 && reservedGap === 0) {
      return {
        bucketId: existing.id,
        wallet: walletSnapshot(wallet),
        idempotentReplay: true,
      };
    }
    if (availableGap < 0 || reservedGap < 0) {
      throw new LedgerConflictError(
        'WALLET_BUCKET_DRIFT',
        'Wallet projection is behind authoritative bucket sums.',
      );
    }

    // Heal: buckets exist but pre-bucket Wallet Credits were never folded in
    // (e.g. grantBucket called without backfill). Fold the positive gap as legacy_mixed.
    const now = new Date().toISOString();
    const gapTotal = availableGap + reservedGap;
    const gapBucketId = crypto.randomUUID();
    const gapGrantKey = `legacy:${userId}:gap:${wallet.revision}`;
    await runBatch(
      db,
      [
        operationGuard(db, {
          operationKey: `legacy-backfill-gap:${userId}:${wallet.revision}`,
          userId,
          kind: 'legacy_backfill',
          wallet,
          now,
        }),
        db
          .prepare(
            `INSERT INTO credit_buckets (
               id, user_id, source_kind, grant_key, granted_credits,
               available_credits, reserved_credits, captured_credits,
               expired_credits, expires_at, created_at, updated_at
             ) VALUES (?, ?, 'legacy_mixed', ?, ?, ?, ?, 0, 0, NULL, ?, ?)`,
          )
          .bind(
            gapBucketId,
            userId,
            gapGrantKey,
            gapTotal,
            availableGap,
            reservedGap,
            now,
            now,
          ),
      ],
      'LEGACY_BACKFILL_CONFLICT',
      'Legacy Wallet gap backfill conflicted.',
    );
    await assertBucketInvariant(db, userId);
    return {
      bucketId: gapBucketId,
      wallet: walletSnapshot(wallet),
      idempotentReplay: false,
    };
  }

  const wallet = await getWalletRow(db, userId);
  const total = wallet.balance_credits + wallet.reserved_credits;
  if (total === 0) {
    return { bucketId: null, wallet: walletSnapshot(wallet), idempotentReplay: true };
  }

  const { results: openTasks } = await db
    .prepare(
      `SELECT task_id, reserved_credits
       FROM task_reservations
       WHERE user_id = ? AND status = 'reserved'
       ORDER BY created_at, task_id`,
    )
    .bind(userId)
    .all<{ task_id: string; reserved_credits: number }>();
  const openReserved = openTasks.reduce((sum, row) => sum + row.reserved_credits, 0);
  if (openReserved !== wallet.reserved_credits) {
    throw new LedgerConflictError(
      'LEGACY_RESERVED_UNRECONCILED',
      'Legacy Wallet reserved Credits do not match task reservations.',
    );
  }

  const now = new Date().toISOString();
  const bucketId = crypto.randomUUID();
  const statements: D1PreparedStatement[] = [
    operationGuard(db, {
      operationKey: `legacy-backfill:${userId}`,
      userId,
      kind: 'legacy_backfill',
      wallet,
      now,
    }),
    db
      .prepare(
        `INSERT INTO credit_buckets (
           id, user_id, source_kind, grant_key, granted_credits,
           available_credits, reserved_credits, captured_credits,
           expired_credits, expires_at, created_at, updated_at
         ) VALUES (?, ?, 'legacy_mixed', ?, ?, ?, ?, 0, 0, NULL, ?, ?)`,
      )
      .bind(
        bucketId,
        userId,
        `legacy:${userId}`,
        total,
        wallet.balance_credits,
        wallet.reserved_credits,
        now,
        now,
      ),
  ];

  for (const task of openTasks) {
    const reservationId = crypto.randomUUID();
    statements.push(
      db
        .prepare(
          `INSERT INTO credit_reservations (
             id, user_id, reference_type, reference_id, amount_credits,
             status, created_at, updated_at
           ) VALUES (?, ?, 'task', ?, ?, 'reserved', ?, ?)`,
        )
        .bind(reservationId, userId, task.task_id, task.reserved_credits, now, now),
      db
        .prepare(
          `INSERT INTO credit_reservation_allocations (
             id, reservation_id, bucket_id, allocated_credits, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          reservationId,
          bucketId,
          task.reserved_credits,
          now,
          now,
        ),
    );
  }

  await runBatch(
    db,
    statements,
    'LEGACY_BACKFILL_CONFLICT',
    'Legacy Wallet backfill conflicted.',
  );
  return { bucketId, wallet: walletSnapshot(wallet), idempotentReplay: false };
}

async function findReservation(
  db: D1Database,
  userId: string,
  referenceType: string,
  referenceId: string,
): Promise<ReservationRow | null> {
  return db
    .prepare(
      `SELECT id, amount_credits, captured_credits, released_credits, status
       FROM credit_reservations
       WHERE user_id = ? AND reference_type = ? AND reference_id = ?
       LIMIT 1`,
    )
    .bind(userId, referenceType, referenceId)
    .first<ReservationRow>();
}

export async function reserveFromBuckets(
  db: D1Database,
  input: {
    userId: string;
    amountCredits: number;
    referenceType: string;
    referenceId: string;
    now?: string;
    mirrorTaskReservation?: boolean;
  },
): Promise<BucketOperationResult & { reservationId: string }> {
  assertCredits(input.amountCredits, 'amountCredits');
  const existing = await findReservation(
    db,
    input.userId,
    input.referenceType,
    input.referenceId,
  );
  if (existing) {
    if (existing.amount_credits !== input.amountCredits) {
      throw new LedgerConflictError(
        'RESERVATION_CONFLICT',
        'Reservation reference was reused with a different amount.',
      );
    }
    return {
      reservationId: existing.id,
      wallet: walletSnapshot(await getWalletRow(db, input.userId)),
      idempotentReplay: true,
    };
  }

  const now = input.now ?? new Date().toISOString();
  await expireBuckets(db, { userId: input.userId, now });
  const wallet = await getWalletRow(db, input.userId);
  const { results: availableBuckets } = await db
    .prepare(
      `SELECT *
       FROM credit_buckets
       WHERE user_id = ? AND available_credits > 0
         AND (expires_at IS NULL OR expires_at > ?)
       ORDER BY
         CASE
           WHEN source_kind = 'topup' THEN 2
           WHEN expires_at IS NULL THEN 1
           ELSE 0
         END,
         expires_at, created_at, id`,
    )
    .bind(input.userId, now)
    .all<BucketRow>();

  if (wallet.balance_credits < input.amountCredits) {
    throw new InsufficientCreditsError();
  }

  let remaining = input.amountCredits;
  const allocations: Array<{ bucket: BucketRow; amount: number }> = [];
  for (const bucket of availableBuckets) {
    if (remaining === 0) break;
    const amount = Math.min(remaining, bucket.available_credits);
    allocations.push({ bucket, amount });
    remaining -= amount;
  }
  if (remaining !== 0) {
    throw new LedgerConflictError(
      'WALLET_BUCKET_DRIFT',
      'Wallet projection exceeds authoritative bucket availability.',
    );
  }

  const reservationId = crypto.randomUUID();
  const nextAvailable = wallet.balance_credits - input.amountCredits;
  const nextReserved = wallet.reserved_credits + input.amountCredits;
  const nextRevision = wallet.revision + 1;
  const statements: D1PreparedStatement[] = [
    operationGuard(db, {
      operationKey: `reserve:${input.userId}:${input.referenceType}:${input.referenceId}`,
      userId: input.userId,
      kind: 'reserve',
      wallet,
      now,
    }),
    db
      .prepare(
        `INSERT INTO credit_reservations (
           id, user_id, reference_type, reference_id, amount_credits,
           status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, 'reserved', ?, ?)`,
      )
      .bind(
        reservationId,
        input.userId,
        input.referenceType,
        input.referenceId,
        input.amountCredits,
        now,
        now,
      ),
  ];

  for (const allocation of allocations) {
    statements.push(
      db
        .prepare(
          `UPDATE credit_buckets
           SET available_credits = available_credits - ?,
               reserved_credits = reserved_credits + ?,
               updated_at = ?
           WHERE id = ?
             AND available_credits >= ?`,
        )
        .bind(
          allocation.amount,
          allocation.amount,
          now,
          allocation.bucket.id,
          allocation.amount,
        ),
      db
        .prepare(
          `INSERT INTO credit_reservation_allocations (
             id, reservation_id, bucket_id, allocated_credits, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          reservationId,
          allocation.bucket.id,
          allocation.amount,
          now,
          now,
        ),
    );
  }

  statements.push(
    db
      .prepare(
        `UPDATE wallets
         SET balance_credits = ?, reserved_credits = ?, revision = ?, updated_at = ?
         WHERE user_id = ? AND revision = ?
           AND balance_credits = ? AND reserved_credits = ?`,
      )
      .bind(
        nextAvailable,
        nextReserved,
        nextRevision,
        now,
        input.userId,
        wallet.revision,
        wallet.balance_credits,
        wallet.reserved_credits,
      ),
    db
      .prepare(
        `INSERT INTO ledger_entries (
           id, user_id, entry_type, amount_credits, balance_after_credits,
           reference_type, reference_id, metadata_json, created_at
         ) VALUES (?, ?, 'reserve', ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.userId,
        -input.amountCredits,
        nextAvailable,
        input.referenceType,
        input.referenceId,
        JSON.stringify({ reservation_id: reservationId, reserved_credits: input.amountCredits }),
        now,
      ),
  );
  if (input.mirrorTaskReservation && input.referenceType === 'task') {
    statements.push(
      db
        .prepare(
          `INSERT INTO task_reservations (
             task_id, user_id, reserved_credits, status, created_at, updated_at
           ) VALUES (?, ?, ?, 'reserved', ?, ?)`,
        )
        .bind(input.referenceId, input.userId, input.amountCredits, now, now),
    );
  }

  try {
    await runBatch(db, statements, 'RESERVATION_CONFLICT', 'Credit reservation conflicted.');
  } catch (error) {
    const raced = await findReservation(
      db,
      input.userId,
      input.referenceType,
      input.referenceId,
    );
    if (raced && raced.amount_credits === input.amountCredits) {
      return {
        reservationId: raced.id,
        wallet: walletSnapshot(await getWalletRow(db, input.userId)),
        idempotentReplay: true,
      };
    }
    throw error;
  }

  return {
    reservationId,
    wallet: {
      available_credits: nextAvailable,
      reserved_credits: nextReserved,
      revision: nextRevision,
    },
    idempotentReplay: false,
  };
}

async function getAllocations(
  db: D1Database,
  reservationId: string,
): Promise<AllocationRow[]> {
  const { results } = await db
    .prepare(
      `SELECT a.id, a.bucket_id, a.allocated_credits, b.expires_at
       FROM credit_reservation_allocations a
       JOIN credit_buckets b ON b.id = a.bucket_id
       WHERE a.reservation_id = ?
       ORDER BY b.expires_at IS NULL, b.expires_at, b.created_at, b.id`,
    )
    .bind(reservationId)
    .all<AllocationRow>();
  return results;
}

export async function captureBucketReservation(
  db: D1Database,
  input: {
    userId: string;
    referenceType: string;
    referenceId: string;
    actualCredits: number;
    now?: string;
    mirrorTaskReservation?: boolean;
  },
): Promise<BucketOperationResult> {
  assertCredits(input.actualCredits, 'actualCredits');
  const now = input.now ?? new Date().toISOString();
  await expireBuckets(db, { userId: input.userId, now });
  const reservation = await findReservation(
    db,
    input.userId,
    input.referenceType,
    input.referenceId,
  );
  if (!reservation) {
    throw new LedgerConflictError('RESERVATION_NOT_FOUND', 'Reservation not found.');
  }
  if (reservation.status === 'captured') {
    if (reservation.captured_credits !== input.actualCredits) {
      throw new LedgerConflictError(
        'CAPTURE_CONFLICT',
        'Reservation was captured with a different amount.',
      );
    }
    return {
      wallet: walletSnapshot(await getWalletRow(db, input.userId)),
      idempotentReplay: true,
    };
  }
  if (reservation.status === 'released') {
    throw new LedgerConflictError('ALREADY_RELEASED', 'Reservation was already released.');
  }
  if (input.actualCredits > reservation.amount_credits) {
    throw new LedgerConflictError('CAPTURE_AMOUNT_INVALID', 'Capture exceeds reservation.');
  }

  const allocations = await getAllocations(db, reservation.id);
  const wallet = await getWalletRow(db, input.userId);
  let captureRemaining = input.actualCredits;
  let releasedAvailable = 0;
  const statements: D1PreparedStatement[] = [
    operationGuard(db, {
      operationKey: `capture:${input.userId}:${input.referenceType}:${input.referenceId}`,
      userId: input.userId,
      kind: 'capture',
      wallet,
      now,
    }),
  ];

  for (const allocation of allocations) {
    const captured = Math.min(captureRemaining, allocation.allocated_credits);
    captureRemaining -= captured;
    const released = allocation.allocated_credits - captured;
    const releaseExpired = Boolean(allocation.expires_at && allocation.expires_at <= now);
    if (!releaseExpired) releasedAvailable += released;
    statements.push(
      db
        .prepare(
          `UPDATE credit_buckets
           SET reserved_credits = reserved_credits - ?,
               captured_credits = captured_credits + ?,
               available_credits = available_credits + ?,
               expired_credits = expired_credits + ?,
               updated_at = ?
           WHERE id = ?
             AND reserved_credits >= ?`,
        )
        .bind(
          allocation.allocated_credits,
          captured,
          releaseExpired ? 0 : released,
          releaseExpired ? released : 0,
          now,
          allocation.bucket_id,
          allocation.allocated_credits,
        ),
      db
        .prepare(
          `UPDATE credit_reservation_allocations
           SET captured_credits = ?,
               released_available_credits = ?,
               released_expired_credits = ?,
               updated_at = ?
           WHERE id = ?`,
        )
        .bind(
          captured,
          releaseExpired ? 0 : released,
          releaseExpired ? released : 0,
          now,
          allocation.id,
        ),
    );
  }
  if (captureRemaining !== 0) {
    throw new LedgerConflictError(
      'ALLOCATION_INVARIANT_FAILED',
      'Reservation allocations do not cover capture.',
    );
  }

  const releasedTotal = reservation.amount_credits - input.actualCredits;
  const nextAvailable = wallet.balance_credits + releasedAvailable;
  const nextReserved = wallet.reserved_credits - reservation.amount_credits;
  const nextRevision = wallet.revision + 1;
  statements.push(
    db
      .prepare(
        `UPDATE credit_reservations
         SET captured_credits = ?, released_credits = ?, status = 'captured', updated_at = ?
         WHERE id = ? AND status = 'reserved'`,
      )
      .bind(input.actualCredits, releasedTotal, now, reservation.id),
    db
      .prepare(
        `UPDATE wallets
         SET balance_credits = ?, reserved_credits = ?, revision = ?, updated_at = ?
         WHERE user_id = ? AND revision = ?
           AND balance_credits = ? AND reserved_credits = ?`,
      )
      .bind(
        nextAvailable,
        nextReserved,
        nextRevision,
        now,
        input.userId,
        wallet.revision,
        wallet.balance_credits,
        wallet.reserved_credits,
      ),
    db
      .prepare(
        `INSERT INTO ledger_entries (
           id, user_id, entry_type, amount_credits, balance_after_credits,
           reference_type, reference_id, metadata_json, created_at
         ) VALUES (?, ?, 'capture', ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.userId,
        -input.actualCredits,
        nextAvailable,
        input.referenceType,
        input.referenceId,
        JSON.stringify({
          reservation_id: reservation.id,
          reserved_credits: reservation.amount_credits,
          actual_credits: input.actualCredits,
          released_available_credits: releasedAvailable,
          released_expired_credits: releasedTotal - releasedAvailable,
        }),
        now,
      ),
  );
  if (input.mirrorTaskReservation && input.referenceType === 'task') {
    statements.push(
      db
        .prepare(
          `UPDATE task_reservations
           SET status = 'captured', captured_credits = ?, updated_at = ?
           WHERE task_id = ? AND user_id = ? AND status = 'reserved'`,
        )
        .bind(input.actualCredits, now, input.referenceId, input.userId),
    );
  }

  try {
    await runBatch(db, statements, 'CAPTURE_CONFLICT', 'Credit capture conflicted.');
  } catch (error) {
    const raced = await findReservation(
      db,
      input.userId,
      input.referenceType,
      input.referenceId,
    );
    if (raced?.status === 'captured') {
      if (Number(raced.captured_credits) !== input.actualCredits) {
        throw new LedgerConflictError(
          'CAPTURE_CONFLICT',
          'Reservation was captured with a different amount.',
        );
      }
      return {
        wallet: walletSnapshot(await getWalletRow(db, input.userId)),
        idempotentReplay: true,
      };
    }
    throw error;
  }
  return {
    wallet: {
      available_credits: nextAvailable,
      reserved_credits: nextReserved,
      revision: nextRevision,
    },
    idempotentReplay: false,
  };
}

export async function releaseBucketReservation(
  db: D1Database,
  input: {
    userId: string;
    referenceType: string;
    referenceId: string;
    now?: string;
    mirrorTaskReservation?: boolean;
  },
): Promise<BucketOperationResult> {
  const now = input.now ?? new Date().toISOString();
  await expireBuckets(db, { userId: input.userId, now });
  const reservation = await findReservation(
    db,
    input.userId,
    input.referenceType,
    input.referenceId,
  );
  if (!reservation) {
    throw new LedgerConflictError('RESERVATION_NOT_FOUND', 'Reservation not found.');
  }
  if (reservation.status === 'released') {
    return {
      wallet: walletSnapshot(await getWalletRow(db, input.userId)),
      idempotentReplay: true,
    };
  }
  if (reservation.status === 'captured') {
    throw new LedgerConflictError('ALREADY_CAPTURED', 'Reservation was already captured.');
  }

  const allocations = await getAllocations(db, reservation.id);
  const wallet = await getWalletRow(db, input.userId);
  let releasedAvailable = 0;
  const statements: D1PreparedStatement[] = [
    operationGuard(db, {
      operationKey: `release:${input.userId}:${input.referenceType}:${input.referenceId}`,
      userId: input.userId,
      kind: 'release',
      wallet,
      now,
    }),
  ];
  for (const allocation of allocations) {
    const releaseExpired = Boolean(allocation.expires_at && allocation.expires_at <= now);
    if (!releaseExpired) releasedAvailable += allocation.allocated_credits;
    statements.push(
      db
        .prepare(
          `UPDATE credit_buckets
           SET reserved_credits = reserved_credits - ?,
               available_credits = available_credits + ?,
               expired_credits = expired_credits + ?,
               updated_at = ?
           WHERE id = ?
             AND reserved_credits >= ?`,
        )
        .bind(
          allocation.allocated_credits,
          releaseExpired ? 0 : allocation.allocated_credits,
          releaseExpired ? allocation.allocated_credits : 0,
          now,
          allocation.bucket_id,
          allocation.allocated_credits,
        ),
      db
        .prepare(
          `UPDATE credit_reservation_allocations
           SET released_available_credits = ?,
               released_expired_credits = ?,
               updated_at = ?
           WHERE id = ?`,
        )
        .bind(
          releaseExpired ? 0 : allocation.allocated_credits,
          releaseExpired ? allocation.allocated_credits : 0,
          now,
          allocation.id,
        ),
    );
  }

  const nextAvailable = wallet.balance_credits + releasedAvailable;
  const nextReserved = wallet.reserved_credits - reservation.amount_credits;
  const nextRevision = wallet.revision + 1;
  statements.push(
    db
      .prepare(
        `UPDATE credit_reservations
         SET released_credits = amount_credits, status = 'released', updated_at = ?
         WHERE id = ? AND status = 'reserved'`,
      )
      .bind(now, reservation.id),
    db
      .prepare(
        `UPDATE wallets
         SET balance_credits = ?, reserved_credits = ?, revision = ?, updated_at = ?
         WHERE user_id = ? AND revision = ?
           AND balance_credits = ? AND reserved_credits = ?`,
      )
      .bind(
        nextAvailable,
        nextReserved,
        nextRevision,
        now,
        input.userId,
        wallet.revision,
        wallet.balance_credits,
        wallet.reserved_credits,
      ),
    db
      .prepare(
        `INSERT INTO ledger_entries (
           id, user_id, entry_type, amount_credits, balance_after_credits,
           reference_type, reference_id, metadata_json, created_at
         ) VALUES (?, ?, 'release', ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.userId,
        releasedAvailable,
        nextAvailable,
        input.referenceType,
        input.referenceId,
        JSON.stringify({
          reservation_id: reservation.id,
          released_available_credits: releasedAvailable,
          released_expired_credits: reservation.amount_credits - releasedAvailable,
        }),
        now,
      ),
  );
  if (input.mirrorTaskReservation && input.referenceType === 'task') {
    statements.push(
      db
        .prepare(
          `UPDATE task_reservations
           SET status = 'released', updated_at = ?
           WHERE task_id = ? AND user_id = ? AND status = 'reserved'`,
        )
        .bind(now, input.referenceId, input.userId),
    );
  }

  try {
    await runBatch(db, statements, 'RELEASE_CONFLICT', 'Credit release conflicted.');
  } catch (error) {
    const raced = await findReservation(
      db,
      input.userId,
      input.referenceType,
      input.referenceId,
    );
    if (raced?.status === 'released') {
      return {
        wallet: walletSnapshot(await getWalletRow(db, input.userId)),
        idempotentReplay: true,
      };
    }
    throw error;
  }
  return {
    wallet: {
      available_credits: nextAvailable,
      reserved_credits: nextReserved,
      revision: nextRevision,
    },
    idempotentReplay: false,
  };
}

export async function expireBuckets(
  db: D1Database,
  input: { userId: string; now?: string },
): Promise<BucketOperationResult & { expiredCredits: number }> {
  const now = input.now ?? new Date().toISOString();
  const wallet = await getWalletRow(db, input.userId);
  const { results } = await db
    .prepare(
      `SELECT id, available_credits
       FROM credit_buckets
       WHERE user_id = ? AND expires_at IS NOT NULL AND expires_at <= ?
         AND available_credits > 0
       ORDER BY expires_at, created_at, id`,
    )
    .bind(input.userId, now)
    .all<{ id: string; available_credits: number }>();
  const expiredCredits = results.reduce((sum, row) => sum + row.available_credits, 0);
  if (expiredCredits === 0) {
    return { wallet: walletSnapshot(wallet), expiredCredits: 0, idempotentReplay: true };
  }
  if (wallet.balance_credits < expiredCredits) {
    throw new LedgerConflictError(
      'WALLET_BUCKET_DRIFT',
      'Wallet projection cannot cover bucket expiry.',
    );
  }

  const operationKey = `expire:${input.userId}:${now}:${crypto.randomUUID()}`;
  const nextAvailable = wallet.balance_credits - expiredCredits;
  const nextRevision = wallet.revision + 1;
  const statements: D1PreparedStatement[] = [
    operationGuard(db, {
      operationKey,
      userId: input.userId,
      kind: 'expire',
      wallet,
      now,
    }),
  ];
  for (const row of results) {
    statements.push(
      db
        .prepare(
          `UPDATE credit_buckets
           SET expired_credits = expired_credits + available_credits,
               available_credits = 0,
               updated_at = ?
           WHERE id = ?
             AND available_credits > 0
             AND expires_at IS NOT NULL
             AND expires_at <= ?`,
        )
        .bind(now, row.id, now),
    );
  }
  statements.push(
    db
      .prepare(
        `UPDATE wallets
         SET balance_credits = ?, revision = ?, updated_at = ?
         WHERE user_id = ? AND revision = ?
           AND balance_credits = ? AND reserved_credits = ?`,
      )
      .bind(
        nextAvailable,
        nextRevision,
        now,
        input.userId,
        wallet.revision,
        wallet.balance_credits,
        wallet.reserved_credits,
      ),
    db
      .prepare(
        `INSERT INTO ledger_entries (
           id, user_id, entry_type, amount_credits, balance_after_credits,
           reference_type, reference_id, metadata_json, created_at
         ) VALUES (?, ?, 'expiry', ?, ?, 'credit_expiry', ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.userId,
        -expiredCredits,
        nextAvailable,
        operationKey,
        JSON.stringify({ expired_credits: expiredCredits }),
        now,
      ),
  );
  await runBatch(db, statements, 'EXPIRY_CONFLICT', 'Credit expiry conflicted.');
  return {
    wallet: {
      available_credits: nextAvailable,
      reserved_credits: wallet.reserved_credits,
      revision: nextRevision,
    },
    expiredCredits,
    idempotentReplay: false,
  };
}

async function bucketSums(
  db: D1Database,
  userId: string,
): Promise<{ available: number; reserved: number }> {
  const row = await db
    .prepare(
      `SELECT
         COALESCE(SUM(available_credits), 0) AS available,
         COALESCE(SUM(reserved_credits), 0) AS reserved
       FROM credit_buckets WHERE user_id = ?`,
    )
    .bind(userId)
    .first<{ available: number; reserved: number }>();
  return row ?? { available: 0, reserved: 0 };
}

export async function assertBucketInvariant(db: D1Database, userId: string): Promise<void> {
  const wallet = await getWalletRow(db, userId);
  const sums = await bucketSums(db, userId);
  if (
    wallet.balance_credits !== sums.available ||
    wallet.reserved_credits !== sums.reserved
  ) {
    throw new LedgerConflictError(
      'WALLET_BUCKET_DRIFT',
      'Wallet projection does not equal bucket sums.',
    );
  }

  const violation = await db
    .prepare(
      `SELECT r.id
       FROM credit_reservations r
       LEFT JOIN credit_reservation_allocations a ON a.reservation_id = r.id
       WHERE r.user_id = ?
       GROUP BY r.id, r.amount_credits, r.captured_credits, r.released_credits
       HAVING COALESCE(SUM(a.allocated_credits), 0) != r.amount_credits
          OR COALESCE(SUM(a.captured_credits), 0) != r.captured_credits
          OR COALESCE(SUM(
               a.released_available_credits + a.released_expired_credits
             ), 0) != r.released_credits
       LIMIT 1`,
    )
    .bind(userId)
    .first<{ id: string }>();
  if (violation) {
    throw new LedgerConflictError(
      'ALLOCATION_INVARIANT_FAILED',
      'Reservation allocations do not conserve Credits.',
    );
  }
}

export async function reconcileWalletProjection(
  db: D1Database,
  userId: string,
): Promise<WalletSnapshot> {
  const wallet = await getWalletRow(db, userId);
  const sums = await bucketSums(db, userId);
  if (
    wallet.balance_credits === sums.available &&
    wallet.reserved_credits === sums.reserved
  ) {
    return walletSnapshot(wallet);
  }
  const now = new Date().toISOString();
  const nextRevision = wallet.revision + 1;
  await runBatch(
    db,
    [
      operationGuard(db, {
        operationKey: `reconcile:${userId}:${crypto.randomUUID()}`,
        userId,
        kind: 'reconcile',
        wallet,
        now,
      }),
      db
        .prepare(
          `UPDATE wallets
           SET balance_credits = ?, reserved_credits = ?, revision = ?, updated_at = ?
           WHERE user_id = ? AND revision = ?
             AND balance_credits = ? AND reserved_credits = ?`,
        )
        .bind(
          sums.available,
          sums.reserved,
          nextRevision,
          now,
          userId,
          wallet.revision,
          wallet.balance_credits,
          wallet.reserved_credits,
        ),
    ],
    'RECONCILIATION_CONFLICT',
    'Wallet projection reconciliation conflicted.',
  );
  return {
    available_credits: sums.available,
    reserved_credits: sums.reserved,
    revision: nextRevision,
  };
}

export async function hasBucketReservation(
  db: D1Database,
  userId: string,
  referenceType: string,
  referenceId: string,
): Promise<boolean> {
  return Boolean(await findReservation(db, userId, referenceType, referenceId));
}
