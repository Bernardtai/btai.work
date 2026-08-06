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

export type GeoReplacementSuggestion = {
  capability_class: string;
  /** Catalog ids (server / tests). */
  suggested_worker_ids: string[];
  /** Opaque refs for API / consumer (Role-forward). */
  suggested_worker_refs: string[];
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

function candidatePool(opts: {
  deniedWorkerId: string;
  workers: CatalogWorker[];
  normalized: NormalizedCountry;
  requireMultimedia: boolean;
}): CatalogWorker[] {
  const capability_class = capabilityClassOf(opts.deniedWorkerId);
  const out: CatalogWorker[] = [];
  for (const worker of opts.workers) {
    if (worker.id === opts.deniedWorkerId) continue;
    if (capabilityClassOf(worker.id) !== capability_class) continue;
    if (!isRuntimeReadyWorker(worker)) continue;
    if (worker.status === 'draft' || worker.status === 'disabled') continue;
    if (worker.visibility === 'hidden') continue;
    const profile = resolveWorkerGeoProfile(worker);
    if (opts.requireMultimedia && !profile.multimodal && isMultimediaCapabilityClass(capability_class)) {
      continue;
    }
    const decision = evaluateWorkerGeoEligibility(toCandidate(worker), opts.normalized);
    if (!decision.eligible) continue;
    out.push(worker);
  }
  return out;
}

function rankReplacementIds(
  denied: CatalogWorker | WorkerGeoCandidate | undefined,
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
    // Prefer closer tier labels when present on id.
    if (denied && worker.tier && (denied as CatalogWorker).tier === worker.tier) score += 5;
    return { id: worker.id, score };
  });
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored.map((s) => s.id);
}

/**
 * Same capability-class replacements that are runtime_ready ∧ geo-eligible.
 * Pre-quote / validate only — never mutate a frozen Quote snapshot.
 */
export async function suggestGeoReplacements(opts: {
  deniedWorkerId: string;
  workers: CatalogWorker[];
  normalized: NormalizedCountry;
  /** Cap suggestions (stable sort by rank then id). */
  limit?: number;
}): Promise<GeoReplacementSuggestion> {
  const capability_class = capabilityClassOf(opts.deniedWorkerId);
  const denied = opts.workers.find((w) => w.id === opts.deniedWorkerId);
  const requireMultimedia = isMultimediaCapabilityClass(capability_class);
  const pool = candidatePool({
    deniedWorkerId: opts.deniedWorkerId,
    workers: opts.workers,
    normalized: opts.normalized,
    requireMultimedia,
  });
  const ranked = rankReplacementIds(denied, pool);
  const limit = opts.limit ?? 8;
  const trimmed = ranked.slice(0, limit);
  const suggested_worker_refs = await Promise.all(trimmed.map((id) => opaqueWorkerRef(id)));

  return {
    capability_class,
    suggested_worker_ids: trimmed,
    suggested_worker_refs,
  };
}

/** Pick the single best same-class geo-eligible replacement, or null. */
export function pickBestGeoReplacement(opts: {
  deniedWorkerId: string;
  workers: CatalogWorker[];
  normalized: NormalizedCountry;
}): CatalogWorker | null {
  const capability_class = capabilityClassOf(opts.deniedWorkerId);
  const denied = opts.workers.find((w) => w.id === opts.deniedWorkerId);
  const requireMultimedia = isMultimediaCapabilityClass(capability_class);
  const pool = candidatePool({
    deniedWorkerId: opts.deniedWorkerId,
    workers: opts.workers,
    normalized: opts.normalized,
    requireMultimedia,
  });
  const ranked = rankReplacementIds(denied, pool);
  const bestId = ranked[0];
  if (!bestId) return null;
  return opts.workers.find((w) => w.id === bestId) ?? null;
}

/** Build details payload for WORKER_GEO_UNAVAILABLE (validate / quote / resolve). */
export async function buildGeoUnavailableDetails(opts: {
  deniedWorkerId: string;
  deniedWorkerRef: string;
  stepIndex: number;
  workers: CatalogWorker[];
  geo: GeoPolicyContext;
}): Promise<Record<string, unknown>> {
  const suggestions = await suggestGeoReplacements({
    deniedWorkerId: opts.deniedWorkerId,
    workers: opts.workers,
    normalized: opts.geo.normalized,
  });
  return {
    step_index: opts.stepIndex,
    denied_worker_id: opts.deniedWorkerId,
    denied_worker_ref: opts.deniedWorkerRef,
    capability_class: suggestions.capability_class,
    market_tier: opts.geo.normalized.market_tier,
    country: opts.geo.normalized.country,
    suggested_worker_ids: suggestions.suggested_worker_ids,
    suggested_worker_refs: suggestions.suggested_worker_refs,
    /** Explicit: caller must edit Crew / requote — never silent swap. */
    requires_requote: true,
  };
}

export type { GeoRemapRecord };
