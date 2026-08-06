import type { CatalogCrew, CatalogDocument, CatalogWorker } from './document-types';
import {
  projectCrewMarketing,
  type PublicCrewMarketing,
  type PublicSampleMedia,
  type LocalizedCopy,
} from './crew-marketing';

export type { LocalizedCopy, PublicSampleMedia, PublicCrewMarketing };

export interface PublicWorker {
  public_worker_id: string;
  worker_ref: string;
  display_name: string;
  display_name_en?: string;
  role_title?: string;
  tier?: string;
  modality?: string;
  input_modalities?: string[];
  output_modalities?: string[];
  specialties?: string[];
  avatar_url?: string;
  executable: true;
}

export interface PublicCrewStep {
  step_order: number;
  worker_ref: string;
  worker_title: string;
}

export interface PublicCrew extends PublicCrewMarketing {
  id: string;
  title: string;
  title_en?: string;
  executable: true;
  output_artifact_type?: string;
  /** Role-forward list estimate from catalog; Quote remains pricing truth. */
  estimated_credits_min?: number;
  step_count: number;
  steps: PublicCrewStep[];
}

export interface PublishedCatalogProjection {
  catalog_version: string;
  workers: PublicWorker[];
  crews: PublicCrew[];
}

export class CatalogProjectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogProjectionError';
  }
}

function requireNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new CatalogProjectionError(`${field} is required`);
  }
  return value;
}

function isPublicWorker(worker: CatalogWorker): boolean {
  return (
    worker.enabled !== false &&
    worker.status !== 'draft' &&
    worker.status !== 'disabled' &&
    worker.visibility !== 'internal' &&
    worker.visibility !== 'hidden' &&
    worker.executable === true
  );
}

function isPublicCrew(crew: CatalogCrew): boolean {
  return crew.executable === true;
}

/** Stable opaque consumer ref for a catalog worker id (SHA-256 truncated). */
export async function opaqueWorkerRef(workerId: string): Promise<string> {
  const source = new TextEncoder().encode(`btai.work/public-worker/v1/${workerId}`);
  const digest = await crypto.subtle.digest('SHA-256', source);
  const hex = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return `wkr_${hex.slice(0, 24)}`;
}

async function publicWorkerRef(workerId: string): Promise<string> {
  return opaqueWorkerRef(workerId);
}

async function projectWorker(worker: CatalogWorker): Promise<PublicWorker> {
  const id = requireNonEmptyString(worker.id, 'workers[].id');
  const displayName = requireNonEmptyString(worker.display_name, `worker ${id}.display_name`);
  const workerRef = await publicWorkerRef(id);

  return {
    public_worker_id: workerRef,
    worker_ref: workerRef,
    display_name: displayName,
    ...(worker.display_name_en ? { display_name_en: worker.display_name_en } : {}),
    ...(worker.role_title ? { role_title: worker.role_title } : {}),
    ...(worker.tier ? { tier: worker.tier } : {}),
    ...(worker.modality ? { modality: worker.modality } : {}),
    ...(worker.input_modalities ? { input_modalities: [...worker.input_modalities] } : {}),
    ...(worker.output_modalities ? { output_modalities: [...worker.output_modalities] } : {}),
    ...(worker.specialties ? { specialties: [...worker.specialties] } : {}),
    ...(worker.avatar_url ? { avatar_url: worker.avatar_url } : {}),
    executable: true,
  };
}

async function projectCrew(
  crew: CatalogCrew,
  workerRefs: Map<string, PublicWorker>,
): Promise<PublicCrew> {
  const id = requireNonEmptyString(crew.id, 'crews[].id');
  const title = requireNonEmptyString(crew.title, `crew ${id}.title`);
  if (!Array.isArray(crew.steps) || crew.steps.length === 0) {
    throw new CatalogProjectionError(`crew ${id}.steps must be a non-empty array`);
  }

  const steps = crew.steps.map((step) => {
    if (!Number.isInteger(step.step_order) || step.step_order < 1) {
      throw new CatalogProjectionError(`crew ${id}.steps[].step_order is invalid`);
    }
    const workerId = requireNonEmptyString(step.worker_id, `crew ${id}.steps[].worker_id`);
    const worker = workerRefs.get(workerId);
    if (!worker) {
      throw new CatalogProjectionError(`crew ${id} references a non-public worker`);
    }
    return {
      step_order: step.step_order,
      worker_ref: worker.worker_ref,
      worker_title: worker.display_name,
    };
  });

  const estimatedRaw = crew.estimated_credits_standard;
  const estimatedCreditsMin =
    typeof estimatedRaw === 'number' && Number.isFinite(estimatedRaw) && estimatedRaw >= 0
      ? estimatedRaw
      : undefined;

  const marketing = projectCrewMarketing(crew as Record<string, unknown>);

  return {
    id,
    title,
    ...(crew.title_en ? { title_en: crew.title_en } : {}),
    executable: true,
    ...(typeof crew.output_artifact_type === 'string'
      ? { output_artifact_type: crew.output_artifact_type }
      : {}),
    ...(estimatedCreditsMin !== undefined
      ? { estimated_credits_min: estimatedCreditsMin }
      : {}),
    ...marketing,
    step_count: steps.length,
    steps,
  };
}

export async function projectPublishedCatalog(
  catalog: CatalogDocument,
): Promise<PublishedCatalogProjection> {
  const catalogVersion = requireNonEmptyString(catalog?.catalog_version, 'catalog_version');
  if (!Array.isArray(catalog?.workers) || !Array.isArray(catalog?.crews)) {
    throw new CatalogProjectionError('workers and crews must be arrays');
  }

  const workers = await Promise.all(
    catalog.workers.filter(isPublicWorker).map(projectWorker),
  );
  const workerRefs = new Map(
    catalog.workers
      .filter(isPublicWorker)
      .map((worker, index) => [worker.id, workers[index]!]),
  );
  const crews = await Promise.all(
    catalog.crews.filter(isPublicCrew).map((crew) => projectCrew(crew, workerRefs)),
  );

  if (workers.length === 0 || crews.length === 0) {
    throw new CatalogProjectionError('published catalog has no public executable content');
  }

  return { catalog_version: catalogVersion, workers, crews };
}
