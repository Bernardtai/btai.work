import {
  type PublicCrew,
  type PublicWorker,
  projectPublishedCatalog,
} from './projection';
import { getPublishedCatalog } from './store';

export class CatalogUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('CATALOG_UNAVAILABLE', { cause });
    this.name = 'CatalogUnavailableError';
  }
}

export interface PublicCatalogRead {
  catalog_version: string;
  workers: PublicWorker[];
  crews: PublicCrew[];
}

async function readPublicCatalog(
  db: D1Database,
  environment?: string,
): Promise<PublicCatalogRead> {
  try {
    const published = await getPublishedCatalog(db, { environment });
    const projection = await projectPublishedCatalog(published.payload);
    if (projection.catalog_version !== published.catalog_version) {
      throw new Error('Published catalog version mismatch');
    }
    return projection;
  } catch (error) {
    throw new CatalogUnavailableError(error);
  }
}

export async function listPublicWorkers(
  db: D1Database,
  environment?: string,
): Promise<PublicCatalogRead> {
  return readPublicCatalog(db, environment);
}

export async function getPublicWorker(
  db: D1Database,
  workerRef: string,
  environment?: string,
): Promise<{ catalog_version: string; worker: PublicWorker | null }> {
  const catalog = await readPublicCatalog(db, environment);
  return {
    catalog_version: catalog.catalog_version,
    worker:
      catalog.workers.find(
        (worker) =>
          worker.public_worker_id === workerRef || worker.worker_ref === workerRef,
      ) ?? null,
  };
}

export async function listPublicCrews(
  db: D1Database,
  environment?: string,
): Promise<PublicCatalogRead> {
  return readPublicCatalog(db, environment);
}

export async function getPublicCrew(
  db: D1Database,
  crewId: string,
  environment?: string,
): Promise<{ catalog_version: string; crew: PublicCrew | null }> {
  const catalog = await readPublicCatalog(db, environment);
  return {
    catalog_version: catalog.catalog_version,
    crew: catalog.crews.find((crew) => crew.id === crewId) ?? null,
  };
}
