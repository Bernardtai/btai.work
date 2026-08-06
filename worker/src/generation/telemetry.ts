/**
 * Structured generation events — no secrets / PII / full payloads.
 */

export type GenerationEventName =
  | 'generation_submitted'
  | 'generation_status_checked'
  | 'generation_progressed'
  | 'generation_stalled'
  | 'generation_recovered'
  | 'generation_completed'
  | 'generation_provider_failed'
  | 'generation_reconcile_required'
  | 'generation_captured'
  | 'generation_released'
  | 'generation_manual_review';

export interface GenerationEventFields {
  event: GenerationEventName;
  correlation_id?: string;
  task_id: string;
  attempt_id?: string;
  workflow_instance_id?: string | null;
  /** sha256 truncated — never raw provider job id in metrics labels; ok in structured logs hashed */
  provider_job_hash?: string | null;
  provider?: string;
  modality?: string;
  state?: string;
  last_provider_state?: string | null;
  poll_count?: number;
  duration_ms?: number;
  last_progress_age_ms?: number;
  outcome?: string;
}

export async function hashProviderJobId(providerJobId: string): Promise<string> {
  const data = new TextEncoder().encode(providerJobId);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hex.slice(0, 16);
}

export function emitGenerationEvent(fields: GenerationEventFields): void {
  console.info(
    JSON.stringify({
      channel: 'generation',
      ts: new Date().toISOString(),
      ...fields,
    }),
  );
}

/**
 * Bounded metrics model (low-cardinality labels only).
 * Labels allowed: crew_class | modality | state | provider | outcome
 * Forbidden: task_id | user_id | error message
 */
export type GenerationMetricName =
  | 'generation_time_in_state_ms'
  | 'generation_last_progress_age_ms'
  | 'generation_queue_age_ms'
  | 'generation_poll_status_failures'
  | 'generation_stalled_total'
  | 'generation_recovered_total'
  | 'generation_late_completion_total'
  | 'generation_orphan_reservation_total';

export interface GenerationMetric {
  name: GenerationMetricName;
  value: number;
  labels: {
    crew_class?: string;
    modality?: string;
    state?: string;
    provider?: string;
    outcome?: string;
  };
}

const metricBuffer: GenerationMetric[] = [];

export function recordGenerationMetric(metric: GenerationMetric): void {
  metricBuffer.push(metric);
  console.info(
    JSON.stringify({
      channel: 'generation_metric',
      ts: new Date().toISOString(),
      ...metric,
    }),
  );
}

/** Test helper */
export function drainGenerationMetrics(): GenerationMetric[] {
  return metricBuffer.splice(0, metricBuffer.length);
}
