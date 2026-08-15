/**
 * WORKERS_AI_INFERENCE: off | shadow | enforce.
 * Default when unset in code = off (tests / missing var).
 * wrangler.jsonc (dev + production) sets WORKERS_AI_INFERENCE=enforce so official
 * glm-only Crews actually hit Cloudflare edge.
 * shadow = call CF and log latency, still use catalog non-CF primary for result.
 * enforce = catalog priority (workers-ai p1) takes effect.
 */

export type WorkersAiInferenceMode = 'off' | 'shadow' | 'enforce';

export function resolveWorkersAiInferenceMode(
  raw: string | null | undefined,
): WorkersAiInferenceMode {
  const v = raw?.trim().toLowerCase();
  if (v === 'enforce') return 'enforce';
  if (v === 'shadow') return 'shadow';
  if (v === 'off') return 'off';
  return 'off';
}

/** True when CF bindings may be selected as the production result path. */
export function workersAiInferenceEnforced(mode: WorkersAiInferenceMode): boolean {
  return mode === 'enforce';
}

/** True when CF may be called at all (shadow or enforce). */
export function workersAiInferenceEnabled(mode: WorkersAiInferenceMode): boolean {
  return mode === 'shadow' || mode === 'enforce';
}
