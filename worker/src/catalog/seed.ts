import seedCatalogJson from '../../../plan/worker-catalog.json';
import type { CatalogDocument } from './document-types';
import { ensureCatalogWorkerGeoProfiles } from '../geo/profile';

export function loadSeedCatalog(): CatalogDocument {
  const seed = seedCatalogJson as unknown as CatalogDocument;
  if (!seed.catalog_version || !Array.isArray(seed.workers) || !Array.isArray(seed.crews)) {
    throw new Error('Invalid worker-catalog.json seed');
  }
  if (!seed.model_routes || typeof seed.model_routes !== 'object') {
    throw new Error('Invalid worker-catalog.json seed: missing model_routes');
  }
  // Deep clone so callers can mutate draft without touching the imported module.
  const catalog = structuredClone(seed);
  ensureCatalogWorkerGeoProfiles(catalog.workers);
  return catalog;
}
