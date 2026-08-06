/** First-party skill ids (Catalog `model_routes.*.skill_id`). */
export type SkillId =
  | 'skill.document.assemble'
  | 'skill.image.convert'
  | 'skill.video.process'
  | 'skill.audio.convert'
  | 'skill.text.normalize'
  | 'skill.transcript.cleanup'
  | 'skill.media.transcribe';

export type SkillRuntimeHint = 'worker' | 'container' | 'workflow';

/**
 * Honest execute readiness — stubs must not pretend to produce real media artifacts.
 * `ready` = in-process deterministic path works today.
 */
export type SkillRuntimeStatus =
  | 'ready'
  | 'stub'
  | 'needs_container'
  | 'needs_stt_provider'
  | 'unsupported_config';

export type SkillErrorCode =
  | 'unknown_skill'
  | 'invalid_input'
  | 'invalid_config'
  | 'unsupported_config'
  | 'not_implemented'
  | 'runtime_unavailable';

export interface SkillUsage {
  /** Flat Credits charged for this job (product packaging). */
  credits: number;
  unit: 'job' | '15s_block';
  unit_count: number;
  skill_id: SkillId;
}

export interface SkillArtifact {
  /** In-process text/markdown result (no R2 yet). */
  text?: string;
  mime?: string;
  /** In-process binary (e.g. muxed MP4) before R2 put by Task/Crew glue. */
  bytes?: Uint8Array;
  /** Future R2 key when Queue/execute path wires assets. */
  artifact_key?: string;
  /** Extra structured fields (pages, duration, etc.). */
  meta?: Record<string, unknown>;
}

/** Host bindings for container-backed local_tool skills (not Catalog fields). */
export interface SkillHostBindings {
  /** Runtime for skill.video.process / video_processor.utility.local */
  videoProcess?: import('../media/video-process-runtime').VideoProcessBackend;
  assets?: R2Bucket;
}

export interface SkillRunInput {
  skill_id: SkillId | string;
  /** Skill-specific payload (markdown, asset refs, bytes metadata…). */
  input: Record<string, unknown>;
  /** User/Admin knobs; validated against Catalog `config_schema` when provided. */
  config?: Record<string, unknown>;
  /**
   * Optional Catalog route `config_schema` for validation.
   * When omitted, handlers may still apply their own defaults.
   */
  config_schema?: Record<string, unknown>;
  /** Optional flat fee override from rate card (else handler default). */
  flat_credits?: number;
  /** Optional Worker host bindings (Container HTTP, R2). */
  host?: SkillHostBindings;
}

export interface SkillRunResult {
  ok: true;
  skill_id: SkillId;
  runtime_status: SkillRuntimeStatus;
  artifact: SkillArtifact;
  usage: SkillUsage;
  warnings: string[];
  /** Applied config after defaults + validation. */
  config: Record<string, unknown>;
}

export interface SkillRunFailure {
  ok: false;
  skill_id?: string;
  code: SkillErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export type SkillRunOutcome = SkillRunResult | SkillRunFailure;

export interface SkillHandlerContext {
  skill_id: SkillId;
  input: Record<string, unknown>;
  config: Record<string, unknown>;
  flat_credits?: number;
  host?: SkillHostBindings;
}

export interface SkillHandler {
  skill_id: SkillId;
  runtime: SkillRuntimeHint;
  /** Default Credits when Catalog flat fee not passed. */
  default_credits: number;
  run(ctx: SkillHandlerContext): Promise<SkillRunOutcome>;
}

export interface SkillRunner {
  run(request: SkillRunInput): Promise<SkillRunOutcome>;
  has(skill_id: string): boolean;
  list(): SkillId[];
}

/** Catalog-style config field (subset used by SkillRunner). */
export interface ConfigSchemaField {
  type?: string;
  values?: unknown[];
  default?: unknown;
  min?: number;
  max?: number;
  user_visible?: boolean;
  admin_editable?: boolean;
  description_zh?: string;
  [key: string]: unknown;
}
