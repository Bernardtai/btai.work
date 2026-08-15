/**
 * Shared text-inference abstraction for Assistant Planner + Lane B execution.
 * Provider adapters must not touch D1 or wallet/ledger.
 */

export type TextProviderName = 'openrouter' | 'runware' | 'workers-ai';

export type TextInferenceMessage = {
  role: 'user' | 'assistant';
  content: string;
};

export type TextInferenceRequest = {
  model: string;
  systemPrompt?: string;
  messages: TextInferenceMessage[];
  maxOutputTokens?: number;
  /** Per-call thinking. Grill turn should pass false; omit keeps adapter default (off). */
  enableThinking?: boolean;
  temperature?: number;
  /** When set, providers request JSON / structured output. */
  jsonSchema?: Record<string, unknown>;
  /** Per-attempt AbortSignal (12s typical). */
  signal?: AbortSignal;
};

export type TextInferenceCompletion = {
  text: string;
  provider: TextProviderName;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  providerRequestId?: string;
};

export type TextInferenceProvider = {
  provider: TextProviderName;
  complete(request: TextInferenceRequest): Promise<TextInferenceCompletion>;
};

/** Classified attempt outcomes for planner_attempts telemetry. */
export type PlannerAttemptOutcome =
  | 'success'
  | 'network_error'
  | 'timeout'
  | 'http_401_auth'
  | 'http_403_policy_or_region'
  | 'http_404_model_or_policy'
  | 'http_408_timeout'
  | 'http_429_rate_limit'
  | 'http_5xx_provider'
  | 'http_4xx_request'
  | 'transport_invalid_json'
  | 'empty_response'
  | 'structured_invalid_json'
  | 'schema_invalid';

export const PLANNER_ATTEMPT_TIMEOUT_MS = 20_000;
export const PLANNER_OPERATION_DEADLINE_MS = 40_000;

export function classifyHttpStatus(status: number): PlannerAttemptOutcome {
  if (status === 401) return 'http_401_auth';
  if (status === 403) return 'http_403_policy_or_region';
  if (status === 404) return 'http_404_model_or_policy';
  if (status === 408) return 'http_408_timeout';
  if (status === 429) return 'http_429_rate_limit';
  if (status >= 500 && status <= 599) return 'http_5xx_provider';
  if (status >= 400 && status <= 499) return 'http_4xx_request';
  return 'network_error';
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: string }).name;
  const message = error instanceof Error ? error.message : String(error);
  return name === 'AbortError' || /aborted|abort|timed?\s*out/i.test(message);
}
