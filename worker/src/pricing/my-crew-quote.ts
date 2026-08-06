import type { CatalogDocument } from '../catalog/document-types';
import {
  buildWorkerRefMap,
  isRuntimeReadyWorker,
  resolveWorkerRef,
} from '../catalog/resolve-worker-ref';
import type { MyCrew, MyCrewStep } from '../crews/types';
import {
  ArtifactBus,
  HARD_STEP_CAP,
  defaultStepWriteId,
  validateSequentialHandoff,
} from '../execute/artifact-bus';
import { creditsFromCatalogFlat, estimateResearchQuoteCredits } from '../execute/credits';
import { opaqueWorkerRef } from '../catalog/projection';
import {
  buildGeoUnavailableDetails,
  evaluateWorkerGeoEligibility,
  filterBindingsByGeoPolicy,
  pickBestGeoReplacement,
  resolveWorkerGeoProfile,
  WORKER_GEO_UNAVAILABLE_CODE,
  WORKER_GEO_UNAVAILABLE_MESSAGE,
  type GeoPolicyContext,
  type GeoRemapRecord,
} from '../geo';
import type {
  ExecutionSnapshotCrewStep,
  QuoteComputation,
  QuoteLineItem,
} from '../pricing/service';

export type CatalogStepPlan = {
  step_order: number;
  worker_id: string;
  worker_ref: string;
  role_label?: string;
  prompt: string;
  reads: string[];
  writes: string[];
  model_route: string | null;
  logical_model_id: string | null;
  capability: string;
  kind: string | null;
  allowed_bindings: Array<{
    provider: string;
    provider_model_id: string;
    priority?: number;
  }>;
  config?: Record<string, unknown>;
  /** Pre-quote geo remap (enforce only). */
  remapped_from?: string;
  remapped_to?: string;
  requires_requote?: boolean;
};

export type ResolveMyCrewStepsResult =
  | {
      ok: true;
      steps: CatalogStepPlan[];
      soft_step_warning?: boolean;
      geo_remaps?: GeoRemapRecord[];
    }
  | { ok: false; code: string; message: string; details?: Record<string, unknown> };

/**
 * Resolve My Crew steps_json → canonical workers + artifact contracts.
 * Enforces runtime_ready allowlist + sequential handoff + geo (when enforce).
 *
 * Under GEO_ROUTING_MODE=enforce: geo-denied step workers are **auto-remapped**
 * to the best same capability-class eligible replacement (pre-quote only).
 * No eligible replacement → WORKER_GEO_UNAVAILABLE (+ suggestions).
 * Shadow/off: no remap / no deny.
 */
export async function resolveMyCrewStepsForExecution(
  catalog: CatalogDocument,
  crew: MyCrew,
  opts?: { geo?: GeoPolicyContext | null },
): Promise<ResolveMyCrewStepsResult> {
  if (!crew.steps.length) {
    return { ok: false, code: 'CREW_STEPS_EMPTY', message: 'My Crew has no steps.' };
  }
  if (crew.steps.length > HARD_STEP_CAP) {
    return {
      ok: false,
      code: 'STEP_HARD_CAP',
      message: `My Crew exceeds hard step cap of ${HARD_STEP_CAP}.`,
    };
  }

  const refMap = await buildWorkerRefMap(catalog);
  const plans: CatalogStepPlan[] = [];
  const geoRemaps: GeoRemapRecord[] = [];
  const geo = opts?.geo ?? null;

  for (const [index, step] of crew.steps.entries()) {
    const resolved = await resolveWorkerRef(catalog, step.worker_ref, refMap);
    if (!resolved) {
      return {
        ok: false,
        code: 'WORKER_REF_UNKNOWN',
        message: `Step ${index + 1}: unknown worker_ref.`,
      };
    }
    if (!isRuntimeReadyWorker(resolved.worker)) {
      return {
        ok: false,
        code: 'WORKER_NOT_RUNTIME_READY',
        message: `Step ${index + 1}: worker is not runtime_ready.`,
      };
    }

    let worker = resolved.worker;
    let workerId = resolved.worker_id;
    let workerRef = resolved.worker_ref;
    let remappedFrom: string | undefined;
    let remappedTo: string | undefined;

    if (geo?.apply) {
      const decision = evaluateWorkerGeoEligibility(
        {
          id: worker.id,
          logical_model_id: worker.logical_model_id,
          model_route: worker.model_route,
          runtime_ready: worker.runtime_ready,
          bindings: worker.bindings,
          geo_profile: worker.geo_profile,
          modality: worker.modality,
          input_modalities: worker.input_modalities,
          output_modalities: worker.output_modalities,
        },
        geo.normalized,
      );
      if (!decision.eligible) {
        const replacement = pickBestGeoReplacement({
          deniedWorkerId: worker.id,
          workers: catalog.workers ?? [],
          normalized: geo.normalized,
        });
        if (!replacement) {
          const details = await buildGeoUnavailableDetails({
            deniedWorkerId: worker.id,
            deniedWorkerRef: workerRef,
            stepIndex: index + 1,
            workers: catalog.workers ?? [],
            geo,
          });
          return {
            ok: false,
            code: WORKER_GEO_UNAVAILABLE_CODE,
            message: `Step ${index + 1}: ${WORKER_GEO_UNAVAILABLE_MESSAGE}`,
            details,
          };
        }
        remappedFrom = worker.id;
        remappedTo = replacement.id;
        worker = replacement;
        workerId = replacement.id;
        workerRef = await opaqueWorkerRef(replacement.id);
        const profile = resolveWorkerGeoProfile(replacement);
        geoRemaps.push({
          step_order: index + 1,
          remapped_from: remappedFrom,
          remapped_to: remappedTo,
          capability_class: profile.capability_class,
          requires_requote: true,
          reason: 'geo_pre_quote_remap',
        });
      }
    }

    const prompt =
      step.prompt?.trim() ||
      `Complete the ${step.role_label ?? worker.display_name ?? 'worker'} step.`;
    const reads =
      step.reads && step.reads.length > 0
        ? step.reads
        : index === 0
          ? ['user_input']
          : [defaultStepWriteId(index)];
    const writes =
      step.writes && step.writes.length > 0
        ? step.writes
        : [defaultStepWriteId(index + 1)];

    const routeKey = worker.model_route ?? null;
    const route = routeKey ? catalog.model_routes?.[routeKey] : undefined;
    const rawBindings = (worker.bindings ?? route?.bindings ?? []).map((b) => ({
      provider: b.provider,
      provider_model_id: b.provider_model_id,
      ...(b.priority !== undefined ? { priority: b.priority } : {}),
    }));
    const bindings =
      geo?.apply
        ? filterBindingsByGeoPolicy(rawBindings, geo.normalized, {
            id: worker.id,
            logical_model_id: worker.logical_model_id,
            model_route: worker.model_route,
            geo_profile: worker.geo_profile,
            modality: worker.modality,
            input_modalities: worker.input_modalities,
            output_modalities: worker.output_modalities,
            bindings: worker.bindings,
          })
        : rawBindings;
    if (geo?.apply && rawBindings.length > 0 && bindings.length === 0) {
      const details = await buildGeoUnavailableDetails({
        deniedWorkerId: worker.id,
        deniedWorkerRef: workerRef,
        stepIndex: index + 1,
        workers: catalog.workers ?? [],
        geo,
      });
      return {
        ok: false,
        code: WORKER_GEO_UNAVAILABLE_CODE,
        message: `Step ${index + 1}: ${WORKER_GEO_UNAVAILABLE_MESSAGE}`,
        details,
      };
    }

    plans.push({
      step_order: index + 1,
      worker_id: workerId,
      worker_ref: workerRef,
      ...(step.role_label ? { role_label: step.role_label } : {}),
      prompt,
      reads,
      writes,
      model_route: routeKey,
      logical_model_id: worker.logical_model_id ?? route?.logical_model_id ?? null,
      capability: String(route?.kind ?? route?.runtime ?? 'text'),
      kind: route?.kind ?? null,
      allowed_bindings: bindings,
      ...(step.config ? { config: step.config } : {}),
      ...(remappedFrom && remappedTo
        ? {
            remapped_from: remappedFrom,
            remapped_to: remappedTo,
            requires_requote: true,
          }
        : {}),
    });
  }

  const handoff = validateSequentialHandoff(
    plans.map((p) => ({
      worker_ref: p.worker_ref,
      role_label: p.role_label,
      prompt: p.prompt,
      reads: p.reads,
      writes: p.writes,
    })),
  );
  if (!handoff.ok) {
    return {
      ok: false,
      code: handoff.issues[0]?.code ?? 'HANDOFF_INVALID',
      message: handoff.issues.map((i) => i.message).join(' '),
    };
  }

  return {
    ok: true,
    steps: plans,
    ...(handoff.soft_step_warning ? { soft_step_warning: true } : {}),
    ...(geoRemaps.length > 0 ? { geo_remaps: geoRemaps } : {}),
  };
}

function estimateStepCredits(
  catalog: CatalogDocument,
  workerId: string,
  text: string,
): { estimated: number; max: number; label: string } {
  const worker = catalog.workers.find((w) => w.id === workerId);
  const label = String(worker?.display_name ?? workerId);
  const rateCardIds = (worker?.rate_card_ids as string[] | undefined) ?? [];
  const route = worker?.model_route ? catalog.model_routes?.[worker.model_route] : undefined;
  const skillId = route?.skill_id;

  if (skillId) {
    const flat = creditsFromCatalogFlat(catalog.rate_cards, rateCardIds, 0);
    return { estimated: flat, max: flat, label };
  }

  if (rateCardIds.some((id) => id.includes('.input') || id.includes('.output'))) {
    const est = estimateResearchQuoteCredits(catalog, rateCardIds, text);
    return {
      estimated: est.estimated_credits,
      max: est.max_reserved_credits,
      label,
    };
  }

  const flat = creditsFromCatalogFlat(catalog.rate_cards, rateCardIds, 0);
  return { estimated: flat, max: Math.max(flat, 1), label };
}

/** Quote for a resolved sequential catalog / My Crew plan. */
export function computeCatalogStepsQuote(
  catalog: CatalogDocument,
  crewId: string,
  steps: CatalogStepPlan[],
  input: { text?: string } = {},
  opts?: { geo_remaps?: GeoRemapRecord[] },
): QuoteComputation {
  const text = input.text ?? '';
  const line_items: QuoteLineItem[] = [];
  let estimated = 0;
  let maxReserved = 0;

  for (const step of steps) {
    const credits = estimateStepCredits(catalog, step.worker_id, text);
    estimated += credits.estimated;
    maxReserved += credits.max;
    line_items.push({
      label: step.role_label ?? credits.label,
      credits: credits.estimated,
    });
  }

  const isZero = estimated === 0 && maxReserved === 0;
  const crew_steps: ExecutionSnapshotCrewStep[] = steps.map((step) => {
    const worker = catalog.workers.find((entry) => entry.id === step.worker_id);
    const legacy =
      Array.isArray(worker?.legacy_ids) && typeof worker.legacy_ids[0] === 'string'
        ? worker.legacy_ids[0]
        : null;
    return {
      step_order: step.step_order,
      worker_id: step.worker_id,
      legacy_worker_id: legacy,
      model_route: step.model_route,
      runware_model_id: step.allowed_bindings[0]?.provider_model_id ?? null,
      capability: step.capability,
      kind: step.kind,
      logical_model_id: step.logical_model_id,
      allowed_bindings: step.allowed_bindings,
      ...(step.remapped_from
        ? {
            remapped_from: step.remapped_from,
            remapped_to: step.remapped_to ?? step.worker_id,
            requires_requote: step.requires_requote ?? true,
          }
        : {}),
    };
  });

  const geoRemaps =
    opts?.geo_remaps ??
    steps
      .filter((s) => s.remapped_from && s.remapped_to)
      .map((s) => ({
        step_order: s.step_order,
        remapped_from: s.remapped_from!,
        remapped_to: s.remapped_to!,
        capability_class: resolveWorkerGeoProfile(
          catalog.workers.find((w) => w.id === s.remapped_to) ?? { id: s.remapped_to! },
        ).capability_class,
        requires_requote: true,
        reason: 'geo_pre_quote_remap',
      }));

  const execution_snapshot = {
    catalog_version: catalog.catalog_version,
    crew_id: crewId,
    pricing: 'r-card' as const,
    provider: 'catalog',
    frozen_at: new Date().toISOString(),
    estimated_credits: isZero ? 0 : Math.max(1, Math.round(estimated)),
    max_reserved_credits: isZero ? 0 : Math.max(1, Math.round(maxReserved)),
    execution_kind: 'catalog_steps' as const,
    crew_steps,
    snow_billable_steps: [],
    allowed_bindings: [],
    step_plans: steps.map((step) => ({
      step_order: step.step_order,
      worker_id: step.worker_id,
      worker_ref: step.worker_ref,
      prompt: step.prompt,
      reads: step.reads,
      writes: step.writes,
      role_label: step.role_label,
      ...(step.config ? { config: step.config } : {}),
      ...(step.remapped_from
        ? {
            remapped_from: step.remapped_from,
            remapped_to: step.remapped_to,
            requires_requote: true,
          }
        : {}),
    })),
    ...(geoRemaps.length > 0
      ? {
          geo_remaps: geoRemaps,
          requires_requote: true,
        }
      : {}),
  };

  return {
    estimated_credits: execution_snapshot.estimated_credits,
    max_reserved_credits: execution_snapshot.max_reserved_credits,
    line_items,
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as QuoteComputation['execution_snapshot'],
  };
}

export type OfficialGeoRemapResult =
  | { ok: true; computation: QuoteComputation; geo_remaps: GeoRemapRecord[] }
  | { ok: false; code: string; message: string; details?: Record<string, unknown> };

/**
 * Pre-quote geo remap for Official / catalog crew Quote snapshots (enforce only).
 * Rewrites crew_steps / step_plans worker ids to same-class eligible replacements
 * and recomputes Credits. Post-quote Lane B cross-logical swap remains forbidden.
 */
export async function applyGeoRemapToOfficialQuote(
  catalog: CatalogDocument,
  crewId: string,
  computation: QuoteComputation,
  geo: GeoPolicyContext,
  input: { text?: string } = {},
): Promise<OfficialGeoRemapResult> {
  if (!geo.apply) {
    return { ok: true, computation, geo_remaps: [] };
  }

  const snap = (computation.execution_snapshot ?? computation.route_snapshot) as Record<
    string,
    unknown
  >;
  const crewSteps = Array.isArray(snap.crew_steps)
    ? (snap.crew_steps as Array<Record<string, unknown>>)
    : [];
  const stepPlans = Array.isArray(snap.step_plans)
    ? (snap.step_plans as Array<Record<string, unknown>>)
    : [];

  if (crewSteps.length === 0) {
    return { ok: true, computation, geo_remaps: [] };
  }

  const plans: CatalogStepPlan[] = [];
  const geoRemaps: GeoRemapRecord[] = [];

  for (const [index, raw] of crewSteps.entries()) {
    const originalId = String(raw.worker_id ?? '');
    const worker = catalog.workers.find((w) => w.id === originalId);
    if (!worker) {
      return {
        ok: false,
        code: 'WORKER_REF_UNKNOWN',
        message: `Step ${index + 1}: unknown worker_id ${originalId}.`,
      };
    }

    let active = worker;
    let remappedFrom: string | undefined;
    let remappedTo: string | undefined;

    const decision = evaluateWorkerGeoEligibility(
      {
        id: worker.id,
        logical_model_id: worker.logical_model_id,
        model_route: worker.model_route,
        runtime_ready: worker.runtime_ready,
        bindings: worker.bindings,
        geo_profile: worker.geo_profile,
        modality: worker.modality,
        input_modalities: worker.input_modalities,
        output_modalities: worker.output_modalities,
      },
      geo.normalized,
    );

    if (!decision.eligible) {
      const replacement = pickBestGeoReplacement({
        deniedWorkerId: worker.id,
        workers: catalog.workers ?? [],
        normalized: geo.normalized,
      });
      if (!replacement) {
        const deniedRef = await opaqueWorkerRef(worker.id);
        const details = await buildGeoUnavailableDetails({
          deniedWorkerId: worker.id,
          deniedWorkerRef: deniedRef,
          stepIndex: index + 1,
          workers: catalog.workers ?? [],
          geo,
        });
        return {
          ok: false,
          code: WORKER_GEO_UNAVAILABLE_CODE,
          message: `Step ${index + 1}: ${WORKER_GEO_UNAVAILABLE_MESSAGE}`,
          details,
        };
      }
      remappedFrom = worker.id;
      remappedTo = replacement.id;
      active = replacement;
      const profile = resolveWorkerGeoProfile(replacement);
      geoRemaps.push({
        step_order: index + 1,
        remapped_from: remappedFrom,
        remapped_to: remappedTo,
        capability_class: profile.capability_class,
        requires_requote: true,
        reason: 'geo_pre_quote_remap',
      });
    }

    const routeKey = active.model_route ?? null;
    const route = routeKey ? catalog.model_routes?.[routeKey] : undefined;
    const rawBindings = (active.bindings ?? route?.bindings ?? []).map((b) => ({
      provider: b.provider,
      provider_model_id: b.provider_model_id,
      ...(b.priority !== undefined ? { priority: b.priority } : {}),
    }));
    const bindings = filterBindingsByGeoPolicy(rawBindings, geo.normalized, {
      id: active.id,
      logical_model_id: active.logical_model_id,
      model_route: active.model_route,
      geo_profile: active.geo_profile,
      bindings: active.bindings,
    });

    const planHint = stepPlans[index];
    plans.push({
      step_order: index + 1,
      worker_id: active.id,
      worker_ref: await opaqueWorkerRef(active.id),
      prompt: String(planHint?.prompt ?? `Complete step ${index + 1}.`),
      reads: Array.isArray(planHint?.reads)
        ? (planHint.reads as string[])
        : index === 0
          ? ['user_input']
          : [defaultStepWriteId(index)],
      writes: Array.isArray(planHint?.writes)
        ? (planHint.writes as string[])
        : [defaultStepWriteId(index + 1)],
      model_route: routeKey,
      logical_model_id: active.logical_model_id ?? route?.logical_model_id ?? null,
      capability: String(route?.kind ?? route?.runtime ?? raw.capability ?? 'text'),
      kind: route?.kind ?? (typeof raw.kind === 'string' ? raw.kind : null),
      allowed_bindings: bindings,
      ...(remappedFrom && remappedTo
        ? {
            remapped_from: remappedFrom,
            remapped_to: remappedTo,
            requires_requote: true,
          }
        : {}),
    });
  }

  if (geoRemaps.length === 0) {
    return { ok: true, computation, geo_remaps: [] };
  }

  const recomputed = computeCatalogStepsQuote(catalog, crewId, plans, input, {
    geo_remaps: geoRemaps,
  });
  return { ok: true, computation: recomputed, geo_remaps: geoRemaps };
}

/** Seed ArtifactBus from user task input for catalog step runs. */
export function seedUserInputArtifact(text?: string, assetIds?: string[]): ArtifactBus {
  const ids = [...new Set((assetIds ?? []).map((id) => id.trim()).filter(Boolean))];
  // Typed asset refs live in user_input.meta — do NOT add opaque asset:* bus rows
  // (would fail closed MIME vocabulary). PlanVerifier uses initialAvailableFromAssetIds.
  return new ArtifactBus([
    {
      id: 'user_input',
      mime: 'text/plain',
      text: text?.trim() || '',
      meta: ids.length ? { asset_ids: ids } : undefined,
    },
  ]);
}

/** Normalize legacy My Crew steps missing reads/writes for handoff. */
export function ensureStepArtifactContracts(steps: MyCrewStep[]): MyCrewStep[] {
  return steps.map((step, index) => ({
    ...step,
    reads:
      step.reads && step.reads.length > 0
        ? step.reads
        : index === 0
          ? ['user_input']
          : [defaultStepWriteId(index)],
    writes:
      step.writes && step.writes.length > 0
        ? step.writes
        : [defaultStepWriteId(index + 1)],
    prompt: step.prompt?.trim() || `Complete step ${index + 1}.`,
  }));
}
