import type {
  CatalogDocument,
  CatalogValidationIssue,
} from './document-types';

/**
 * Catalog invariants for publish. Keep pricing/binding rules here — not in Admin UI.
 */
export function validateCatalogDocument(
  catalog: CatalogDocument,
): CatalogValidationIssue[] {
  const issues: CatalogValidationIssue[] = [];

  if (!catalog.catalog_version?.trim()) {
    issues.push({ path: 'catalog_version', message: 'catalog_version is required' });
  }
  if (!Array.isArray(catalog.workers) || catalog.workers.length === 0) {
    issues.push({ path: 'workers', message: 'workers must be a non-empty array' });
  }
  if (!Array.isArray(catalog.crews)) {
    issues.push({ path: 'crews', message: 'crews must be an array' });
  }
  if (!catalog.model_routes || typeof catalog.model_routes !== 'object') {
    issues.push({ path: 'model_routes', message: 'model_routes is required' });
  }

  const workerIds = new Set<string>();
  for (const [index, worker] of (catalog.workers ?? []).entries()) {
    if (!worker?.id) {
      issues.push({ path: `workers[${index}].id`, message: 'worker id is required' });
      continue;
    }
    if (workerIds.has(worker.id)) {
      issues.push({
        path: `workers[${index}].id`,
        message: `duplicate worker id: ${worker.id}`,
      });
    }
    workerIds.add(worker.id);

    if (worker.model_route && !catalog.model_routes?.[worker.model_route]) {
      issues.push({
        path: `workers[${index}].model_route`,
        message: `unknown model_route: ${worker.model_route}`,
      });
    }

    const route = worker.model_route
      ? catalog.model_routes?.[worker.model_route]
      : undefined;
    const routeLogical = route?.logical_model_id ?? null;
    if (
      worker.logical_model_id != null &&
      routeLogical != null &&
      worker.logical_model_id !== routeLogical
    ) {
      issues.push({
        path: `workers[${index}].logical_model_id`,
        message: `logical_model_id ${worker.logical_model_id} must match model_route ${worker.model_route} (${routeLogical})`,
      });
    }

    // One worker = one logical model; bindings may only vary by provider for that model.
    const workerBindings = worker.bindings ?? [];
    if (workerBindings.length > 0 && routeLogical) {
      for (const [bIndex, binding] of workerBindings.entries()) {
        if (!binding.provider || !binding.provider_model_id) {
          issues.push({
            path: `workers[${index}].bindings[${bIndex}]`,
            message: 'provider and provider_model_id are required',
          });
        }
      }
    }

    // Role/tier ids like clerk.intern are no longer valid primary identities.
    if (worker.id && /^[a-z0-9_]+\.(intern|junior|mid|senior|standard|advanced|utility)$/i.test(worker.id)) {
      issues.push({
        path: `workers[${index}].id`,
        message:
          'worker id must include logical model slug (e.g. clerk.intern.deepseek-v4-flash), not role.tier alone',
      });
    }

    if (worker.tier === 'intern') {
      const rateIds = worker.rate_card_ids ?? [];
      for (const rateId of rateIds) {
        const card = catalog.rate_cards?.[rateId];
        if (card && Number(card.credits_per_unit_block ?? 0) !== 0) {
          issues.push({
            path: `workers[${index}].rate_card_ids`,
            message: `intern worker ${worker.id} must use zero-credit rate cards`,
          });
        }
      }
    }

    if (worker.input_modalities != null && !Array.isArray(worker.input_modalities)) {
      issues.push({
        path: `workers[${index}].input_modalities`,
        message: 'input_modalities must be an array when present',
      });
    }
    if (worker.output_modalities != null && !Array.isArray(worker.output_modalities)) {
      issues.push({
        path: `workers[${index}].output_modalities`,
        message: 'output_modalities must be an array when present',
      });
    }

    const status = worker.status;
    if (
      status != null &&
      status !== 'active' &&
      status !== 'draft' &&
      status !== 'disabled'
    ) {
      issues.push({
        path: `workers[${index}].status`,
        message: 'status must be active | draft | disabled',
      });
    }

    for (const rateId of worker.rate_card_ids ?? []) {
      if (catalog.rate_cards && !catalog.rate_cards[rateId]) {
        issues.push({
          path: `workers[${index}].rate_card_ids`,
          message: `unknown rate_card: ${rateId}`,
        });
      }
    }
  }

  for (const [index, crew] of (catalog.crews ?? []).entries()) {
    if (!crew?.id) {
      issues.push({ path: `crews[${index}].id`, message: 'crew id is required' });
      continue;
    }
    for (const [stepIndex, step] of (crew.steps ?? []).entries()) {
      if (step?.worker_id && !workerIds.has(step.worker_id)) {
        issues.push({
          path: `crews[${index}].steps[${stepIndex}].worker_id`,
          message: `unknown worker_id: ${step.worker_id}`,
        });
      }
    }
  }

  for (const [routeId, route] of Object.entries(catalog.model_routes ?? {})) {
    const bindings = route.bindings ?? [];
    if (bindings.length === 0) continue;
    const logical = route.logical_model_id;
    // Fallback bindings should stay on the same logical model surface when declared.
    if (logical && bindings.length > 1) {
      const providers = new Set(bindings.map((b) => b.provider));
      if (providers.size < 2 && bindings.length > 1) {
        // Multiple same-provider bindings are fine; no issue.
      }
    }
    for (const [bIndex, binding] of bindings.entries()) {
      if (!binding.provider || !binding.provider_model_id) {
        issues.push({
          path: `model_routes.${routeId}.bindings[${bIndex}]`,
          message: 'provider and provider_model_id are required',
        });
      }
    }
  }

  return issues;
}
