/**
 * Deepen capability preflight — fail closed for missing concrete sizes/extents in execute/audit.
 */

import {
  SEEDREAM_PIXEL_MAX,
  SEEDREAM_PIXEL_MIN,
  normalizeAndAssertSeedreamSize,
  type SeedreamSizePrepareResult,
} from '../providers/runware';
import type {
  CapabilityHealthSnapshot,
  PreflightContext,
  ProviderConstraint,
  StageResult,
} from './types';

export type { SeedreamSizePrepareResult };
export { normalizeAndAssertSeedreamSize };

export type AdapterPreflightResult = {
  ok: boolean;
  adapter_id: string;
  detail: string;
  defer?: boolean;
  /** Structured warning for optional defer paths. */
  warning?: string;
};

export const CAPABILITY_ADAPTER_IDS = [
  'adapter.seedream.pixels',
  'adapter.riverflow.negative_prompt',
  'adapter.outpaint.extents',
  'adapter.video_processor.health',
  'adapter.video_processor.mux_optional',
] as const;

export type CapabilityAdapterId = (typeof CAPABILITY_ADAPTER_IDS)[number];

export function preflightSeedreamPixels(ctx: PreflightContext): AdapterPreflightResult {
  if (ctx.image_size !== undefined) {
    const prep = normalizeAndAssertSeedreamSize(ctx.image_size);
    if (!prep.ok) {
      return { ok: false, adapter_id: 'adapter.seedream.pixels', detail: prep.detail };
    }
    return {
      ok: true,
      adapter_id: 'adapter.seedream.pixels',
      detail: `pixels=${prep.pixels} original=${prep.evidence.original} normalized=${prep.evidence.normalized}`,
    };
  }
  const pixels =
    ctx.image_pixels ??
    (typeof ctx.width === 'number' && typeof ctx.height === 'number'
      ? ctx.width * ctx.height
      : undefined);
  if (pixels === undefined) {
    return {
      ok: false,
      adapter_id: 'adapter.seedream.pixels',
      detail: `size required — missing concrete pixels; clamp band [${SEEDREAM_PIXEL_MIN}, ${SEEDREAM_PIXEL_MAX}]`,
    };
  }
  if (pixels < SEEDREAM_PIXEL_MIN || pixels > SEEDREAM_PIXEL_MAX) {
    return {
      ok: false,
      adapter_id: 'adapter.seedream.pixels',
      detail: `pixels=${pixels} outside Seedream band [${SEEDREAM_PIXEL_MIN}, ${SEEDREAM_PIXEL_MAX}]`,
    };
  }
  return {
    ok: true,
    adapter_id: 'adapter.seedream.pixels',
    detail: `pixels=${pixels} within band`,
  };
}

/** Riverflow rejects negativePrompt — fail closed if present (adapter must omit on submit). */
export function preflightRiverflowNegativePrompt(
  ctx: PreflightContext,
): AdapterPreflightResult {
  if (ctx.includes_negative_prompt === true) {
    return {
      ok: false,
      adapter_id: 'adapter.riverflow.negative_prompt',
      detail: 'Riverflow does not support negativePrompt — omit the parameter',
    };
  }
  return {
    ok: true,
    adapter_id: 'adapter.riverflow.negative_prompt',
    detail: 'negativePrompt absent',
  };
}

/** Outpaint extents must be concrete and positive for executable pipelines. */
export function preflightOutpaintExtents(ctx: PreflightContext): AdapterPreflightResult {
  const e = ctx.outpaint_extents;
  if (!e) {
    return {
      ok: false,
      adapter_id: 'adapter.outpaint.extents',
      detail: 'outpaint extents required before provider call — missing concrete extents',
    };
  }
  const vertical = e.top + e.bottom;
  const horizontal = e.left + e.right;
  if (vertical <= 0 && horizontal <= 0) {
    return {
      ok: false,
      adapter_id: 'adapter.outpaint.extents',
      detail: 'outpaint extents are zero — would stretch/crop pretend-outpaint',
    };
  }
  if ([e.top, e.bottom, e.left, e.right].some((n) => !Number.isFinite(n) || n < 0)) {
    return {
      ok: false,
      adapter_id: 'adapter.outpaint.extents',
      detail: 'outpaint extents must be finite non-negative numbers',
    };
  }
  return {
    ok: true,
    adapter_id: 'adapter.outpaint.extents',
    detail: `extents ok v=${vertical} h=${horizontal}`,
  };
}

export function preflightVideoProcessorHealth(
  ctx: PreflightContext,
  opts: { dependency: 'hard' | 'optional' },
): AdapterPreflightResult {
  const health = ctx.capability_health?.['video_processor'];
  // Missing snapshot: hard → FAIL; optional → defer (never invent dependency_healthy:true).
  if (!health) {
    if (opts.dependency === 'optional') {
      return {
        ok: true,
        defer: true,
        adapter_id: 'adapter.video_processor.mux_optional',
        detail: 'video_processor health snapshot missing — mux_deferred',
        warning: 'mux_deferred',
      };
    }
    return {
      ok: false,
      adapter_id: 'adapter.video_processor.health',
      detail: 'video_processor health snapshot required — hard mux fail closed',
    };
  }

  if (!health.runtime_ready_static) {
    return {
      ok: false,
      adapter_id:
        opts.dependency === 'optional'
          ? 'adapter.video_processor.mux_optional'
          : 'adapter.video_processor.health',
      detail: 'video_processor not runtime_ready in catalog',
    };
  }

  if (!health.dependency_healthy) {
    if (opts.dependency === 'optional') {
      return {
        ok: true,
        defer: true,
        adapter_id: 'adapter.video_processor.mux_optional',
        detail:
          health.notes ??
          'video_processor unhealthy — mux_deferred / silent MP4; UI must disclose',
        warning: 'mux_deferred',
      };
    }
    return {
      ok: false,
      adapter_id: 'adapter.video_processor.health',
      detail:
        health.notes ??
        'video_processor dependency unhealthy — hard mux crew cannot execute',
    };
  }

  return {
    ok: true,
    adapter_id:
      opts.dependency === 'optional'
        ? 'adapter.video_processor.mux_optional'
        : 'adapter.video_processor.health',
    detail: `healthy backend=${health.backend ?? 'bound'}`,
  };
}

/**
 * Resolve video_processor health for execution.
 * Prefer injected probe (deterministic tests); else backend.health(); else unbound → unhealthy.
 * Never invent dependency_healthy:true without evidence.
 */
export type VideoProcessorHealthProbeFn = () =>
  | CapabilityHealthSnapshot
  | Promise<CapabilityHealthSnapshot>;

export async function resolveVideoProcessorHealthSnapshot(opts: {
  probe?: VideoProcessorHealthProbeFn;
  backend?: { health?: () => Promise<{ ok: boolean; detail?: string }> } | null;
  bound?: boolean;
}): Promise<CapabilityHealthSnapshot> {
  if (opts.probe) return await opts.probe();
  if (opts.backend && typeof opts.backend.health === 'function') {
    try {
      const h = await opts.backend.health();
      return {
        runtime_ready_static: true,
        dependency_healthy: h.ok,
        backend: 'probed',
        notes: h.detail ?? (h.ok ? 'health ok' : 'health probe failed'),
      };
    } catch (e) {
      return {
        runtime_ready_static: true,
        dependency_healthy: false,
        backend: 'probed',
        notes: e instanceof Error ? e.message : 'health probe error',
      };
    }
  }
  if (opts.bound || opts.backend) {
    // Bound without probe: still fail-closed for hard path callers that require snapshot honesty.
    // Soft assumption only when backend is mock-like without health — mark unhealthy unless probe.
    return {
      runtime_ready_static: true,
      dependency_healthy: false,
      backend: 'bound_no_probe',
      notes: 'backend bound but no health probe — treat unhealthy until probed',
    };
  }
  return {
    runtime_ready_static: true,
    dependency_healthy: false,
    backend: 'none',
    notes: 'video_processor unbound',
  };
}

export function runConstraintPreflight(
  constraint: ProviderConstraint,
  ctx: PreflightContext,
): AdapterPreflightResult {
  switch (constraint.kind) {
    case 'seedream_pixels':
      return preflightSeedreamPixels(ctx);
    case 'riverflow_no_negative_prompt':
      return preflightRiverflowNegativePrompt(ctx);
    case 'outpaint_positive_extents':
      return preflightOutpaintExtents(ctx);
    case 'video_processor_health':
      return preflightVideoProcessorHealth(ctx, { dependency: 'hard' });
    case 'video_processor_mux_optional':
      return preflightVideoProcessorHealth(ctx, { dependency: 'optional' });
    default: {
      const _exhaustive: never = constraint.kind;
      return {
        ok: false,
        adapter_id: 'unknown',
        detail: `unknown constraint ${String(_exhaustive)}`,
      };
    }
  }
}

/** Assert all constraints PASS (or optional defer) — throws on hard FAIL. */
export function assertConstraintsOrThrow(
  constraints: ProviderConstraint[],
  ctx: PreflightContext,
): { deferred: string[] } {
  const deferred: string[] = [];
  for (const c of constraints) {
    const r = runConstraintPreflight(c, ctx);
    if (!r.ok) {
      throw new Error(`PREFLIGHT_FAIL:${r.adapter_id}:${r.detail}`);
    }
    if (r.defer) deferred.push(r.warning ?? r.detail);
  }
  return { deferred };
}

export function constraintsToStageResults(
  constraints: ProviderConstraint[],
  ctx: PreflightContext,
): StageResult[] {
  return constraints.map((c) => {
    const r = runConstraintPreflight(c, ctx);
    return {
      stage: 'capability_preflight' as const,
      verdict: r.ok ? (r.defer ? ('WARN' as const) : ('PASS' as const)) : ('FAIL' as const),
      detail: `${r.adapter_id}: ${r.detail}`,
      evidence: [c.kind, c.adapter_id],
    };
  });
}

/** Derive constraints from step worker ids (no hand-listed crew ids). */
export function deriveConstraintsFromWorkerIds(
  workerIds: string[],
  opts?: { videoProcessorDependency?: 'hard' | 'optional' },
): ProviderConstraint[] {
  const out: ProviderConstraint[] = [];
  const seen = new Set<string>();
  const push = (c: ProviderConstraint) => {
    if (seen.has(c.kind)) return;
    seen.add(c.kind);
    out.push(c);
  };

  for (const id of workerIds) {
    const lower = id.toLowerCase();
    if (lower.includes('seedream') || lower.includes('graphic_designer')) {
      push({
        kind: 'seedream_pixels',
        adapter_id: 'adapter.seedream.pixels',
        notes: `Seedream pixel band via worker ${id}`,
      });
    }
    if (lower.includes('riverflow') || lower.includes('image_editor')) {
      push({
        kind: 'riverflow_no_negative_prompt',
        adapter_id: 'adapter.riverflow.negative_prompt',
        notes: `Riverflow no negativePrompt via worker ${id}`,
      });
    }
    if (lower.includes('image_extender') || lower.includes('outpaint')) {
      push({
        kind: 'outpaint_positive_extents',
        adapter_id: 'adapter.outpaint.extents',
        notes: `Outpaint extents via worker ${id}`,
      });
    }
    if (lower.includes('video_processor')) {
      const dep = opts?.videoProcessorDependency ?? 'hard';
      push({
        kind: dep === 'optional' ? 'video_processor_mux_optional' : 'video_processor_health',
        adapter_id:
          dep === 'optional'
            ? 'adapter.video_processor.mux_optional'
            : 'adapter.video_processor.health',
        notes: `video_processor ${dep} via worker ${id}`,
      });
    }
  }
  return out;
}

/** Seedream default size fixtures from known contracts (for checker). */
export const SEEDREAM_DEFAULT_SIZES: Record<string, { width: number; height: number }> = {
  'graphic_designer.junior.seedream-5.0-lite': { width: 2048, height: 2048 },
};

export function seedreamPixelsForWorker(workerId: string): number | undefined {
  const d = SEEDREAM_DEFAULT_SIZES[workerId];
  return d ? d.width * d.height : undefined;
}
