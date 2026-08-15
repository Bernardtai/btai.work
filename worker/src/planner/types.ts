import type { SessionBrief } from './session-brief';

/**
 * Planner structured output (OpenRouter A-server).
 * Never includes model IDs / provider fields — Role-forward only.
 */

export type PlannerMatchCrew = {
  id: string;
  title: string;
  description: string;
  /** Present on A2 index; optional on LLM echo. */
  source?: 'official' | 'user_public';
  /** Viewer owns this user_public crew (for deep-links). */
  is_mine?: boolean;
};

/** Grill clarification option (single-question UX). */
export type PlannerClarificationOption = {
  id: string;
  label: string;
  /** When true, UI may badge this option as recommended (optional hint). */
  recommended?: boolean;
};

/** Which brief field the current Grill question targets (required for choice_id mapping). */
export type PlannerBriefField =
  | 'deliverable'
  | 'content_topic'
  | 'style_media'
  | 'scale'
  | 'research_kind'
  | 'source_asset'
  | 'confirm';

/** Persisted crew plan step shown in Assistant chat (Role-forward; no model IDs). */
export type PlannerCrewPlanStep = {
  worker_ref: string;
  role_label?: string;
  /** @deprecated Consumer responses omit this; use display_summary. */
  prompt?: string;
  /** Consumer-safe step summary (no CONSTRAINTS / USER_DATA / internal IDs). */
  display_summary?: string;
  reads?: string[];
  writes?: string[];
};

/** Discriminated union returned to chat clients + persisted on assistant messages. */
export type PlannerResult =
  | {
      kind: 'need_clarification';
      /** Legacy multi-question; prefer `question` + options when present. */
      questions: string[];
      /** Grill: one question at a time. */
      question?: string;
      recommendation?: string;
      /** Must reference an option id when options are present. */
      recommended_choice_id?: string;
      options?: PlannerClarificationOption[];
      /** Required for choice_id → brief field mapping. */
      brief_field?: PlannerBriefField;
      build_crew_cta: false;
      /** Optional Grill brief patch from Turn structured output. */
      brief?: Partial<SessionBrief>;
      /** Semantic interpreter confidence, 0..1. Low confidence must Grill. */
      confidence?: number;
    }
  | {
      /** @deprecated Official-match path — not emitted on Assistant product turns. */
      kind: 'matches';
      crews: PlannerMatchCrew[];
      build_crew_cta: false;
    }
  | {
      kind: 'no_match';
      summary: string;
      build_crew_cta: true;
      /** Optional Grill brief patch from Turn structured output. */
      brief?: Partial<SessionBrief>;
      /** Semantic interpreter confidence, 0..1. Low confidence must Grill. */
      confidence?: number;
    }
  | {
      /** Sequential My Crew draft saved for this chat — primary post-grill outcome. */
      kind: 'crew_plan';
      crew_id: string;
      /** URL slug for Run page (`/crews/:slug/run`). */
      crew_slug?: string;
      title: string;
      summary: string;
      steps: PlannerCrewPlanStep[];
      estimated_credits?: number | null;
      build_crew_cta: false;
    };

/** Server-only worker summary injected into planner prompt (never echoed raw to clients). */
export type PlannerWorkerContext = {
  /** Opaque published ref (`wkr_*`) — allowlist only. */
  worker_ref: string;
  role_title: string;
  tier?: string;
  specialties?: string[];
  search_tags?: string[];
  abilities: Record<string, unknown>;
  input_modalities?: string[];
  output_modalities?: string[];
  io_contract?: { input_mimes?: string[]; output_mimes?: string[] };
  description?: string;
  base_prompt_summary?: string;
  /** Fresh gate signals for PlanVerifier (fail-closed when false/open). */
  runtime_ready?: boolean;
  circuit_open?: boolean;
  available?: boolean;
  /**
   * Server-only ranking hints for preferOfficialDefault (deterministic draft).
   * Never echo model/provider ids to clients.
   */
  logical_model_id?: string;
  asia_safe?: boolean;
  workers_ai_priority_1?: boolean;
  estimated_credits?: number | null;
  catalog_index?: number;
};

export type { SessionBrief };

export type PlannerTurnInput = {
  userText: string;
  history: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  /** Compact public-crew index (A2). */
  publicCrewIndex?: PlannerMatchCrew[];
  /** Role + abilities for planning context (server only). */
  workerContext?: PlannerWorkerContext[];
  /** Current session brief for Grill merge (server only). */
  sessionBrief?: SessionBrief;
  /** Server-owned next slot — model may phrase this field only. */
  nextBriefField?: PlannerBriefField;
  /**
   * Compact untrusted attachment evidence (server-built).
   * Must be appended to the **user** message — never system prompt.
   */
  attachmentBriefText?: string;
};

/** B-draft / crew_plan: LLM structured crew plan before My Crew persist. */
export type CrewDraftStepPlan = {
  worker_ref?: string;
  role_title?: string;
  tier?: string;
  role_label?: string;
  prompt?: string;
  /** Artifact bus ids this step reads (must ⊆ available). */
  reads?: string[];
  /** Artifact bus ids this step writes. */
  writes?: string[];
  /** @deprecated Prefer reads/writes artifact ids. */
  expected_input?: string;
  /** @deprecated Prefer reads/writes artifact ids. */
  expected_output?: string;
  /** Soft ability hints for server W-role+abilities resolve. */
  required_abilities?: string[];
  /** Deterministic tool config (e.g. embed_images, output_format). */
  config?: Record<string, unknown>;
};

export type CrewDraftPlan = {
  title: string;
  description: string;
  steps: CrewDraftStepPlan[];
};

export type CrewDraftResult =
  | { kind: 'draft'; plan: CrewDraftPlan }
  | { kind: 'crew_plan'; plan: CrewDraftPlan }
  | {
      kind: 'need_clarification';
      questions: string[];
      question?: string;
      recommendation?: string;
      options?: PlannerClarificationOption[];
      message?: string;
    }
  | { kind: 'capability_gap'; message: string; questions?: string[] };

export type CrewDraftInput = {
  requirementSummary: string;
  history: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  /** Published allowlist with opaque worker_ref (W-role+abilities). */
  workerAllowlist: PlannerWorkerContext[];
  /** Confirmed brief — draft prompts must follow this only. */
  confirmedBrief?: SessionBrief;
  /** PDF skeleton options (illustrations → designer step). */
  pdfDraftOptions?: { includeIllustrations?: boolean };
  /** Server-compiled modality topology; LLM may fill presentation, not replace slots. */
  semanticSkeleton?: CrewDraftPlan;
};

export type PlannerService = {
  runTurn(input: PlannerTurnInput): Promise<PlannerResult>;
  /** One-click B-draft — platform-billed; never invents unknown workers. */
  draftCrew(input: CrewDraftInput): Promise<CrewDraftResult>;
};

/** Workers AI hosted primary (Cloudflare-first). */
export const PLANNER_PRIMARY_MODEL = '@cf/zai-org/glm-4.7-flash';
/** @deprecated OpenRouter DeepSeek is no longer the Assistant planner primary. */
export const PLANNER_FALLBACK_MODEL = 'deepseek:v4@flash';
/** Attempt-2 platform fallback (same legacy DeepSeek logical model as before). */
export const PLANNER_RUNWARE_MODEL = 'deepseek:v4@flash';
export const PLANNER_LOGICAL_MODEL_ID = 'glm-4.7-flash';
export const PLANNER_WORKER_ID = 'planner.assistant.glm-4.7-flash';
