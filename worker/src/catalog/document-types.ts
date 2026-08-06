/** Full catalog JSON shape (seed + draft/published). Extra fields allowed. */
export interface CatalogDocument {
  catalog_version: string;
  workers: CatalogWorker[];
  crews: CatalogCrew[];
  model_routes: Record<string, CatalogModelRoute>;
  rate_cards?: Record<string, CatalogRateCard>;
  v0_roster_ids?: string[];
  [key: string]: unknown;
}

/** Locale-structured display names (Admin + consumer i18n). */
export interface CatalogPersonNames {
  en?: string;
  'zh-TW'?: string;
  'zh-CN'?: string;
}

export type CatalogWorkerStatus = 'active' | 'draft' | 'disabled';

export interface CatalogProviderBinding {
  provider: string;
  provider_model_id: string;
  priority?: number;
  cost_basis_usd_per_m_prompt?: number;
  cost_basis_usd_per_m_completion?: number;
  cost_basis_usd_per_unit?: number;
  cost_unit?: string;
  cost_basis_provisional?: boolean;
  /** Optional per-binding config overrides (must not change logical model). */
  config_overrides?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface CatalogWorker {
  id: string;
  display_name?: string;
  display_name_en?: string;
  /** @deprecated Prefer person_names.en — kept for dual-read. */
  person_name?: string;
  /** @deprecated Prefer person_names['zh-TW'] — kept for dual-read. */
  person_name_zh?: string;
  /** @deprecated Prefer person_names['zh-CN']. */
  person_name_zh_cn?: string;
  person_names?: CatalogPersonNames;
  tier?: string;
  /** @deprecated Prefer input_modalities + output_modalities. */
  modality?: string;
  input_modalities?: string[];
  output_modalities?: string[];
  executable?: boolean;
  enabled?: boolean;
  status?: CatalogWorkerStatus;
  /**
   * Runtime honesty gate for Planner / My Crew Quote+Task.
   * `executable` alone is insufficient — only runtime_ready workers enter the allowlist.
   */
  runtime_ready?: boolean;
  /**
   * Per-worker geo profile (ADR-0015). When omitted, runtime derives a deterministic profile.
   * Prefer explicit catalog SSOT for all workers.
   */
  geo_profile?: {
    capability_class?: string;
    asia_safe?: boolean;
    allow_market_tiers?: Array<'asia_primary' | 'other_known'>;
    deny_countries?: string[];
    replacement_family?: string;
    preferred_replacement_family?: string | null;
    multimodal?: boolean;
    notes?: string;
    source?: 'catalog' | 'derived';
    [key: string]: unknown;
  };
  /**
   * Optional closed MIME I/O contract for Artifact bus validation.
   * Planner may see a summary; models cannot invent MIME outside the closed set.
   */
  io_contract?: {
    input_mimes?: string[];
    output_mimes?: string[];
  };
  /**
   * Points at exactly one logical model route (`lm.{logical_model_id}`).
   * Worker uniqueness = one logical model (+ persona packaging); role/tier are attributes.
   */
  model_route?: string;
  /** Denormalized from model_route for Admin visibility. */
  logical_model_id?: string | null;
  /** Previous role-tier ids (e.g. clerk.intern) for migration notes. */
  legacy_ids?: string[];
  price_profile_key?: string;
  rate_card_ids?: string[];
  role_family?: string;
  role_family_zh?: string;
  role_title?: string;
  specialties?: string[];
  specialty_tags?: string[];
  search_tags?: string[];
  base_prompt?: string;
  description?: string;
  context_window?: number | null;
  avatar_url?: string;
  sort_order?: number;
  featured?: boolean;
  visibility?: 'public' | 'internal' | 'hidden';
  notes?: string;
  abilities?: Record<string, unknown>;
  /** Bindings for the same logical model only (multi-provider OK). */
  bindings?: CatalogProviderBinding[];
  [key: string]: unknown;
}

export interface CatalogCrew {
  id: string;
  title?: string;
  title_en?: string;
  executable?: boolean;
  /** Primary consumer artifact (e.g. video_mp4, docx, pdf). */
  output_artifact_type?: string;
  /** Optional display estimate; Quote remains pricing truth. */
  estimated_credits_standard?: number | null;
  /** Tri-locale marketing description (consumer-safe). */
  description_i18n?: {
    en?: string;
    'zh-TW'?: string;
    'zh-CN'?: string;
  };
  category?: string;
  tags?: string[];
  featured_rank?: number;
  poster?: Record<string, unknown>;
  samples?: Array<Record<string, unknown>>;
  input_label?: Record<string, unknown>;
  output_label?: Record<string, unknown>;
  duration_label?: Record<string, unknown>;
  trial_eligible?: boolean;
  last_verified_at?: string;
  crew_version?: string;
  /** Product migration notes (admin/internal; stripped from public projection). */
  migration_note?: string;
  steps?: Array<{
    step_order: number;
    worker_id: string;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

export interface CatalogModelRoute {
  /** Provider-agnostic logical model id (one model surface). */
  logical_model_id?: string | null;
  display_name?: string;
  bindings?: CatalogProviderBinding[];
  rate_card_ids?: string[];
  abilities?: Record<string, unknown>;
  config_schema?: Record<string, unknown>;
  /** local_tool → SkillRunner id (e.g. skill.text.normalize). */
  skill_id?: string;
  /** Execution hint: worker | container | workflow. */
  runtime?: string;
  kind?: string;
  /** Previous capability.tier keys (e.g. text.junior). */
  legacy_route_keys?: string[];
  [key: string]: unknown;
}

export interface CatalogRateCard {
  credits_per_unit_block?: number;
  unit_block_size?: number;
  provisional?: boolean;
  [key: string]: unknown;
}

export type CatalogLane = 'draft' | 'published';

export interface CatalogDocumentRow {
  lane: CatalogLane;
  catalog_version: string;
  payload: CatalogDocument;
  updated_at: string;
  updated_by_admin_id: string | null;
}

export interface PublishResult {
  catalog_version: string;
  published_at: string;
}

export interface CatalogValidationIssue {
  path: string;
  message: string;
}
