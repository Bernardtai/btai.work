/**
 * Auto-remap resolver for geo-denied workers.
 *
 * Pure, testable: for each step whose worker_ref is geo-DENIED (when geo applies),
 * selects the top equivalent-capability, runtime_ready, geo-eligible replacement
 * and produces a remap record. If no equivalent candidate exists, the step stays
 * denied.
 *
 * In shadow mode, produces remap records for telemetry/audit but signals the
 * caller not to mutate behavior automatically.
 */

import { opaqueWorkerRef } from '../catalog/projection';
import { isRuntimeReadyWorker } from '../catalog/resolve-worker-ref';
import type { CatalogWorker } from '../catalog/document-types';
import { capabilityClassOf } from './capability';
import { evaluateWorkerGeoEligibility } from './filter';
import {
  isAsiaSafeFamily,
  isMultimediaCapabilityClass,
  resolveWorkerGeoProfile,
} from './profile';
import type {
  GeoPolicyContext,
  GeoRemapRecord,
  NormalizedCountry,
  WorkerGeoCandidate,
} from './types';

export type AutoRemapRecord = {
  original_worker_ref: string;
  remapped_worker_ref: string;
  capability_class: string;
  notice: true;
};

export type AutoRemapResult = {
  /** Steps that were successfully auto-remapped. */
  remaps: AutoRemapRecord[];
  /** Steps with no equivalent candidate — caller should surface NEEDS_REQUOTE. */
  remaining_denied: Array<{
    worker_id: string;
    worker_ref: string;
    capability_class: string;
  }>;
};

function toCandidate(worker: CatalogWorker | WorkerGeoCandidate): WorkerGeoCandidate {
  return {
    id: worker.id,
    logical_model_id: worker.logical_model_id,
    model_route: worker.model_route,
    runtime_ready: worker.runtime_ready,
    bindings: worker.bindings,
    geo_profile: (worker as CatalogWorker).geo_profile,
    modality: (worker as CatalogWorker).modality,
    input_modalities: (worker as CatalogWorker).input_modalities,
    output_modalities: (worker as CatalogWorker).output_modalities,
  };
}

/**
 * Build a candidate pool of same-capability-class, runtime_ready, geo-eligible
 * replacement workers for a denied worker. Reuses logic from remap.ts candidatePool.
 */
function replacementCandidatePool(opts: {
  deniedWorkerId: string;
  workers: CatalogWorker[];
  normalized: NormalizedCountry;
}): CatalogWorker[] {
  const capability_class = capabilityClassOf(opts.deniedWorkerId);
  const requireMultimedia = isMultimediaCapabilityClass(capability_class);
  const out: CatalogWorker[] = [];
  for (const worker of opts.workers) {
    if (worker.id === opts.deniedWorkerId) continue;
    if (capabilityClassOf(worker.id) !== capability_class) continue;
    if (!isRuntimeReadyWorker(worker)) continue;
    if (worker.status === 'draft' || worker.status === 'disabled') continue;
    if (worker.visibility === 'hidden') continue;
    const profile = resolveWorkerGeoProfile(worker);
    if (requireMultimedia && !profile.multimodal) continue;
    const decision = evaluateWorkerGeoEligibility(toCandidate(worker), opts.normalized);
    if (!decision.eligible) continue;
    out.push(worker);
  }
  return out;
}

/** Rank replacement candidates. Same logic as remap.ts rankReplacementIds. */
function rankReplacementIds(
  denied: CatalogWorker | undefined,
  candidates: CatalogWorker[],
): string[] {
  const deniedProfile = denied ? resolveWorkerGeoProfile(denied) : null;
  const preferred = deniedProfile?.preferred_replacement_family ?? null;
  const scored = candidates.map((worker) => {
    const profile = resolveWorkerGeoProfile(worker);
    let score = 0;
    if (preferred && profile.replacement_family === preferred) score += 100;
    if (profile.asia_safe) score += 40;
    if (isAsiaSafeFamily(profile.replacement_family)) score += 20;
    if (preferred === 'minimax' && profile.replacement_family === 'minimax') score += 30;
    if (deniedProfile?.multimodal && profile.multimodal) score += 10;
    if (denied && worker.tier && (denied as CatalogWorker).tier === worker.tier) score += 5;
    return { id: worker.id, score };
  });
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored.map((s) => s.id);
}

type PlanStepWithWorkerRef = {
  worker_ref: string;
  worker_id: string;
};

/**
 * Auto-remap geo-denied plan steps.
 *
 * For each step whose worker is geo-denied, finds the best same-capability-class
 * geo-eligible replacement and produces a remap record. Steps with no equivalent
 * candidate are returned in `remaining_denied`.
 *
 * @param geoApplies - whether GEO_ROUTING_MODE is `enforce`. When false (shadow/off),
 *   remaps are still computed for telemetry but the caller should NOT change behavior.
 */
export async function autoRemapDeniedWorkers(opts: {
  planSteps: PlanStepWithWorkerRef[];
  workers: CatalogWorker[];
  normalized: NormalizedCountry;
  geoApplies: boolean;
}): Promise<AutoRemapResult> {
  const remaps: AutoRemapRecord[] = [];
  const remaining_denied: AutoRemapResult['remaining_denied'] = [];

  for (const step of opts.planSteps) {
    const worker = opts.workers.find((w) => w.id === step.worker_id);
    if (!worker) continue;

    const decision = evaluateWorkerGeoEligibility(
      toCandidate(worker),
      opts.normalized,
    );
    if (decision.eligible) continue;

    // Geo-denied: find best replacement
    const candidates = replacementCandidatePool({
      deniedWorkerId: worker.id,
      workers: opts.workers,
      normalized: opts.normalized,
    });
    const ranked = rankReplacementIds(worker, candidates);
    const bestId = ranked[0];

    if (!bestId) {
      // No equivalent candidate — caller must surface NEEDS_REQUOTE
      remaining_denied.push({
        worker_id: worker.id,
        worker_ref: step.worker_ref,
        capability_class: capabilityClassOf(worker.id),
      });
      continue;
    }

    const replacement = opts.workers.find((w) => w.id === bestId);
    if (!replacement) continue;

    const remappedRef = await opaqueWorkerRef(replacement.id);
    remaps.push({
      original_worker_ref: step.worker_ref,
      remapped_worker_ref: remappedRef,
      capability_class: capabilityClassOf(worker.id),
      notice: true,
    });
  }

  return { remaps, remaining_denied };
}

/**
 * Compute shadow-mode would-be remaps for telemetry logging.
 * Called when geo.apply === false but we want to know what WOULD be remapped.
 */
export async function computeShadowRemaps(opts: {
  planSteps: PlanStepWithWorkerRef[];
  workers: CatalogWorker[];
  normalized: NormalizedCountry;
}): Promise<AutoRemapResult> {
  return autoRemapDeniedWorkers({
    planSteps: opts.planSteps,
    workers: opts.workers,
    normalized: opts.normalized,
    geoApplies: false,
  });
}
