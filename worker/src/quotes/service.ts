import type { CatalogDocument } from '../catalog/document-types';
import { getPublishedCatalog } from '../catalog/store';
import { getMyCrewByIdOrSlug } from '../crews/service';
import {
  buildGeoUnavailableDetails,
  isWorkerGeoEligible,
  WORKER_GEO_UNAVAILABLE_CODE,
  WORKER_GEO_UNAVAILABLE_MESSAGE,
  NEEDS_REQUOTE_CODE,
  REGION_BLOCKED_NEEDS_REQUOTE_MESSAGE,
  type GeoPolicyContext,
  autoRemapDeniedWorkers,
  computeShadowRemaps,
  type AutoRemapResult,
} from '../geo';
import { opaqueWorkerRef } from '../catalog/projection';
import {
  computeCatalogStepsQuote,
  ensureStepArtifactContracts,
  resolveMyCrewStepsForExecution,
  applyGeoRemapToOfficialQuote,
} from '../pricing/my-crew-quote';
import {
  computeQuote,
  parseSnowExecutionSnapshot,
  type ExecutionSnapshot,
} from '../pricing/service';
import {
  assertHardDependencyQuoteable,
  resolveHardDependencyHealthForQuote,
  type CapabilityHealthMap,
} from '../crew-lifecycle/dependency-quote-gate';
import type { VideoProcessEnv } from '../media/video-process-runtime';
import { emitProviderEvent } from '../telemetry/provider-events';
import type { CatalogWorker } from '../catalog/document-types';

export interface QuoteRecord {
  id: string;
  source_type: 'crew' | 'worker';
  source_id: string;
  status: 'active' | 'consumed' | 'expired';
  estimated_credits: number;
  max_reserved_credits: number;
  expires_at: string;
  line_items?: Array<{ label: string; credits: number }>;
  /** Geo remap notice — present when any step was auto-remapped due to geo policy. */
  geo_remap_notice?: Array<{
    step_order: number;
    capability_class: string;
    /** Role-forward: no model/provider/key. */
    notice: string;
  }>;
}

/** Server-side quote row fields needed for Task create / Capture. */
export interface QuoteExecutionRow {
  id: string;
  source_type: 'crew' | 'worker';
  source_id: string;
  status: 'active' | 'consumed' | 'expired';
  estimated_credits: number;
  max_reserved_credits: number;
  expires_at: string;
  execution_snapshot: ExecutionSnapshot | Record<string, unknown> | null;
  snapshot_hash: string | null;
}

const QUOTE_TTL_MS = 15 * 60 * 1000;
const SNOW_CREW_ID = 'official.snow-scene-short';

export class CatalogUnavailableForQuoteError extends Error {
  constructor(cause?: unknown) {
    super('CATALOG_UNAVAILABLE', { cause });
    this.name = 'CatalogUnavailableForQuoteError';
  }
}

/** My Crew quote preflight failure — `message` is the stable error code for routes. */
export class QuoteValidationError extends Error {
  constructor(
    code: string,
    public details: unknown = null,
    public userMessage?: string,
  ) {
    super(code);
    this.name = 'QuoteValidationError';
  }
}

/** Published catalog only — no seed JSON fallback (R-card / snapshot truth). */
async function resolveQuoteCatalog(
  db: D1Database,
  environment?: string,
): Promise<{ catalog: CatalogDocument; catalog_version: string }> {
  try {
    const published = await getPublishedCatalog(db, { environment });
    const catalog = published.payload;
    if (!catalog?.rate_cards || !catalog.workers?.length || !catalog.crews?.length) {
      throw new Error('Published catalog incomplete');
    }
    if (catalog.catalog_version !== published.catalog_version) {
      throw new Error('Published catalog version mismatch');
    }
    return { catalog, catalog_version: published.catalog_version };
  } catch (error) {
    if (error instanceof CatalogUnavailableForQuoteError) throw error;
    throw new CatalogUnavailableForQuoteError(error);
  }
}

function assertExecutableSource(
  catalog: CatalogDocument,
  sourceType: 'crew' | 'worker',
  sourceId: string,
): void {
  if (sourceType === 'crew') {
    const crew = catalog.crews.find((entry) => entry.id === sourceId);
    if (!crew || crew.executable !== true) {
      throw new Error('SOURCE_NOT_EXECUTABLE');
    }
    return;
  }

  const worker = catalog.workers.find((entry) => entry.id === sourceId);
  if (
    !worker ||
    worker.executable !== true ||
    worker.enabled === false ||
    worker.status === 'draft' ||
    worker.status === 'disabled'
  ) {
    throw new Error('SOURCE_NOT_EXECUTABLE');
  }
}

async function hashSnapshot(payload: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

function parseStoredSnapshot(
  sourceId: string,
  routeSnapshotJson: string | null,
): { snapshot: ExecutionSnapshot | Record<string, unknown> | null; snapshot_hash: string | null } {
  if (!routeSnapshotJson) {
    return { snapshot: null, snapshot_hash: null };
  }
  try {
    const parsed = JSON.parse(routeSnapshotJson) as Record<string, unknown>;
    const snapshot_hash =
      typeof parsed.snapshot_hash === 'string' ? parsed.snapshot_hash : null;
    if (sourceId === SNOW_CREW_ID) {
      const snow = parseSnowExecutionSnapshot(parsed);
      return { snapshot: snow, snapshot_hash };
    }
    return { snapshot: parsed, snapshot_hash };
  } catch {
    return { snapshot: null, snapshot_hash: null };
  }
}

/** Resolve an opaque worker_ref back to a catalog worker_id. */
async function resolveWorkerIdFromRef(
  workerRef: string,
  catalog: CatalogDocument,
): Promise<string | null> {
  const { resolveWorkerRef } = await import('../catalog/resolve-worker-ref');
  const resolved = await resolveWorkerRef(catalog, workerRef);
  return resolved?.worker_id ?? null;
}

/** Build a role-forward geo remap notice for a single-worker quote. */
function buildSingleWorkerGeoRemapNotice(result: AutoRemapResult): QuoteRecord['geo_remap_notice'] {
  if (result.remaps.length === 0) return undefined;
  return result.remaps.map((r, i) => ({
    step_order: i + 1,
    capability_class: r.capability_class,
    notice: 'Used an equivalent role for your region (price may change).',
  }));
}

/** Build a role-forward geo remap notice from crew geo_remaps. */
function buildCrewGeoRemapNotice(
  geoRemaps: Array<{ step_order: number; capability_class: string }>,
): QuoteRecord['geo_remap_notice'] {
  if (geoRemaps.length === 0) return undefined;
  return geoRemaps.map((r) => ({
    step_order: r.step_order,
    capability_class: r.capability_class,
    notice: 'Used an equivalent role for your region (price may change).',
  }));
}

/** Emit shadow-mode remap telemetry for crew quotes. */
function emitShadowCrewRemapTelemetry(
  geo: GeoPolicyContext,
  remaps: number,
  denied: number,
): void {
  if (remaps > 0 || denied > 0) {
    emitProviderEvent({
      kind: 'geo_shadow_remap',
      provider: 'btai-geo',
      signal: 'shadow_crew_auto_remap',
      remaps_count: remaps,
      denied_count: denied,
      country: geo.normalized.country,
      market_tier: geo.normalized.market_tier,
    });
  }
}

export async function createQuote(
  db: D1Database,
  userId: string,
  sourceType: 'crew' | 'worker',
  sourceId: string,
  input: { text?: string; preserve_mode?: boolean; asset_ids?: string[] } = {},
  environment?: string,
  opts?: {
    geo?: GeoPolicyContext | null;
    /**
     * Explicit health map. For hard-mux crews: null/unhealthy fail closed.
     * When omitted, production callers should pass videoProcessEnv so health is resolved.
     */
    capability_health?: CapabilityHealthMap | null;
    /** Production Env bindings used to probe video_processor for hard-mux Quote. */
    videoProcessEnv?: VideoProcessEnv | null;
  },
): Promise<QuoteRecord> {
  const { catalog, catalog_version } = await resolveQuoteCatalog(db, environment);

  const capability_health = await resolveHardDependencyHealthForQuote({
    sourceType,
    sourceId,
    videoProcessEnv: opts?.videoProcessEnv,
    capability_health: opts?.capability_health,
  });
  const hardDep = assertHardDependencyQuoteable({
    sourceType,
    sourceId,
    capability_health,
  });
  if (!hardDep.ok) {
    throw new QuoteValidationError(hardDep.code, hardDep.details, hardDep.message);
  }

  let computation: ReturnType<typeof computeQuote> | undefined;
  let persistedSourceId = sourceId;
  let singleWorkerGeoRemapNotice: QuoteRecord['geo_remap_notice'];
  let crewGeoRemapNotice: QuoteRecord['geo_remap_notice'];

  // My Crew path: owned crew with steps_json (id or slug). Official crews stay on catalog.
  if (sourceType === 'crew') {
    const official = catalog.crews.find((entry) => entry.id === sourceId);
    if (!official) {
      const myCrew = await getMyCrewByIdOrSlug(db, userId, sourceId);
      if (!myCrew) {
        throw new Error('QUOTE_SOURCE_UNSUPPORTED');
      }
      const withContracts = {
        ...myCrew,
        steps: ensureStepArtifactContracts(myCrew.steps),
      };
      const resolved = await resolveMyCrewStepsForExecution(catalog, withContracts, {
        geo: opts?.geo ?? null,
      });
      if (!resolved.ok) {
        throw new QuoteValidationError(
          resolved.code,
          resolved.details ?? null,
          resolved.message,
        );
      }
      computation = computeCatalogStepsQuote(catalog, myCrew.id, resolved.steps, input, {
        geo_remaps: resolved.geo_remaps,
      });
      persistedSourceId = myCrew.id;
      crewGeoRemapNotice = buildCrewGeoRemapNotice(resolved.geo_remaps ?? []);
      // Shadow-mode telemetry for My Crew — compute would-be remaps
      if (opts?.geo && !opts.geo.apply) {
        const planSteps = resolved.steps.map((s) => ({
          worker_ref: s.worker_ref,
          worker_id: s.worker_id,
        }));
        const shadow = await computeShadowRemaps({
          planSteps,
          workers: catalog.workers,
          normalized: opts.geo.normalized,
        });
        emitShadowCrewRemapTelemetry(opts.geo, shadow.remaps.length, shadow.remaining_denied.length);
      }
    } else {
      assertExecutableSource(catalog, sourceType, sourceId);
      computation = computeQuote(sourceType, sourceId, input, catalog);
      if (opts?.geo?.apply) {
        const remapped = await applyGeoRemapToOfficialQuote(
          catalog,
          sourceId,
          computation,
          opts.geo,
          input,
        );
        if (!remapped.ok) {
          throw new QuoteValidationError(
            remapped.code,
            remapped.details ?? null,
            remapped.message,
          );
        }
        computation = remapped.computation;
        crewGeoRemapNotice = buildCrewGeoRemapNotice(remapped.geo_remaps);
      } else if (opts?.geo && !opts.geo.apply) {
        // Shadow-mode telemetry for official crews
        emitShadowCrewRemapTelemetry(opts.geo, 0, 0);
      }
    }
  } else {
    // Single Worker Quote: auto-remap when enforce, deny+suggest when no candidate.
    // Shadow mode: compute would-be remaps for telemetry, do NOT change behavior.
    assertExecutableSource(catalog, sourceType, sourceId);
    const geo = opts?.geo ?? null;
    const worker = catalog.workers.find((entry) => entry.id === sourceId);
    if (geo && worker) {
      const result = await autoRemapDeniedWorkers({
        planSteps: [{ worker_ref: await opaqueWorkerRef(sourceId), worker_id: sourceId }],
        workers: catalog.workers,
        normalized: geo.normalized,
        geoApplies: geo.apply,
      });

      if (geo.apply) {
        if (result.remaining_denied.length > 0) {
          const denied = result.remaining_denied[0]!;
          const details = await buildGeoUnavailableDetails({
            deniedWorkerId: denied.worker_id,
            deniedWorkerRef: denied.worker_ref,
            stepIndex: 0,
            workers: catalog.workers ?? [],
            geo,
          });
          throw new QuoteValidationError(
            NEEDS_REQUOTE_CODE,
            details,
            REGION_BLOCKED_NEEDS_REQUOTE_MESSAGE,
          );
        }
        if (result.remaps.length > 0) {
          // Re-quote with remapped worker
          const remappedRef = result.remaps[0]!.remapped_worker_ref;
          const remappedId = await resolveWorkerIdFromRef(remappedRef, catalog);
          if (remappedId) {
            computation = computeQuote(sourceType, remappedId, input, catalog);
            singleWorkerGeoRemapNotice = buildSingleWorkerGeoRemapNotice(result);
          }
        }
      } else {
        // Shadow mode: log would-be remaps for telemetry
        if (result.remaps.length > 0 || result.remaining_denied.length > 0) {
          emitProviderEvent({
            kind: 'geo_shadow_remap',
            provider: 'btai-geo',
            signal: 'shadow_auto_remap',
            remaps_count: result.remaps.length,
            denied_count: result.remaining_denied.length,
            country: geo.normalized.country,
            market_tier: geo.normalized.market_tier,
          });
        }
      }
    }
    computation = computation ?? computeQuote(sourceType, sourceId, input, catalog);
  }

  let executionSnapshot: Record<string, unknown>;
  if (computation.execution_snapshot) {
    executionSnapshot = {
      ...computation.execution_snapshot,
      catalog_version,
    };
  } else {
    executionSnapshot = {
      ...computation.route_snapshot,
      catalog_version,
      pricing: computation.route_snapshot.pricing ?? 'r-card',
    };
  }

  // Hash without snapshot_hash field; then attach.
  const { snapshot_hash: _omit, ...hashBody } = executionSnapshot as {
    snapshot_hash?: string;
  } & Record<string, unknown>;
  void _omit;
  const snapshot_hash = await hashSnapshot(hashBody);
  const routeSnapshot = { ...hashBody, snapshot_hash };

  const quoteId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + QUOTE_TTL_MS).toISOString();

  await db
    .prepare(
      `INSERT INTO quotes (
         id, user_id, source_type, source_id, source_version, status,
         max_credits, estimated_credits, expires_at, payload_json,
         route_snapshot_json, line_items_json, created_at
       ) VALUES (?, ?, ?, ?, 1, 'active', ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      quoteId,
      userId,
      sourceType,
      persistedSourceId,
      computation.max_reserved_credits,
      computation.estimated_credits,
      expiresAt,
      JSON.stringify({ input }),
      JSON.stringify(routeSnapshot),
      JSON.stringify(computation.line_items),
      now.toISOString(),
    )
    .run();

  const geoRemapNotice = singleWorkerGeoRemapNotice ?? crewGeoRemapNotice;
  return {
    id: quoteId,
    source_type: sourceType,
    source_id: persistedSourceId,
    status: 'active',
    estimated_credits: computation.estimated_credits,
    max_reserved_credits: computation.max_reserved_credits,
    expires_at: expiresAt,
    line_items: computation.line_items,
    ...(geoRemapNotice ? { geo_remap_notice: geoRemapNotice } : {}),
  };
}

export async function getQuote(
  db: D1Database,
  userId: string,
  quoteId: string,
): Promise<QuoteRecord | null> {
  const row = await db
    .prepare(
      `SELECT id, source_type, source_id, status, estimated_credits, max_credits,
              expires_at, line_items_json
       FROM quotes
       WHERE id = ? AND user_id = ?
       LIMIT 1`,
    )
    .bind(quoteId, userId)
    .first<{
      id: string;
      source_type: 'crew' | 'worker';
      source_id: string;
      status: 'active' | 'consumed' | 'expired';
      estimated_credits: number | null;
      max_credits: number;
      expires_at: string;
      line_items_json: string | null;
    }>();

  if (!row) return null;

  return {
    id: row.id,
    source_type: row.source_type,
    source_id: row.source_id,
    status: row.status,
    estimated_credits: row.estimated_credits ?? row.max_credits,
    max_reserved_credits: row.max_credits,
    expires_at: row.expires_at,
    line_items: row.line_items_json
      ? (JSON.parse(row.line_items_json) as Array<{ label: string; credits: number }>)
      : undefined,
  };
}

/** Load quote + server-only execution_snapshot (for Task create / Capture). */
export async function getQuoteExecutionRow(
  db: D1Database,
  userId: string,
  quoteId: string,
): Promise<QuoteExecutionRow | null> {
  const row = await db
    .prepare(
      `SELECT id, source_type, source_id, status, estimated_credits, max_credits,
              expires_at, route_snapshot_json
       FROM quotes
       WHERE id = ? AND user_id = ?
       LIMIT 1`,
    )
    .bind(quoteId, userId)
    .first<{
      id: string;
      source_type: 'crew' | 'worker';
      source_id: string;
      status: 'active' | 'consumed' | 'expired';
      estimated_credits: number | null;
      max_credits: number;
      expires_at: string;
      route_snapshot_json: string | null;
    }>();

  if (!row) return null;

  const { snapshot, snapshot_hash } = parseStoredSnapshot(
    row.source_id,
    row.route_snapshot_json,
  );

  return {
    id: row.id,
    source_type: row.source_type,
    source_id: row.source_id,
    status: row.status,
    estimated_credits: row.estimated_credits ?? row.max_credits,
    max_reserved_credits: row.max_credits,
    expires_at: row.expires_at,
    execution_snapshot: snapshot,
    snapshot_hash,
  };
}

/**
 * CAS consume: only one caller wins. Does not load public QuoteRecord fields
 * that omit the snapshot — use getQuoteExecutionRow before/after as needed.
 */
export async function consumeQuote(
  db: D1Database,
  userId: string,
  quoteId: string,
): Promise<QuoteRecord> {
  const quote = await getQuote(db, userId, quoteId);
  if (!quote) {
    throw new Error('QUOTE_NOT_FOUND');
  }
  if (quote.status !== 'active') {
    throw new Error('QUOTE_NOT_ACTIVE');
  }
  if (new Date(quote.expires_at).getTime() < Date.now()) {
    await db
      .prepare(`UPDATE quotes SET status = 'expired' WHERE id = ? AND user_id = ?`)
      .bind(quoteId, userId)
      .run();
    throw new Error('QUOTE_EXPIRED');
  }

  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE quotes
       SET status = 'consumed', consumed_at = ?
       WHERE id = ? AND user_id = ? AND status = 'active'`,
    )
    .bind(now, quoteId, userId)
    .run();

  const after = await db
    .prepare(
      `SELECT status, consumed_at FROM quotes WHERE id = ? AND user_id = ? LIMIT 1`,
    )
    .bind(quoteId, userId)
    .first<{ status: string; consumed_at: string | null }>();

  if (!after || after.status !== 'consumed' || after.consumed_at !== now) {
    throw new Error('QUOTE_NOT_ACTIVE');
  }

  return { ...quote, status: 'consumed' };
}

/**
 * Compensate a failed reserve after consume — restore quote to active so the
 * user can retry. Best-effort: only restores if still `consumed` by this user.
 */
export async function restoreQuoteAfterFailedReserve(
  db: D1Database,
  userId: string,
  quoteId: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE quotes
       SET status = 'active', consumed_at = NULL
       WHERE id = ? AND user_id = ? AND status = 'consumed'`,
    )
    .bind(quoteId, userId)
    .run();
}
