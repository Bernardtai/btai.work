import type { PlannerResult } from '../planner/types';

export type ChatSessionStatus = 'active' | 'archived';

export type ChatMessageRole = 'user' | 'assistant' | 'system';

export type ChatSessionSummary = {
  id: string;
  title: string;
  status: ChatSessionStatus;
  pinned: boolean;
  crew_ref: string | null;
  last_message_at: string | null;
  message_count: number;
  created_at: string;
  updated_at: string;
  /** Grill brief (V2 multi-goal; V1 dual-read upgraded on load). */
  brief?: import('../planner/session-brief').SessionBrief | null;
  /** Same-session continuation context (checkpoints / failure). */
  run_context?: import('./run-context').RunContextV1 | null;
  rolling_summary?: string | null;
  /** First-class attached asset ids (owned by session owner). */
  asset_ids?: string[];
  /**
   * Best-effort final/expected output MIME from structured metadata
   * (checkpoints → task → crew plan → brief). Additive; never exposes worker_ref.
   */
  output_mime_type?: string | null;
  /** Semantic expected type when mime unknown (pdf|image|video|markdown|…). */
  expected_output_type?: string | null;
};

export type ChatMessage = {
  id: string;
  session_id: string;
  role: ChatMessageRole;
  content: string;
  client_message_id: string | null;
  planner_result: PlannerResult | null;
  seq: number;
  created_at: string;
  /** Assets attached to this message (additive; dual-read with session.asset_ids). */
  asset_ids?: string[];
};

export type ChatSessionDetail = ChatSessionSummary & {
  messages: ChatMessage[];
  /** Highest seq in this response (for client cursor). */
  cursor_seq: number;
  /** Consumer-safe Task Contract projection; never includes hashes or provenance internals. */
  task_contract?: import('./consumer-task-contract').ConsumerTaskContract | null;
};

export type CreateChatSessionInput = {
  title?: string;
  crew_ref?: string | null;
  /** Optional first user message — triggers planner stub turn. */
  message?: string;
  client_message_id?: string;
  /** First-class attachments for the session / first message. */
  asset_ids?: string[];
};

export type UpdateChatSessionInput = {
  title?: string;
  pinned?: boolean;
  status?: ChatSessionStatus;
  crew_ref?: string | null;
  /** Replace or clear session asset_ids (empty array clears). */
  asset_ids?: string[];
};

export type PostChatMessageInput = {
  content: string;
  client_message_id?: string;
  /** Stable Grill option id — required for UI choice mutations (not label-only). */
  choice_id?: string;
  /** Display label paired with choice_id. */
  choice_label?: string;
  /** First-class attachments for this turn (merged into session). */
  asset_ids?: string[];
};

export type FlushChatMessagesInput = {
  messages: Array<{
    content: string;
    client_message_id: string;
    created_at?: string;
  }>;
};

export type PostChatMessageResult = {
  session: ChatSessionSummary;
  user_message: ChatMessage;
  assistant_message: ChatMessage;
  planner_result: PlannerResult;
  /** Present when this turn auto-saved a private My Crew (crew_plan). */
  crew?: import('../crews/types').MyCrew;
};

export type BuildCrewFromChatInput = {
  /** Optional override; default = latest user messages + no_match summary. */
  summary?: string;
};

export type BuildCrewFromChatResult = {
  crew_id: string;
  crew: import('../crews/types').MyCrew;
  session: ChatSessionSummary;
  assistant_message: ChatMessage;
};
