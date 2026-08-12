/**
 * Lightweight provider-level telemetry — no PII, no external dep.
 * Emits structured grep-able console.info lines and maintains in-memory counters.
 */

// Module-scoped monotonic counters (env-scoped in Workers).
const counters: Map<string, number> = new Map();

export function bumpCounter(kind: string): void {
  const prev = counters.get(kind) ?? 0;
  counters.set(kind, prev + 1);
}

export function getCounter(kind: string): number {
  return counters.get(kind) ?? 0;
}

export function resetCounters(): void {
  counters.clear();
}

export function getAllCounters(): Map<string, number> {
  return new Map(counters);
}

export interface ProviderEventDetail {
  kind: string;
  provider: string;
  mart?: string;
  signal: string;
  status?: number;
  code?: string;
  stage?: string;
  [key: string]: unknown;
}

/**
 * Emit a provider telemetry event.
 * Logs a structured line: console.info('[btai-telemetry]', JSON.stringify({...}))
 * with NO user data, model-provider-secret content, or PII.
 */
export function emitProviderEvent(detail: ProviderEventDetail): void {
  bumpCounter(detail.kind);
  const {
    kind,
    provider,
    mart,
    signal,
    status,
    code,
    stage,
    ...rest
  } = detail;

  const safe: Record<string, unknown> = {
    kind,
    provider,
    ts: Date.now(),
    signal,
    ...(mart ? { mart } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(code ? { code } : {}),
    ...(stage ? { stage } : {}),
  };

  // Copy any additional safe fields (skip known PII keys).
  const piiKeys = new Set([
    'apiKey', 'api_key', 'secret', 'token', 'authorization',
    'user_id', 'email', 'user', 'password', 'credential',
  ]);
  for (const [k, v] of Object.entries(rest)) {
    if (!piiKeys.has(k)) {
      safe[k] = v;
    }
  }

  console.info('[btai-telemetry]', JSON.stringify(safe));
}

/** PII-safe product-level metric (grill turns, delivery QA, provider status). */
export interface ProductMetric {
  name: string;
  value?: number;
  scope?: string;
  outcome?: string;
  [key: string]: unknown;
}

const METRIC_PII_KEYS = new Set([
  'user_id', 'email', 'user', 'token', 'apiKey', 'api_key', 'secret', 'password',
]);

/**
 * Emit a structured, grep-able product metric line: `[btai-metric] {...}`.
 * No PII, no secrets. Bumps a module counter under `metric.<name>`.
 */
export function emitMetric(m: ProductMetric): void {
  const { name, value, scope, outcome, ...rest } = m;
  bumpCounter(`metric.${name}`);
  const safe: Record<string, unknown> = {
    name,
    ...(typeof value === 'number' ? { value } : {}),
    ...(scope ? { scope } : {}),
    ...(outcome ? { outcome } : {}),
    ts: Date.now(),
  };
  for (const [k, v] of Object.entries(rest)) {
    if (!METRIC_PII_KEYS.has(k)) safe[k] = v;
  }
  console.info('[btai-metric]', JSON.stringify(safe));
}
