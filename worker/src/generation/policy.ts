/**
 * Typed generation policy — no magic constants at call sites.
 * Durations are progress/liveness based; there is no short total generation deadline.
 */

import type { GenerationModality } from './types';

export interface GenerationPolicy {
  /** Single HTTP attempt timeout for submit/status/download. */
  http_attempt_timeout_ms: number;
  /** Bounded retries for transient HTTP failures only. */
  http_attempt_retries: number;
  /** Initial poll delay by modality. */
  poll_initial_delay_ms: { image: number; video: number; other: number };
  /** Cap for exponential backoff between checks. */
  poll_max_delay_ms: number;
  /** Jitter fraction (±) applied to sleep; seeded for determinism in tests. */
  poll_jitter_fraction: number;
  /** No progress + provider still alive → stalled. */
  stall_threshold_ms: { image: number; video: number; other: number };
  /**
   * Absolute zombie safety horizon from submitted_at.
   * Crossing → needs_reconciliation / manual_review — never auto release/capture.
   */
  safety_horizon_ms: { image: number; video: number; other: number };
  /** Lease TTL = max(min_lease, factor × next_delay). */
  lease_min_ms: number;
  lease_delay_factor: number;
  /** Reduced poll cadence while stalled. */
  stalled_poll_delay_ms: number;
  /** Degraded (network unknown) recheck delay. */
  degraded_poll_delay_ms: number;
}

export const DEFAULT_GENERATION_POLICY: GenerationPolicy = {
  http_attempt_timeout_ms: 10_000,
  http_attempt_retries: 3,
  poll_initial_delay_ms: {
    image: 2_000,
    video: 8_000,
    other: 5_000,
  },
  poll_max_delay_ms: 120_000,
  poll_jitter_fraction: 0.2,
  stall_threshold_ms: {
    image: 15 * 60_000,
    video: 20 * 60_000,
    other: 15 * 60_000,
  },
  safety_horizon_ms: {
    image: 60 * 60_000,
    video: 4 * 60 * 60_000,
    other: 60 * 60_000,
  },
  lease_min_ms: 120_000,
  lease_delay_factor: 2.5,
  stalled_poll_delay_ms: 120_000,
  degraded_poll_delay_ms: 30_000,
};

/** Single-attempt HTTP budgets (renamed; not generation deadlines). */
export const PROVIDER_HTTP_ATTEMPT_TIMEOUT_MS = DEFAULT_GENERATION_POLICY.http_attempt_timeout_ms;

export function policyFromEnv(env: {
  GENERATION_STALL_IMAGE_MS?: string;
  GENERATION_STALL_VIDEO_MS?: string;
  GENERATION_HORIZON_IMAGE_MS?: string;
  GENERATION_HORIZON_VIDEO_MS?: string;
  GENERATION_POLL_MAX_MS?: string;
}): GenerationPolicy {
  const base = { ...DEFAULT_GENERATION_POLICY };
  const parse = (raw: string | undefined, fallback: number): number => {
    if (!raw) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  return {
    ...base,
    stall_threshold_ms: {
      ...base.stall_threshold_ms,
      image: parse(env.GENERATION_STALL_IMAGE_MS, base.stall_threshold_ms.image),
      video: parse(env.GENERATION_STALL_VIDEO_MS, base.stall_threshold_ms.video),
    },
    safety_horizon_ms: {
      ...base.safety_horizon_ms,
      image: parse(env.GENERATION_HORIZON_IMAGE_MS, base.safety_horizon_ms.image),
      video: parse(env.GENERATION_HORIZON_VIDEO_MS, base.safety_horizon_ms.video),
    },
    poll_max_delay_ms: parse(env.GENERATION_POLL_MAX_MS, base.poll_max_delay_ms),
  };
}

/**
 * Deterministic backoff with optional seeded jitter.
 * `seed` should be stable per (jobId, pollCount) so Workflow replay stays consistent.
 */
export function nextPollDelayMs(
  modality: GenerationModality,
  pollCount: number,
  policy: GenerationPolicy = DEFAULT_GENERATION_POLICY,
  seed = 0,
): number {
  const initial = policy.poll_initial_delay_ms[modality] ?? policy.poll_initial_delay_ms.other;
  const exp = Math.min(
    policy.poll_max_delay_ms,
    initial * 2 ** Math.min(pollCount, 8),
  );
  const jitterSpan = exp * policy.poll_jitter_fraction;
  // Deterministic pseudo-jitter in [-jitterSpan, +jitterSpan]
  const unit = ((seed * 1103515245 + 12345) >>> 0) / 0xffffffff;
  const jitter = (unit * 2 - 1) * jitterSpan;
  return Math.max(1_000, Math.round(exp + jitter));
}

export function leaseTtlMs(nextDelayMs: number, policy: GenerationPolicy = DEFAULT_GENERATION_POLICY): number {
  return Math.max(policy.lease_min_ms, Math.round(policy.lease_delay_factor * nextDelayMs));
}

export function stallThresholdMs(
  modality: GenerationModality,
  policy: GenerationPolicy = DEFAULT_GENERATION_POLICY,
): number {
  return policy.stall_threshold_ms[modality] ?? policy.stall_threshold_ms.other;
}

export function safetyHorizonMs(
  modality: GenerationModality,
  policy: GenerationPolicy = DEFAULT_GENERATION_POLICY,
): number {
  return policy.safety_horizon_ms[modality] ?? policy.safety_horizon_ms.other;
}
