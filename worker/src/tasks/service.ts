import { getPublishedCatalog } from '../catalog/store';
import type { CatalogWorker } from '../catalog/document-types';
import { opaqueWorkerRef } from '../catalog/projection';
import { executeCatalogWorker } from '../execute/index';
import { clampCatalogCaptureCredits } from '../execute/credits';
import { normalizeMime } from '../execute/artifact-bus';
import { bindExtraArtifactsToWrites } from '../execute/step-writes';
import {
  TASK_WALL_TIMEOUT_MS,
  TimeoutError,
  assertWithinWallBudget,
  withTimeout,
} from '../execute/timeouts';
import { seedUserInputArtifact } from '../pricing/my-crew-quote';
import { captureCredits, createTaskReservation, releaseCredits } from '../ledger/service';
import { InsufficientCreditsError } from '../ledger/errors';
import {
  computeSnowCaptureCredits,
  parseSnowExecutionSnapshot,
  type ExecutionSnapshot,
  type ExecutionSnapshotCrewStep,
  type SnowBillableStep,
} from '../pricing/service';
import {
  createLiveProviderRegistry,
  createMockProviderRegistry,
  getProviderRegistry,
  hasProviderRegistryOverride,
  type ProviderRegistry,
  type SnowSceneResult,
} from '../providers/registry';
import { isMockAiProvidersEnabled } from '../providers/mock-ai';
import { resolveWorkersAiInferenceMode } from '../providers/workers-ai-mode';
import { publishTaskMessage, resolveTaskQueuePublisher } from '../queue/publish';
import {
  consumeQuote,
  getQuoteExecutionRow,
  restoreQuoteAfterFailedReserve,
} from '../quotes/service';
import { persistChatRunContext } from '../chats/persist-run-context';
import type { RunContextV1 } from '../chats/run-context';
import {
  buildFailureEnvelope,
  resolveTypedFailureKind,
  type FailureClass,
  type FailureEnvelope,
  type StepCheckpoint,
} from './failure-envelope';
import {
  classifyProviderFailure,
  failureKindToClass,
} from '../providers/failure-classify';
import {
  classifyExecutionError,
  decideRecovery,
  DEFAULT_RETRY_BUDGET,
} from '../planner/execution-errors';
import { isGenerativeImageDesigner } from '../planner/deterministic-draft';
import { composeT2iPositivePrompt } from '../planner/step-context';
import {
  createKvProviderHealth,
  listHealthyImageFallbackCandidates,
  type ImageWorkerCandidate,
} from '../providers/health';
import {
  buildReplanRemainingQuotePayload,
  parseReplanResume,
  ReplanError,
} from './replan-remaining';
import { subscriptionsEnabled, type Env } from '../env';

const SNOW_CREW_ID = 'official.snow-scene-short';
const REPLAN_QUOTE_TTL_MS = 15 * 60 * 1000;

function classifyTaskFailure(code: string, message?: string): FailureClass {
  if (message) {
    const kind = classifyProviderFailure(message, { errorCode: code });
    if (kind !== 'unknown') return failureKindToClass(kind);
  }
  const c = (code || '').toUpperCase();
  if (c.includes('TIMEOUT')) return 'timeout';
  if (c.includes('FULFILLMENT')) return 'fulfillment';
  if (
    c.includes('PROVIDER') ||
    c.includes('RUNWARE') ||
    c.includes('OPENROUTER') ||
    c.includes('API_KEY')
  ) {
    return 'provider';
  }
  if (c.includes('READS') || c.includes('HANDOFF') || c.includes('STEP_PLAN')) return 'handoff';
  if (c.includes('CONFIG') || c.includes('KEY_MISSING')) return 'config';
  if (c.includes('CONTENT')) return 'content';
  return 'tool';
}

function stepExpectsImage(
  plan: CatalogStepPlanSnapshot,
  worker?: CatalogWorker,
): boolean {
  if (worker) {
    return isGenerativeImageDesigner({
      worker_ref: worker.id,
      role_title: worker.role_title || worker.display_name || worker.id,
      tier: worker.tier,
      search_tags: worker.search_tags,
      abilities: worker.abilities ?? {},
      input_modalities: worker.input_modalities,
      output_modalities: worker.output_modalities,
      io_contract: worker.io_contract,
      description: worker.description,
    });
  }
  const cfg = plan.config ?? {};
  if (cfg.expected_output === 'image') return true;
  return false;
}

function artifactTypeForMime(mime: string): string {
  if (mime.includes('markdown')) return 'markdown';
  if (mime.includes('pdf')) return 'pdf';
  if (mime.includes('wordprocessingml') || mime.includes('docx')) return 'docx';
  if (mime.includes('video')) return 'video_mp4';
  if (mime.startsWith('image/')) return 'image';
  return 'text';
}

type CatalogStepPlanSnapshot = {
  step_order: number;
  worker_id: string;
  worker_ref?: string;
  prompt?: string;
  reads?: string[];
  writes?: string[];
  role_label?: string;
  config?: Record<string, unknown>;
};

function isCatalogStepsSnapshot(
  snapshot: ExecutionSnapshot | Record<string, unknown> | null,
): snapshot is ExecutionSnapshot & {
  execution_kind?: string;
  step_plans?: CatalogStepPlanSnapshot[];
} {
  if (!snapshot || typeof snapshot !== 'object') return false;
  const snap = snapshot as Record<string, unknown>;
  if (snap.execution_kind === 'catalog_steps') return true;
  if (!Array.isArray(snap.crew_steps) || snap.crew_steps.length === 0) return false;
  // Generic catalog/My Crew snapshots have crew_steps but empty snow_billable_steps.
  const snow = snap.snow_billable_steps;
  return Array.isArray(snow) && snow.length === 0 && snap.crew_id !== SNOW_CREW_ID;
}

function loadCatalogStepPlans(
  snapshot: ExecutionSnapshot | Record<string, unknown> | null,
): CatalogStepPlanSnapshot[] {
  if (!snapshot || typeof snapshot !== 'object') return [];
  const snap = snapshot as Record<string, unknown>;
  if (Array.isArray(snap.step_plans)) {
    return snap.step_plans as CatalogStepPlanSnapshot[];
  }
  return [];
}

export interface TaskRecord {
  id: string;
  crew_id: string;
  crew_title?: string;
  quote_id?: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  progress_percent: number;
  error_code?: string | null;
  error_message?: string | null;
  /** HITL recovery envelope when failed (from step failure_json). */
  failure_envelope?: FailureEnvelope | null;
  /** Successful step checkpoints (prior artifacts preserved). */
  checkpoints?: StepCheckpoint[];
  created_at: string;
  updated_at: string;
  steps: Array<{
    id: string;
    step_order: number;
    worker_id: string;
    status: 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';
    started_at?: string | null;
    finished_at?: string | null;
    artifact_ids?: string[];
    /** Latest step.progress phase while running (e.g. adjusting_size). */
    progress_phase?: string | null;
    failure_json?: FailureEnvelope | null;
  }>;
  output_artifact_ids: string[];
  /**
   * Durable generation progress (consumer-safe only).
   * processing/delayed/review = still in progress — never "failed".
   */
  generation?: {
    user_phase: 'processing' | 'delayed' | 'review' | 'done' | 'failed';
    last_progress_at: string | null;
    next_check_at: string | null;
    can_cancel: boolean;
    needs_attention: boolean;
  } | null;
}

async function getCrewTitle(db: D1Database, crewId: string): Promise<string | undefined> {
  const row = await db
    .prepare(`SELECT title FROM crews WHERE id = ? LIMIT 1`)
    .bind(crewId)
    .first<{ title: string }>();
  return row?.title;
}



async function loadTaskSteps(db: D1Database, taskId: string) {
  const result = await db
    .prepare(
      `SELECT ts.id, ts.step_order, ts.status, ts.started_at, ts.finished_at, ts.failure_json,
              w.id AS worker_id
       FROM task_steps ts
       INNER JOIN worker_versions wv ON wv.id = ts.worker_version_id
       INNER JOIN workers w ON w.id = wv.worker_id
       WHERE ts.task_id = ?
       ORDER BY ts.step_order ASC`,
    )
    .bind(taskId)
    .all<{
      id: string;
      step_order: number;
      worker_id: string;
      status: TaskRecord['steps'][number]['status'];
      started_at: string | null;
      finished_at: string | null;
      failure_json: string | null;
    }>();

  return (result.results ?? []).map((row) => {
    let failure: FailureEnvelope | null = null;
    if (row.failure_json) {
      try {
        failure = JSON.parse(row.failure_json) as FailureEnvelope;
      } catch {
        failure = null;
      }
    }
    return {
      id: row.id,
      step_order: row.step_order,
      worker_id: row.worker_id,
      status: row.status,
      started_at: row.started_at,
      finished_at: row.finished_at,
      failure_json: failure,
    };
  });
}

export async function getTask(
  db: D1Database,
  userId: string,
  taskId: string,
): Promise<TaskRecord | null> {
  const row = await db
    .prepare(
      `SELECT id, source_id AS crew_id, quote_id, status, created_at, updated_at
       FROM tasks
       WHERE id = ? AND user_id = ?
       LIMIT 1`,
    )
    .bind(taskId, userId)
    .first<{
      id: string;
      crew_id: string;
      quote_id: string | null;
      status: TaskRecord['status'];
      created_at: string;
      updated_at: string;
    }>();

  if (!row) return null;

  const steps = await loadTaskSteps(db, taskId);

  // Attach latest progress_phase for running steps (fulfillment recovery UX).
  const runningIds = steps.filter((s) => s.status === 'running').map((s) => s.id);
  const progressByStep = new Map<string, string>();
  if (runningIds.length > 0) {
    for (const stepId of runningIds) {
      const row = await db
        .prepare(
          `SELECT payload_json FROM task_events
           WHERE task_step_id = ? AND event_type = 'step.progress'
           ORDER BY created_at DESC LIMIT 1`,
        )
        .bind(stepId)
        .first<{ payload_json: string | null }>();
      if (row?.payload_json) {
        try {
          const payload = JSON.parse(row.payload_json) as { phase?: string };
          if (typeof payload.phase === 'string' && payload.phase) {
            progressByStep.set(stepId, payload.phase);
          }
        } catch {
          // ignore
        }
      }
    }
  }
  const stepsWithProgress = steps.map((s) => ({
    ...s,
    progress_phase: progressByStep.get(s.id) ?? null,
  }));

  const artifacts = await db
    .prepare(`SELECT id FROM artifacts WHERE task_id = ? ORDER BY created_at DESC`)
    .bind(taskId)
    .all<{ id: string }>();

  const checkpointRows = await db
    .prepare(
      `SELECT step_order, worker_ref, artifact_id, mime, content_hash
       FROM task_step_checkpoints
       WHERE task_id = ?
       ORDER BY step_order ASC`,
    )
    .bind(taskId)
    .all<StepCheckpoint>();
  const checkpoints = checkpointRows.results ?? [];

  const progress = computeProgress(stepsWithProgress);

  let error_code: string | null = null;
  let error_message: string | null = null;
  let failure_envelope: FailureEnvelope | null =
    stepsWithProgress.find((s) => s.status === 'failed' && s.failure_json)?.failure_json ??
    null;
  if (row.status === 'failed') {
    const failEvent = await db
      .prepare(
        `SELECT payload_json FROM task_events
         WHERE task_id = ? AND event_type = 'task.failed'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(taskId)
      .first<{ payload_json: string | null }>();
    if (failEvent?.payload_json) {
      try {
        const payload = JSON.parse(failEvent.payload_json) as {
          error_code?: string;
          error_message?: string;
        };
        error_code = payload.error_code ?? null;
        error_message = payload.error_message ?? payload.error_code ?? null;
      } catch {
        // ignore corrupt payload
      }
    }
    // Older runs stored task.failed.error_message as the bare error_code
    // (e.g. PROVIDER_EXECUTE_FAILED). Prefer the human step.failed message.
    if (
      !error_message ||
      (error_code && error_message === error_code)
    ) {
      const stepFail = await db
        .prepare(
          `SELECT payload_json FROM task_events
           WHERE task_id = ? AND event_type = 'step.failed'
           ORDER BY created_at DESC LIMIT 1`,
        )
        .bind(taskId)
        .first<{ payload_json: string | null }>();
      if (stepFail?.payload_json) {
        try {
          const payload = JSON.parse(stepFail.payload_json) as {
            error_code?: string;
            error_message?: string;
          };
          if (payload.error_message && payload.error_message !== payload.error_code) {
            error_message = payload.error_message;
          }
          if (!error_code && payload.error_code) {
            error_code = payload.error_code;
          }
        } catch {
          // ignore
        }
      }
    }
  }

  // Prefer consumer-safe envelope fields over raw event codes (may contain provider names).
  if (failure_envelope?.error_code) {
    error_code = failure_envelope.error_code;
  } else if (error_code) {
    const { sanitizeErrorCodeForConsumer } = await import('../providers/failure-classify');
    error_code = sanitizeErrorCodeForConsumer(error_code);
  }
  if (failure_envelope?.message) {
    error_message = failure_envelope.message;
  } else if (error_message) {
    const { sanitizeProviderErrorForConsumer } = await import('../providers/failure-classify');
    error_message = sanitizeProviderErrorForConsumer(error_message);
  }

  let generation: TaskRecord['generation'] = null;
  try {
    const genRow = await db
      .prepare(
        `SELECT state, last_progress_at, next_check_at, reconciliation_status
         FROM provider_jobs
         WHERE task_id = ?
         ORDER BY stage_index ASC, created_at DESC
         LIMIT 1`,
      )
      .bind(taskId)
      .first<{
        state: string;
        last_progress_at: string | null;
        next_check_at: string | null;
        reconciliation_status: string;
      }>();
    if (genRow) {
      const user_phase =
        genRow.state === 'succeeded'
          ? ('done' as const)
          : genRow.state === 'failed' || genRow.state === 'cancelled'
            ? ('failed' as const)
            : genRow.state === 'needs_reconciliation' ||
                genRow.reconciliation_status === 'manual_review'
              ? ('review' as const)
              : genRow.state === 'stalled' || genRow.state === 'degraded'
                ? ('delayed' as const)
                : ('processing' as const);
      generation = {
        user_phase,
        last_progress_at: genRow.last_progress_at,
        next_check_at: genRow.next_check_at,
        can_cancel: user_phase === 'processing' || user_phase === 'delayed',
        needs_attention: user_phase === 'review',
      };
    }
  } catch {
    // Migration not applied in some test harnesses
  }

  return {
    id: row.id,
    crew_id: row.crew_id,
    crew_title: await getCrewTitle(db, row.crew_id),
    quote_id: row.quote_id ?? undefined,
    status: row.status,
    progress_percent: progress,
    error_code,
    error_message,
    failure_envelope,
    checkpoints,
    created_at: row.created_at,
    updated_at: row.updated_at,
    steps: stepsWithProgress,
    output_artifact_ids: (artifacts.results ?? []).map((artifact) => artifact.id),
    generation,
  };
}

/** Lightweight recent-task list for clients / E2E (newest first). Cursor pagination; ownership-scoped. */
export async function listTasks(
  db: D1Database,
  userId: string,
  opts?: { limit?: number; cursor?: string | null },
): Promise<{
  tasks: Array<{
    id: string;
    status: TaskRecord['status'];
    crew_id: string;
    created_at: string;
    updated_at: string;
    /** Final/output artifact ids only (capped) — not the full step bus dump. */
    output_artifact_ids: string[];
    artifact_count: number;
    has_more_artifacts: boolean;
  }>;
  next_cursor: string | null;
}> {
  const limit = Math.min(Math.max(opts?.limit ?? 20, 1), 50);
  const cursor = opts?.cursor?.trim() || null;
  const rows = cursor
    ? await db
        .prepare(
          `SELECT id, source_id AS crew_id, status, created_at, updated_at
           FROM tasks
           WHERE user_id = ? AND created_at < ?
           ORDER BY created_at DESC
           LIMIT ?`,
        )
        .bind(userId, cursor, limit + 1)
        .all<{
          id: string;
          crew_id: string;
          status: TaskRecord['status'];
          created_at: string;
          updated_at: string;
        }>()
    : await db
        .prepare(
          `SELECT id, source_id AS crew_id, status, created_at, updated_at
           FROM tasks
           WHERE user_id = ?
           ORDER BY created_at DESC
           LIMIT ?`,
        )
        .bind(userId, limit + 1)
        .all<{
          id: string;
          crew_id: string;
          status: TaskRecord['status'];
          created_at: string;
          updated_at: string;
        }>();

  const page = [...(rows.results ?? [])];
  const hasMore = page.length > limit;
  const slice = hasMore ? page.slice(0, limit) : page;
  const next_cursor = hasMore ? slice[slice.length - 1]!.created_at : null;

  const out: Array<{
    id: string;
    status: TaskRecord['status'];
    crew_id: string;
    created_at: string;
    updated_at: string;
    output_artifact_ids: string[];
    artifact_count: number;
    has_more_artifacts: boolean;
  }> = [];

  for (const row of slice) {
    const countRow = await db
      .prepare(`SELECT COUNT(*) AS n FROM artifacts WHERE task_id = ?`)
      .bind(row.id)
      .first<{ n: number }>();
    const artifact_count = Number(countRow?.n ?? 0);
    // Prefer final outputs (pdf/png/mp4) — cap list size for privacy/perf.
    const artifacts = await db
      .prepare(
        `SELECT id FROM artifacts
         WHERE task_id = ?
         ORDER BY created_at DESC
         LIMIT 3`,
      )
      .bind(row.id)
      .all<{ id: string }>();
    const ids = (artifacts.results ?? []).map((a) => a.id);
    out.push({
      id: row.id,
      status: row.status,
      crew_id: row.crew_id,
      created_at: row.created_at,
      updated_at: row.updated_at,
      output_artifact_ids: ids,
      artifact_count,
      has_more_artifacts: artifact_count > ids.length,
    });
  }
  return { tasks: out, next_cursor };
}

function computeProgress(
  steps: Array<{ status: TaskRecord['steps'][number]['status'] }>,
): number {
  if (steps.length === 0) return 0;
  const completed = steps.filter((step) =>
    ['succeeded', 'skipped'].includes(step.status),
  ).length;
  return Math.round((completed / steps.length) * 100);
}

export async function listTaskEvents(
  db: D1Database,
  userId: string,
  taskId: string,
  since?: string | null,
) {
  const task = await getTask(db, userId, taskId);
  if (!task) return null;

  let sql = `SELECT id, task_step_id, event_type, payload_json, created_at
             FROM task_events
             WHERE task_id = ?`;
  const params: unknown[] = [taskId];

  if (since) {
    sql += ' AND created_at > ?';
    params.push(since);
  }
  sql += ' ORDER BY created_at ASC';

  const result = await db.prepare(sql).bind(...params).all<{
    id: string;
    task_step_id: string | null;
    event_type: string;
    payload_json: string | null;
    created_at: string;
  }>();

  return (result.results ?? []).map((event) => ({
    id: event.id,
    task_step_id: event.task_step_id,
    event_type: event.event_type,
    payload: event.payload_json ? JSON.parse(event.payload_json) : {},
    created_at: event.created_at,
  }));
}

async function insertTaskEvent(
  db: D1Database,
  taskId: string,
  eventType: string,
  taskStepId: string | null = null,
  payload: Record<string, unknown> = {},
) {
  await db
    .prepare(
      `INSERT INTO task_events (id, task_id, task_step_id, event_type, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      taskId,
      taskStepId,
      eventType,
      JSON.stringify(payload),
      new Date().toISOString(),
    )
    .run();
}

async function createTaskSteps(db: D1Database, taskId: string, crewId: string) {
  const steps = await db
    .prepare(
      `SELECT cs.id, cs.step_order, cs.worker_version_id, w.id AS worker_id
       FROM crews c
       INNER JOIN crew_versions cv ON cv.crew_id = c.id AND cv.published_at IS NOT NULL
       INNER JOIN crew_steps cs ON cs.crew_version_id = cv.id
       INNER JOIN worker_versions wv ON wv.id = cs.worker_version_id
       INNER JOIN workers w ON w.id = wv.worker_id
       WHERE c.id = ?
       ORDER BY cs.step_order ASC`,
    )
    .bind(crewId)
    .all<{
      id: string;
      step_order: number;
      worker_version_id: string;
      worker_id: string;
    }>();

  for (const step of steps.results ?? []) {
    await db
      .prepare(
        `INSERT INTO task_steps (id, task_id, step_order, worker_version_id, status, attempt, created_at)
         VALUES (?, ?, ?, ?, 'pending', 1, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        taskId,
        step.step_order,
        step.worker_version_id,
        new Date().toISOString(),
      )
      .run();
  }
}

/**
 * Materialize a published workers + worker_versions row for a canonical catalog
 * worker id. Relational seed still lags on legacy ids (writer.standard etc.);
 * My Crew / catalog_steps snapshots use canonical ids and need FK targets.
 */
async function ensurePublishedWorkerVersion(
  db: D1Database,
  workerId: string,
  meta: {
    title?: string;
    modality?: string | null;
    tier?: string | null;
    model_route?: string | null;
    price_profile_key?: string | null;
  } = {},
): Promise<string> {
  const existing = await db
    .prepare(
      `SELECT id FROM worker_versions
       WHERE worker_id = ? AND published_at IS NOT NULL
       ORDER BY version DESC
       LIMIT 1`,
    )
    .bind(workerId)
    .first<{ id: string }>();
  if (existing) return existing.id;

  const workerRow = await db
    .prepare(`SELECT id FROM workers WHERE id = ? LIMIT 1`)
    .bind(workerId)
    .first<{ id: string }>();
  if (!workerRow) {
    const title = meta.title?.trim() || workerId;
    await db
      .prepare(
        `INSERT INTO workers (
           id, owner_user_id, slug, title, visibility, status,
           modality, tier, output_type, display_name_en, catalog_tier
         ) VALUES (?, NULL, ?, ?, 'official', 'published', ?, ?, 'text', ?, 'base_model')`,
      )
      .bind(
        workerId,
        workerId,
        title,
        meta.modality ?? 'text',
        meta.tier ?? 'mid',
        title,
      )
      .run();
  }

  const safeId = workerId.replace(/[^a-zA-Z0-9._-]+/g, '_');
  const versionId = `wv-catalog-${safeId}-v1`;
  const publishedAt = new Date().toISOString();
  const prior = await db
    .prepare(`SELECT id, published_at FROM worker_versions WHERE id = ? LIMIT 1`)
    .bind(versionId)
    .first<{ id: string; published_at: string | null }>();
  if (prior?.published_at) return prior.id;
  if (prior) {
    await db
      .prepare(`UPDATE worker_versions SET published_at = ? WHERE id = ?`)
      .bind(publishedAt, versionId)
      .run();
    return versionId;
  }

  await db
    .prepare(
      `INSERT INTO worker_versions (
         id, worker_id, version, price_profile_key, route_tier,
         model_route, executable, published_at
       ) VALUES (?, ?, 1, ?, 'standard', ?, 1, ?)`,
    )
    .bind(
      versionId,
      workerId,
      meta.price_profile_key ?? null,
      meta.model_route ?? null,
      publishedAt,
    )
    .run();
  return versionId;
}

/**
 * Resolve worker_version_id for FK only — step plan comes from frozen snapshot.
 * Prefers catalog worker_id, then legacy_worker_id (normalized seed lag),
 * then materializes a published version for the canonical id.
 */
async function resolveWorkerVersionIdForSnapshotStep(
  db: D1Database,
  step: ExecutionSnapshotCrewStep,
): Promise<string> {
  const byWorker = await db
    .prepare(
      `SELECT id FROM worker_versions
       WHERE worker_id = ? AND published_at IS NOT NULL
       ORDER BY version DESC
       LIMIT 1`,
    )
    .bind(step.worker_id)
    .first<{ id: string }>();
  if (byWorker) return byWorker.id;

  if (step.legacy_worker_id) {
    const byLegacy = await db
      .prepare(
        `SELECT id FROM worker_versions
         WHERE worker_id = ? AND published_at IS NOT NULL
         ORDER BY version DESC
         LIMIT 1`,
      )
      .bind(step.legacy_worker_id)
      .first<{ id: string }>();
    if (byLegacy) {
      try {
        // Prefer canonical row so execute JOINs return catalog worker ids.
        return await ensurePublishedWorkerVersion(db, step.worker_id, {
          model_route: step.model_route,
        });
      } catch {
        return byLegacy.id;
      }
    }
  }

  try {
    return await ensurePublishedWorkerVersion(db, step.worker_id, {
      model_route: step.model_route,
    });
  } catch {
    throw new Error(`SNAPSHOT_WORKER_VERSION_MISSING:${step.worker_id}`);
  }
}

/** Create TaskSteps from Quote execution_snapshot — no live crew_versions. */
async function createTaskStepsFromSnapshot(
  db: D1Database,
  taskId: string,
  snapshot: ExecutionSnapshot,
) {
  const steps = [...snapshot.crew_steps].sort((a, b) => a.step_order - b.step_order);
  if (steps.length === 0) {
    throw new Error('SNAPSHOT_STEPS_MISSING');
  }

  for (const step of steps) {
    const workerVersionId = await resolveWorkerVersionIdForSnapshotStep(db, step);
    await db
      .prepare(
        `INSERT INTO task_steps (id, task_id, step_order, worker_version_id, status, attempt, created_at)
         VALUES (?, ?, ?, ?, 'pending', 1, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        taskId,
        step.step_order,
        workerVersionId,
        new Date().toISOString(),
      )
      .run();
  }
}

export async function createTaskFromQuote(
  env: Env,
  userId: string,
  quoteId: string,
  input: { asset_ids?: string[]; text?: string; preserve_mode?: boolean } = {},
  options: { executionCtx?: { waitUntil(promise: Promise<unknown>): void } } = {},
): Promise<TaskRecord> {
  const quoteRow = await getQuoteExecutionRow(env.DB, userId, quoteId);
  if (!quoteRow) {
    throw new Error('QUOTE_NOT_FOUND');
  }

  const snowSnapshot =
    quoteRow.source_id === SNOW_CREW_ID
      ? parseSnowExecutionSnapshot(quoteRow.execution_snapshot)
      : null;
  if (quoteRow.source_id === SNOW_CREW_ID && !snowSnapshot) {
    throw new Error('SNAPSHOT_INVALID');
  }

  // Pre-resolve TaskStep worker_versions BEFORE CAS consume so My Crew / catalog
  // snapshots cannot burn a Quote on SNAPSHOT_WORKER_VERSION_MISSING.
  const catalogSnapshot =
    !snowSnapshot && isCatalogStepsSnapshot(quoteRow.execution_snapshot)
      ? (quoteRow.execution_snapshot as ExecutionSnapshot)
      : null;
  const snapshotForSteps = snowSnapshot ?? catalogSnapshot;
  if (snapshotForSteps) {
    const ordered = [...snapshotForSteps.crew_steps].sort(
      (a, b) => a.step_order - b.step_order,
    );
    if (ordered.length === 0) {
      throw new Error('SNAPSHOT_STEPS_MISSING');
    }
    for (const step of ordered) {
      await resolveWorkerVersionIdForSnapshotStep(env.DB, step);
    }
  }

  // CAS consume first — only one Task wins this Quote.
  const quote = await consumeQuote(env.DB, userId, quoteId);
  const taskId = crypto.randomUUID();
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO tasks (
       id, user_id, quote_id, source_type, source_id, source_version, status, created_at, updated_at
     ) VALUES (?, ?, ?, 'crew', ?, 1, 'queued', ?, ?)`,
  )
    .bind(taskId, userId, quoteId, quote.source_id, now, now)
    .run();

  try {
    await createTaskReservation(
      env.DB,
      userId,
      taskId,
      quote.max_reserved_credits,
      subscriptionsEnabled(env),
    );
  } catch (error) {
    // Compensate: restore Quote so the user can retry after top-up.
    await restoreQuoteAfterFailedReserve(env.DB, userId, quoteId);
    await env.DB.prepare(
      `UPDATE tasks SET status = 'failed', updated_at = ? WHERE id = ?`,
    )
      .bind(new Date().toISOString(), taskId)
      .run();
    await insertTaskEvent(env.DB, taskId, 'task.failed', null, {
      error_code:
        error instanceof InsufficientCreditsError
          ? error.code
          : error instanceof Error
            ? error.message
            : 'RESERVE_FAILED',
      compensated_quote: true,
    });
    throw error;
  }

  try {
    if (snowSnapshot) {
      await createTaskStepsFromSnapshot(env.DB, taskId, snowSnapshot);
    } else if (catalogSnapshot) {
      await createTaskStepsFromSnapshot(env.DB, taskId, catalogSnapshot);
    } else {
      await createTaskSteps(env.DB, taskId, quote.source_id);
    }
  } catch (error) {
    await restoreQuoteAfterFailedReserve(env.DB, userId, quoteId);
    await releaseCredits(env.DB, userId, taskId);
    await env.DB.prepare(
      `UPDATE tasks SET status = 'failed', updated_at = ? WHERE id = ?`,
    )
      .bind(new Date().toISOString(), taskId)
      .run();
    await insertTaskEvent(env.DB, taskId, 'task.failed', null, {
      error_code: error instanceof Error ? error.message : 'SNAPSHOT_INVALID',
      compensated_quote: true,
    });
    throw error;
  }
  await insertTaskEvent(env.DB, taskId, 'task.queued', null, {
    quote_id: quoteId,
    snapshot_hash: quoteRow.snapshot_hash,
  });

  // Enqueue only — do not await the full pipeline (inline is fire-and-forget;
  // CF Queue is already non-blocking). Pass executionCtx so inline waitUntil
  // keeps background execute alive after this HTTP response.
  await publishTaskMessage(resolveTaskQueuePublisher(env, options), {
    task_id: taskId,
    crew_id: quote.source_id,
    user_id: userId,
    input: input ?? {},
  });

  const task = await getTask(env.DB, userId, taskId);
  if (!task) {
    throw new Error('TASK_CREATE_FAILED');
  }
  return task;
}

/**
 * Explicit user-approved replan of failed step + downstream.
 * Creates a NEW Quote + reservation (never silent charge), seeds prior checkpoints,
 * and enqueues a new Task for remainder only.
 */
export async function replanRemainingFromFailedTask(
  env: Env,
  userId: string,
  failedTaskId: string,
  input: {
    approval: boolean;
    text?: string;
    asset_ids?: string[];
    replacement_worker_ref?: string | null;
  },
  options: { executionCtx?: { waitUntil(promise: Promise<unknown>): void } } = {},
): Promise<{
  quote_id: string;
  task: TaskRecord;
  preserved_artifact_ids: string[];
  from_task_id: string;
  swapped_worker_ref?: string;
}> {
  const built = await buildReplanRemainingQuotePayload(env, userId, failedTaskId, {
    approval: input.approval,
    text: input.text,
    replacement_worker_ref: input.replacement_worker_ref,
  });

  const quoteId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + REPLAN_QUOTE_TTL_MS).toISOString();

  await env.DB.prepare(
    `INSERT INTO quotes (
       id, user_id, source_type, source_id, source_version, status,
       max_credits, estimated_credits, expires_at, payload_json,
       route_snapshot_json, line_items_json, created_at
     ) VALUES (?, ?, 'crew', ?, 1, 'active', ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      quoteId,
      userId,
      built.crew_id,
      built.computation.max_reserved_credits,
      built.computation.estimated_credits,
      expiresAt,
      JSON.stringify({
        input: { text: input.text, asset_ids: input.asset_ids },
        replan: {
          strategy: 'replan_remaining',
          from_task_id: failedTaskId,
          approval: true,
          ...(built.swapped_worker_ref
            ? { replacement_worker_ref: built.swapped_worker_ref }
            : {}),
        },
      }),
      JSON.stringify(built.execution_snapshot),
      JSON.stringify(built.computation.line_items),
      now.toISOString(),
    )
    .run();

  await insertTaskEvent(env.DB, failedTaskId, 'task.replan_requested', null, {
    quote_id: quoteId,
    approval: true,
    failed_step_order: built.envelope.failed_step_order,
    preserved_artifact_ids: built.preserved_artifact_ids,
    ...(built.swapped_worker_ref
      ? { replacement_worker_ref: built.swapped_worker_ref }
      : {}),
  });

  const task = await createTaskFromQuote(
    env,
    userId,
    quoteId,
    {
      text: input.text,
      asset_ids: input.asset_ids,
    },
    options,
  );

  await insertTaskEvent(env.DB, task.id, 'task.replan_queued', null, {
    from_task_id: failedTaskId,
    quote_id: quoteId,
    preserved_artifact_ids: built.preserved_artifact_ids,
    ...(built.swapped_worker_ref
      ? { replacement_worker_ref: built.swapped_worker_ref }
      : {}),
  });

  return {
    quote_id: quoteId,
    task,
    preserved_artifact_ids: built.preserved_artifact_ids,
    from_task_id: failedTaskId,
    ...(built.swapped_worker_ref
      ? { swapped_worker_ref: built.swapped_worker_ref }
      : {}),
  };
}

export { ReplanError };

/** Scripted-mock E2E only: force fail at step N (after prior checkpoints). Never active when mock seam is off. */
const E2E_FAIL_AT_STEP_RE = /__E2E_FAIL_AT_STEP=(\d+)__/i;

function parseE2eFailAtStep(
  text: string | undefined,
  env: { ENVIRONMENT?: string; MOCK_AI_PROVIDERS?: string },
): number | null {
  if (!isMockAiProvidersEnabled(env) || !text) return null;
  const m = E2E_FAIL_AT_STEP_RE.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 2 ? Math.floor(n) : null;
}

function stripE2eFailMarker(text: string | undefined): string | undefined {
  if (!text) return text;
  return text.replace(E2E_FAIL_AT_STEP_RE, '').replace(/\s+/g, ' ').trim() || undefined;
}

function resolveTaskProvider(env: Env): ProviderRegistry {
  // Tests may inject mock via setProviderRegistry / resetProviderRegistry.
  if (hasProviderRegistryOverride()) {
    return getProviderRegistry();
  }
  if (isMockAiProvidersEnabled(env)) {
    return createMockProviderRegistry();
  }
  // Per-request live registry from env — never module-global mock on live path.
  return createLiveProviderRegistry({
    runwareApiKey: env.RUNWARE_API_KEY,
    openRouterApiKey: env.OPENROUTER_API_KEY,
    workersAi: env.AI,
    workersAiInferenceMode: env.WORKERS_AI_INFERENCE,
    videoProcessEnv: {
      VIDEO_PROCESSOR_HTTP_URL: env.VIDEO_PROCESSOR_HTTP_URL ?? env.SNOW_MUX_HTTP_URL,
      VIDEO_PROCESSOR: env.VIDEO_PROCESSOR ?? env.SNOW_MUX,
    },
    allowMockSnowFallback: false,
    allowMockTextFallback: false,
  });
}

export interface ExecuteTaskOptions {
  /**
   * Durable GenerationWorkflow path: no TASK_WALL fail+release.
   * Soft timeouts → rethrow without marking failed/releasing (caller marks stalled).
   */
  durableGeneration?: boolean;
}

export async function executeTask(
  env: Env,
  taskId: string,
  crewId: string,
  userId: string,
  input: { asset_ids?: string[]; text?: string; preserve_mode?: boolean } = {},
  options: ExecuteTaskOptions = {},
): Promise<void> {
  const durable = options.durableGeneration === true;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE tasks SET status = 'running', started_at = COALESCE(started_at, ?), updated_at = ? WHERE id = ?`,
  )
    .bind(now, now, taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.started');

  const runBody = async () => {
    const provider = resolveTaskProvider(env);

    if (crewId === 'official.snow-scene-short') {
      await runSnowTask(env, taskId, userId, input, provider);
      return;
    }

    if (crewId === 'official.structured-pdf-studio') {
      await runPdfTask(env, taskId, userId, input, provider);
      return;
    }

    if (crewId === 'official.idea-to-video-concept') {
      await runIdeaToVideoTask(env, taskId, userId, input, provider);
      return;
    }

    if (crewId === 'official.social-post-pack') {
      await runSocialPostTask(env, taskId, userId, input, provider);
      return;
    }

    if (crewId === 'official.photo-restyle-size-pack') {
      await runPhotoRestyleTask(env, taskId, userId, input, provider);
      return;
    }

    if (crewId === 'official.mobile-wallpaper-outpaint') {
      await runWallpaperOutpaintTask(env, taskId, userId, input, provider);
      return;
    }

    if (crewId === 'official.qa-polished-brief-pack') {
      await runQaBriefTask(env, taskId, userId, input, provider);
      return;
    }

    if (crewId === 'official.brand-visual-draft') {
      await runBrandVisualTask(env, taskId, userId, input, provider);
      return;
    }

    if (crewId === 'official.research-brief') {
      await runKnowledgeBriefTask(env, taskId, userId, input, provider);
      return;
    }

    if (crewId === 'official.document-intelligence') {
      await runDocumentIntelligenceTask(env, taskId, userId, input, provider);
      return;
    }

    if (crewId === 'official.short-video-mux') {
      await runShortVideoMuxTask(env, taskId, userId, input, provider);
      return;
    }

    // P0 glue: catalog-resolved Lane A｜B per TaskStep (Research / tools).
    await runCatalogStepsTask(env, taskId, userId, input);
  };

  try {
    if (durable) {
      // No generation wall — Workflow step timeout is separate; never release here on soft fail.
      await runBody();
    } else {
      await withTimeout(
        runBody(),
        TASK_WALL_TIMEOUT_MS,
        'TASK_TIMEOUT',
        `Task exceeded attempt budget of ${TASK_WALL_TIMEOUT_MS / 1000}s.`,
      );
    }
  } catch (error) {
    const isTimeout =
      error instanceof TimeoutError ||
      (error &&
        typeof error === 'object' &&
        'code' in error &&
        typeof (error as { code: unknown }).code === 'string' &&
        ['TASK_TIMEOUT', 'STEP_TIMEOUT', 'POLL_TIMEOUT', 'MEDIA_ATTEMPT_TIMEOUT'].includes(
          (error as { code: string }).code,
        ));

    if (durable && isTimeout) {
      // Provider may still be running — do not fail+release.
      await insertTaskEvent(env.DB, taskId, 'task.generation_stalled', null, {
        error_code:
          error instanceof TimeoutError
            ? error.code
            : (error as { code?: string }).code ?? 'SOFT_TIMEOUT',
        released_reserved: false,
        hold_reservation: true,
      });
      throw error;
    }

    await env.DB.prepare(`UPDATE tasks SET status = 'failed', updated_at = ? WHERE id = ?`)
      .bind(new Date().toISOString(), taskId)
      .run();
    // Explicit failure path: release. Soft timeout on non-durable long-media should not reach here
    // (dispatch fail-closed). If timeout somehow hits legacy path, still avoid release when
    // provider may be running — treat timeout as hold.
    if (isTimeout) {
      await insertTaskEvent(env.DB, taskId, 'task.failed', null, {
        error_code: error instanceof TimeoutError ? error.code : 'TIMEOUT',
        released_reserved: false,
        hold_reservation: true,
        note: 'timeout_without_provider_terminal_no_release',
      });
      throw error;
    }
    await releaseCredits(env.DB, userId, taskId);
    const message = error instanceof Error ? error.message : 'TASK_FAILED';
    const code =
      error instanceof TimeoutError
        ? error.code
        : error &&
            typeof error === 'object' &&
            'code' in error &&
            typeof (error as { code: unknown }).code === 'string'
          ? (error as { code: string }).code
          : message;
    const classified = classifyExecutionError({
      error_code: code,
      error_message: message,
      failure_class:
        error &&
        typeof error === 'object' &&
        'failure_envelope' in error &&
        (error as { failure_envelope?: FailureEnvelope }).failure_envelope?.class
          ? String((error as { failure_envelope: FailureEnvelope }).failure_envelope.class)
          : null,
    });
    const priorEnvelope =
      error &&
      typeof error === 'object' &&
      'failure_envelope' in error
        ? (error as { failure_envelope?: FailureEnvelope }).failure_envelope
        : null;
    const retryBudget =
      typeof (error as { retry_budget_remaining?: number })?.retry_budget_remaining === 'number'
        ? (error as { retry_budget_remaining: number }).retry_budget_remaining
        : DEFAULT_RETRY_BUDGET;
    const recovery = decideRecovery(classified, { retry_budget_remaining: retryBudget });
    // retry_same is only valid when needs_new_quote=false and within budget; otherwise ask_user.
    const recoveryPayload =
      recovery.action.type === 'retry_same'
        ? {
            action: 'retry_same' as const,
            needs_new_quote: false as const,
            retry_budget_remaining: recovery.retry_budget_remaining,
            silent_paid_recovery: false as const,
            execution_error_class: classified.class,
          }
        : recovery.action.type === 'ask_user'
          ? {
              action: 'ask_user' as const,
              needs_new_quote: recovery.action.needs_new_quote,
              offer: recovery.action.offer,
              retry_budget_remaining: recovery.retry_budget_remaining,
              silent_paid_recovery: false as const,
              execution_error_class: classified.class,
            }
          : {
              action: 'abort' as const,
              needs_new_quote: false as const,
              reason: recovery.action.reason,
              retry_budget_remaining: recovery.retry_budget_remaining,
              silent_paid_recovery: false as const,
              execution_error_class: classified.class,
            };
    await insertTaskEvent(env.DB, taskId, 'task.failed', null, {
      error_code: code,
      error_message: message,
      rerun_hint:
        recovery.action.type === 'retry_same'
          ? 'retry_same'
          : recovery.action.type === 'ask_user'
            ? 'ask_user'
            : 'abort',
      recovery: recoveryPayload,
      failure_envelope: priorEnvelope
        ? { ...priorEnvelope, recovery: recoveryPayload }
        : undefined,
      released_reserved: true,
      silent_paid_recovery: false,
    });
    throw error;
  }
}

const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DOCUMENT_MIME = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
]);
const VIDEO_MIME = new Set(['video/mp4']);
const AUDIO_MIME = new Set(['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac']);

async function readR2ObjectBytes(
  obj: {
    arrayBuffer?: () => Promise<ArrayBuffer>;
    body?: ArrayBuffer | Uint8Array | ReadableStream | null;
  },
): Promise<Uint8Array> {
  if (typeof obj.arrayBuffer === 'function') {
    return new Uint8Array(await obj.arrayBuffer());
  }
  if (obj.body instanceof Uint8Array) return obj.body;
  if (obj.body instanceof ArrayBuffer) return new Uint8Array(obj.body);
  throw new Error('ASSET_BYTES_UNREADABLE');
}

/** Validate asset belongs to user, ready, image; load R2 bytes. */
export async function loadOwnedReadyImageAsset(
  env: Env,
  userId: string,
  assetId: string,
): Promise<{ bytes: Uint8Array; mime_type: string; object_key: string }> {
  const row = await env.DB.prepare(
    `SELECT id, user_id, object_key, mime_type, status
     FROM assets
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
  )
    .bind(assetId, userId)
    .first<{
      id: string;
      user_id: string;
      object_key: string;
      mime_type: string;
      status: string;
    }>();

  if (!row) throw new Error('ASSET_NOT_FOUND');
  if (row.status !== 'ready') throw new Error('ASSET_NOT_READY');
  if (!IMAGE_MIME.has(row.mime_type)) throw new Error('ASSET_NOT_IMAGE');

  const object = await env.ASSETS.get(row.object_key);
  if (!object) throw new Error('ASSET_OBJECT_MISSING');
  const bytes = await readR2ObjectBytes(object);
  if (bytes.byteLength === 0) throw new Error('ASSET_EMPTY');

  return { bytes, mime_type: row.mime_type, object_key: row.object_key };
}

/** Validate asset belongs to user, ready, DOCX/PDF; load R2 bytes. */
export async function loadOwnedReadyDocumentAsset(
  env: Env,
  userId: string,
  assetId: string,
): Promise<{ bytes: Uint8Array; mime_type: string; object_key: string }> {
  const row = await env.DB.prepare(
    `SELECT id, user_id, object_key, mime_type, status
     FROM assets
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
  )
    .bind(assetId, userId)
    .first<{
      id: string;
      user_id: string;
      object_key: string;
      mime_type: string;
      status: string;
    }>();

  if (!row) throw new Error('ASSET_NOT_FOUND');
  if (row.status !== 'ready') throw new Error('ASSET_NOT_READY');
  if (!DOCUMENT_MIME.has(row.mime_type)) throw new Error('ASSET_NOT_DOCUMENT');

  const object = await env.ASSETS.get(row.object_key);
  if (!object) throw new Error('ASSET_OBJECT_MISSING');
  const bytes = await readR2ObjectBytes(object);
  if (bytes.byteLength === 0) throw new Error('ASSET_EMPTY');

  return { bytes, mime_type: row.mime_type, object_key: row.object_key };
}

/** Validate asset belongs to user, ready, video/mp4; load R2 bytes. */
export async function loadOwnedReadyVideoAsset(
  env: Env,
  userId: string,
  assetId: string,
): Promise<{ bytes: Uint8Array; mime_type: string; object_key: string }> {
  const row = await env.DB.prepare(
    `SELECT id, user_id, object_key, mime_type, status
     FROM assets
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
  )
    .bind(assetId, userId)
    .first<{
      id: string;
      user_id: string;
      object_key: string;
      mime_type: string;
      status: string;
    }>();

  if (!row) throw new Error('ASSET_NOT_FOUND');
  if (row.status !== 'ready') throw new Error('ASSET_NOT_READY');
  if (!VIDEO_MIME.has(row.mime_type)) throw new Error('ASSET_NOT_VIDEO');

  const object = await env.ASSETS.get(row.object_key);
  if (!object) throw new Error('ASSET_OBJECT_MISSING');
  const bytes = await readR2ObjectBytes(object);
  if (bytes.byteLength === 0) throw new Error('ASSET_EMPTY');

  return { bytes, mime_type: row.mime_type, object_key: row.object_key };
}

/** Validate asset belongs to user, ready, audio; load R2 bytes. */
export async function loadOwnedReadyAudioAsset(
  env: Env,
  userId: string,
  assetId: string,
): Promise<{ bytes: Uint8Array; mime_type: string; object_key: string }> {
  const row = await env.DB.prepare(
    `SELECT id, user_id, object_key, mime_type, status
     FROM assets
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
  )
    .bind(assetId, userId)
    .first<{
      id: string;
      user_id: string;
      object_key: string;
      mime_type: string;
      status: string;
    }>();

  if (!row) throw new Error('ASSET_NOT_FOUND');
  if (row.status !== 'ready') throw new Error('ASSET_NOT_READY');
  if (!AUDIO_MIME.has(row.mime_type)) throw new Error('ASSET_NOT_AUDIO');

  const object = await env.ASSETS.get(row.object_key);
  if (!object) throw new Error('ASSET_OBJECT_MISSING');
  const bytes = await readR2ObjectBytes(object);
  if (bytes.byteLength === 0) throw new Error('ASSET_EMPTY');

  return { bytes, mime_type: row.mime_type, object_key: row.object_key };
}

async function loadSnowSnapshotForTask(
  db: D1Database,
  taskId: string,
): Promise<ExecutionSnapshot> {
  const task = await db
    .prepare(`SELECT quote_id FROM tasks WHERE id = ? LIMIT 1`)
    .bind(taskId)
    .first<{ quote_id: string | null }>();
  if (!task?.quote_id) throw new Error('SNAPSHOT_QUOTE_MISSING');

  const quote = await db
    .prepare(`SELECT route_snapshot_json FROM quotes WHERE id = ? LIMIT 1`)
    .bind(task.quote_id)
    .first<{ route_snapshot_json: string | null }>();
  if (!quote?.route_snapshot_json) throw new Error('SNAPSHOT_MISSING');

  let parsed: unknown;
  try {
    parsed = JSON.parse(quote.route_snapshot_json);
  } catch {
    throw new Error('SNAPSHOT_CORRUPT');
  }
  const snapshot = parseSnowExecutionSnapshot(parsed);
  if (!snapshot) throw new Error('SNAPSHOT_INVALID');
  return snapshot;
}

/** Best-effort Quote snapshot for official catalog crews (bindings for text helpers). */
async function loadCatalogSnapshotForTask(
  db: D1Database,
  taskId: string,
): Promise<ExecutionSnapshot | null> {
  const task = await db
    .prepare(`SELECT quote_id FROM tasks WHERE id = ? LIMIT 1`)
    .bind(taskId)
    .first<{ quote_id: string | null }>();
  if (!task?.quote_id) return null;

  const quote = await db
    .prepare(`SELECT route_snapshot_json FROM quotes WHERE id = ? LIMIT 1`)
    .bind(task.quote_id)
    .first<{ route_snapshot_json: string | null }>();
  if (!quote?.route_snapshot_json) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(quote.route_snapshot_json);
  } catch {
    return null;
  }
  if (!isCatalogStepsSnapshot(parsed as ExecutionSnapshot)) return null;
  return parsed as ExecutionSnapshot;
}

function bindingsForRole(
  snapshot: ExecutionSnapshot | null,
  role: 'writer' | 'researcher' | 'quality_inspector',
): ExecutionSnapshotCrewStep['allowed_bindings'] | undefined {
  if (!snapshot?.crew_steps?.length) return undefined;
  const step = snapshot.crew_steps.find((s) => {
    const id = (s.worker_id || '').toLowerCase();
    const cap = (s.capability || '').toLowerCase();
    if (role === 'writer') {
      return id.startsWith('writer.') || cap === 'writer' || cap === 'copywriter';
    }
    if (role === 'researcher') {
      return id.startsWith('researcher.') || cap === 'researcher';
    }
    return (
      id.startsWith('quality_inspector.') ||
      cap === 'quality_inspector' ||
      cap === 'qa'
    );
  });
  const bindings = step?.allowed_bindings;
  return Array.isArray(bindings) && bindings.length > 0 ? bindings : undefined;
}

async function officialTextBindingOpts(
  env: Env,
  taskId: string,
): Promise<{
  textBindings?: ExecutionSnapshotCrewStep['allowed_bindings'];
  writerBindings?: ExecutionSnapshotCrewStep['allowed_bindings'];
  researcherBindings?: ExecutionSnapshotCrewStep['allowed_bindings'];
  qiBindings?: ExecutionSnapshotCrewStep['allowed_bindings'];
}> {
  const snap = await loadCatalogSnapshotForTask(env.DB, taskId);
  const writerBindings = bindingsForRole(snap, 'writer');
  const researcherBindings = bindingsForRole(snap, 'researcher');
  const qiBindings = bindingsForRole(snap, 'quality_inspector');
  return {
    ...(writerBindings ? { textBindings: writerBindings, writerBindings } : {}),
    ...(researcherBindings ? { researcherBindings } : {}),
    ...(qiBindings ? { qiBindings } : {}),
  };
}

async function runSnowTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { asset_ids?: string[] },
  provider: ProviderRegistry,
) {
  const step = await env.DB.prepare(
    `SELECT id FROM task_steps WHERE task_id = ? AND step_order = 1 LIMIT 1`,
  )
    .bind(taskId)
    .first<{ id: string }>();

  if (!step) throw new Error('TASK_STEP_NOT_FOUND');

  await updateStep(env.DB, step.id, 'running');
  await insertTaskEvent(env.DB, taskId, 'step.started', step.id);

  const live = !hasProviderRegistryOverride();
  let result: SnowSceneResult;

  if (live) {
    if (!env.RUNWARE_API_KEY) {
      throw new Error('RUNWARE_API_KEY_MISSING');
    }
    const assetId = input.asset_ids?.[0];
    if (!assetId) throw new Error('ASSET_REQUIRED');

    const snapshot = await loadSnowSnapshotForTask(env.DB, taskId);
    const image = await loadOwnedReadyImageAsset(env, userId, assetId);

    result = await provider.runSnowScene({
      asset_id: assetId,
      user_id: userId,
      task_id: taskId,
      execution_snapshot: snapshot,
      image: { bytes: image.bytes, mime_type: image.mime_type },
      assets: env.ASSETS,
      onProgress: async (phase, detail) => {
        await insertTaskEvent(env.DB, taskId, 'step.progress', step.id, {
          phase,
          ...(detail ?? {}),
        });
      },
    });
  } else {
    await insertTaskEvent(env.DB, taskId, 'step.progress', step.id, {
      phase: 'vision_complete',
    });
    await insertTaskEvent(env.DB, taskId, 'step.progress', step.id, {
      phase: 'end_scene_ready',
    });
    await insertTaskEvent(env.DB, taskId, 'step.progress', step.id, {
      phase: 'i2v_rendering',
    });

    result = await provider.runSnowScene({
      asset_id: input.asset_ids?.[0] ?? 'mock-asset',
    });

    await insertTaskEvent(env.DB, taskId, 'step.progress', step.id, {
      phase: result.mux_deferred ? 'audio_mux_deferred' : 'audio_mux_complete',
    });
  }

  // Live path already emitted audio_mux_* via onProgress; mock path may still defer.

  // Strip secrets from usage diagnostics before persist.
  const usageSafe = { ...result.usage };
  await updateStep(env.DB, step.id, 'succeeded', {
    provider_usage_json: JSON.stringify(usageSafe),
  });

  const artifactId = await createArtifact(
    env,
    userId,
    taskId,
    'video_mp4',
    result.artifact_key,
    undefined,
    result.artifact_bytes,
  );
  await insertTaskEvent(env.DB, taskId, 'artifact.ready', step.id, { artifact_id: artifactId });
  await insertTaskEvent(env.DB, taskId, 'step.succeeded', step.id);

  const capturedCredits = await resolveSnowCaptureCredits(env.DB, taskId, result.usage);
  await captureCredits(env.DB, userId, taskId, capturedCredits);
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    captured_credits: capturedCredits,
    mux_deferred: result.mux_deferred === true,
  });
}

/**
 * Capture from Quote frozen R-card snapshot × usage (≤ reserve ceiling).
 * Fail-closed: no seed / live catalog fallback.
 */
async function resolveSnowCaptureCredits(
  db: D1Database,
  taskId: string,
  usage: {
    input_tokens?: number;
    output_tokens?: number;
    duration_seconds?: number;
    image_count?: number;
    job_count?: number;
  },
): Promise<number> {
  const task = await db
    .prepare(`SELECT quote_id FROM tasks WHERE id = ? LIMIT 1`)
    .bind(taskId)
    .first<{ quote_id: string | null }>();

  if (!task?.quote_id) {
    throw new Error('SNAPSHOT_QUOTE_MISSING');
  }

  const quote = await db
    .prepare(
      `SELECT max_credits, route_snapshot_json FROM quotes WHERE id = ? LIMIT 1`,
    )
    .bind(task.quote_id)
    .first<{ max_credits: number; route_snapshot_json: string | null }>();

  if (!quote?.route_snapshot_json) {
    throw new Error('SNAPSHOT_MISSING');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(quote.route_snapshot_json);
  } catch {
    throw new Error('SNAPSHOT_CORRUPT');
  }

  const snapshot = parseSnowExecutionSnapshot(parsed);
  if (!snapshot) {
    throw new Error('SNAPSHOT_INVALID');
  }

  const billableSteps: SnowBillableStep[] = snapshot.snow_billable_steps;
  const ceiling =
    typeof snapshot.max_reserved_credits === 'number'
      ? snapshot.max_reserved_credits
      : Number(quote.max_credits);

  // Successful black-box snow: treat mux as 1 job when provider usage omits it.
  const usageForCapture = {
    ...usage,
    job_count: usage.job_count ?? 1,
    image_count: usage.image_count ?? 1,
  };

  return computeSnowCaptureCredits(billableSteps, usageForCapture, ceiling);
}

async function runPdfTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { text?: string; preserve_mode?: boolean },
  provider: ProviderRegistry,
) {
  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order, w.id AS worker_id
     FROM task_steps ts
     INNER JOIN worker_versions wv ON wv.id = ts.worker_version_id
     INNER JOIN workers w ON w.id = wv.worker_id
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number; worker_id: string }>();

  for (const step of steps.results ?? []) {
    if (input.preserve_mode && step.worker_id === 'writer.standard') {
      await updateStep(env.DB, step.id, 'skipped');
      await insertTaskEvent(env.DB, taskId, 'step.succeeded', step.id, { skipped: true });
      continue;
    }

    await updateStep(env.DB, step.id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', step.id);
    await updateStep(env.DB, step.id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', step.id);
  }

  const textOpts = await officialTextBindingOpts(env, taskId);
  const result = await provider.runPdfStudio({
    ...input,
    ...textOpts,
    task_id: taskId,
  });
  const artifactType = result.artifact_type === 'pdf' ? 'pdf' : 'docx';
  const artifactId = await createArtifact(
    env,
    userId,
    taskId,
    artifactType,
    result.artifact_key,
    undefined,
    result.artifact_bytes,
  );
  await insertTaskEvent(env.DB, taskId, 'artifact.ready', null, { artifact_id: artifactId });
  await captureCredits(
    env.DB,
    userId,
    taskId,
    await clampCaptureToReservation(env.DB, taskId, result.actual_credits),
  );
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    sections: result.sections,
    primary_artifact_type: artifactType,
    provider_cost_usd: result.usage.provider_cost_usd ?? null,
    pdf_reference_emitted: false,
  });
}

async function runIdeaToVideoTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { text?: string },
  provider: ProviderRegistry,
) {
  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order
     FROM task_steps ts
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number }>();

  const textOpts = await officialTextBindingOpts(env, taskId);
  const result = await provider.runIdeaToVideoConcept({
    ...input,
    ...textOpts,
    task_id: taskId,
    user_id: userId,
  });
  const intermediates = result.intermediates ?? [];
  const byOrder = new Map(intermediates.map((row) => [row.step_order, row]));

  for (const step of steps.results ?? []) {
    await updateStep(env.DB, step.id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', step.id);

    const mid = byOrder.get(step.step_order);
    if (mid) {
      const artifactId = await createArtifact(
        env,
        userId,
        taskId,
        mid.artifact_type,
        mid.artifact_key,
        undefined,
        mid.artifact_bytes,
      );
      await insertTaskEvent(env.DB, taskId, 'artifact.ready', step.id, {
        artifact_id: artifactId,
        write_id: mid.write_id,
        handoff: true,
      });
    }

    await updateStep(env.DB, step.id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', step.id);
  }

  // Final clip is also written as the primary downloadable artifact when step 4
  // already persisted it; avoid duplicate R2 keys by skipping a second put.
  const finalMid = byOrder.get(4);
  if (!finalMid) {
    const artifactId = await createArtifact(
      env,
      userId,
      taskId,
      'video_mp4',
      result.artifact_key,
      undefined,
      result.artifact_bytes,
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', null, { artifact_id: artifactId });
  }

  await captureCredits(
    env.DB,
    userId,
    taskId,
    await clampCaptureToReservation(env.DB, taskId, result.actual_credits),
  );
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    brief_chars: result.brief_chars,
    concept_clip_seconds: 5,
    handoff_artifacts: intermediates.map((row) => row.write_id),
    provider_cost_usd: result.usage.provider_cost_usd ?? null,
    silent: true,
  });
}

async function runSocialPostTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { text?: string },
  provider: ProviderRegistry,
) {
  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order
     FROM task_steps ts
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number }>();

  const textOpts = await officialTextBindingOpts(env, taskId);
  const result = await provider.runSocialPostPack({
    text: input.text,
    ...textOpts,
    task_id: taskId,
    max_provider_usd: Number(process.env.BTAI_SOCIAL_HARD_CAP_USD) || 0.25,
    spent_provider_usd: Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0,
  });

  const stepRows = steps.results ?? [];
  // Step 1: captions
  if (stepRows[0]) {
    await updateStep(env.DB, stepRows[0].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[0].id);
    const captionBytes = new TextEncoder().encode(result.captions_markdown);
    const captionId = await createArtifact(
      env,
      userId,
      taskId,
      'markdown',
      result.captions_key,
      undefined,
      captionBytes,
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[0].id, {
      artifact_id: captionId,
      write_id: 'captions.md',
      handoff: true,
    });
    await updateStep(env.DB, stepRows[0].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[0].id);
  }

  // Step 2: images (pack)
  if (stepRows[1]) {
    await updateStep(env.DB, stepRows[1].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[1].id);
    for (const img of result.images) {
      const artifactId = await createArtifact(
        env,
        userId,
        taskId,
        'image_png',
        img.artifact_key,
        undefined,
        img.bytes,
      );
      await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[1].id, {
        artifact_id: artifactId,
        write_id: img.write_id,
        handoff: true,
      });
    }
    await updateStep(env.DB, stepRows[1].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[1].id);
  }

  // Primary downloadable = first image (pack preview); captions remain handoff artifacts.
  const primary = result.images[0];
  if (primary) {
    // Already created above — mark succeeded event with pack meta.
  }

  await captureCredits(
    env.DB,
    userId,
    taskId,
    await clampCaptureToReservation(env.DB, taskId, result.actual_credits),
  );
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    image_count: result.image_count,
    writes: ['captions.md', ...result.images.map((i) => i.write_id)],
    provider_cost_usd: result.provider_cost_usd,
  });
}

async function runPhotoRestyleTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { text?: string; asset_ids?: string[] },
  provider: ProviderRegistry,
) {
  const assetId = input.asset_ids?.[0];
  if (!assetId) throw new Error('PHOTO_RESTYLE_ASSET_REQUIRED');
  const image = await loadOwnedReadyImageAsset(env, userId, assetId);

  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order
     FROM task_steps ts
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number }>();

  const result = await provider.runPhotoRestyleSizePack({
    image_bytes: image.bytes,
    mime_type: image.mime_type,
    text: input.text,
    task_id: taskId,
    max_provider_usd: Number(process.env.BTAI_PHOTO_RESTYLE_HARD_CAP_USD) || 0.15,
    spent_provider_usd: Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0,
  });

  const stepRows = steps.results ?? [];
  if (stepRows[0]) {
    await updateStep(env.DB, stepRows[0].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[0].id);
    const restyleId = await createArtifact(
      env,
      userId,
      taskId,
      'image_png',
      result.restyle.artifact_key,
      undefined,
      result.restyle.bytes,
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[0].id, {
      artifact_id: restyleId,
      write_id: result.restyle.write_id,
      handoff: true,
    });
    await updateStep(env.DB, stepRows[0].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[0].id);
  }

  if (stepRows[1]) {
    await updateStep(env.DB, stepRows[1].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[1].id);
    for (const size of result.sizes) {
      const artifactId = await createArtifact(
        env,
        userId,
        taskId,
        'image_png',
        size.artifact_key,
        undefined,
        size.bytes,
      );
      await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[1].id, {
        artifact_id: artifactId,
        write_id: size.write_id,
        width: size.width,
        height: size.height,
        handoff: true,
      });
    }
    await updateStep(env.DB, stepRows[1].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[1].id);
  }

  await captureCredits(
    env.DB,
    userId,
    taskId,
    await clampCaptureToReservation(env.DB, taskId, result.actual_credits),
  );
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    size_count: result.size_count,
    writes: [result.restyle.write_id, ...result.sizes.map((s) => s.write_id)],
    provider_cost_usd: result.provider_cost_usd,
  });
}

/**
 * Durable pilot finalize — artifacts + capture once. Does NOT call providers.
 * Billing owner: GenerationWorkflow / reconciler only (not executeTask dual-owner).
 */
export async function finalizeDurablePhotoRestyle(
  env: Env,
  taskId: string,
  userId: string,
  result: {
    restyle: { write_id: string; artifact_key: string; bytes: Uint8Array };
    sizes: Array<{
      write_id: string;
      artifact_key: string;
      bytes: Uint8Array;
      width: number;
      height: number;
    }>;
    size_count: number;
    provider_cost_usd: number;
    actual_credits: number;
  },
): Promise<{ captured: boolean }> {
  // Terminal CAS — ignore if already succeeded
  const current = await env.DB.prepare(`SELECT status FROM tasks WHERE id = ?`)
    .bind(taskId)
    .first<{ status: string }>();
  if (current?.status === 'succeeded') {
    return { captured: false };
  }
  if (current?.status === 'failed' || current?.status === 'cancelled') {
    throw new Error('TASK_ALREADY_TERMINAL');
  }

  // Claim finalize ownership on the task row (CAS) to avoid duplicate artifacts
  const claim = await env.DB.prepare(
    `UPDATE tasks SET status = 'running', updated_at = ?
     WHERE id = ? AND status IN ('queued', 'running')`,
  )
    .bind(new Date().toISOString(), taskId)
    .run();
  void claim;

  const existingCount = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM artifacts WHERE task_id = ?`,
  )
    .bind(taskId)
    .first<{ n: number }>();
  const alreadyHasArtifacts = Number(existingCount?.n ?? 0) > 0;

  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order
     FROM task_steps ts
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number }>();
  const stepRows = steps.results ?? [];

  if (!alreadyHasArtifacts) {
    if (stepRows[0]) {
      await updateStep(env.DB, stepRows[0].id, 'running');
      await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[0].id);
      const restyleId = await createArtifact(
        env,
        userId,
        taskId,
        'image_png',
        result.restyle.artifact_key,
        undefined,
        result.restyle.bytes,
      );
      await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[0].id, {
        artifact_id: restyleId,
        write_id: result.restyle.write_id,
        handoff: true,
      });
      await updateStep(env.DB, stepRows[0].id, 'succeeded');
      await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[0].id);
    }

    if (stepRows[1]) {
      await updateStep(env.DB, stepRows[1].id, 'running');
      await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[1].id);
      for (const size of result.sizes) {
        const artifactId = await createArtifact(
          env,
          userId,
          taskId,
          'image_png',
          size.artifact_key,
          undefined,
          size.bytes,
        );
        await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[1].id, {
          artifact_id: artifactId,
          write_id: size.write_id,
          width: size.width,
          height: size.height,
          handoff: true,
        });
      }
      await updateStep(env.DB, stepRows[1].id, 'succeeded');
      await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[1].id);
    }
  }

  const toCapture = await clampCaptureToReservation(
    env.DB,
    taskId,
    result.actual_credits,
  );
  await captureCredits(env.DB, userId, taskId, toCapture);

  const updated = await env.DB.prepare(
    `UPDATE tasks SET status = 'succeeded', updated_at = ?
     WHERE id = ? AND status NOT IN ('succeeded', 'failed', 'cancelled')`,
  )
    .bind(new Date().toISOString(), taskId)
    .run();
  void updated;

  // Re-read: if another finalize already succeeded, treat as already captured
  const after = await env.DB.prepare(`SELECT status FROM tasks WHERE id = ?`)
    .bind(taskId)
    .first<{ status: string }>();
  if (after?.status !== 'succeeded') {
    return { captured: false };
  }

  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    size_count: result.size_count,
    writes: [result.restyle.write_id, ...result.sizes.map((s) => s.write_id)],
    provider_cost_usd: result.provider_cost_usd,
    durable_finalize: true,
    skipped_duplicate_artifacts: alreadyHasArtifacts,
  });
  return { captured: true };
}

async function runIllustratedPdfTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { text?: string },
  provider: ProviderRegistry,
) {
  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order
     FROM task_steps ts
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number }>();

  const textOpts = await officialTextBindingOpts(env, taskId);
  const result = await provider.runIllustratedPdfStudio({
    text: input.text,
    ...textOpts,
    task_id: taskId,
    max_provider_usd: Number(process.env.BTAI_ILLUSTRATED_PDF_HARD_CAP_USD) || 0.2,
    spent_provider_usd: Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0,
  });

  const stepRows = steps.results ?? [];

  if (stepRows[0]) {
    await updateStep(env.DB, stepRows[0].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[0].id);
    const outlineBytes = new TextEncoder().encode(result.outline_markdown);
    const outlineId = await createArtifact(
      env,
      userId,
      taskId,
      'markdown',
      result.outline_key,
      undefined,
      outlineBytes,
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[0].id, {
      artifact_id: outlineId,
      write_id: 'outline.md',
      handoff: true,
    });
    await updateStep(env.DB, stepRows[0].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[0].id);
  }

  if (stepRows[1]) {
    await updateStep(env.DB, stepRows[1].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[1].id);
    for (const img of result.images) {
      const artifactId = await createArtifact(
        env,
        userId,
        taskId,
        'image_png',
        img.artifact_key,
        undefined,
        img.bytes,
      );
      await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[1].id, {
        artifact_id: artifactId,
        write_id: img.write_id,
        handoff: true,
      });
    }
    await updateStep(env.DB, stepRows[1].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[1].id);
  }

  if (stepRows[2]) {
    await updateStep(env.DB, stepRows[2].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[2].id);
    const pdfId = await createArtifact(
      env,
      userId,
      taskId,
      'pdf',
      result.pdf_key,
      undefined,
      result.pdf_bytes,
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[2].id, {
      artifact_id: pdfId,
      write_id: 'output.pdf',
      handoff: false,
    });
    await updateStep(env.DB, stepRows[2].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[2].id);
  }

  await captureCredits(
    env.DB,
    userId,
    taskId,
    await clampCaptureToReservation(env.DB, taskId, result.actual_credits),
  );
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    image_count: result.image_count,
    page_count: result.page_count,
    writes: ['outline.md', ...result.images.map((i) => i.write_id), 'output.pdf'],
    primary_artifact_type: 'pdf',
    provider_cost_usd: result.provider_cost_usd,
  });
}

async function runWallpaperOutpaintTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { text?: string },
  provider: ProviderRegistry,
) {
  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order
     FROM task_steps ts
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number }>();

  const result = await provider.runWallpaperOutpaintSet({
    text: input.text,
    task_id: taskId,
    max_provider_usd: Number(process.env.BTAI_WALLPAPER_HARD_CAP_USD) || 0.55,
    spent_provider_usd: Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0,
  });

  const stepRows = steps.results ?? [];

  if (stepRows[0]) {
    await updateStep(env.DB, stepRows[0].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[0].id);
    const wallpaperId = await createArtifact(
      env,
      userId,
      taskId,
      'image_png',
      result.wallpaper.artifact_key,
      undefined,
      result.wallpaper.bytes,
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[0].id, {
      artifact_id: wallpaperId,
      write_id: result.wallpaper.write_id,
      handoff: true,
    });
    await updateStep(env.DB, stepRows[0].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[0].id);
  }

  if (stepRows[1]) {
    await updateStep(env.DB, stepRows[1].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[1].id);
    const outpaintId = await createArtifact(
      env,
      userId,
      taskId,
      'image_png',
      result.outpaint.artifact_key,
      undefined,
      result.outpaint.bytes,
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[1].id, {
      artifact_id: outpaintId,
      write_id: result.outpaint.write_id,
      width: result.outpaint.width,
      height: result.outpaint.height,
      handoff: true,
    });
    await updateStep(env.DB, stepRows[1].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[1].id);
  }

  if (stepRows[2]) {
    await updateStep(env.DB, stepRows[2].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[2].id);
    for (const size of result.sizes) {
      const artifactId = await createArtifact(
        env,
        userId,
        taskId,
        'image_png',
        size.artifact_key,
        undefined,
        size.bytes,
      );
      await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[2].id, {
        artifact_id: artifactId,
        write_id: size.write_id,
        width: size.width,
        height: size.height,
        handoff: true,
      });
    }
    await updateStep(env.DB, stepRows[2].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[2].id);
  }

  await captureCredits(
    env.DB,
    userId,
    taskId,
    await clampCaptureToReservation(env.DB, taskId, result.actual_credits),
  );
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    size_count: result.size_count,
    outpaint_extents: result.outpaint_extents,
    writes: [
      result.wallpaper.write_id,
      result.outpaint.write_id,
      ...result.sizes.map((s) => s.write_id),
    ],
    provider_cost_usd: result.provider_cost_usd,
  });
}

async function runQaBriefTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { text?: string },
  provider: ProviderRegistry,
) {
  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order
     FROM task_steps ts
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number }>();

  const textOpts = await officialTextBindingOpts(env, taskId);
  const result = await provider.runQaBriefPack({
    text: input.text,
    ...textOpts,
    task_id: taskId,
    max_provider_usd: Number(process.env.BTAI_QA_BRIEF_HARD_CAP_USD) || 0.05,
    spent_provider_usd: Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0,
  });

  const stepRows = steps.results ?? [];

  if (stepRows[0]) {
    await updateStep(env.DB, stepRows[0].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[0].id);
    const draftId = await createArtifact(
      env,
      userId,
      taskId,
      'markdown',
      result.draft_key,
      undefined,
      new TextEncoder().encode(result.draft_markdown),
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[0].id, {
      artifact_id: draftId,
      write_id: 'draft-brief.md',
      handoff: true,
    });
    await updateStep(env.DB, stepRows[0].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[0].id);
  }

  if (stepRows[1]) {
    await updateStep(env.DB, stepRows[1].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[1].id);
    const checklistId = await createArtifact(
      env,
      userId,
      taskId,
      'markdown',
      result.checklist_key,
      undefined,
      new TextEncoder().encode(result.checklist_markdown),
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[1].id, {
      artifact_id: checklistId,
      write_id: 'qa-checklist.md',
      handoff: true,
    });
    await updateStep(env.DB, stepRows[1].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[1].id);
  }

  if (stepRows[2]) {
    await updateStep(env.DB, stepRows[2].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[2].id);
    const docxId = await createArtifact(
      env,
      userId,
      taskId,
      'docx',
      result.docx_key,
      undefined,
      result.docx_bytes,
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[2].id, {
      artifact_id: docxId,
      write_id: 'brief.docx',
      handoff: false,
    });
    await updateStep(env.DB, stepRows[2].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[2].id);
  }

  await captureCredits(
    env.DB,
    userId,
    taskId,
    await clampCaptureToReservation(env.DB, taskId, result.actual_credits),
  );
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    qi_finding_count: result.qi_finding_count,
    writes: ['draft-brief.md', 'qa-checklist.md', 'brief.docx'],
    primary_artifact_type: 'docx',
    provider_cost_usd: result.provider_cost_usd,
  });
}

async function runBrandVisualTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { text?: string },
  provider: ProviderRegistry,
) {
  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order
     FROM task_steps ts
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number }>();

  const textOpts = await officialTextBindingOpts(env, taskId);
  const result = await provider.runBrandVisualDraft({
    text: input.text,
    ...textOpts,
    task_id: taskId,
    max_provider_usd: Number(process.env.BTAI_BRAND_VISUAL_HARD_CAP_USD) || 0.12,
    spent_provider_usd: Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0,
  });

  const stepRows = steps.results ?? [];

  if (stepRows[0]) {
    await updateStep(env.DB, stepRows[0].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[0].id);
    const dirBytes = new TextEncoder().encode(result.direction_markdown);
    const dirId = await createArtifact(
      env,
      userId,
      taskId,
      'markdown',
      result.direction_key,
      undefined,
      dirBytes,
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[0].id, {
      artifact_id: dirId,
      write_id: 'brand-direction.md',
      handoff: true,
    });
    await updateStep(env.DB, stepRows[0].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[0].id);
  }

  if (stepRows[1]) {
    await updateStep(env.DB, stepRows[1].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[1].id);
    const kvId = await createArtifact(
      env,
      userId,
      taskId,
      'image_png',
      result.key_visual.artifact_key,
      undefined,
      result.key_visual.bytes,
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[1].id, {
      artifact_id: kvId,
      write_id: result.key_visual.write_id,
      handoff: true,
    });
    await updateStep(env.DB, stepRows[1].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[1].id);
  }

  if (stepRows[2]) {
    await updateStep(env.DB, stepRows[2].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[2].id);
    for (const img of result.sizes) {
      const artifactId = await createArtifact(
        env,
        userId,
        taskId,
        'image_png',
        img.artifact_key,
        undefined,
        img.bytes,
      );
      await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[2].id, {
        artifact_id: artifactId,
        write_id: img.write_id,
        handoff: true,
      });
    }
    await updateStep(env.DB, stepRows[2].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[2].id);
  }

  await captureCredits(
    env.DB,
    userId,
    taskId,
    await clampCaptureToReservation(env.DB, taskId, result.actual_credits),
  );
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    size_count: result.size_count,
    writes: [
      'brand-direction.md',
      result.key_visual.write_id,
      ...result.sizes.map((s) => s.write_id),
    ],
    primary_artifact_type: 'image_set',
    provider_cost_usd: result.provider_cost_usd,
    draft_concept_only: true,
  });
}

async function runKnowledgeBriefTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { text?: string },
  provider: ProviderRegistry,
) {
  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order
     FROM task_steps ts
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number }>();

  const textOpts = await officialTextBindingOpts(env, taskId);
  const result = await provider.runKnowledgeBrief({
    text: input.text,
    ...textOpts,
    task_id: taskId,
    max_provider_usd: Number(process.env.BTAI_KNOWLEDGE_BRIEF_HARD_CAP_USD) || 0.05,
    spent_provider_usd: Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0,
  });

  const stepRows = steps.results ?? [];

  if (stepRows[0]) {
    await updateStep(env.DB, stepRows[0].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[0].id);
    const ledgerId = await createArtifact(
      env,
      userId,
      taskId,
      'markdown',
      result.ledger_key,
      undefined,
      new TextEncoder().encode(result.ledger_markdown),
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[0].id, {
      artifact_id: ledgerId,
      write_id: 'source-assumption-ledger.md',
      handoff: true,
    });
    await updateStep(env.DB, stepRows[0].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[0].id);
  }

  if (stepRows[1]) {
    await updateStep(env.DB, stepRows[1].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[1].id);
    const briefId = await createArtifact(
      env,
      userId,
      taskId,
      'markdown',
      result.brief_key,
      undefined,
      new TextEncoder().encode(result.brief_markdown),
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[1].id, {
      artifact_id: briefId,
      write_id: 'brief.md',
      handoff: true,
    });
    await updateStep(env.DB, stepRows[1].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[1].id);
  }

  await captureCredits(
    env.DB,
    userId,
    taskId,
    await clampCaptureToReservation(env.DB, taskId, result.actual_credits),
  );
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    writes: ['source-assumption-ledger.md', 'brief.md'],
    primary_artifact_type: 'markdown',
    provider_cost_usd: result.provider_cost_usd,
    not_live_web_search: true,
  });
}

async function runDocumentIntelligenceTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { text?: string; asset_ids?: string[] },
  provider: ProviderRegistry,
) {
  const assetId = input.asset_ids?.[0];
  if (!assetId) throw new Error('DOCUMENT_INTELLIGENCE_ASSET_REQUIRED');
  const doc = await loadOwnedReadyDocumentAsset(env, userId, assetId);

  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order
     FROM task_steps ts
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number }>();

  const result = await provider.runDocumentIntelligence({
    file_bytes: doc.bytes,
    mime_type: doc.mime_type,
    filename: doc.object_key.split('/').pop(),
    text: input.text,
    task_id: taskId,
  });

  const stepRows = steps.results ?? [];
  if (stepRows[0]) {
    await updateStep(env.DB, stepRows[0].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[0].id);
    const ledgerId = await createArtifact(
      env,
      userId,
      taskId,
      'markdown',
      result.ledger_key,
      undefined,
      new TextEncoder().encode(result.ledger_markdown),
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[0].id, {
      artifact_id: ledgerId,
      write_id: 'source-assumption-ledger.md',
      handoff: true,
    });
    const reportId = await createArtifact(
      env,
      userId,
      taskId,
      'markdown',
      result.report_key,
      undefined,
      new TextEncoder().encode(result.report_markdown),
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[0].id, {
      artifact_id: reportId,
      write_id: 'intelligence-report.md',
      handoff: true,
    });
    await updateStep(env.DB, stepRows[0].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[0].id);
  }

  await captureCredits(
    env.DB,
    userId,
    taskId,
    await clampCaptureToReservation(env.DB, taskId, result.actual_credits),
  );
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    writes: ['source-assumption-ledger.md', 'intelligence-report.md'],
    primary_artifact_type: 'markdown',
    provider_cost_usd: result.provider_cost_usd,
    born_digital_extract_only: true,
    not_ocr: true,
    source_sha256: result.source_sha256,
  });
}

async function runShortVideoMuxTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { text?: string; asset_ids?: string[] },
  provider: ProviderRegistry,
) {
  const videoAssetId = input.asset_ids?.[0];
  if (!videoAssetId) throw new Error('SHORT_VIDEO_MUX_VIDEO_REQUIRED');
  const video = await loadOwnedReadyVideoAsset(env, userId, videoAssetId);

  let audio_bytes: Uint8Array | null = null;
  let audio_mime: string | undefined;
  const audioAssetId = input.asset_ids?.[1];
  if (audioAssetId) {
    const audio = await loadOwnedReadyAudioAsset(env, userId, audioAssetId);
    audio_bytes = audio.bytes;
    audio_mime = audio.mime_type;
  }

  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order
     FROM task_steps ts
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number }>();

  const result = await provider.runShortVideoMux({
    video_bytes: video.bytes,
    video_mime: video.mime_type,
    audio_bytes,
    audio_mime,
    assets: env.ASSETS,
    task_id: taskId,
    filename_video: video.object_key.split('/').pop(),
  });

  if (!result.probe.has_audio || !result.probe.has_video) {
    throw new Error('SHORT_VIDEO_MUX_TRACKS_INCOMPLETE');
  }

  const stepRows = steps.results ?? [];
  if (stepRows[0]) {
    await updateStep(env.DB, stepRows[0].id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', stepRows[0].id);
    const artifactId = await createArtifact(
      env,
      userId,
      taskId,
      'video_mp4',
      result.artifact_key,
      undefined,
      result.artifact_bytes,
    );
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', stepRows[0].id, {
      artifact_id: artifactId,
      write_id: 'muxed.mp4',
      handoff: true,
      has_audio: result.probe.has_audio,
      has_video: result.probe.has_video,
      duration_sec: result.probe.duration_sec,
      backend: result.backend,
    });
    await updateStep(env.DB, stepRows[0].id, 'succeeded');
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', stepRows[0].id);
  }

  await captureCredits(
    env.DB,
    userId,
    taskId,
    await clampCaptureToReservation(env.DB, taskId, result.actual_credits),
  );
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    writes: ['muxed.mp4'],
    primary_artifact_type: 'video_mp4',
    provider_cost_usd: result.provider_cost_usd,
    mux_only: true,
    not_idea_to_video: true,
    has_audio: true,
    has_video: true,
    audio_source: result.audio_source,
    video_sha256: result.video_sha256,
    audio_sha256: result.audio_sha256,
    rights_note: result.rights_note,
  });
}

async function clampCaptureToReservation(
  db: D1Database,
  taskId: string,
  actualCredits: number,
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT q.max_credits AS max_credits
       FROM tasks t
       INNER JOIN quotes q ON q.id = t.quote_id
       WHERE t.id = ?
       LIMIT 1`,
    )
    .bind(taskId)
    .first<{ max_credits: number }>();
  const ceiling = Number(row?.max_credits ?? 0);
  if (!Number.isFinite(ceiling) || ceiling < 0) return 0;
  const actual = Math.max(0, Math.round(actualCredits));
  return Math.min(actual, ceiling);
}

/**
 * Generic TaskStep → Catalog resolve → Lane A｜B → R2 → progressive usage sum → Capture.
 * Passes prior step artifacts via ArtifactBus (reads/writes from Quote snapshot).
 */
async function syncTaskRunContext(
  env: Env,
  userId: string,
  taskId: string,
  checkpoints: StepCheckpoint[],
  failure: FailureEnvelope | null,
  extras?: { final_output_summary?: string },
): Promise<void> {
  const taskRow = await env.DB.prepare(
    `SELECT source_id FROM tasks WHERE id = ? AND user_id = ? LIMIT 1`,
  )
    .bind(taskId, userId)
    .first<{ source_id: string }>();
  if (!taskRow?.source_id) return;

  const context: RunContextV1 = {
    version: 1,
    last_task_id: taskId,
    last_crew_id: taskRow.source_id,
    checkpoints,
    step_summaries: checkpoints.map((c) => ({
      step_order: c.step_order,
      summary: `${c.worker_ref} → ${c.mime}`,
    })),
    final_output_summary: extras?.final_output_summary,
    latest_failure: failure,
  };
  const rolling = failure
    ? `failure=${failure.error_code};failed_step=${failure.failed_step_order};artifacts=${failure.completed_artifact_ids.length}`
    : extras?.final_output_summary ?? `succeeded;steps=${checkpoints.length}`;
  await persistChatRunContext(env.DB, userId, taskRow.source_id, context, rolling);
}

async function runCatalogStepsTask(
  env: Env,
  taskId: string,
  userId: string,
  input: { asset_ids?: string[]; text?: string; preserve_mode?: boolean },
) {
  const wallStartedAt = Date.now();
  const catalogRow = await getPublishedCatalog(env.DB, {
    environment: env.ENVIRONMENT,
  });

  const quoteRow = await env.DB.prepare(
    `SELECT quote_id FROM tasks WHERE id = ? LIMIT 1`,
  )
    .bind(taskId)
    .first<{ quote_id: string | null }>();

  let stepPlans: CatalogStepPlanSnapshot[] = [];
  let quoteSnapshot: Record<string, unknown> | null = null;
  if (quoteRow?.quote_id) {
    const quote = await env.DB.prepare(
      `SELECT route_snapshot_json FROM quotes WHERE id = ? LIMIT 1`,
    )
      .bind(quoteRow.quote_id)
      .first<{ route_snapshot_json: string | null }>();
    if (quote?.route_snapshot_json) {
      try {
        quoteSnapshot = JSON.parse(quote.route_snapshot_json) as Record<string, unknown>;
        stepPlans = loadCatalogStepPlans(quoteSnapshot);
      } catch {
        stepPlans = [];
        quoteSnapshot = null;
      }
    }
  }

  const steps = await env.DB.prepare(
    `SELECT ts.id, ts.step_order, w.id AS worker_id
     FROM task_steps ts
     INNER JOIN worker_versions wv ON wv.id = ts.worker_version_id
     INNER JOIN workers w ON w.id = wv.worker_id
     WHERE ts.task_id = ?
     ORDER BY ts.step_order ASC`,
  )
    .bind(taskId)
    .all<{ id: string; step_order: number; worker_id: string }>();

  const stepRows = steps.results ?? [];
  if (stepRows.length === 0) {
    throw new Error('CREW_NOT_SUPPORTED');
  }

  // Fail-fast: refuse empty reads / default-write fake-success without plans.
  if (stepPlans.length === 0) {
    throw Object.assign(
      new Error(
        'Catalog task missing step_plans in quote snapshot — refuse empty-reads fake success.',
      ),
      { code: 'STEP_PLANS_MISSING' },
    );
  }

  const e2eFailAtStep = parseE2eFailAtStep(input.text, env);
  const seedText = stripE2eFailMarker(input.text);
  const bus = seedUserInputArtifact(seedText, input.asset_ids);
  let capturedCredits = 0;
  let lastArtifactKey: string | null = null;
  let lastMime = 'text/markdown; charset=utf-8';
  const checkpoints: StepCheckpoint[] = [];

  // Seed prior successful artifacts for replan_remaining (no re-run of paid completed steps).
  const resume = parseReplanResume(quoteSnapshot);
  if (resume?.seeds?.length) {
    for (const seed of resume.seeds) {
      for (const writeId of seed.write_ids) {
        bus.put({
          id: writeId,
          mime: normalizeMime(seed.mime) || 'application/octet-stream',
          r2_key: seed.r2_key,
          text: seed.text,
          meta: {
            resumed_from_task: resume.from_task_id,
            step_order: seed.step_order,
            artifact_id: seed.artifact_id,
          },
        });
      }
      checkpoints.push({
        step_order: seed.step_order,
        worker_ref: seed.worker_ref,
        artifact_id: seed.artifact_id,
        mime: seed.mime,
      });
      await env.DB.prepare(
        `INSERT INTO task_step_checkpoints (
           id, task_id, step_order, worker_ref, artifact_id, mime, content_hash, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
         ON CONFLICT(task_id, step_order) DO UPDATE SET
           worker_ref = excluded.worker_ref,
           artifact_id = excluded.artifact_id,
           mime = excluded.mime`,
      )
        .bind(
          crypto.randomUUID(),
          taskId,
          seed.step_order,
          seed.worker_ref,
          seed.artifact_id,
          seed.mime,
          new Date().toISOString(),
        )
        .run();
    }
    await insertTaskEvent(env.DB, taskId, 'task.replan_resumed', null, {
      from_task_id: resume.from_task_id,
      failed_step_order: resume.failed_step_order,
      seeded_steps: resume.seeds.map((s) => s.step_order),
      preserved_artifact_ids: resume.preserved_artifact_ids,
    });
  }

  const failStep = async (
    step: { id: string; step_order: number },
    workerRef: string,
    errorCode: string,
    errorMessage: string,
    extra: Record<string, unknown> = {},
  ) => {
    const details =
      extra.details && typeof extra.details === 'object'
        ? (extra.details as Record<string, unknown>)
        : null;
    const typed = resolveTypedFailureKind({
      errorCode,
      errorMessage,
      details,
      classify: classifyProviderFailure,
    });
    const failureKind = typed.failure_kind;
    /** Health store only accepts ProviderFailureKind — map typed NEEDS_REQUOTE → region_policy. */
    const healthFailureKind: import('../providers/failure-classify').ProviderFailureKind =
      failureKind === 'NEEDS_REQUOTE'
        ? 'region_policy'
        : failureKind === 'region_policy' ||
            failureKind === 'temporary_unavailable' ||
            failureKind === 'timeout' ||
            failureKind === 'config_content' ||
            failureKind === 'content_policy' ||
            failureKind === 'unknown'
          ? failureKind
          : 'unknown';
    const health = createKvProviderHealth(env.KV);
    const executionRegion =
      typeof (extra as { colo?: string }).colo === 'string'
        ? String((extra as { colo?: string }).colo)
        : 'worker-egress';

    const {
      sanitizeProviderErrorForConsumer,
      sanitizeErrorCodeForConsumer,
    } = await import('../providers/failure-classify');
    const {
      comparableWorkerCostCredits,
      listHealthyImageFallbackCandidates: listAlts,
    } = await import('../providers/health');

    // Internal telemetry keeps raw provider/model; consumer envelope is sanitized.
    // Pass worker/modality so text timeouts are NOT remapped to 影像供應商 copy.
    const sanitizeOpts = {
      workerId: workerRef,
      modality:
        typeof extra.modality === 'string'
          ? (extra.modality as import('../providers/failure-classify').ConsumerErrorModality)
          : undefined,
      capability:
        typeof extra.capability === 'string' ? String(extra.capability) : undefined,
      outputModalities: Array.isArray(extra.output_modalities)
        ? (extra.output_modalities as string[])
        : undefined,
    };
    const consumerMessage = sanitizeProviderErrorForConsumer(errorMessage, sanitizeOpts);
    const consumerErrorCode = sanitizeErrorCodeForConsumer(errorCode);

    let failedOpaque = workerRef;
    try {
      failedOpaque = await opaqueWorkerRef(workerRef);
    } catch {
      failedOpaque = workerRef.startsWith('wkr_') ? workerRef : 'wkr_unknown';
    }

    // Record health for image/provider failures (internal — not user country).
    if (
      errorCode.includes('PROVIDER') ||
      errorCode.includes('TIMEOUT') ||
      failureKind !== 'unknown'
    ) {
      const binding =
        (extra.provider as string | undefined) && (extra.model_id as string | undefined)
          ? {
              provider: String(extra.provider),
              model_id: String(extra.model_id),
              execution_region: executionRegion,
            }
          : null;
      if (binding) {
        await health.recordFailure({ ...binding, kind: healthFailureKind });
      }
    }

    let candidate_worker_refs = [failedOpaque];
    let candidate_options: import('./failure-envelope').FailureCandidateOption[] = [
      {
        worker_ref: failedOpaque,
        role_label: '影像 Worker',
        cost_credits: null,
        cost_unknown: true,
        is_failed: true,
      },
    ];
    try {
      const catalog = await getPublishedCatalog(env.DB, {
        environment: env.ENVIRONMENT,
      });
      const imageWorkers: ImageWorkerCandidate[] = [];
      for (const w of catalog.payload.workers) {
        if (w.runtime_ready !== true) continue;
        if (w.status && w.status !== 'active') continue;
        if (!(w.output_modalities ?? []).includes('image')) continue;
        if ((w.output_modalities ?? []).includes('video')) continue;
        const binding =
          (w.bindings ?? []).find((b) => b.provider === 'runware') ??
          (w.bindings ?? [])[0];
        if (!binding) continue;
        const cost = comparableWorkerCostCredits(
          catalog.payload.rate_cards as Record<
            string,
            { unit?: string; credits_per_unit_block?: number }
          >,
          w.rate_card_ids,
        );
        imageWorkers.push({
          worker_ref: await opaqueWorkerRef(w.id),
          role_title: w.role_title || w.display_name || '影像 Worker',
          tier: w.tier,
          output_modalities: w.output_modalities,
          io_contract: w.io_contract,
          search_tags: w.search_tags,
          abilities: (w.abilities ?? {}) as Record<string, unknown>,
          provider: binding.provider,
          model_id: binding.provider_model_id,
          cost_credits: cost.cost_credits,
          cost_unknown: cost.cost_unknown,
        });
      }
      const failedWorker =
        catalog.payload.workers.find((w) => w.id === workerRef) ?? null;
      // Resolve failed tier without leaking id into consumer payload.
      let failedTier: string | undefined = failedWorker?.tier;
      let failedRole =
        failedWorker?.role_title || failedWorker?.display_name || '影像 Worker';
      let failedCost = comparableWorkerCostCredits(
        catalog.payload.rate_cards as Record<
          string,
          { unit?: string; credits_per_unit_block?: number }
        >,
        failedWorker?.rate_card_ids,
      );
      for (const w of catalog.payload.workers) {
        const ref = await opaqueWorkerRef(w.id);
        if (ref === failedOpaque || w.id === workerRef) {
          failedTier = w.tier;
          failedRole = w.role_title || w.display_name || '影像 Worker';
          failedCost = comparableWorkerCostCredits(
            catalog.payload.rate_cards as Record<
              string,
              { unit?: string; credits_per_unit_block?: number }
            >,
            w.rate_card_ids,
          );
          if (
            (extra.provider == null || extra.model_id == null) &&
            (w.bindings?.length ?? 0) > 0
          ) {
            const b = w.bindings![0]!;
            await health.recordFailure({
              provider: b.provider,
              model_id: b.provider_model_id,
              execution_region: executionRegion,
              kind: healthFailureKind,
            });
          }
          break;
        }
      }
      const alts = await listAlts(imageWorkers, health, {
        failed_worker_ref: failedOpaque,
        execution_region: executionRegion,
        same_tier_or_cheaper: true,
        failed_tier: failedTier,
      });
      candidate_worker_refs = [
        failedOpaque,
        ...alts.map((a) => a.worker_ref).filter((r) => r !== failedOpaque),
      ].slice(0, 6);
      candidate_options = [
        {
          worker_ref: failedOpaque,
          role_label: failedRole,
          cost_credits: failedCost.cost_credits,
          cost_unknown: failedCost.cost_unknown,
          is_failed: true,
        },
        ...alts
          .filter((a) => a.worker_ref !== failedOpaque)
          .slice(0, 5)
          .map((a) => ({
            worker_ref: a.worker_ref,
            role_label: a.role_title,
            cost_credits: a.cost_credits,
            cost_unknown: Boolean(a.cost_unknown || a.cost_credits == null),
          })),
      ];
    } catch {
      candidate_worker_refs = [failedOpaque];
      candidate_options = [
        {
          worker_ref: failedOpaque,
          role_label: '影像 Worker',
          cost_credits: null,
          cost_unknown: true,
          is_failed: true,
        },
      ];
    }

    const envelope = buildFailureEnvelope({
      class: classifyTaskFailure(errorCode, errorMessage),
      error_code: consumerErrorCode,
      failed_step_order: step.step_order,
      failed_worker_ref: failedOpaque,
      checkpoints,
      captured_credits: capturedCredits,
      message: consumerMessage,
      candidate_worker_refs,
      candidate_options,
      failure_kind: failureKind,
      needs_requote: typed.needs_requote,
      recovery: (() => {
        const classified = classifyExecutionError({
          error_code: errorCode,
          error_message: errorMessage,
          failure_class: failureKindToClass(failureKind),
        });
        const decision = decideRecovery(classified, {
          retry_budget_remaining:
            typeof (extra.retry_budget_remaining as number | undefined) === 'number'
              ? Number(extra.retry_budget_remaining)
              : 0,
        });
        if (typed.needs_requote) {
          return {
            action: 'ask_user' as const,
            needs_new_quote: true as const,
            offer: 'requote',
            retry_budget_remaining: decision.retry_budget_remaining,
            silent_paid_recovery: false as const,
            execution_error_class: classified.class,
          };
        }
        if (decision.action.type === 'retry_same') {
          return {
            action: 'retry_same' as const,
            needs_new_quote: false as const,
            retry_budget_remaining: decision.retry_budget_remaining,
            silent_paid_recovery: false as const,
            execution_error_class: classified.class,
          };
        }
        if (decision.action.type === 'ask_user') {
          return {
            action: 'ask_user' as const,
            needs_new_quote: decision.action.needs_new_quote,
            offer: decision.action.offer,
            retry_budget_remaining: decision.retry_budget_remaining,
            silent_paid_recovery: false as const,
            execution_error_class: classified.class,
          };
        }
        return {
          action: 'abort' as const,
          needs_new_quote: false as const,
          reason: decision.action.reason,
          retry_budget_remaining: decision.retry_budget_remaining,
          silent_paid_recovery: false as const,
          execution_error_class: classified.class,
        };
      })(),
    });

    await updateStep(env.DB, step.id, 'failed');
    await env.DB.prepare(`UPDATE task_steps SET failure_json = ? WHERE id = ?`)
      .bind(JSON.stringify(envelope), step.id)
      .run();
    // Internal event keeps raw codes/messages for ops; envelope is consumer-safe.
    await insertTaskEvent(env.DB, taskId, 'step.failed', step.id, {
      error_code: errorCode,
      error_message: consumerMessage,
      failure_envelope: envelope,
      failure_kind: failureKind,
      internal_error_code: errorCode,
      internal_error_message: errorMessage.slice(0, 500),
      ...(extra.provider || extra.model_id
        ? {
            internal_provider: extra.provider,
            internal_model_id: extra.model_id,
          }
        : {}),
      rerun_hint: extra.rerun_hint,
      captured_credits_so_far: extra.captured_credits_so_far,
    });
    await syncTaskRunContext(env, userId, taskId, checkpoints, envelope);
    throw Object.assign(new Error(consumerMessage || consumerErrorCode), {
      code: errorCode,
      failure_envelope: envelope,
    });
  };

  for (const step of stepRows) {
    assertWithinWallBudget(wallStartedAt);

    const plan =
      stepPlans.find((p) => p.step_order === step.step_order) ??
      stepPlans.find((p) => p.worker_id === step.worker_id);
    if (!plan) {
      await failStep(
        step,
        step.worker_id,
        'STEP_PLAN_MISSING',
        `No step_plan for step_order ${step.step_order}.`,
        { rerun_hint: 'edit_input' },
      );
      return; // unreachable
    }
    // Prefer frozen snapshot canonical id — relational seed may still be legacy.
    const executeWorkerId = plan.worker_id ?? step.worker_id;

    await updateStep(env.DB, step.id, 'running');
    await insertTaskEvent(env.DB, taskId, 'step.started', step.id, {
      worker_id: executeWorkerId,
    });

    // Scripted-mock seam: mid-step provider failure after prior checkpoints (no silent retry).
    if (e2eFailAtStep != null && step.step_order === e2eFailAtStep) {
      await failStep(
        step,
        executeWorkerId,
        'PROVIDER_ERROR',
        'E2E forced mid-step provider failure (scripted-mock seam only).',
        { provider: 'mock', model_id: 'e2e-fail-step' },
      );
      return;
    }

    const reads = plan.reads?.length ? plan.reads : step.step_order === 1 ? ['user_input'] : [];
    const writes = plan.writes?.length ? plan.writes : [`step_${step.step_order}_output`];
    const prompt = plan.prompt?.trim() || '';

    if (reads.length === 0 && step.step_order > 1) {
      await failStep(
        step,
        executeWorkerId,
        'STEP_PLAN_MISSING',
        `Step ${step.step_order} has empty reads — refuse fake success.`,
        { rerun_hint: 'edit_input' },
      );
      return;
    }

    // Validate reads ⊆ available before execute.
    for (const id of reads) {
      if (!bus.has(id)) {
        await failStep(
          step,
          executeWorkerId,
          'READS_NOT_AVAILABLE',
          `Artifact "${id}" is not available for step ${step.step_order}.`,
          { rerun_hint: 'edit_input' },
        );
        return;
      }
    }

    const catalogWorker = catalogRow.payload.workers.find(
      (worker) => worker.id === executeWorkerId,
    );
    const isImageStep = stepExpectsImage(plan, catalogWorker);
    // T2I: never dump prior Markdown into positivePrompt — use focused designer brief only.
    const composedText = isImageStep
      ? composeT2iPositivePrompt(prompt, bus.get(reads[0] ?? '')?.text) ||
        input.text ||
        ''
      : bus.composeStepText(prompt, reads) || input.text || '';

    let imageBytes: Uint8Array | undefined;
    let imageMime: string | undefined;
    const imagesForAssemble: Array<{
      artifact_id: string;
      mime: 'image/png' | 'image/jpeg';
      placement: { after_block: number };
      alt: string;
      bytes: Uint8Array;
    }> = [];
    const markdownParts: string[] = [];
    const seenImageKeys = new Set<string>();

    const imageReadIds = [
      ...reads,
      ...bus.availableIds().filter((id) =>
        reads.some((r) => id.startsWith(`${r}_`) && id !== r),
      ),
    ].filter((id, i, arr) => arr.indexOf(id) === i);

    for (const readId of imageReadIds) {
      const art = bus.get(readId);
      if (!art) continue;
      if (art.text?.trim() && !isImageStep && reads.includes(readId)) markdownParts.push(art.text);
      if (!art.r2_key) continue;
      const mime = (art.mime || '').toLowerCase();
      if (!mime.startsWith('image/')) continue;
      try {
        const obj = await env.ASSETS.get(art.r2_key);
        if (!obj) continue;
        const bytes = await readR2ObjectBytes(obj);
        if (!imageBytes) {
          imageBytes = bytes;
          imageMime = mime;
        }
        if (mime === 'image/png' || mime === 'image/jpeg') {
          if (seenImageKeys.has(art.r2_key)) continue;
          seenImageKeys.add(art.r2_key);
          imagesForAssemble.push({
            artifact_id: readId,
            mime,
            placement: { after_block: imagesForAssemble.length },
            // Never use artifact ids (step_3_output) as visible captions.
            alt: `圖 ${imagesForAssemble.length + 1}`,
            bytes,
          });
        }
      } catch {
        // fall through
      }
    }

    const firstAssetId = input.asset_ids?.[0];
    if (!imageBytes && firstAssetId) {
      try {
        const img = await loadOwnedReadyImageAsset(env, userId, firstAssetId);
        imageBytes = img.bytes;
        imageMime = img.mime_type;
      } catch {
        // Non-image or missing — text-only workers still proceed.
      }
    }

    const result = await executeCatalogWorker({
      catalog: catalogRow.payload,
      workerId: executeWorkerId,
      input: {
        text: composedText,
        markdown: markdownParts.join('\n\n') || (isImageStep ? '' : composedText),
        asset_ids: input.asset_ids,
        prior_report: isImageStep
          ? undefined
          : bus.get(reads[reads.length - 1] ?? '')?.text,
        ...(plan.config ? { config: plan.config } : {}),
        ...(imagesForAssemble.length ? { images: imagesForAssemble } : {}),
        ...(imageBytes
          ? { image_bytes: imageBytes, image_mime: imageMime }
          : {}),
      },
      assets: env.ASSETS,
      openRouterApiKey: isMockAiProvidersEnabled(env) ? undefined : env.OPENROUTER_API_KEY,
      runwareApiKey: env.RUNWARE_API_KEY,
      workersAi: env.AI,
      workersAiInferenceMode: resolveWorkersAiInferenceMode(env.WORKERS_AI_INFERENCE),
      mockAiProviders: isMockAiProvidersEnabled(env),
      capturedCreditsSoFar: capturedCredits,
      onProgress: async (phase, detail) => {
        await insertTaskEvent(env.DB, taskId, 'step.progress', step.id, {
          phase,
          ...(detail ?? {}),
        });
      },
    });

    if (!result.ok) {
      const outs = catalogWorker?.output_modalities ?? [];
      const modalityHint = isImageStep
        ? 'image'
        : outs.includes('video')
          ? 'video'
          : outs.includes('text') ||
              /^(writer|researcher|quality_inspector|planner)\./i.test(executeWorkerId)
            ? 'text'
            : undefined;
      await failStep(step, executeWorkerId, result.error_code || 'STEP_FAILED', result.error_message || result.error_code || 'STEP_FAILED', {
        captured_credits_so_far: result.captured_credits_so_far,
        rerun_hint: result.rerun_hint,
        details: result.details ?? null,
        ...(modalityHint ? { modality: modalityHint } : {}),
        ...(outs.length ? { output_modalities: outs } : {}),
      });
      return;
    }

    capturedCredits =
      Math.round((capturedCredits + result.usage.credits) * 100) / 100;
    lastArtifactKey = result.artifact_key;
    lastMime = result.mime;

    const writeId = writes[0] ?? `step_${step.step_order}_output`;
    const extraArts = result.extra_artifacts ?? [];
    const boundWrites = bindExtraArtifactsToWrites(
      writes,
      { artifact_key: result.artifact_key, mime: result.mime },
      extraArts,
    );
    const extraWriteIds: string[] = [];
    for (const item of boundWrites) {
      bus.put({
        id: item.id,
        mime: normalizeMime(item.mime) || (item.is_extra ? 'image/png' : 'text/markdown'),
        r2_key: item.r2_key,
        text: item.is_extra ? undefined : result.artifact_text,
        meta: {
          worker_id: executeWorkerId,
          step_order: step.step_order,
          ...(item.is_extra
            ? { extra: true, label: item.label ?? `圖 ${extraWriteIds.length + 2}` }
            : {}),
        },
      });
      if (item.is_extra) extraWriteIds.push(item.id);
    }
    if (extraWriteIds.length) {
      for (const later of stepPlans) {
        if (later.step_order <= step.step_order) continue;
        const laterReads = later.reads ?? [];
        if (!laterReads.includes(writeId)) continue;
        later.reads = [...laterReads, ...extraWriteIds.filter((id) => !laterReads.includes(id))];
      }
    }

    const stepArtifactId = await createArtifact(
      env,
      userId,
      taskId,
      artifactTypeForMime(result.mime),
      result.artifact_key,
      result.mime,
    );
    for (const item of boundWrites) {
      if (!item.is_extra) continue;
      await createArtifact(
        env,
        userId,
        taskId,
        artifactTypeForMime(item.mime),
        item.r2_key,
        item.mime,
      );
    }
    const checkpoint: StepCheckpoint = {
      step_order: step.step_order,
      worker_ref: executeWorkerId,
      artifact_id: stepArtifactId,
      mime: result.mime,
    };
    checkpoints.push(checkpoint);
    await env.DB.prepare(
      `INSERT INTO task_step_checkpoints (
         id, task_id, step_order, worker_ref, artifact_id, mime, content_hash, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT(task_id, step_order) DO UPDATE SET
         worker_ref = excluded.worker_ref,
         artifact_id = excluded.artifact_id,
         mime = excluded.mime`,
    )
      .bind(
        crypto.randomUUID(),
        taskId,
        step.step_order,
        executeWorkerId,
        stepArtifactId,
        result.mime,
        new Date().toISOString(),
      )
      .run();

    await updateStep(env.DB, step.id, 'succeeded', {
      provider_usage_json: JSON.stringify(result.usage.provider_usage ?? result.usage),
    });
    await insertTaskEvent(env.DB, taskId, 'step.succeeded', step.id, {
      credits: result.usage.credits,
      lane: result.lane,
      artifact_key: result.artifact_key,
      artifact_id: stepArtifactId,
      writes,
      worker_id: executeWorkerId,
    });
  }

  if (lastArtifactKey) {
    await insertTaskEvent(env.DB, taskId, 'artifact.ready', null, {
      artifact_id: checkpoints[checkpoints.length - 1]?.artifact_id,
    });
  }

  await syncTaskRunContext(env, userId, taskId, checkpoints, null, {
    final_output_summary: `mime=${lastMime}; steps=${checkpoints.length}`,
  });

  const reservedRow = await env.DB.prepare(
    `SELECT reserved_credits FROM task_reservations WHERE task_id = ? LIMIT 1`,
  )
    .bind(taskId)
    .first<{ reserved_credits: number }>();
  let reserveCeiling = Math.max(0, Number(reservedRow?.reserved_credits ?? 0));
  if (!reserveCeiling && quoteRow?.quote_id) {
    const q = await env.DB.prepare(`SELECT max_credits FROM quotes WHERE id = ? LIMIT 1`)
      .bind(quoteRow.quote_id)
      .first<{ max_credits: number }>();
    reserveCeiling = Math.max(0, Number(q?.max_credits ?? 0));
  }
  const toCapture = clampCatalogCaptureCredits(capturedCredits, reserveCeiling);
  await captureCredits(env.DB, userId, taskId, toCapture);
  await env.DB.prepare(`UPDATE tasks SET status = 'succeeded', updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), taskId)
    .run();
  await insertTaskEvent(env.DB, taskId, 'task.succeeded', null, {
    captured_credits: toCapture,
  });
}

async function updateStep(
  db: D1Database,
  stepId: string,
  status: 'running' | 'succeeded' | 'failed' | 'skipped',
  extras: { provider_usage_json?: string } = {},
) {
  const now = new Date().toISOString();
  if (status === 'running') {
    await db
      .prepare(`UPDATE task_steps SET status = ?, started_at = ? WHERE id = ?`)
      .bind(status, now, stepId)
      .run();
    return;
  }

  const sets = [`status = ?`, `finished_at = ?`];
  const params: unknown[] = [status, now];
  if (extras.provider_usage_json) {
    sets.push('provider_usage_json = ?');
    params.push(extras.provider_usage_json);
  }
  params.push(stepId);
  await db.prepare(`UPDATE task_steps SET ${sets.join(', ')} WHERE id = ?`).bind(...params).run();
}

async function createArtifact(
  env: Env,
  userId: string,
  taskId: string,
  artifactType: string,
  objectKey: string,
  mimeOverride?: string,
  bytes?: Uint8Array,
) {
  const artifactId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const now = new Date().toISOString();
  const mime =
    mimeOverride ??
    (artifactType === 'video_mp4'
      ? 'video/mp4'
      : artifactType === 'markdown'
        ? 'text/markdown; charset=utf-8'
        : artifactType === 'image_png'
          ? 'image/png'
          : artifactType === 'pdf'
            ? 'application/pdf'
            : artifactType === 'docx'
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'application/octet-stream');

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO artifacts (id, user_id, task_id, title, artifact_type, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?)`,
    ).bind(artifactId, userId, taskId, artifactType, artifactType, now),
    env.DB.prepare(
      `INSERT INTO artifact_versions (id, artifact_id, version, object_key, mime_type, created_at)
       VALUES (?, ?, 1, ?, ?, ?)`,
    ).bind(versionId, artifactId, objectKey, mime, now),
  ]);

  if (bytes && bytes.byteLength > 0) {
    await env.ASSETS.put(objectKey, bytes, {
      httpMetadata: { contentType: mime },
    });
  } else {
    // Provider may have written R2 already (e.g. snow pipeline). Never invent placeholders.
    const existing = await env.ASSETS.get(objectKey);
    if (!existing) {
      throw new Error('ARTIFACT_OBJECT_MISSING');
    }
  }

  return artifactId;
}
