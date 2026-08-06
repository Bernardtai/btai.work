/** Country signal provenance — never Accept-Language / locale. */
export type CountryProvenance =
  | 'cf_request'
  | 'unknown_missing'
  | 'unknown_xx'
  | 'unknown_invalid'
  | 'test_mock';

export type MarketTier = 'asia_primary' | 'other_known';

/** GEO_ROUTING_MODE — off = legacy; shadow = compute only; enforce = apply. */
export type GeoRoutingMode = 'off' | 'shadow' | 'enforce';

export interface NormalizedCountry {
  /** ISO 3166-1 alpha-2 upper, or `unknown`. */
  country: string;
  provenance: CountryProvenance;
  market_tier: MarketTier;
}

export type GeoDenyReason =
  | 'route_denylist'
  | 'binding_denylist'
  | 'logical_model_denylist'
  | 'no_eligible_binding'
  | 'gate_b_stub_deny';

export interface GeoEligibilityDecision {
  eligible: boolean;
  reason?: GeoDenyReason;
  /** Product country gate (gate A). */
  gate_a: boolean;
  /** Provider account/egress stub (gate B) — Phase 1 always true unless seed deny. */
  gate_b: boolean;
  market_tier: MarketTier;
  policy_version: string;
}

export interface GeoPolicyContext {
  normalized: NormalizedCountry;
  mode: GeoRoutingMode;
  /** When true, consumers must apply denials (enforce). Shadow/off do not. */
  apply: boolean;
}

export interface WorkerGeoCandidate {
  id: string;
  logical_model_id?: string | null;
  model_route?: string | null;
  runtime_ready?: boolean;
  bindings?: Array<{
    provider: string;
    provider_model_id: string;
    priority?: number;
  }>;
  /** Optional catalog SSOT — see resolveWorkerGeoProfile. */
  geo_profile?: WorkerGeoProfile | Record<string, unknown>;
  modality?: string;
  input_modalities?: string[];
  output_modalities?: string[];
}

/**
 * Per-worker geo profile (catalog SSOT when present; else derived).
 * Policy remains asia_default_capability_closed — unknown → asia_primary tier.
 */
export interface WorkerGeoProfile {
  /** Role package / capability class (usually first id segment). */
  capability_class: string;
  /** True when suitable as asia_primary default (China-open / local / known-safe). */
  asia_safe: boolean;
  /** Market tiers where this worker may be selected. */
  allow_market_tiers: MarketTier[];
  /** Extra ISO country denylist (upper-case). */
  deny_countries: string[];
  /** This worker's model family token (deepseek, gemini, seedance, minimax, …). */
  replacement_family: string;
  /**
   * Preferred same-class replacement family when this worker is geo-denied.
   * Null = any eligible same-class candidate (ranked by asia_safe / id).
   */
  preferred_replacement_family: string | null;
  /**
   * True when the step meaningfully needs non-text I/O (image/video/audio/…).
   * Text writers with optional vision input may still remap to text-only DeepSeek.
   */
  multimodal: boolean;
  notes?: string;
  /** Provenance for tests / telemetry. */
  source?: 'catalog' | 'derived';
}

/** One pre-quote / resolve-time remapping record (never post-quote Lane B). */
export interface GeoRemapRecord {
  step_order: number;
  remapped_from: string;
  remapped_to: string;
  capability_class: string;
  requires_requote: boolean;
  reason: string;
}
