import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from './seed';
import {
  OFFICIAL_CATALOG_CREW_IDS,
  OFFICIAL_CREW_ROSTER,
  RESEARCH_POOL_CREW_IDS,
  ROSTER_COUNTS,
} from './official-crew-roster';
import { OFFICIAL_MARKETS_CREW_IDS } from './official-crew-contract';

describe('official crew canonical roster', () => {
  it('matches catalog crew ids exactly (no invented IDs)', () => {
    const catalogIds = loadSeedCatalog()
      .crews.filter((c) => c.id.startsWith('official.'))
      .map((c) => c.id)
      .sort();
    expect([...OFFICIAL_CATALOG_CREW_IDS].sort()).toEqual(catalogIds);
    expect(ROSTER_COUNTS.catalog_official).toBe(12);
    expect(ROSTER_COUNTS.research_pool).toBe(10);
    expect(ROSTER_COUNTS.thirteenth_crew_exists).toBe(false);
    expect(ROSTER_COUNTS.aspirational_target).toBe(13);
  });

  it('keeps Markets executable set aligned with roster live flags', () => {
    const live = OFFICIAL_CREW_ROSTER.filter((c) => c.executable).map((c) => c.id).sort();
    expect(live).toEqual([...OFFICIAL_MARKETS_CREW_IDS].sort());
    expect(ROSTER_COUNTS.markets_executable).toBe(12);

    for (const id of OFFICIAL_MARKETS_CREW_IDS) {
      const catalog = loadSeedCatalog().crews.find((c) => c.id === id)!;
      expect(catalog.executable).toBe(true);
    }
  });

  it('research pool ⊆ catalog; no stub_no_contract crews remain', () => {
    for (const id of RESEARCH_POOL_CREW_IDS) {
      expect(OFFICIAL_CATALOG_CREW_IDS).toContain(id);
    }
    const stubs = OFFICIAL_CREW_ROSTER.filter((c) => c.publish_status === 'stub_no_contract');
    expect(stubs).toEqual([]);
  });
});
