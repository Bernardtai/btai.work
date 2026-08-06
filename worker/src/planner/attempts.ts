/**
 * Append-only planner_attempts telemetry (platform-billed; never wallet/ledger).
 */

import type { PlannerAttemptOutcome, TextProviderName } from '../providers/text/types';

export type PlannerOperation = 'turn' | 'draft' | 'health_probe';

export type PlannerAttemptRecord = {
  id: string;
  call_group_id: string;
  session_id?: string | null;
  owner_user_id?: string | null;
  operation: PlannerOperation;
  attempt_no: 1 | 2;
  provider: TextProviderName;
  logical_model_id: string;
  provider_model_id: string;
  outcome: PlannerAttemptOutcome;
  http_status?: number | null;
  provider_error_code?: string | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
  provider_cost_usd_micro?: number | null;
  latency_ms: number;
  provider_request_id?: string | null;
  error_message?: string | null;
  created_at: string;
};

export type PlannerAttemptSink = {
  record(attempt: PlannerAttemptRecord): Promise<void>;
};

/** Strip secrets / URLs from error messages before persistence. */
export function sanitizeAttemptErrorMessage(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let text = raw
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]')
    .replace(/sk-[A-Za-z0-9]+/g, '[REDACTED]')
    .replace(/https?:\/\/[^\s)]+/gi, '[URL]')
    .replace(/[?&](key|api_key|token)=[^&\s]+/gi, '');
  if (text.length > 500) text = `${text.slice(0, 497)}...`;
  return text;
}

export function costUsdToMicro(costUsd: number | undefined | null): number | null {
  if (costUsd == null || !Number.isFinite(costUsd)) return null;
  return Math.round(costUsd * 1_000_000);
}

export function createNoopAttemptSink(): PlannerAttemptSink {
  return {
    async record() {
      /* intentionally empty */
    },
  };
}

export function createD1PlannerAttemptSink(db: D1Database): PlannerAttemptSink {
  return {
    async record(attempt) {
      try {
        await db
          .prepare(
            `INSERT INTO planner_attempts (
               id, call_group_id, session_id, owner_user_id, operation, attempt_no,
               provider, logical_model_id, provider_model_id, outcome, http_status,
               provider_error_code, input_tokens, output_tokens, provider_cost_usd_micro,
               latency_ms, provider_request_id, error_message, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            attempt.id,
            attempt.call_group_id,
            attempt.session_id ?? null,
            attempt.owner_user_id ?? null,
            attempt.operation,
            attempt.attempt_no,
            attempt.provider,
            attempt.logical_model_id,
            attempt.provider_model_id,
            attempt.outcome,
            attempt.http_status ?? null,
            attempt.provider_error_code ?? null,
            attempt.input_tokens ?? null,
            attempt.output_tokens ?? null,
            attempt.provider_cost_usd_micro ?? null,
            attempt.latency_ms,
            attempt.provider_request_id ?? null,
            sanitizeAttemptErrorMessage(attempt.error_message),
            attempt.created_at,
          )
          .run();
      } catch (error) {
        console.error('[planner_attempts] insert failed', {
          call_group_id: attempt.call_group_id,
          attempt_no: attempt.attempt_no,
          outcome: attempt.outcome,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    },
  };
}

/** In-memory sink for unit tests. */
export function createMemoryAttemptSink(): PlannerAttemptSink & {
  attempts: PlannerAttemptRecord[];
} {
  const attempts: PlannerAttemptRecord[] = [];
  return {
    attempts,
    async record(attempt) {
      attempts.push(attempt);
    },
  };
}
