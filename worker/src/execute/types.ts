import type { CatalogDocument, CatalogModelRoute, CatalogProviderBinding, CatalogWorker } from '../catalog/document-types';
import type { ProviderUsage } from '../providers/registry';

/** Runtime lanes (plan/tool-skills-platform.md §4.1 / §7). */
export type RuntimeLane = 'A' | 'B' | 'C';

export interface ResolvedWorkerStep {
  worker_id: string;
  lane: RuntimeLane;
  model_route: string;
  skill_id?: string;
  logical_model_id?: string | null;
  bindings: CatalogProviderBinding[];
  rate_card_ids: string[];
  base_prompt?: string;
  config_schema?: Record<string, unknown>;
  config_defaults?: Record<string, unknown>;
  abilities?: Record<string, unknown>;
  worker: CatalogWorker;
  route: CatalogModelRoute;
}

export interface ExecuteStepInput {
  text?: string;
  markdown?: string;
  asset_ids?: string[];
  /** Lane C: ordered sub-steps already expanded by caller (optional). */
  hybrid_steps?: Array<{ worker_id: string; input?: ExecuteStepInput }>;
  [key: string]: unknown;
}

export interface ExecuteUsage {
  credits: number;
  input_tokens?: number;
  output_tokens?: number;
  provider?: string;
  model_route?: string;
  skill_id?: string;
  unit?: string;
  unit_count?: number;
  /** Raw provider usage for task_steps.provider_usage_json. */
  provider_usage?: ProviderUsage;
}

/** Extra artifact from N-loop image generation (illustrated PDF). */
export interface ExtraArtifact {
  artifact_key: string;
  mime: string;
  /** Human-readable label for assembler alt text (e.g. '圖 2'). */
  label?: string;
}

export interface ExecuteStepSuccess {
  ok: true;
  worker_id: string;
  lane: RuntimeLane;
  artifact_key: string;
  artifact_text?: string;
  mime: string;
  usage: ExecuteUsage;
  /** Additional artifacts from N-loop generation (e.g. multiple images for illustrated PDF). */
  extra_artifacts?: ExtraArtifact[];
}

export interface ExecuteStepFailure {
  ok: false;
  worker_id: string;
  lane?: RuntimeLane;
  error_code: string;
  error_message: string;
  /** Credits already attributed to succeeded prior steps (progressive). */
  captured_credits_so_far: number;
  /** Consumer UX: mid-fail → rerun or edit input. */
  rerun_hint: 'rerun' | 'edit_input';
  details?: Record<string, unknown>;
}

export type ExecuteStepResult = ExecuteStepSuccess | ExecuteStepFailure;

/**
 * Optional Credits hooks. When omitted, glue still computes `usage.credits`
 * but does not touch the ledger (honest vertical slice).
 */
export interface CreditsHooks {
  /** Called before a step runs (optional reserve bookkeeping). */
  onReserve?: (creditsCeiling: number) => Promise<void>;
  /** Progressive capture after a successful step. */
  onCaptureStep?: (credits: number, meta: { worker_id: string; step_index: number }) => Promise<void>;
  /** Release remaining reservation on failure/cancel. */
  onRelease?: (meta: { worker_id?: string; error_code: string }) => Promise<void>;
}

export interface ExecuteCatalogWorkerOptions {
  catalog: CatalogDocument;
  workerId: string;
  input: ExecuteStepInput;
  /** R2 (or test mock). When omitted, artifact_key is still returned; bytes not persisted. */
  assets?: R2Bucket;
  /** OpenRouter key for Lane B live calls. */
  openRouterApiKey?: string;
  /** Runware key for thin I2V (animator) path. */
  runwareApiKey?: string;
  /** Workers AI binding for `workers-ai` text provider. */
  workersAi?: import('../providers/ai-binding').WorkersAiBinding;
  /** WORKERS_AI_INFERENCE mode (default off). */
  workersAiInferenceMode?: import('../providers/workers-ai-mode').WorkersAiInferenceMode;
  /** Prefix for artifact keys (default artifacts/). */
  artifactPrefix?: string;
  credits?: CreditsHooks;
  /** Already-captured credits from prior steps in a Lane C / multi-step job. */
  capturedCreditsSoFar?: number;
  /** Optional fetch for tests. */
  fetchImpl?: typeof fetch;
  /**
   * When true, thin media paths return mock artifacts (dev/test only).
   * Production callers must never set this.
   */
  mockAiProviders?: boolean;
  /**
   * Progress while a step is still running (size recovery / fit / outpaint).
   * Callers (e.g. runCatalogStepsTask) persist as `step.progress` events.
   */
  onProgress?: (
    phase: string,
    detail?: Record<string, unknown>,
  ) => void | Promise<void>;
}

export interface ExecuteLaneCOptions {
  catalog: CatalogDocument;
  steps: Array<{ worker_id: string; input?: ExecuteStepInput }>;
  /** Shared input merged into each step when step.input omitted. */
  input?: ExecuteStepInput;
  assets?: R2Bucket;
  openRouterApiKey?: string;
  artifactPrefix?: string;
  credits?: CreditsHooks;
}
