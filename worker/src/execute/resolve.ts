import type { CatalogDocument, CatalogModelRoute, CatalogWorker } from '../catalog/document-types';
import type { ResolvedWorkerStep, RuntimeLane } from './types';

export class CatalogResolveError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'CatalogResolveError';
    this.code = code;
  }
}

export function findCatalogWorker(
  catalog: CatalogDocument,
  workerId: string,
): CatalogWorker | null {
  return catalog.workers.find((w) => w.id === workerId) ?? null;
}

/**
 * Resolve Catalog Worker → runtime lane + route bindings.
 * Lane A: local_tool + skill_id → SkillRunner
 * Lane B: lm.* / generative bindings → ProviderRegistry
 * Lane C: hybrid_steps / internal_steps present (caller expands)
 */
export function resolveWorkerStep(
  catalog: CatalogDocument,
  workerId: string,
): ResolvedWorkerStep {
  const worker = findCatalogWorker(catalog, workerId);
  if (!worker) {
    throw new CatalogResolveError('WORKER_NOT_FOUND', `Unknown worker_id: ${workerId}`);
  }

  const modelRoute = worker.model_route;
  if (!modelRoute) {
    throw new CatalogResolveError(
      'WORKER_MISSING_ROUTE',
      `Worker ${workerId} has no model_route`,
    );
  }

  const route: CatalogModelRoute = catalog.model_routes[modelRoute] ?? {};
  const skillId =
    (typeof route.skill_id === 'string' && route.skill_id) ||
    (typeof worker.skill_id === 'string' ? worker.skill_id : undefined);
  const kind =
    route.kind ??
    (typeof worker.worker_kind === 'string' ? worker.worker_kind : undefined);
  const bindings = (worker.bindings?.length ? worker.bindings : route.bindings) ?? [];
  const rateCardIds =
    (worker.rate_card_ids?.length ? worker.rate_card_ids : route.rate_card_ids) ?? [];
  const logicalModelId =
    worker.logical_model_id ?? route.logical_model_id ?? null;

  const hasHybrid =
    Array.isArray(worker.internal_steps) && worker.internal_steps.length > 0;

  let lane: RuntimeLane;
  if (hasHybrid) {
    lane = 'C';
  } else if (kind === 'local_tool' || Boolean(skillId) || modelRoute.startsWith('tool.')) {
    lane = 'A';
  } else if (modelRoute.startsWith('lm.') || bindings.length > 0 || Boolean(logicalModelId)) {
    lane = 'B';
  } else {
    throw new CatalogResolveError(
      'LANE_UNRESOLVED',
      `Cannot classify lane for worker ${workerId} route ${modelRoute}`,
    );
  }

  if (lane === 'A' && !skillId) {
    throw new CatalogResolveError(
      'SKILL_ID_MISSING',
      `Lane A worker ${workerId} missing skill_id on route ${modelRoute}`,
    );
  }

  return {
    worker_id: workerId,
    lane,
    model_route: modelRoute,
    skill_id: skillId,
    logical_model_id: logicalModelId,
    bindings,
    rate_card_ids: rateCardIds,
    base_prompt: worker.base_prompt,
    config_schema: route.config_schema,
    config_defaults:
      typeof worker.config_defaults === 'object' && worker.config_defaults
        ? (worker.config_defaults as Record<string, unknown>)
        : undefined,
    abilities: worker.abilities ?? route.abilities,
    worker,
    route,
  };
}

/**
 * Pick preferred binding by catalog priority (ASC), then cost basis.
 * No OpenRouter privilege — Cloudflare-first when workers-ai is priority 1.
 */
export function pickPreferredBinding(resolved: ResolvedWorkerStep) {
  const sorted = [...resolved.bindings].sort((a, b) => {
    const pa = a.priority ?? 99;
    const pb = b.priority ?? 99;
    if (pa !== pb) return pa - pb;
    const ca =
      (Number(a.cost_basis_usd_per_m_prompt) || 0) +
      (Number(a.cost_basis_usd_per_m_completion) || 0);
    const cb =
      (Number(b.cost_basis_usd_per_m_prompt) || 0) +
      (Number(b.cost_basis_usd_per_m_completion) || 0);
    return ca - cb;
  });
  return sorted[0] ?? null;
}

/** All bindings ordered for Lane B attempts (priority ASC, then cost). */
export function orderBindingsByPriority(
  bindings: ResolvedWorkerStep['bindings'],
): ResolvedWorkerStep['bindings'] {
  return [...bindings].sort((a, b) => {
    const pa = a.priority ?? 99;
    const pb = b.priority ?? 99;
    if (pa !== pb) return pa - pb;
    const ca =
      (Number(a.cost_basis_usd_per_m_prompt) || 0) +
      (Number(a.cost_basis_usd_per_m_completion) || 0);
    const cb =
      (Number(b.cost_basis_usd_per_m_prompt) || 0) +
      (Number(b.cost_basis_usd_per_m_completion) || 0);
    return ca - cb;
  });
}
