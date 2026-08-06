/**
 * Official Crew Development Workflow — shared types (deep module surface).
 * Lifecycle: define → preflight → quote → reserve → execute → capture/release
 *   → artifact semantic validation → preview lineage → review → publish/rollback
 */

import type { PreviewLineage, PreviewRenderer } from '../catalog/preview-lineage';
import type { OfficialMarketsCrewId } from '../catalog/official-crew-contract';

export type LifecycleStage =
  | 'contract'
  | 'input_mode'
  | 'capability_preflight'
  | 'quote_ceiling'
  | 'runtime_health'
  | 'artifact_envelope'
  | 'semantic_quality'
  | 'preview_lineage'
  | 'independent_review'
  | 'publish_invariant'
  | 'ledger_docs_catalog';

export type StageVerdict = 'PASS' | 'FAIL' | 'SKIP' | 'WARN';

export type StageResult = {
  stage: LifecycleStage;
  verdict: StageVerdict;
  detail: string;
  evidence?: string[];
};

export type CrewLifecycleReport = {
  crew_id: string;
  executable_allowed: boolean;
  overall: 'PASS' | 'FAIL';
  stages: StageResult[];
  /** True only when overall PASS and publish gates allow Markets. */
  markets_executable: boolean;
};

export type CrewRunInputPurpose =
  | 'pdf_markdown'
  | 'snow_photo'
  | 'image_edit'
  | 'text_brief'
  | 'document_upload'
  | 'video_audio_mux';

export type CrewInputMode = {
  purpose: CrewRunInputPurpose;
  accept: string;
  acceptAudio?: string;
  needsImage: boolean;
  needsDocument?: boolean;
  needsVideo?: boolean;
  needsAudio?: boolean;
  needsText: boolean;
  showUpload: boolean;
};

export type CapabilityRequirement = {
  worker_id: string;
  skill_id?: string;
  /** hard = fail closed if unhealthy; optional = defer / disclose (e.g. snow mux). */
  dependency: 'hard' | 'optional';
  adapter_id: string;
};

export type ProviderConstraintKind =
  | 'seedream_pixels'
  | 'riverflow_no_negative_prompt'
  | 'outpaint_positive_extents'
  | 'video_processor_health'
  | 'video_processor_mux_optional';

export type ProviderConstraint = {
  kind: ProviderConstraintKind;
  adapter_id: string;
  notes: string;
};

export type SemanticQualityPolicy = {
  require_magic_bytes: boolean;
  require_semantic_gates: boolean;
  min_blind_avg?: number;
  forbid_unsupported_claims: string[];
};

export type PreviewPolicy = {
  allowed_renderers: PreviewRenderer[];
  forbid_marketing_restyle_as_screenshot: true;
  require_source_sha_match: boolean;
};

export type QuoteCeilingPolicy = {
  ceiling_credits: number | null;
  note: string;
};

export type SafetyIpPolicy = {
  face_lock_guaranteed: false;
  notes: string[];
};

export type RollbackPolicy = {
  action: 'set executable:false via Catalog draft→publish';
};

/** Canonical Crew Definition — projected from catalog contracts + roster (not a parallel SSOT). */
export type OfficialCrewDefinition = {
  id: OfficialMarketsCrewId | string;
  target_outcome: string;
  input_mode: CrewInputMode;
  primary_output: string;
  primary_mime: string;
  steps: Array<{ step_order: number; worker_id: string; writes_mime: string }>;
  capability_requirements: CapabilityRequirement[];
  provider_constraints: ProviderConstraint[];
  quote_ceiling: QuoteCeilingPolicy;
  semantic_quality: SemanticQualityPolicy;
  preview_policy: PreviewPolicy;
  safety_ip: SafetyIpPolicy;
  marketing_honesty: string[];
  rollback: RollbackPolicy;
  /** Catalog flag projection — scaffold defaults false. */
  executable: boolean;
  blockers: string[];
};

export type ArtifactEnvelope = {
  crew_id: string;
  source_hashes: Record<string, string>;
  output_hashes: Record<string, string>;
  mime: string;
  dimensions?: { width: number; height: number };
  duration_sec?: number;
  lineage?: PreviewLineage;
  semantic_result?: { ok: boolean; gate_ids: string[]; detail: string };
  review_evidence?: {
    independent: boolean;
    avg: number;
    min: number;
    has_one: boolean;
    pass: boolean;
    evidence_path?: string;
  };
};

export type IncidentClass =
  | 'contract'
  | 'input'
  | 'preflight'
  | 'provider'
  | 'artifact'
  | 'semantic'
  | 'preview'
  | 'publish';

export type IncidentFixture = {
  id: string;
  class: IncidentClass;
  crew_id?: string;
  summary: string;
  /** Path to red test that must fail before the fix. */
  red_test: string;
  fixed: boolean;
  notes?: string;
};

export type CapabilityHealthSnapshot = {
  /** Catalog / seed static flag. */
  runtime_ready_static: boolean;
  /** Live dependency health (HTTP ffmpeg, Container, etc.). */
  dependency_healthy: boolean;
  backend?: string;
  notes?: string;
};

export type PreflightContext = {
  /** Override health for adapters under test. */
  capability_health?: Record<string, CapabilityHealthSnapshot>;
  /** Proposed image size for Seedream. */
  image_pixels?: number;
  width?: number;
  height?: number;
  /** Concrete WxH string for Seedream normalize→assert. */
  image_size?: string | null;
  /** Whether request includes negativePrompt. */
  includes_negative_prompt?: boolean;
  /** Outpaint extents. */
  outpaint_extents?: { top: number; bottom: number; left: number; right: number };
  /** Proposed preview lineage (for preview stage). */
  preview_lineage?: unknown;
  /** Override input mode under test (wrong-mode red cases). */
  input_mode_override?: CrewInputMode;
  /** Force checker to treat preview_lineage as missing (red fixtures). */
  force_missing_preview_lineage?: boolean;
  /** Force missing claimed SHA (red fixtures) — must FAIL for executable. */
  force_missing_claimed_hashes?: boolean;
  /** @deprecated Prefer always-concrete sizes; kept for test clarity. */
  require_concrete_size?: boolean;
  /** @deprecated Prefer always-concrete extents; kept for test clarity. */
  require_concrete_extents?: boolean;
};
