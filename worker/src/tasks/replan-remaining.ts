/**
 * User-approved replan of failed step + downstream remainder.
 * Always creates a new Quote/reservation — never silent paid retry.
 */

import { getPublishedCatalog } from '../catalog/store';
import {
  computeCatalogStepsQuote,
  type CatalogStepPlan,
} from '../pricing/my-crew-quote';
import type { Env } from '../env';
import {
  buildFailureEnvelope,
  remainderStartOrder,
  type FailureEnvelope,
  type StepCheckpoint,
} from './failure-envelope';

async function hashSnapshot(payload: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export class ReplanError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ReplanError';
  }
}

export type ReplanResumeSeed = {
  step_order: number;
  worker_ref: string;
  artifact_id: string;
  write_ids: string[];
  mime: string;
  r2_key: string;
  text?: string;
};

export type ReplanResumeSnapshot = {
  strategy: 'replan_remaining';
  from_task_id: string;
  failed_step_order: number;
  approval: true;
  seeds: ReplanResumeSeed[];
  preserved_artifact_ids: string[];
};

type StepPlanRow = {
  step_order: number;
  worker_id: string;
  worker_ref?: string;
  prompt?: string;
  reads?: string[];
  writes?: string[];
  role_label?: string;
  config?: Record<string, unknown>;
};

type CrewStepRow = {
  step_order: number;
  worker_id: string;
  legacy_worker_id?: string | null;
  model_route?: string | null;
  logical_model_id?: string | null;
  capability?: string;
  kind?: string | null;
  allowed_bindings?: Array<{
    provider: string;
    provider_model_id: string;
    priority?: number;
  }>;
};

export type ReplanRemainingInput = {
  approval: boolean;
  text?: string;
  /** Opaque worker_ref approved by user to replace the failed image step. */
  replacement_worker_ref?: string | null;
};

/**
 * Validate replacement candidate against envelope + catalog (opaque refs only).
 */
export async function resolveReplanReplacement(opts: {
  envelope: FailureEnvelope;
  replacement_worker_ref: string | null | undefined;
  catalog: import('../catalog/document-types').CatalogDocument;
  health: import('../providers/health').ProviderHealthStore;
  execution_region: string;
}): Promise<{
  worker_id: string;
  worker_ref: string;
  role_label: string;
  model_route: string | null;
  bindings: Array<{ provider: string; provider_model_id: string; priority?: number }>;
} | null> {
  const raw = opts.replacement_worker_ref?.trim();
  if (!raw) return null;

  const candidates = opts.envelope.candidate_worker_refs ?? [];
  if (!candidates.includes(raw)) {
    throw new ReplanError(
      'REPLAN_CANDIDATE_INVALID',
      'Approved replacement worker is not in the offered candidate list.',
    );
  }
  if (raw === opts.envelope.failed_worker_ref && candidates.length > 1) {
    // Same as failed while alternatives exist — treat as retry_same, not swap.
    return null;
  }

  const { resolveWorkerRef, buildWorkerRefMap, isRuntimeReadyWorker } = await import(
    '../catalog/resolve-worker-ref'
  );
  const refMap = await buildWorkerRefMap(opts.catalog);
  const resolved = await resolveWorkerRef(opts.catalog, raw, refMap);
  if (!resolved || !isRuntimeReadyWorker(resolved.worker)) {
    throw new ReplanError(
      'REPLAN_CANDIDATE_NOT_READY',
      'Replacement worker is not runtime_ready.',
    );
  }
  const outs = resolved.worker.output_modalities ?? [];
  if (!outs.includes('image') || outs.includes('video')) {
    throw new ReplanError(
      'REPLAN_CANDIDATE_INCOMPATIBLE',
      'Replacement worker is not a compatible still-image worker.',
    );
  }
  const mimes = resolved.worker.io_contract?.output_mimes ?? [];
  if (mimes.length && !mimes.some((m) => m.startsWith('image/'))) {
    throw new ReplanError(
      'REPLAN_CANDIDATE_INCOMPATIBLE',
      'Replacement worker MIME contract is not image/*.',
    );
  }

  const binding =
    (resolved.worker.bindings ?? []).find((b) => b.provider === 'runware') ??
    (resolved.worker.bindings ?? [])[0];
  if (!binding) {
    throw new ReplanError(
      'REPLAN_CANDIDATE_NOT_READY',
      'Replacement worker has no provider binding.',
    );
  }
  const open = await opts.health.isCircuitOpen({
    provider: binding.provider,
    model_id: binding.provider_model_id,
    execution_region: opts.execution_region,
  });
  if (open) {
    throw new ReplanError(
      'REPLAN_CANDIDATE_UNHEALTHY',
      'Replacement worker binding is temporarily unavailable.',
    );
  }

  return {
    worker_id: resolved.worker_id,
    worker_ref: resolved.worker_ref,
    role_label:
      resolved.worker.role_title ||
      resolved.worker.display_name ||
      '影像 Worker',
    model_route: resolved.worker.model_route ?? null,
    bindings: (resolved.worker.bindings ?? []).map((b) => ({
      provider: b.provider,
      provider_model_id: b.provider_model_id,
      ...(b.priority !== undefined ? { priority: b.priority } : {}),
    })),
  };
}

/** Validate first remainder step can read from seeds ∪ user_input. */
export function validateReplanHandoff(opts: {
  remainderPlans: Array<{ step_order: number; reads?: string[] }>;
  seedWriteIds: Set<string>;
}): void {
  const first = opts.remainderPlans[0];
  if (!first) {
    throw new ReplanError('REPLAN_NO_REMAINDER', 'No remaining steps to replan.');
  }
  const reads = first.reads?.length ? first.reads : [];
  for (const id of reads) {
    if (id === 'user_input') continue;
    if (!opts.seedWriteIds.has(id)) {
      throw new ReplanError(
        'REPLAN_HANDOFF_INVALID',
        `Remainder step ${first.step_order} requires "${id}" but no successful checkpoint provides it.`,
      );
    }
  }
}

export function parseReplanResume(
  snapshot: Record<string, unknown> | null | undefined,
): ReplanResumeSnapshot | null {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const resume = snapshot.resume;
  if (!resume || typeof resume !== 'object' || Array.isArray(resume)) return null;
  const row = resume as Record<string, unknown>;
  if (row.strategy !== 'replan_remaining' || row.approval !== true) return null;
  if (typeof row.from_task_id !== 'string' || typeof row.failed_step_order !== 'number') {
    return null;
  }
  const seeds = Array.isArray(row.seeds) ? (row.seeds as ReplanResumeSeed[]) : [];
  return {
    strategy: 'replan_remaining',
    from_task_id: row.from_task_id,
    failed_step_order: row.failed_step_order,
    approval: true,
    seeds,
    preserved_artifact_ids: Array.isArray(row.preserved_artifact_ids)
      ? (row.preserved_artifact_ids as string[])
      : [],
  };
}

function plansToCatalogSteps(
  plans: StepPlanRow[],
  crewSteps: CrewStepRow[],
): CatalogStepPlan[] {
  return plans.map((p) => {
    const crew = crewSteps.find((c) => c.step_order === p.step_order);
    return {
      step_order: p.step_order,
      worker_id: p.worker_id,
      worker_ref: p.worker_ref ?? p.worker_id,
      role_label: p.role_label,
      prompt: p.prompt?.trim() || `Complete step ${p.step_order}.`,
      reads: p.reads?.length ? p.reads : [],
      writes: p.writes?.length ? p.writes : [`step_${p.step_order}_output`],
      model_route: crew?.model_route ?? null,
      logical_model_id: null,
      capability: 'generic',
      kind: null,
      allowed_bindings: [],
    };
  });
}

async function loadArtifactObject(
  db: D1Database,
  artifactId: string,
): Promise<{ object_key: string; mime_type: string } | null> {
  return db
    .prepare(
      `SELECT object_key, mime_type FROM artifact_versions
       WHERE artifact_id = ? ORDER BY version DESC LIMIT 1`,
    )
    .bind(artifactId)
    .first<{ object_key: string; mime_type: string }>();
}

/**
 * Build remainder quote + return snapshot payload (caller inserts quote / creates task).
 */
export async function buildReplanRemainingQuotePayload(
  env: Env,
  userId: string,
  failedTaskId: string,
  opts: ReplanRemainingInput,
): Promise<{
  crew_id: string;
  envelope: FailureEnvelope;
  checkpoints: StepCheckpoint[];
  computation: ReturnType<typeof computeCatalogStepsQuote>;
  execution_snapshot: Record<string, unknown>;
  preserved_artifact_ids: string[];
  swapped_worker_ref?: string;
}> {
  if (!opts.approval) {
    throw new ReplanError(
      'REPLAN_APPROVAL_REQUIRED',
      'Explicit approval is required before replan_remaining (no silent paid retry).',
    );
  }

  const taskRow = await env.DB.prepare(
    `SELECT id, user_id, quote_id, source_id, status FROM tasks WHERE id = ? AND user_id = ? LIMIT 1`,
  )
    .bind(failedTaskId, userId)
    .first<{
      id: string;
      user_id: string;
      quote_id: string | null;
      source_id: string;
      status: string;
    }>();

  if (!taskRow) {
    throw new ReplanError('REPLAN_TASK_NOT_FOUND', 'Failed task not found.');
  }
  if (taskRow.status !== 'failed') {
    throw new ReplanError(
      'REPLAN_TASK_NOT_FAILED',
      `Task status is ${taskRow.status}; replan_remaining only applies to failed tasks.`,
    );
  }
  if (!taskRow.quote_id) {
    throw new ReplanError('REPLAN_QUOTE_MISSING', 'Failed task has no quote snapshot.');
  }

  const failStep = await env.DB.prepare(
    `SELECT failure_json, step_order FROM task_steps
     WHERE task_id = ? AND status = 'failed' ORDER BY step_order ASC LIMIT 1`,
  )
    .bind(failedTaskId)
    .first<{ failure_json: string | null; step_order: number }>();

  let envelope: FailureEnvelope | null = null;
  if (failStep?.failure_json) {
    try {
      envelope = JSON.parse(failStep.failure_json) as FailureEnvelope;
    } catch {
      envelope = null;
    }
  }
  if (!envelope) {
    // Reconstruct minimal envelope from checkpoints if JSON missing.
    const cps = await env.DB.prepare(
      `SELECT step_order, worker_ref, artifact_id, mime, content_hash
       FROM task_step_checkpoints WHERE task_id = ? ORDER BY step_order ASC`,
    )
      .bind(failedTaskId)
      .all<StepCheckpoint>();
    envelope = buildFailureEnvelope({
      class: 'tool',
      error_code: 'TASK_FAILED',
      failed_step_order: failStep?.step_order ?? 1,
      failed_worker_ref: 'unknown',
      checkpoints: cps.results ?? [],
    });
  }

  const startOrder = remainderStartOrder(envelope);
  const checkpointRows = await env.DB.prepare(
    `SELECT step_order, worker_ref, artifact_id, mime, content_hash
     FROM task_step_checkpoints WHERE task_id = ? ORDER BY step_order ASC`,
  )
    .bind(failedTaskId)
    .all<StepCheckpoint>();
  const checkpoints = (checkpointRows.results ?? []).filter(
    (c) => c.step_order < startOrder,
  );

  const quote = await env.DB.prepare(
    `SELECT route_snapshot_json FROM quotes WHERE id = ? LIMIT 1`,
  )
    .bind(taskRow.quote_id)
    .first<{ route_snapshot_json: string | null }>();

  if (!quote?.route_snapshot_json) {
    throw new ReplanError('REPLAN_SNAPSHOT_MISSING', 'Original quote snapshot missing.');
  }

  let snap: Record<string, unknown>;
  try {
    snap = JSON.parse(quote.route_snapshot_json) as Record<string, unknown>;
  } catch {
    throw new ReplanError('REPLAN_SNAPSHOT_INVALID', 'Original quote snapshot is corrupt.');
  }

  const allPlans = Array.isArray(snap.step_plans)
    ? (snap.step_plans as StepPlanRow[])
    : [];
  const allCrewSteps = Array.isArray(snap.crew_steps)
    ? (snap.crew_steps as CrewStepRow[])
    : [];
  const remainderPlans = allPlans.filter((p) => p.step_order >= startOrder);
  const remainderCrew = allCrewSteps.filter((p) => p.step_order >= startOrder);

  if (!remainderPlans.length) {
    throw new ReplanError('REPLAN_NO_REMAINDER', 'No remaining steps after failure point.');
  }

  const seeds: ReplanResumeSeed[] = [];
  const seedWriteIds = new Set<string>();

  for (const cp of checkpoints) {
    const plan = allPlans.find((p) => p.step_order === cp.step_order);
    const writeIds =
      plan?.writes?.length ? plan.writes : [`step_${cp.step_order}_output`];
    const obj = await loadArtifactObject(env.DB, cp.artifact_id);
    if (!obj?.object_key) {
      throw new ReplanError(
        'REPLAN_HANDOFF_INVALID',
        `Checkpoint artifact ${cp.artifact_id} for step ${cp.step_order} is missing from storage.`,
      );
    }
    let text: string | undefined;
    const mime = obj.mime_type || cp.mime;
    if (mime.startsWith('text/') || mime.includes('markdown')) {
      try {
        const r2 = await env.ASSETS.get(obj.object_key);
        if (r2 && typeof r2.arrayBuffer === 'function') {
          text = new TextDecoder().decode(new Uint8Array(await r2.arrayBuffer()));
        } else if (r2 && 'body' in r2 && r2.body instanceof Uint8Array) {
          text = new TextDecoder().decode(r2.body);
        }
      } catch {
        text = undefined;
      }
    }
    seeds.push({
      step_order: cp.step_order,
      worker_ref: cp.worker_ref,
      artifact_id: cp.artifact_id,
      write_ids: writeIds,
      mime,
      r2_key: obj.object_key,
      ...(text !== undefined ? { text } : {}),
    });
    for (const w of writeIds) seedWriteIds.add(w);
  }

  validateReplanHandoff({ remainderPlans, seedWriteIds });

  const catalogRow = await getPublishedCatalog(env.DB, { environment: env.ENVIRONMENT });
  const { createKvProviderHealth } = await import('../providers/health');
  const health = createKvProviderHealth(env.KV);
  const executionRegion = 'worker-egress';

  const swap = await resolveReplanReplacement({
    envelope,
    replacement_worker_ref: opts.replacement_worker_ref,
    catalog: catalogRow.payload,
    health,
    execution_region: executionRegion,
  });

  // No candidates besides failed → cannot fake swap; caller may still retry_same.
  if (
    opts.replacement_worker_ref?.trim() &&
    !swap &&
    (envelope.candidate_worker_refs?.length ?? 0) <= 1
  ) {
    throw new ReplanError(
      'REPLAN_NO_CANDIDATE',
      'No compatible healthy image worker is available to swap. Retry same, remove illustrations, or edit the requirement.',
    );
  }

  let patchedPlans = remainderPlans.map((p) => ({ ...p }));
  let patchedCrew = remainderCrew.map((c) => ({ ...c }));
  if (swap) {
    patchedPlans = patchedPlans.map((p) =>
      p.step_order === startOrder
        ? {
            ...p,
            worker_id: swap.worker_id,
            worker_ref: swap.worker_ref,
            role_label: swap.role_label,
          }
        : p,
    );
    patchedCrew = patchedCrew.map((c) =>
      c.step_order === startOrder
        ? {
            ...c,
            worker_id: swap.worker_id,
            model_route: swap.model_route,
            allowed_bindings: swap.bindings,
          }
        : c,
    );
  }

  const catalogSteps = plansToCatalogSteps(patchedPlans, patchedCrew);
  const computation = computeCatalogStepsQuote(
    catalogRow.payload,
    taskRow.source_id,
    catalogSteps,
    { text: opts.text ?? '' },
  );

  const baseSnap = {
    ...(computation.execution_snapshot as unknown as Record<string, unknown>),
    catalog_version: catalogRow.payload.catalog_version,
    // Ensure swapped step_plans are what execute will run.
    step_plans: patchedPlans.map((p) => ({
      step_order: p.step_order,
      worker_id: p.worker_id,
      worker_ref: p.worker_ref,
      prompt: p.prompt,
      reads: p.reads,
      writes: p.writes,
      role_label: p.role_label,
      ...(p.config ? { config: p.config } : {}),
    })),
    resume: {
      strategy: 'replan_remaining',
      from_task_id: failedTaskId,
      failed_step_order: startOrder,
      approval: true,
      seeds,
      preserved_artifact_ids: envelope.completed_artifact_ids,
      ...(swap ? { replacement_worker_ref: swap.worker_ref } : {}),
    } satisfies ReplanResumeSnapshot & { replacement_worker_ref?: string },
  };

  const { snapshot_hash: _omit, ...hashBody } = baseSnap as {
    snapshot_hash?: string;
  } & Record<string, unknown>;
  void _omit;
  const snapshot_hash = await hashSnapshot(hashBody);
  const execution_snapshot = { ...hashBody, snapshot_hash };

  return {
    crew_id: taskRow.source_id,
    envelope,
    checkpoints,
    computation,
    execution_snapshot,
    preserved_artifact_ids: envelope.completed_artifact_ids,
    ...(swap ? { swapped_worker_ref: swap.worker_ref } : {}),
  };
}
