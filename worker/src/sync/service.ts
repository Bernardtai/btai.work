import type { Locale, SessionUser } from '../auth/types';
import { listPublicCrews } from '../catalog/consumer';
import type { PublicCrew } from '../catalog/projection';
import { listMyCrews } from '../crews/service';
import type { MyCrewSummary } from '../crews/types';
import { getWallet } from '../ledger/service';
import { buildSyncCursor, decodeSyncCursor, type SyncChange } from './cursor';

export type BootstrapCrew = Omit<PublicCrew, 'steps'>;

export interface UserPreferences {
  locale: Locale;
  revision: number;
  updated_at: string;
}

export interface BootstrapSnapshot {
  user: SessionUser;
  wallet: NonNullable<Awaited<ReturnType<typeof getWallet>>>;
  preferences: UserPreferences;
  /** Published catalog row version — same source as `/crews` / `/workers`. */
  catalog_version: string;
  sync_cursor: string;
  feature_flags: Record<string, boolean>;
  active_tasks: unknown[];
  /** Consumer-safe published projection (no steps; same allowlist as GET /crews). */
  crews: BootstrapCrew[];
  /** Owner-scoped My Crews list snapshot (dedicated CRUD; not sync mutations). */
  my_crews: MyCrewSummary[];
}

async function getPreferences(
  db: D1Database,
  userId: string,
): Promise<UserPreferences> {
  const row = await db
    .prepare(
      `SELECT locale, revision, updated_at
       FROM studio_profiles
       WHERE user_id = ?
       LIMIT 1`,
    )
    .bind(userId)
    .first<{ locale: Locale; revision: number; updated_at: string }>();

  if (!row) {
    throw new Error('STUDIO_PROFILE_NOT_FOUND');
  }

  return {
    locale: row.locale,
    revision: row.revision,
    updated_at: row.updated_at,
  };
}

export async function buildBootstrap(
  db: D1Database,
  user: SessionUser,
  environment?: string,
): Promise<BootstrapSnapshot> {
  const wallet = await getWallet(db, user.id);
  if (!wallet) {
    throw new Error('WALLET_NOT_FOUND');
  }

  const preferences = await getPreferences(db, user.id);
  const latestSeq = await getLatestCursorSeq(db, user.id);
  // Single published read — version + crews must not be assembled from separate publishes.
  const catalog = await listPublicCrews(db, environment);
  const crews: BootstrapCrew[] = catalog.crews.map(({ steps: _steps, ...crew }) => crew);
  const my_crews = await listMyCrews(db, user.id);

  return {
    user,
    wallet,
    preferences,
    catalog_version: catalog.catalog_version,
    sync_cursor: buildSyncCursor(preferences.revision, latestSeq),
    feature_flags: {
      snow_scene_enabled: true,
      pdf_studio_enabled: true,
      idea_to_video_enabled: true,
      stripe_topup_enabled: true,
    },
    active_tasks: await listActiveTasks(db, user.id),
    crews,
    my_crews,
  };
}

async function listActiveTasks(db: D1Database, userId: string) {
  const result = await db
    .prepare(
      `SELECT id, source_id AS crew_id, status, created_at, updated_at
       FROM tasks
       WHERE user_id = ?
         AND status IN ('queued', 'running')
       ORDER BY created_at DESC
       LIMIT 20`,
    )
    .bind(userId)
    .all();

  return (result.results ?? []).map((task) => ({
    ...task,
    steps: [],
    output_artifact_ids: [],
  }));
}

async function getLatestCursorSeq(db: D1Database, userId: string): Promise<number> {
  const row = await db
    .prepare(
      `SELECT MAX(cursor_seq) AS max_seq
       FROM sync_changelog
       WHERE user_id = ?`,
    )
    .bind(userId)
    .first<{ max_seq: number | null }>();

  return row?.max_seq ?? 0;
}

export async function getSyncStatus(db: D1Database, userId: string) {
  const preferences = await getPreferences(db, userId);
  const latestSeq = await getLatestCursorSeq(db, userId);

  return {
    server_revision: preferences.revision,
    sync_cursor: buildSyncCursor(preferences.revision, latestSeq),
  };
}

export async function listSyncChanges(
  db: D1Database,
  userId: string,
  cursor: string | null,
  limit = 100,
): Promise<{ changes: SyncChange[]; next_cursor: string; has_more: boolean }> {
  const preferences = await getPreferences(db, userId);
  let afterSeq = 0;

  if (cursor) {
    const decoded = decodeSyncCursor(cursor);
    if (!decoded) {
      throw new Error('INVALID_CURSOR');
    }
    afterSeq = decoded.sequence;
  }

  const rows = await db
    .prepare(
      `SELECT cursor_seq, entity_type, entity_id, operation, revision, payload_json, updated_at
       FROM sync_changelog
       WHERE user_id = ? AND cursor_seq > ?
       ORDER BY cursor_seq ASC
       LIMIT ?`,
    )
    .bind(userId, afterSeq, limit + 1)
    .all<{
      cursor_seq: number;
      entity_type: 'user.preferences.locale';
      entity_id: string;
      operation: 'upsert' | 'delete';
      revision: number;
      payload_json: string;
      updated_at: string;
    }>();

  const allRows = rows.results ?? [];
  const hasMore = allRows.length > limit;
  const pageRows = hasMore ? allRows.slice(0, limit) : allRows;

  const changes: SyncChange[] = pageRows.map((row) => ({
    cursor: buildSyncCursor(preferences.revision, row.cursor_seq),
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    operation: row.operation,
    revision: row.revision,
    payload: JSON.parse(row.payload_json) as { locale: Locale },
    updated_at: row.updated_at,
  }));

  const lastSeq = pageRows.at(-1)?.cursor_seq ?? afterSeq;

  return {
    changes,
    next_cursor: buildSyncCursor(preferences.revision, lastSeq),
    has_more: hasMore,
  };
}

interface SyncMutationInput {
  client_mutation_id: string;
  entity_type: 'user.preferences.locale';
  payload: { locale: Locale };
  base_revision?: number;
}

export interface SyncMutationResult {
  client_mutation_id: string;
  status: 'applied' | 'duplicate' | 'rejected';
  change?: SyncChange;
  error_code?: string | null;
}

export async function applySyncMutations(
  db: D1Database,
  userId: string,
  mutations: SyncMutationInput[],
): Promise<SyncMutationResult[]> {
  const results: SyncMutationResult[] = [];

  for (const mutation of mutations) {
    const existing = await db
      .prepare(
        `SELECT status, change_json
         FROM sync_mutations
         WHERE user_id = ? AND client_mutation_id = ?
         LIMIT 1`,
      )
      .bind(userId, mutation.client_mutation_id)
      .first<{ status: string; change_json: string | null }>();

    if (existing) {
      results.push({
        client_mutation_id: mutation.client_mutation_id,
        status: 'duplicate',
        change: existing.change_json
          ? (JSON.parse(existing.change_json) as SyncChange)
          : undefined,
      });
      continue;
    }

    if (mutation.entity_type !== 'user.preferences.locale') {
      await recordRejectedMutation(db, userId, mutation, 'UNSUPPORTED_ENTITY_TYPE');
      results.push({
        client_mutation_id: mutation.client_mutation_id,
        status: 'rejected',
        error_code: 'UNSUPPORTED_ENTITY_TYPE',
      });
      continue;
    }

    const change = await applyLocaleMutation(db, userId, mutation);
    results.push({
      client_mutation_id: mutation.client_mutation_id,
      status: 'applied',
      change,
    });
  }

  return results;
}

async function recordRejectedMutation(
  db: D1Database,
  userId: string,
  mutation: SyncMutationInput,
  errorCode: string,
) {
  await db
    .prepare(
      `INSERT INTO sync_mutations (id, user_id, client_mutation_id, entity_type, status, created_at)
       VALUES (?, ?, ?, ?, 'rejected', ?)`,
    )
    .bind(
      crypto.randomUUID(),
      userId,
      mutation.client_mutation_id,
      mutation.entity_type,
      new Date().toISOString(),
    )
    .run();

  void errorCode;
}

async function applyLocaleMutation(
  db: D1Database,
  userId: string,
  mutation: SyncMutationInput,
): Promise<SyncChange> {
  const now = new Date().toISOString();
  const profile = await db
    .prepare(
      `SELECT locale, revision, updated_at
       FROM studio_profiles
       WHERE user_id = ?
       LIMIT 1`,
    )
    .bind(userId)
    .first<{ locale: Locale; revision: number; updated_at: string }>();

  if (!profile) {
    throw new Error('STUDIO_PROFILE_NOT_FOUND');
  }

  const nextRevision = profile.revision + 1;
  const latestSeq = (await getLatestCursorSeq(db, userId)) + 1;
  const change: SyncChange = {
    cursor: buildSyncCursor(nextRevision, latestSeq),
    entity_type: 'user.preferences.locale',
    entity_id: userId,
    operation: 'upsert',
    revision: nextRevision,
    payload: { locale: mutation.payload.locale },
    updated_at: now,
  };

  const statements = [
    db
      .prepare(
        `UPDATE studio_profiles
         SET locale = ?, revision = ?, updated_at = ?
         WHERE user_id = ?`,
      )
      .bind(mutation.payload.locale, nextRevision, now, userId),
    db
      .prepare(
        `INSERT INTO sync_changelog (
           id, user_id, cursor_seq, entity_type, entity_id, operation, revision, payload_json, updated_at, created_at
         ) VALUES (?, ?, ?, ?, ?, 'upsert', ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        userId,
        latestSeq,
        change.entity_type,
        change.entity_id,
        change.revision,
        JSON.stringify(change.payload),
        now,
        now,
      ),
    db
      .prepare(
        `INSERT INTO sync_mutations (id, user_id, client_mutation_id, entity_type, status, change_json, created_at)
         VALUES (?, ?, ?, ?, 'applied', ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        userId,
        mutation.client_mutation_id,
        mutation.entity_type,
        JSON.stringify(change),
        now,
      ),
  ];

  const batchResult = await db.batch(statements);
  if (batchResult.some((result) => !result.success)) {
    throw new Error('LOCALE_MUTATION_FAILED');
  }

  return change;
}

export async function patchUserPreferences(
  db: D1Database,
  userId: string,
  locale: Locale,
): Promise<UserPreferences> {
  const change = await applyLocaleMutation(db, userId, {
    client_mutation_id: crypto.randomUUID(),
    entity_type: 'user.preferences.locale',
    payload: { locale },
  });

  return {
    locale: change.payload.locale,
    revision: change.revision,
    updated_at: change.updated_at,
  };
}
