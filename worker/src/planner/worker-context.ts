import { opaqueWorkerRef } from '../catalog/projection';
import { isRuntimeReadyWorker } from '../catalog/resolve-worker-ref';
import { getPublishedCatalog } from '../catalog/store';
import {
  evaluateWorkerGeoEligibility,
  type GeoPolicyContext,
} from '../geo';
import {
  createKvProviderHealth,
  type ProviderHealthStore,
} from '../providers/health';
import type { PlannerWorkerContext } from './types';

const MODELISH_ABILITY_KEYS = /model|provider|binding|route|runware|openrouter|logical/i;

function sanitizeAbilities(raw: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (MODELISH_ABILITY_KEYS.test(key)) continue;
    if (
      typeof value === 'string' &&
      /\/|@|:/.test(value) &&
      /deepseek|gemini|seedance|seedream|kimi|openrouter|runware/i.test(value)
    ) {
      continue;
    }
    out[key] = value;
  }
  return out;
}

function truncate(text: string | undefined, max: number): string | undefined {
  if (!text?.trim()) return undefined;
  const t = text.trim();
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}

async function workerBindingCircuitOpen(
  worker: {
    bindings?: Array<{ provider: string; provider_model_id: string }>;
    output_modalities?: string[];
  },
  health: ProviderHealthStore,
  executionRegion: string,
): Promise<boolean> {
  const outs = worker.output_modalities ?? [];
  // Only gate generative image/video bindings; local tools have no provider circuit.
  if (!outs.includes('image') && !outs.includes('video')) return false;
  const bindings = worker.bindings ?? [];
  if (!bindings.length) return false;
  // Open if ALL bindings are circuit-open; keep worker if any binding is healthy.
  let anyHealthy = false;
  for (const b of bindings) {
    const open = await health.isCircuitOpen({
      provider: b.provider,
      model_id: b.provider_model_id,
      execution_region: executionRegion,
    });
    if (!open) anyHealthy = true;
  }
  return !anyHealthy;
}

/**
 * Compact published-worker summaries for planner system context.
 * Allowlist: active ∧ runtime_ready ∧ ¬draft ∧ ¬circuit-open (image/video)
 *   ∧ geo-eligible (when GEO_ROUTING_MODE=enforce; unknown→asia_primary).
 * Includes opaque worker_ref for B-draft allowlist; omits model/provider fields.
 * Eligibility country = server `request.cf.country` via GeoPolicyContext — NEVER Accept-Language/locale.
 */
export async function listPlannerWorkerContext(
  db: D1Database,
  opts?: {
    environment?: string;
    kv?: KVNamespace | null;
    execution_region?: string;
    /** When mode=enforce, filters denylisted (e.g. Gemini under asia_primary). */
    geo?: GeoPolicyContext | null;
  },
): Promise<PlannerWorkerContext[]> {
  const published = await getPublishedCatalog(db, { environment: opts?.environment });
  const health = createKvProviderHealth(opts?.kv ?? null);
  const executionRegion = opts?.execution_region?.trim() || 'worker-egress';
  const geo = opts?.geo ?? null;
  const out: PlannerWorkerContext[] = [];

  for (const worker of published.payload.workers ?? []) {
    if (!isRuntimeReadyWorker(worker)) continue;
    if (worker.visibility === 'internal') continue;

    // Planner allowlist invariant: NEVER offer a worker that is region-blocked at
    // the provider, regardless of GEO_ROUTING_MODE (enforce OR shadow). Shadow/off
    // only governs silent auto-remap / switch behaviour, not whether a plainly
    // geo-denied model (e.g. Gemini under asia_primary → OpenRouter 403
    // "not available in your region") is exposed to the Assistant as a selectable
    // worker. Opt out entirely only via explicit GEO_ROUTING_MODE=off.
    if (geo && geo.mode !== 'off') {
      const decision = evaluateWorkerGeoEligibility(
        {
          id: worker.id,
          logical_model_id: worker.logical_model_id,
          model_route: worker.model_route,
          runtime_ready: worker.runtime_ready,
          bindings: worker.bindings,
          geo_profile: worker.geo_profile,
          modality: worker.modality,
          input_modalities: worker.input_modalities,
          output_modalities: worker.output_modalities,
        },
        geo.normalized,
      );
      if (!decision.eligible) continue;
    }

    if (await workerBindingCircuitOpen(worker, health, executionRegion)) {
      continue;
    }

    const roleTitle =
      worker.role_title?.trim() ||
      worker.display_name?.trim() ||
      worker.display_name_en?.trim();
    if (!roleTitle) continue;

    const workerRef = await opaqueWorkerRef(worker.id);
    const description = truncate(worker.description, 120);
    const basePromptSummary = truncate(worker.base_prompt, 200);

    out.push({
      worker_ref: workerRef,
      role_title: roleTitle,
      ...(worker.tier ? { tier: worker.tier } : {}),
      ...(worker.specialties?.length ? { specialties: [...worker.specialties] } : {}),
      ...(worker.search_tags?.length ? { search_tags: [...worker.search_tags] } : {}),
      abilities: sanitizeAbilities(worker.abilities),
      ...(worker.input_modalities?.length
        ? { input_modalities: [...worker.input_modalities] }
        : {}),
      ...(worker.output_modalities?.length
        ? { output_modalities: [...worker.output_modalities] }
        : {}),
      ...(worker.io_contract
        ? {
            io_contract: {
              ...(worker.io_contract.input_mimes
                ? { input_mimes: [...worker.io_contract.input_mimes] }
                : {}),
              ...(worker.io_contract.output_mimes
                ? { output_mimes: [...worker.io_contract.output_mimes] }
                : {}),
            },
          }
        : {}),
      ...(description ? { description } : {}),
      ...(basePromptSummary ? { base_prompt_summary: basePromptSummary } : {}),
      // Server-only ranking hints for preferOfficialDefault (not for client echo).
      ...(worker.logical_model_id
        ? { logical_model_id: worker.logical_model_id }
        : {}),
      ...(worker.geo_profile && typeof worker.geo_profile.asia_safe === 'boolean'
        ? { asia_safe: worker.geo_profile.asia_safe }
        : {}),
      workers_ai_priority_1: (worker.bindings ?? []).some(
        (b) =>
          (b.provider || '').toLowerCase() === 'workers-ai' &&
          (typeof b.priority !== 'number' || b.priority === 1),
      ),
      catalog_index: out.length,
      estimated_credits: (() => {
        const b =
          (worker.bindings ?? []).find((x) => x.priority === 1) ??
          (worker.bindings ?? [])[0];
        if (b && typeof b.cost_basis_usd_per_m_prompt === 'number') {
          return b.cost_basis_usd_per_m_prompt;
        }
        if (b && typeof b.cost_basis_usd === 'number') {
          return b.cost_basis_usd * 1000;
        }
        return null;
      })(),
    });
  }

  return out.slice(0, 80);
}
