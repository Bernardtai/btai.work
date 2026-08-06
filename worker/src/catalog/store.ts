import type {
  CatalogDocument,
  CatalogDocumentRow,
  CatalogLane,
  CatalogWorker,
  PublishResult,
} from './document-types';
import { ensureCatalogWorkerGeoProfiles } from '../geo/profile';
import { loadSeedCatalog } from './seed';
import { validateCatalogDocument } from './validate';

function nowIso(): string {
  return new Date().toISOString();
}

function parseRow(row: {
  lane: CatalogLane;
  catalog_version: string;
  payload_json: string;
  updated_at: string;
  updated_by_admin_id: string | null;
}): CatalogDocumentRow {
  const payload = JSON.parse(row.payload_json) as CatalogDocument;
  if (Array.isArray(payload.workers)) {
    ensureCatalogWorkerGeoProfiles(payload.workers);
  }
  return {
    lane: row.lane,
    catalog_version: row.catalog_version,
    payload,
    updated_at: row.updated_at,
    updated_by_admin_id: row.updated_by_admin_id,
  };
}

async function readLane(
  db: D1Database,
  lane: CatalogLane,
): Promise<CatalogDocumentRow | null> {
  const row = await db
    .prepare(
      `SELECT lane, catalog_version, payload_json, updated_at, updated_by_admin_id
       FROM catalog_documents
       WHERE lane = ?
       LIMIT 1`,
    )
    .bind(lane)
    .first<{
      lane: CatalogLane;
      catalog_version: string;
      payload_json: string;
      updated_at: string;
      updated_by_admin_id: string | null;
    }>();
  return row ? parseRow(row) : null;
}

async function upsertLane(
  db: D1Database,
  lane: CatalogLane,
  catalog: CatalogDocument,
  adminId: string | null,
): Promise<CatalogDocumentRow> {
  const updatedAt = nowIso();
  const payloadJson = JSON.stringify(catalog);
  await db
    .prepare(
      `INSERT INTO catalog_documents (lane, catalog_version, payload_json, updated_at, updated_by_admin_id)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(lane) DO UPDATE SET
         catalog_version = excluded.catalog_version,
         payload_json = excluded.payload_json,
         updated_at = excluded.updated_at,
         updated_by_admin_id = excluded.updated_by_admin_id`,
    )
    .bind(lane, catalog.catalog_version, payloadJson, updatedAt, adminId)
    .run();

  return {
    lane,
    catalog_version: catalog.catalog_version,
    payload: catalog,
    updated_at: updatedAt,
    updated_by_admin_id: adminId,
  };
}

export type CatalogBootstrapOpts = {
  /** When `development` or `test`, stale/mismatched seed versions replace draft+published. */
  environment?: string;
};

/** Strip publish bump suffix (`+p…` / `#p…`) for version comparison. */
export function catalogBaseVersion(version: string): string {
  return version.replace(/\+p[\dTZ.]+$/i, '').replace(/#p\d+$/i, '');
}

function isDevLikeEnvironment(environment?: string): boolean {
  return environment === 'development' || environment === 'test';
}

/** Count workers explicitly marked runtime_ready (Planner / My Crew gate). */
export function countRuntimeReadyWorkers(catalog: CatalogDocument): number {
  return (catalog.workers ?? []).filter((w) => w.runtime_ready === true).length;
}

/**
 * Bootstrap empty DB from seed JSON into draft + published.
 *
 * Production: only seed when published is missing (never silently overwrite).
 * Development/test: if published missing OR `catalog_version` base ≠ bundled seed
 * (e.g. local D1 still on `gap29-seed` while seed is `rate-formula-v1`), replace
 * **both** draft and published from `plan/worker-catalog.json` so Admin/consumer
 * see full fields without a manual dangerous reload.
 *
 * Also refreshes in development/test when the published lane has zero
 * `runtime_ready` workers but the bundled seed has Day-1 ready workers — this
 * covers same-version stale D1 payloads (fields added without a version bump).
 */
export async function ensureCatalogBootstrapped(
  db: D1Database,
  opts?: CatalogBootstrapOpts,
): Promise<{ bootstrapped: boolean; refreshed: boolean; catalog_version: string }> {
  const seed = loadSeedCatalog();
  const seedBase = catalogBaseVersion(seed.catalog_version);
  const published = await readLane(db, 'published');
  const draft = await readLane(db, 'draft');
  const publishedBase = published
    ? catalogBaseVersion(published.catalog_version)
    : null;

  if (!published) {
    await upsertLane(db, 'published', seed, null);
    await upsertLane(db, 'draft', structuredClone(seed), null);
    return {
      bootstrapped: true,
      refreshed: false,
      catalog_version: seed.catalog_version,
    };
  }

  const versionMismatch = publishedBase !== seedBase;
  const seedReady = countRuntimeReadyWorkers(seed);
  const publishedReady = countRuntimeReadyWorkers(published.payload);
  const publishedWorkerCount = published.payload.workers?.length ?? 0;
  // Same-version stale payload: published has fewer runtime_ready workers than
  // the bundled seed (e.g. Day-1 text-only while seed also has document_assembler).
  // Do NOT treat empty published (fail-closed) as refresh.
  const missingRuntimeReady =
    seedReady > 0 &&
    publishedWorkerCount > 0 &&
    publishedReady < seedReady;
  const shouldDevRefresh =
    isDevLikeEnvironment(opts?.environment) &&
    (versionMismatch || missingRuntimeReady);

  if (shouldDevRefresh) {
    await upsertLane(db, 'published', seed, null);
    await upsertLane(db, 'draft', structuredClone(seed), null);
    const reason = versionMismatch
      ? `version ${published.catalog_version} → ${seed.catalog_version}`
      : `runtime_ready ${publishedReady} → ${seedReady}`;
    console.info(
      `[catalog] dev auto-refresh (${reason}): ${seed.workers.length} workers`,
    );
    return {
      bootstrapped: false,
      refreshed: true,
      catalog_version: seed.catalog_version,
    };
  }

  // Draft missing but published exists — recover draft only.
  if (!draft) {
    await upsertLane(db, 'draft', structuredClone(published.payload), null);
  }

  return {
    bootstrapped: false,
    refreshed: false,
    catalog_version: published.catalog_version,
  };
}

export async function getPublishedCatalog(
  db: D1Database,
  opts?: CatalogBootstrapOpts,
): Promise<CatalogDocumentRow> {
  await ensureCatalogBootstrapped(db, opts);
  const row = await readLane(db, 'published');
  if (!row) {
    throw new Error('Published catalog missing after bootstrap');
  }
  return row;
}

export async function getDraftCatalog(
  db: D1Database,
  opts?: CatalogBootstrapOpts,
): Promise<CatalogDocumentRow> {
  await ensureCatalogBootstrapped(db, opts);
  const draft = await readLane(db, 'draft');
  if (draft) return draft;

  // Recover draft from published if somehow missing.
  const published = await getPublishedCatalog(db, opts);
  return upsertLane(db, 'draft', structuredClone(published.payload), null);
}

export async function replaceDraftCatalog(
  db: D1Database,
  catalog: CatalogDocument,
  adminId: string,
  opts?: CatalogBootstrapOpts,
): Promise<CatalogDocumentRow> {
  await ensureCatalogBootstrapped(db, opts);
  const issues = validateCatalogDocument(catalog);
  if (issues.length > 0) {
    const error = new Error('CATALOG_VALIDATION_FAILED') as Error & {
      issues: typeof issues;
    };
    error.issues = issues;
    throw error;
  }
  return upsertLane(db, 'draft', catalog, adminId);
}

export async function patchDraftWorker(
  db: D1Database,
  workerId: string,
  patch: Partial<CatalogWorker>,
  adminId: string,
): Promise<CatalogDocumentRow> {
  const draft = await getDraftCatalog(db);
  const index = draft.payload.workers.findIndex((w) => w.id === workerId);
  if (index < 0) {
    const error = new Error('WORKER_NOT_FOUND') as Error & { workerId: string };
    error.workerId = workerId;
    throw error;
  }

  const current = draft.payload.workers[index]!;
  const { id: _ignoreId, ...safePatch } = patch;
  draft.payload.workers[index] = normalizeWorkerNames({
    ...current,
    ...safePatch,
    id: current.id,
  });
  return replaceDraftCatalog(db, draft.payload, adminId);
}

function normalizeWorkerNames(worker: CatalogWorker): CatalogWorker {
  const names = {
    en: worker.person_names?.en ?? worker.person_name ?? '',
    'zh-TW': worker.person_names?.['zh-TW'] ?? worker.person_name_zh ?? '',
    'zh-CN':
      worker.person_names?.['zh-CN'] ??
      worker.person_name_zh_cn ??
      worker.person_names?.['zh-TW'] ??
      worker.person_name_zh ??
      '',
  };
  return {
    ...worker,
    person_names: names,
    person_name: names.en || worker.person_name,
    person_name_zh: names['zh-TW'] || worker.person_name_zh,
    person_name_zh_cn: names['zh-CN'] || worker.person_name_zh_cn,
  };
}

/**
 * Create a new worker in the draft catalog (status draft by default).
 * Does not publish.
 */
export async function createDraftWorker(
  db: D1Database,
  input: CatalogWorker,
  adminId: string,
): Promise<CatalogDocumentRow> {
  const draft = await getDraftCatalog(db);
  const id = input.id?.trim();
  if (!id) {
    const error = new Error('WORKER_ID_REQUIRED') as Error & { code: string };
    error.code = 'WORKER_ID_REQUIRED';
    throw error;
  }
  if (draft.payload.workers.some((w) => w.id === id)) {
    const error = new Error('WORKER_ALREADY_EXISTS') as Error & {
      code: string;
      workerId: string;
    };
    error.code = 'WORKER_ALREADY_EXISTS';
    error.workerId = id;
    throw error;
  }

  const worker = normalizeWorkerNames({
    executable: false,
    enabled: true,
    status: 'draft',
    v0_roster: false,
    input_modalities: input.input_modalities ?? [],
    output_modalities: input.output_modalities ?? [],
    rate_card_ids: input.rate_card_ids ?? [],
    bindings: input.bindings ?? [],
    search_tags: input.search_tags ?? [],
    specialties: input.specialties ?? [],
    ...input,
    id,
  });

  draft.payload.workers.push(worker);
  return replaceDraftCatalog(db, draft.payload, adminId);
}

/**
 * Overlay missing person_names / modalities / rate_cards / bindings from repo seed.
 * Never overwrites non-empty draft fields. Does not touch published.
 * For a full replace use reloadDraftFromSeed.
 */
export async function syncSeedOverlaysOntoDraft(
  db: D1Database,
  adminId: string,
): Promise<{ updated_worker_ids: string[]; catalog: CatalogDocumentRow }> {
  const seed = loadSeedCatalog();
  const draft = await getDraftCatalog(db);
  const seedById = new Map(seed.workers.map((w) => [w.id, w]));
  const updated: string[] = [];

  // Also refresh rate_cards / model_routes keys that are missing in draft
  if (seed.rate_cards) {
    draft.payload.rate_cards = {
      ...seed.rate_cards,
      ...(draft.payload.rate_cards ?? {}),
    };
  }
  if (seed.model_routes) {
    draft.payload.model_routes = {
      ...seed.model_routes,
      ...(draft.payload.model_routes ?? {}),
    };
  }

  draft.payload.workers = draft.payload.workers.map((worker) => {
    const seedWorker = seedById.get(worker.id);
    if (!seedWorker) return worker;

    let changed = false;
    const next: CatalogWorker = { ...worker };

    const draftNames = worker.person_names ?? {};
    const seedNames = seedWorker.person_names ?? {
      en: seedWorker.person_name,
      'zh-TW': seedWorker.person_name_zh,
      'zh-CN': seedWorker.person_name_zh_cn,
    };
    const mergedNames = {
      en: draftNames.en || seedNames.en || worker.person_name || '',
      'zh-TW':
        draftNames['zh-TW'] ||
        seedNames['zh-TW'] ||
        worker.person_name_zh ||
        '',
      'zh-CN':
        draftNames['zh-CN'] ||
        seedNames['zh-CN'] ||
        worker.person_name_zh_cn ||
        '',
    };
    if (
      mergedNames.en !== (draftNames.en ?? '') ||
      mergedNames['zh-TW'] !== (draftNames['zh-TW'] ?? '') ||
      mergedNames['zh-CN'] !== (draftNames['zh-CN'] ?? '')
    ) {
      changed = true;
      Object.assign(next, normalizeWorkerNames({ ...next, person_names: mergedNames }));
    }

    if (
      (!worker.input_modalities || worker.input_modalities.length === 0) &&
      Array.isArray(seedWorker.input_modalities) &&
      seedWorker.input_modalities.length > 0
    ) {
      next.input_modalities = [...seedWorker.input_modalities];
      changed = true;
    }
    if (
      (!worker.output_modalities || worker.output_modalities.length === 0) &&
      Array.isArray(seedWorker.output_modalities) &&
      seedWorker.output_modalities.length > 0
    ) {
      next.output_modalities = [...seedWorker.output_modalities];
      changed = true;
    }

    if (
      (!worker.rate_card_ids || worker.rate_card_ids.length === 0) &&
      Array.isArray(seedWorker.rate_card_ids) &&
      seedWorker.rate_card_ids.length > 0
    ) {
      next.rate_card_ids = [...seedWorker.rate_card_ids];
      changed = true;
    }

    if (
      (!worker.bindings || worker.bindings.length === 0) &&
      Array.isArray(seedWorker.bindings) &&
      seedWorker.bindings.length > 0
    ) {
      next.bindings = structuredClone(seedWorker.bindings);
      changed = true;
    }

    if (!worker.logical_model_id && seedWorker.logical_model_id) {
      next.logical_model_id = seedWorker.logical_model_id;
      changed = true;
    }

    if (
      !(worker as { model_display_name?: string }).model_display_name &&
      (seedWorker as { model_display_name?: string }).model_display_name
    ) {
      (next as { model_display_name?: string }).model_display_name = (
        seedWorker as { model_display_name?: string }
      ).model_display_name;
      changed = true;
    }

    if (worker.context_window == null && seedWorker.context_window != null) {
      next.context_window = seedWorker.context_window;
      changed = true;
    }

    if (changed) updated.push(worker.id);
    return next;
  });

  // Bump draft catalog_version string from seed when overlays applied
  if (updated.length > 0 && seed.catalog_version) {
    draft.payload.catalog_version = seed.catalog_version;
  }

  if (updated.length === 0) {
    return { updated_worker_ids: [], catalog: draft };
  }

  const saved = await replaceDraftCatalog(db, draft.payload, adminId);
  return { updated_worker_ids: updated, catalog: saved };
}

/**
 * DANGEROUS: replace entire draft lane with repo seed JSON.
 * Does not touch published. Use after worker id / model identity migrations.
 */
export async function reloadDraftFromSeed(
  db: D1Database,
  adminId: string,
  opts?: { confirm?: string },
): Promise<CatalogDocumentRow> {
  if (opts?.confirm !== 'RELOAD_DRAFT_FROM_SEED') {
    const error = new Error('RELOAD_CONFIRMATION_REQUIRED') as Error & {
      code: string;
    };
    error.code = 'RELOAD_CONFIRMATION_REQUIRED';
    throw error;
  }
  const seed = loadSeedCatalog();
  return replaceDraftCatalog(db, seed, adminId);
}

function bumpCatalogVersion(
  draftVersion: string,
  publishedVersion: string,
): string {
  if (draftVersion !== publishedVersion) {
    return draftVersion;
  }
  const compact = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const base = draftVersion.replace(/#p\d+$/, '').replace(/\+p[\dTZ.]+$/, '');
  return `${base}+p${compact}`;
}

/**
 * Validate draft → copy to published → bump catalog_version → audit.
 * Consumer reads published only.
 */
export async function publishDraft(
  db: D1Database,
  adminId: string,
  note?: string,
): Promise<PublishResult> {
  const draft = await getDraftCatalog(db);
  const published = await getPublishedCatalog(db);

  const issues = validateCatalogDocument(draft.payload);
  if (issues.length > 0) {
    const error = new Error('CATALOG_VALIDATION_FAILED') as Error & {
      issues: typeof issues;
    };
    error.issues = issues;
    throw error;
  }

  const nextVersion = bumpCatalogVersion(
    draft.payload.catalog_version,
    published.catalog_version,
  );
  const nextPayload: CatalogDocument = {
    ...structuredClone(draft.payload),
    catalog_version: nextVersion,
  };

  const publishedAt = nowIso();
  await upsertLane(db, 'published', nextPayload, adminId);
  // Keep draft in sync with what was published (same version).
  await upsertLane(db, 'draft', structuredClone(nextPayload), adminId);

  await db
    .prepare(
      `INSERT INTO catalog_publish_events (id, catalog_version, published_by_admin_id, published_at, note)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(crypto.randomUUID(), nextVersion, adminId, publishedAt, note ?? null)
    .run();

  return { catalog_version: nextVersion, published_at: publishedAt };
}

/** Reset draft to a clone of the current published catalog. */
export async function discardDraft(
  db: D1Database,
  adminId: string,
): Promise<CatalogDocumentRow> {
  const published = await getPublishedCatalog(db);
  return upsertLane(db, 'draft', structuredClone(published.payload), adminId);
}

export async function getPublishedCatalogVersion(db: D1Database): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT catalog_version FROM catalog_documents WHERE lane = 'published' LIMIT 1`,
    )
    .first<{ catalog_version: string }>();
  return row?.catalog_version ?? null;
}
