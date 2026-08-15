/**
 * Fixed Planner routing: Workers AI (glm) primary → Runware DeepSeek fallback.
 * Max 2 provider network calls per operation. No third repair / autonomous loop.
 * OpenRouter is NOT used for Assistant planner (Cloudflare-first).
 */

import type {
  PlannerAttemptOutcome,
  TextInferenceProvider,
  TextInferenceRequest,
  TextProviderName,
} from '../providers/text/types';
import {
  PLANNER_ATTEMPT_TIMEOUT_MS,
  PLANNER_OPERATION_DEADLINE_MS,
} from '../providers/text/types';
import { TextProviderError } from '../providers/text/openrouter';
import {
  costUsdToMicro,
  type PlannerAttemptRecord,
  type PlannerAttemptSink,
  type PlannerOperation,
  createNoopAttemptSink,
} from './attempts';
import {
  PLANNER_LOGICAL_MODEL_ID,
  PLANNER_PRIMARY_MODEL,
  PLANNER_RUNWARE_MODEL,
} from './types';

export type PlannerRouteBinding = {
  provider: TextProviderName;
  provider_model_id: string;
  adapter: TextInferenceProvider;
};

export type PlannerRouterOptions = {
  primary: PlannerRouteBinding;
  fallback: PlannerRouteBinding;
  sink?: PlannerAttemptSink;
  logicalModelId?: string;
  attemptTimeoutMs?: number;
  operationDeadlineMs?: number;
};

export type StructuredCompleteInput = {
  operation: PlannerOperation;
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  maxOutputTokens: number;
  temperature?: number;
  jsonSchema?: Record<string, unknown>;
  /** Extra user repair instruction on fallback only (no primary raw body). */
  fallbackRepairInstruction?: string;
  sessionId?: string | null;
  ownerUserId?: string | null;
  callGroupId?: string;
  /** Parse + validate structured text; return null when schema/json invalid. */
  parse: (text: string) => unknown | null;
};

export type StructuredCompleteSuccess<T> = {
  ok: true;
  value: T;
  attempts: PlannerAttemptRecord[];
  provider: TextProviderName;
  model: string;
};

export type StructuredCompleteFailure = {
  ok: false;
  code: 'PLANNER_UNAVAILABLE';
  attempts: PlannerAttemptRecord[];
};

export type StructuredCompleteResult<T> =
  | StructuredCompleteSuccess<T>
  | StructuredCompleteFailure;

function nowIso(): string {
  return new Date().toISOString();
}

function withTimeoutSignal(
  parent: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cancel: () => void } {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (parent) {
    if (parent.aborted) controller.abort();
    else parent.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    cancel: () => {
      clearTimeout(timer);
      if (parent) parent.removeEventListener('abort', onParentAbort);
    },
  };
}

export function createPlannerRouter(options: PlannerRouterOptions) {
  const sink = options.sink ?? createNoopAttemptSink();
  const logicalModelId = options.logicalModelId ?? PLANNER_LOGICAL_MODEL_ID;
  const attemptTimeoutMs = options.attemptTimeoutMs ?? PLANNER_ATTEMPT_TIMEOUT_MS;
  const operationDeadlineMs =
    options.operationDeadlineMs ?? PLANNER_OPERATION_DEADLINE_MS;

  async function completeStructured<T>(
    input: StructuredCompleteInput,
  ): Promise<StructuredCompleteResult<T>> {
    const callGroupId = input.callGroupId ?? crypto.randomUUID();
    const attempts: PlannerAttemptRecord[] = [];
    const opStart = Date.now();
    const opController = new AbortController();
    const opTimer = setTimeout(() => opController.abort(), operationDeadlineMs);

    const routes: Array<{ binding: PlannerRouteBinding; attemptNo: 1 | 2 }> = [
      { binding: options.primary, attemptNo: 1 },
      { binding: options.fallback, attemptNo: 2 },
    ];

    try {
      for (const { binding, attemptNo } of routes) {
        if (opController.signal.aborted || Date.now() - opStart >= operationDeadlineMs) {
          break;
        }

        const started = Date.now();
        const { signal, cancel } = withTimeoutSignal(
          opController.signal,
          Math.min(attemptTimeoutMs, Math.max(1, operationDeadlineMs - (Date.now() - opStart))),
        );

        const messages =
          attemptNo === 2 && input.fallbackRepairInstruction
            ? [
                ...input.messages,
                { role: 'user' as const, content: input.fallbackRepairInstruction },
              ]
            : input.messages;

        const request: TextInferenceRequest = {
          model: binding.provider_model_id,
          systemPrompt: input.systemPrompt,
          messages,
          maxOutputTokens: input.maxOutputTokens,
          temperature: input.temperature ?? 0.2,
          jsonSchema: input.jsonSchema ?? { type: 'object' },
          signal,
          ...(input.operation === 'turn' ? { enableThinking: false } : {}),
        };

        let outcome: PlannerAttemptOutcome = 'network_error';
        let httpStatus: number | null = null;
        let providerErrorCode: string | null = null;
        let errorMessage: string | null = null;
        let inputTokens: number | null = null;
        let outputTokens: number | null = null;
        let costMicro: number | null = null;
        let providerRequestId: string | null = null;
        let parsed: T | null = null;

        try {
          const completion = await binding.adapter.complete(request);
          inputTokens = completion.inputTokens ?? null;
          outputTokens = completion.outputTokens ?? null;
          costMicro = costUsdToMicro(completion.costUsd ?? null);
          providerRequestId = completion.providerRequestId ?? null;

          const value = input.parse(completion.text);
          if (value == null) {
            // Distinguish raw JSON failure vs schema invalid when possible.
            try {
              JSON.parse(completion.text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
              outcome = 'schema_invalid';
              errorMessage = 'Structured output failed schema validation';
            } catch {
              outcome = 'structured_invalid_json';
              errorMessage = 'Structured output was not valid JSON';
            }
          } else {
            outcome = 'success';
            parsed = value as T;
          }
        } catch (error) {
          if (error instanceof TextProviderError) {
            outcome = error.outcome;
            httpStatus = error.httpStatus ?? null;
            providerErrorCode = error.providerErrorCode ?? null;
            errorMessage = error.message;
          } else {
            outcome = 'network_error';
            errorMessage = error instanceof Error ? error.message : String(error);
          }
        } finally {
          cancel();
        }

        const record: PlannerAttemptRecord = {
          id: `pat_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
          call_group_id: callGroupId,
          session_id: input.sessionId ?? null,
          owner_user_id: input.ownerUserId ?? null,
          operation: input.operation,
          attempt_no: attemptNo,
          provider: binding.provider,
          logical_model_id: logicalModelId,
          provider_model_id: binding.provider_model_id,
          outcome,
          http_status: httpStatus,
          provider_error_code: providerErrorCode,
          input_tokens: inputTokens,
          output_tokens: outputTokens,
          provider_cost_usd_micro: costMicro,
          latency_ms: Date.now() - started,
          provider_request_id: providerRequestId,
          error_message: errorMessage,
          created_at: nowIso(),
        };
        attempts.push(record);
        await sink.record(record);

        if (outcome === 'success' && parsed != null) {
          return {
            ok: true,
            value: parsed,
            attempts,
            provider: binding.provider,
            model: binding.provider_model_id,
          };
        }
      }

      return { ok: false, code: 'PLANNER_UNAVAILABLE', attempts };
    } finally {
      clearTimeout(opTimer);
    }
  }

  return { completeStructured };
}

export type PlannerRouter = ReturnType<typeof createPlannerRouter>;

/** @deprecated Alias — primary is now Workers AI `@cf/…`, not OpenRouter. */
export const DEFAULT_PLANNER_OPENROUTER_MODEL = PLANNER_PRIMARY_MODEL;
export const DEFAULT_PLANNER_WORKERS_AI_MODEL = PLANNER_PRIMARY_MODEL;
export const DEFAULT_PLANNER_RUNWARE_MODEL = PLANNER_RUNWARE_MODEL;
