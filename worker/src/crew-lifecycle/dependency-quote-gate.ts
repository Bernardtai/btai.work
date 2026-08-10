/**
 * P0-E: static runtime_ready ≠ dependency healthy.
 * Hard dependency crews must fail closed at Quote when health is unknown/unhealthy.
 * Snow optional mux is NOT a hard dependency (mux_deferred allowed elsewhere).
 */

import type { CapabilityHealthSnapshot } from './types';
import {
  preflightVideoProcessorHealth,
  resolveVideoProcessorHealthSnapshot,
} from './capability-adapters';
import type { VideoProcessEnv } from '../media/video-process-runtime';
import {
  createHttpVideoProcessBackend,
  resolveVideoProcessBackend,
  VideoProcessError,
} from '../media/video-process-runtime';

export type CapabilityHealthMap = Record<string, CapabilityHealthSnapshot>;

/** Specialty hard-mux crews — unbound/unhealthy video_processor must not Quote. */
export const HARD_VIDEO_PROCESSOR_CREW_IDS = new Set(['official.short-video-mux']);

/** Snow uses optional mux — never treat as hard Quote blocker here. */
export const OPTIONAL_MUX_CREW_IDS = new Set(['official.snow-scene-short']);

export type HardDependencyQuoteResult =
  | { ok: true; health?: CapabilityHealthMap }
  | {
      ok: false;
      code: 'DEPENDENCY_UNHEALTHY';
      message: string;
      details: Record<string, unknown>;
    };

/** Emit a structured observability line for hard-dependency health changes (no PII/secrets). */
function emitDependencyHealthSignal(opts: {
  crew: string;
  healthy: boolean;
  reason?: string;
}): void {
  console.info('[btai-dependency]', JSON.stringify({
    crew: opts.crew,
    healthy: opts.healthy,
    ...(opts.reason ? { reason: opts.reason } : {}),
    ts: Date.now(),
  }));
}

export function requiresHardVideoProcessorDependency(
  sourceType: 'crew' | 'worker',
  sourceId: string,
): boolean {
  return sourceType === 'crew' && HARD_VIDEO_PROCESSOR_CREW_IDS.has(sourceId);
}

/**
 * Production Quote gate for hard dependencies.
 * - Hard crew + missing/null/unhealthy health → fail closed
 * - Snow / non-hard → pass (optional mux handled by execution path)
 */
export function assertHardDependencyQuoteable(opts: {
  sourceType: 'crew' | 'worker';
  sourceId: string;
  /**
   * Required for hard-mux crews. `undefined` / `null` / empty map = unknown → fail closed.
   * Non-hard crews ignore this field.
   */
  capability_health?: CapabilityHealthMap | null;
}): HardDependencyQuoteResult {
  if (OPTIONAL_MUX_CREW_IDS.has(opts.sourceId)) {
    return { ok: true };
  }
  if (!requiresHardVideoProcessorDependency(opts.sourceType, opts.sourceId)) {
    return { ok: true };
  }

  if (opts.capability_health == null) {
    emitDependencyHealthSignal({ crew: opts.sourceId, healthy: false, reason: 'capability_health_missing' });
    return {
      ok: false,
      code: 'DEPENDENCY_UNHEALTHY',
      message:
        'Hard video_processor dependency health is unknown — Quote blocked (fail closed).',
      details: {
        crew_id: opts.sourceId,
        reason: 'capability_health_missing',
        runtime_ready_static_insufficient: true,
      },
    };
  }

  const preflight = preflightVideoProcessorHealth(
    { capability_health: opts.capability_health },
    { dependency: 'hard' },
  );
  if (preflight.ok) {
    emitDependencyHealthSignal({ crew: opts.sourceId, healthy: true });
    return { ok: true, health: opts.capability_health };
  }
  emitDependencyHealthSignal({
    crew: opts.sourceId,
    healthy: false,
    reason: `adapter:${preflight.adapter_id ?? 'unknown'}`,
  });
  return {
    ok: false,
    code: 'DEPENDENCY_UNHEALTHY',
    message:
      'Hard video_processor dependency is unbound or unhealthy — Quote blocked (static runtime_ready is not sufficient).',
    details: {
      crew_id: opts.sourceId,
      adapter_id: preflight.adapter_id,
      detail: preflight.detail,
      runtime_ready_static_insufficient: true,
    },
  };
}

export function isVideoProcessorEnvBound(env: VideoProcessEnv | null | undefined): boolean {
  if (!env) return false;
  return Boolean(
    env.VIDEO_PROCESSOR ||
      env.SNOW_MUX ||
      env.VIDEO_PROCESSOR_HTTP_URL?.trim() ||
      env.SNOW_MUX_HTTP_URL?.trim(),
  );
}

/**
 * Resolve live video_processor health for Quote production path.
 * Unbound / probe failure → dependency_healthy:false (never invent healthy:true).
 */
export async function resolveQuoteVideoProcessorHealth(
  env: VideoProcessEnv | null | undefined,
): Promise<CapabilityHealthSnapshot> {
  if (!isVideoProcessorEnvBound(env)) {
    return resolveVideoProcessorHealthSnapshot({ bound: false });
  }
  try {
    const backend = resolveVideoProcessBackend(env!);
    return await resolveVideoProcessorHealthSnapshot({ backend, bound: true });
  } catch (e) {
    if (e instanceof VideoProcessError) {
      return resolveVideoProcessorHealthSnapshot({ bound: false });
    }
    // HTTP URL present but resolve threw — try HTTP health only
    const httpUrl = env?.VIDEO_PROCESSOR_HTTP_URL ?? env?.SNOW_MUX_HTTP_URL;
    if (httpUrl?.trim()) {
      try {
        const backend = createHttpVideoProcessBackend(httpUrl.trim(), 'http');
        return await resolveVideoProcessorHealthSnapshot({ backend, bound: true });
      } catch {
        /* fall through */
      }
    }
    return {
      runtime_ready_static: true,
      dependency_healthy: false,
      backend: 'error',
      notes: e instanceof Error ? e.message : 'health resolve failed',
    };
  }
}

/** Build capability_health map for hard Quote gate from env (production). */
export async function resolveHardDependencyHealthForQuote(opts: {
  sourceType: 'crew' | 'worker';
  sourceId: string;
  videoProcessEnv?: VideoProcessEnv | null;
  /** Explicit override (tests). */
  capability_health?: CapabilityHealthMap | null;
}): Promise<CapabilityHealthMap | null> {
  if (opts.capability_health !== undefined) {
    return opts.capability_health;
  }
  if (!requiresHardVideoProcessorDependency(opts.sourceType, opts.sourceId)) {
    return null;
  }
  const snap = await resolveQuoteVideoProcessorHealth(opts.videoProcessEnv ?? null);
  return { video_processor: snap };
}
