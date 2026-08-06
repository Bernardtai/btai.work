import { api, type BootstrapSnapshot, type CrewSummary } from './api';

export type CatalogCrewsResult = {
  crews: CrewSummary[];
  catalog_version: string;
  source: 'bootstrap' | 'crews';
};

/**
 * Prefer bootstrap crews when present (same publish version by construction).
 * On getCrews fallback: refuse to mix with a different bootstrap catalog_version —
 * if versions diverge, use only the getCrews snapshot (single published version).
 */
export async function resolveCatalogCrews(options: {
  bootstrap: Pick<BootstrapSnapshot, 'catalog_version' | 'crews'> | null | undefined;
  executableOnly?: boolean;
  /** When set and versions mismatch on fallback, re-fetch bootstrap instead of mixing. */
  rebootstrap?: () => Promise<Pick<BootstrapSnapshot, 'catalog_version' | 'crews'> | null>;
}): Promise<CatalogCrewsResult> {
  const { bootstrap, executableOnly = true, rebootstrap } = options;

  if (bootstrap?.crews?.length) {
    return {
      crews: bootstrap.crews,
      catalog_version: bootstrap.catalog_version,
      source: 'bootstrap',
    };
  }

  const list = await api.getCrews(executableOnly);

  if (
    bootstrap?.catalog_version &&
    list.catalog_version &&
    bootstrap.catalog_version !== list.catalog_version
  ) {
    if (rebootstrap) {
      const refreshed = await rebootstrap();
      if (refreshed?.crews?.length) {
        return {
          crews: refreshed.crews,
          catalog_version: refreshed.catalog_version,
          source: 'bootstrap',
        };
      }
    }
    // Refuse mix: take the single getCrews published version only.
    return {
      crews: list.crews,
      catalog_version: list.catalog_version,
      source: 'crews',
    };
  }

  return {
    crews: list.crews,
    catalog_version: list.catalog_version,
    source: 'crews',
  };
}
