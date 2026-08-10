import {
  COUNTRY_EXTRA_MODEL_DENY,
  GATE_B_STUB_APPROVED,
  GEO_POLICY_VERSION,
} from './seed-policy';
import { resolveWorkerGeoProfile } from './profile';
import type {
  GeoEligibilityDecision,
  GeoPolicyContext,
  MarketTier,
  NormalizedCountry,
  WorkerGeoCandidate,
} from './types';
import { geoRoutingApplies, resolveGeoRoutingMode } from './mode';
import { normalizeCountry } from './normalize';

function matchesDenySubstring(haystack: string, needles: readonly string[]): boolean {
  const lower = haystack.toLowerCase();
  return needles.some((n) => lower.includes(n.toLowerCase()));
}

function countryExtraNeedles(country: string): string[] {
  const extra = COUNTRY_EXTRA_MODEL_DENY[country];
  return extra?.length ? [...extra] : [];
}

function bindingDenied(
  binding: { provider_model_id: string },
  needles: readonly string[],
): boolean {
  return matchesDenySubstring(binding.provider_model_id, needles);
}

/**
 * Dual-gate eligibility for one Worker (product country ∧ gate-B stub ∧ geo_profile).
 * Caller still enforces runtime_ready separately for Planner/Quote allowlists.
 *
 * SSOT preference: per-worker `geo_profile.allow_market_tiers` / `deny_countries`.
 * Seed Gemini denylist is encoded into derived profiles for fragile surfaces.
 */
export function evaluateWorkerGeoEligibility(
  worker: WorkerGeoCandidate,
  normalized: NormalizedCountry,
): GeoEligibilityDecision {
  const profile = resolveWorkerGeoProfile(worker);
  const gateB = GATE_B_STUB_APPROVED;

  if (!gateB) {
    return {
      eligible: false,
      reason: 'gate_b_stub_deny',
      gate_a: true,
      gate_b: false,
      market_tier: normalized.market_tier,
      policy_version: GEO_POLICY_VERSION,
    };
  }

  if (profile.deny_countries.includes(normalized.country)) {
    return {
      eligible: false,
      reason: 'route_denylist',
      gate_a: false,
      gate_b: gateB,
      market_tier: normalized.market_tier,
      policy_version: GEO_POLICY_VERSION,
    };
  }

  if (!profile.allow_market_tiers.includes(normalized.market_tier)) {
    return {
      eligible: false,
      reason: 'logical_model_denylist',
      gate_a: false,
      gate_b: gateB,
      market_tier: normalized.market_tier,
      policy_version: GEO_POLICY_VERSION,
    };
  }

  // Optional country-extra model substrings (Phase 1 empty) still filter bindings.
  const needles = countryExtraNeedles(normalized.country);
  const bindings = worker.bindings ?? [];
  if (bindings.length === 0) {
    return {
      eligible: true,
      gate_a: true,
      gate_b: gateB,
      market_tier: normalized.market_tier,
      policy_version: GEO_POLICY_VERSION,
    };
  }

  if (needles.length === 0) {
    return {
      eligible: true,
      gate_a: true,
      gate_b: gateB,
      market_tier: normalized.market_tier,
      policy_version: GEO_POLICY_VERSION,
    };
  }

  const eligibleBindings = bindings.filter((b) => !bindingDenied(b, needles));
  if (eligibleBindings.length === 0) {
    return {
      eligible: false,
      reason: 'no_eligible_binding',
      gate_a: false,
      gate_b: gateB,
      market_tier: normalized.market_tier,
      policy_version: GEO_POLICY_VERSION,
    };
  }

  const anyDenied = eligibleBindings.length < bindings.length;
  return {
    eligible: true,
    ...(anyDenied ? { reason: 'binding_denylist' as const } : {}),
    gate_a: true,
    gate_b: gateB,
    market_tier: normalized.market_tier,
    policy_version: GEO_POLICY_VERSION,
  };
}

/** Filter workers; returns eligible list. Does not mutate input. */
export function filterWorkersByGeoPolicy<T extends WorkerGeoCandidate>(
  workers: T[],
  normalized: NormalizedCountry,
): { eligible: T[]; denied: Array<{ worker_id: string; decision: GeoEligibilityDecision }> } {
  const eligible: T[] = [];
  const denied: Array<{ worker_id: string; decision: GeoEligibilityDecision }> = [];
  for (const worker of workers) {
    const decision = evaluateWorkerGeoEligibility(worker, normalized);
    if (decision.eligible) {
      eligible.push(worker);
    } else {
      denied.push({ worker_id: worker.id, decision });
    }
  }
  return { eligible, denied };
}

/**
 * Filter allowed_bindings for Quote snapshot — same logical model only;
 * drops geo-denied provider endpoints (country-extra + whole-worker deny).
 */
export function filterBindingsByGeoPolicy<
  T extends { provider: string; provider_model_id: string; priority?: number },
>(
  bindings: T[],
  normalized: NormalizedCountry,
  workerHints?: WorkerGeoCandidate,
): T[] {
  if (workerHints) {
    const decision = evaluateWorkerGeoEligibility(
      {
        id: workerHints.id,
        logical_model_id: workerHints.logical_model_id,
        model_route: workerHints.model_route,
        runtime_ready: workerHints.runtime_ready,
        bindings: workerHints.bindings ?? bindings,
        geo_profile: workerHints.geo_profile,
        modality: workerHints.modality,
        input_modalities: workerHints.input_modalities,
        output_modalities: workerHints.output_modalities,
      },
      normalized,
    );
    if (!decision.eligible) return [];
  }
  const needles = countryExtraNeedles(normalized.country);
  if (needles.length === 0) return bindings;
  return bindings.filter((b) => !bindingDenied(b, needles));
}

export function buildGeoPolicyContext(opts: {
  countryRaw?: string | null;
  modeRaw?: string | null;
  provenance?: NormalizedCountry['provenance'];
}): GeoPolicyContext {
  const normalized = normalizeCountry(opts.countryRaw, {
    ...(opts.provenance ? { provenance: opts.provenance } : {}),
  });
  const mode = resolveGeoRoutingMode(opts.modeRaw);
  return {
    normalized,
    mode,
    apply: geoRoutingApplies(mode),
  };
}

export function isWorkerGeoEligible(
  worker: WorkerGeoCandidate,
  ctx: GeoPolicyContext | null | undefined,
): boolean {
  if (!ctx || !ctx.apply) return true;
  return evaluateWorkerGeoEligibility(worker, ctx.normalized).eligible;
}

/** Stable user-facing / API error copy when no geo path exists. */
export const WORKER_GEO_UNAVAILABLE_CODE = 'WORKER_GEO_UNAVAILABLE';
export const WORKER_GEO_UNAVAILABLE_MESSAGE =
  'This role is not available in your region. You can use an equivalent role (the price may change) or request a new Quote.';

export const NEEDS_REQUOTE_CODE = 'NEEDS_REQUOTE';
export const REGION_BLOCKED_NEEDS_REQUOTE_MESSAGE =
  'The original provider cannot fulfill this role in your region. Please request a new Quote for updated pricing — we never silently switch the underlying model.';

/** @deprecated retained for tests that import tier helper indirectly */
export type { MarketTier };
