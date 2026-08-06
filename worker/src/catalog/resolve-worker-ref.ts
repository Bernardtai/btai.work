import type { CatalogDocument, CatalogWorker } from './document-types';
import { opaqueWorkerRef } from './projection';

export type ResolvedWorkerRef = {
  worker_ref: string;
  worker_id: string;
  worker: CatalogWorker;
};

/**
 * Build opaque worker_ref → canonical worker_id map for a catalog document.
 * Includes all workers (caller filters by runtime_ready / status).
 */
export async function buildWorkerRefMap(
  catalog: CatalogDocument,
): Promise<Map<string, ResolvedWorkerRef>> {
  const map = new Map<string, ResolvedWorkerRef>();
  for (const worker of catalog.workers ?? []) {
    if (!worker?.id) continue;
    const workerRef = await opaqueWorkerRef(worker.id);
    map.set(workerRef, {
      worker_ref: workerRef,
      worker_id: worker.id,
      worker,
    });
  }
  return map;
}

/**
 * Reverse-resolve opaque `wkr_*` (or pass-through canonical id) → catalog worker.
 * Never invents workers — unknown ref returns null.
 */
export async function resolveWorkerRef(
  catalog: CatalogDocument,
  workerRefOrId: string,
  refMap?: Map<string, ResolvedWorkerRef>,
): Promise<ResolvedWorkerRef | null> {
  const key = workerRefOrId.trim();
  if (!key) return null;

  const map = refMap ?? (await buildWorkerRefMap(catalog));

  const byRef = map.get(key);
  if (byRef) return byRef;

  // Allow canonical id for server-side / Admin paths (never expose to LLM).
  const byId = catalog.workers?.find((w) => w.id === key);
  if (byId) {
    const workerRef = await opaqueWorkerRef(byId.id);
    return { worker_ref: workerRef, worker_id: byId.id, worker: byId };
  }

  return null;
}

/** True when worker is in the Planner / My Crew runtime-gated allowlist. */
export function isRuntimeReadyWorker(worker: CatalogWorker): boolean {
  if (worker.enabled === false) return false;
  if (worker.status === 'draft' || worker.status === 'disabled') return false;
  // Ignore draft visibility lane on worker; status=draft already excluded.
  if (worker.visibility === 'hidden') return false;
  // executable alone is insufficient — runtime_ready is required.
  if (worker.runtime_ready !== true) return false;
  return true;
}
