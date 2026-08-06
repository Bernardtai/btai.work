import { InsufficientCreditsError, LedgerConflictError } from './errors';

export interface WalletSnapshot {
  available_credits: number;
  reserved_credits: number;
  revision: number;
}

export interface LedgerOperationResult {
  wallet: WalletSnapshot;
  ledger_entry_id: string;
  idempotent_replay: boolean;
}

interface WalletRow {
  user_id: string;
  balance_credits: number;
  reserved_credits: number;
  revision: number;
}

type LedgerEntryType = 'reserve' | 'capture' | 'release';

function toWalletSnapshot(row: WalletRow): WalletSnapshot {
  return {
    available_credits: row.balance_credits,
    reserved_credits: row.reserved_credits,
    revision: row.revision,
  };
}

async function getWalletRow(db: D1Database, userId: string): Promise<WalletRow | null> {
  return db
    .prepare(
      `SELECT user_id, balance_credits, reserved_credits, revision
       FROM wallets
       WHERE user_id = ?
       LIMIT 1`,
    )
    .bind(userId)
    .first<WalletRow>();
}

async function findLedgerEntryId(
  db: D1Database,
  userId: string,
  entryType: LedgerEntryType,
  referenceType: string,
  referenceId: string,
): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT id
       FROM ledger_entries
       WHERE user_id = ?
         AND entry_type = ?
         AND reference_type = ?
         AND reference_id = ?
       LIMIT 1`,
    )
    .bind(userId, entryType, referenceType, referenceId)
    .first<{ id: string }>();

  return row?.id ?? null;
}

async function applyWalletMutation(
  db: D1Database,
  userId: string,
  expectedRevision: number,
  next: Pick<WalletRow, 'balance_credits' | 'reserved_credits' | 'revision'>,
  entry: {
    entryType: LedgerEntryType;
    amountCredits: number;
    balanceAfterCredits: number;
    referenceType: string;
    referenceId: string;
    metadata?: Record<string, unknown>;
  },
): Promise<LedgerOperationResult> {
  const now = new Date().toISOString();
  const ledgerEntryId = crypto.randomUUID();

  const statements = [
    db
      .prepare(
        `UPDATE wallets
         SET balance_credits = ?, reserved_credits = ?, revision = ?, updated_at = ?
         WHERE user_id = ? AND revision = ?`,
      )
      .bind(
        next.balance_credits,
        next.reserved_credits,
        next.revision,
        now,
        userId,
        expectedRevision,
      ),
    db
      .prepare(
        `INSERT INTO ledger_entries (
           id, user_id, entry_type, amount_credits, balance_after_credits,
           reference_type, reference_id, metadata_json, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        ledgerEntryId,
        userId,
        entry.entryType,
        entry.amountCredits,
        entry.balanceAfterCredits,
        entry.referenceType,
        entry.referenceId,
        entry.metadata ? JSON.stringify(entry.metadata) : null,
        now,
      ),
  ];

  const results = await db.batch(statements);
  if (results.some((result) => !result.success)) {
    throw new LedgerConflictError('WALLET_UPDATE_FAILED', 'Failed to update wallet ledger.');
  }

  return {
    wallet: {
      available_credits: next.balance_credits,
      reserved_credits: next.reserved_credits,
      revision: next.revision,
    },
    ledger_entry_id: ledgerEntryId,
    idempotent_replay: false,
  };
}

export async function getWallet(db: D1Database, userId: string): Promise<WalletSnapshot | null> {
  const row = await getWalletRow(db, userId);
  return row ? toWalletSnapshot(row) : null;
}

export async function reserveCredits(
  db: D1Database,
  input: {
    userId: string;
    amountCredits: number;
    referenceType: string;
    referenceId: string;
  },
): Promise<LedgerOperationResult> {
  const existingId = await findLedgerEntryId(
    db,
    input.userId,
    'reserve',
    input.referenceType,
    input.referenceId,
  );
  if (existingId) {
    const wallet = await getWallet(db, input.userId);
    if (!wallet) {
      throw new LedgerConflictError('WALLET_NOT_FOUND', 'Wallet not found.');
    }
    return { wallet, ledger_entry_id: existingId, idempotent_replay: true };
  }

  const current = await getWalletRow(db, input.userId);
  if (!current) {
    throw new LedgerConflictError('WALLET_NOT_FOUND', 'Wallet not found.');
  }

  if (input.amountCredits < 0) {
    throw new Error('RESERVE_AMOUNT_INVALID');
  }

  // Intern / zero-rate: legal 0 reserve — record ledger entry, no wallet mutation.
  if (input.amountCredits === 0) {
    const now = new Date().toISOString();
    const ledgerEntryId = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO ledger_entries (
           id, user_id, entry_type, amount_credits, balance_after_credits,
           reference_type, reference_id, metadata_json, created_at
         ) VALUES (?, ?, 'reserve', 0, ?, ?, ?, ?, ?)`,
      )
      .bind(
        ledgerEntryId,
        input.userId,
        current.balance_credits,
        input.referenceType,
        input.referenceId,
        JSON.stringify({ reserved_credits: 0 }),
        now,
      )
      .run();
    return {
      wallet: {
        available_credits: current.balance_credits,
        reserved_credits: current.reserved_credits,
        revision: current.revision,
      },
      ledger_entry_id: ledgerEntryId,
      idempotent_replay: false,
    };
  }

  if (current.balance_credits < input.amountCredits) {
    throw new InsufficientCreditsError();
  }

  const nextAvailable = current.balance_credits - input.amountCredits;
  const nextReserved = current.reserved_credits + input.amountCredits;

  return applyWalletMutation(
    db,
    input.userId,
    current.revision,
    {
      balance_credits: nextAvailable,
      reserved_credits: nextReserved,
      revision: current.revision + 1,
    },
    {
      entryType: 'reserve',
      amountCredits: -input.amountCredits,
      balanceAfterCredits: nextAvailable,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      metadata: { reserved_credits: input.amountCredits },
    },
  );
}

export async function captureCredits(
  db: D1Database,
  input: {
    userId: string;
    reservedAmount: number;
    actualCredits: number;
    referenceType: string;
    referenceId: string;
  },
): Promise<LedgerOperationResult> {
  const existingId = await findLedgerEntryId(
    db,
    input.userId,
    'capture',
    input.referenceType,
    input.referenceId,
  );
  if (existingId) {
    const wallet = await getWallet(db, input.userId);
    if (!wallet) {
      throw new LedgerConflictError('WALLET_NOT_FOUND', 'Wallet not found.');
    }
    return { wallet, ledger_entry_id: existingId, idempotent_replay: true };
  }

  const reserveId = await findLedgerEntryId(
    db,
    input.userId,
    'reserve',
    input.referenceType,
    input.referenceId,
  );
  if (!reserveId) {
    throw new LedgerConflictError('RESERVATION_NOT_FOUND', 'Task reservation not found.');
  }

  const releaseId = await findLedgerEntryId(
    db,
    input.userId,
    'release',
    input.referenceType,
    input.referenceId,
  );
  if (releaseId) {
    throw new LedgerConflictError('ALREADY_RELEASED', 'Credits were already released for this reference.');
  }

  if (input.actualCredits < 0 || input.actualCredits > input.reservedAmount) {
    throw new Error('CAPTURE_AMOUNT_INVALID');
  }

  const current = await getWalletRow(db, input.userId);
  if (!current) {
    throw new LedgerConflictError('WALLET_NOT_FOUND', 'Wallet not found.');
  }

  if (current.reserved_credits < input.reservedAmount) {
    throw new LedgerConflictError('RESERVATION_NOT_FOUND', 'Task reservation not found.');
  }

  const refund = input.reservedAmount - input.actualCredits;
  const nextAvailable = current.balance_credits + refund;
  const nextReserved = current.reserved_credits - input.reservedAmount;

  return applyWalletMutation(
    db,
    input.userId,
    current.revision,
    {
      balance_credits: nextAvailable,
      reserved_credits: nextReserved,
      revision: current.revision + 1,
    },
    {
      entryType: 'capture',
      amountCredits: -input.actualCredits,
      balanceAfterCredits: nextAvailable,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      metadata: {
        reserved_credits: input.reservedAmount,
        actual_credits: input.actualCredits,
        refund_credits: refund,
      },
    },
  );
}

export async function releaseCredits(
  db: D1Database,
  input: {
    userId: string;
    reservedAmount: number;
    referenceType: string;
    referenceId: string;
  },
): Promise<LedgerOperationResult> {
  const existingId = await findLedgerEntryId(
    db,
    input.userId,
    'release',
    input.referenceType,
    input.referenceId,
  );
  if (existingId) {
    const wallet = await getWallet(db, input.userId);
    if (!wallet) {
      throw new LedgerConflictError('WALLET_NOT_FOUND', 'Wallet not found.');
    }
    return { wallet, ledger_entry_id: existingId, idempotent_replay: true };
  }

  const captureId = await findLedgerEntryId(
    db,
    input.userId,
    'capture',
    input.referenceType,
    input.referenceId,
  );
  if (captureId) {
    throw new LedgerConflictError('ALREADY_CAPTURED', 'Captured reservation cannot be released.');
  }

  const reserveId = await findLedgerEntryId(
    db,
    input.userId,
    'reserve',
    input.referenceType,
    input.referenceId,
  );
  if (!reserveId) {
    throw new LedgerConflictError('RESERVATION_NOT_FOUND', 'Task reservation not found.');
  }

  const current = await getWalletRow(db, input.userId);
  if (!current) {
    throw new LedgerConflictError('WALLET_NOT_FOUND', 'Wallet not found.');
  }

  if (current.reserved_credits < input.reservedAmount) {
    throw new LedgerConflictError('RESERVATION_NOT_FOUND', 'Task reservation not found.');
  }

  const nextAvailable = current.balance_credits + input.reservedAmount;
  const nextReserved = current.reserved_credits - input.reservedAmount;

  return applyWalletMutation(
    db,
    input.userId,
    current.revision,
    {
      balance_credits: nextAvailable,
      reserved_credits: nextReserved,
      revision: current.revision + 1,
    },
    {
      entryType: 'release',
      amountCredits: input.reservedAmount,
      balanceAfterCredits: nextAvailable,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      metadata: { released_credits: input.reservedAmount },
    },
  );
}
