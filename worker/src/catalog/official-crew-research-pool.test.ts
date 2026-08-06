import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from './seed';
import {
  assertResearchPoolPublishRules,
  LAUNCH_STANDARD_STEPS,
  marketsExecutableIdsFromPool,
  OFFICIAL_CREW_RESEARCH_POOL,
} from './official-crew-research-pool';
import { OFFICIAL_MARKETS_CREW_IDS } from './official-crew-contract';
import { projectPublishedCatalog } from './projection';

describe('official crew research pool + launch gate', () => {
  it('defines exactly 10 research entries with launch standard steps', () => {
    expect(OFFICIAL_CREW_RESEARCH_POOL).toHaveLength(10);
    expect(LAUNCH_STANDARD_STEPS).toEqual([
      'contract',
      'runtime_readiness',
      'quote_ceiling',
      'mock_e2e',
      'sample_provenance',
      'automated_quality_gate',
      'human_quality_gate',
      'catalog_publish',
      'emergency_rollback',
    ]);
    const ranks = OFFICIAL_CREW_RESEARCH_POOL.map((e) => e.rank);
    expect(ranks).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('keeps research-pool executable ⊆ Markets; catalog Markets may include Launch-Standard catalog launches outside pool', async () => {
    const seed = loadSeedCatalog();
    const catalogExec = seed.crews.filter((c) => c.executable === true).map((c) => c.id);
    expect(catalogExec.sort()).toEqual([...OFFICIAL_MARKETS_CREW_IDS].sort());
    const poolExec = marketsExecutableIdsFromPool();
    for (const id of poolExec) {
      expect(OFFICIAL_MARKETS_CREW_IDS).toContain(id);
    }
    // Document Intelligence is catalog #11 Launch Standard PASS outside research-pool-10.
    expect(OFFICIAL_MARKETS_CREW_IDS).toContain('official.document-intelligence');
    expect(OFFICIAL_MARKETS_CREW_IDS).toContain('official.short-video-mux');
    expect(poolExec).not.toContain('official.document-intelligence');
    expect(poolExec).not.toContain('official.short-video-mux');
    assertResearchPoolPublishRules(OFFICIAL_CREW_RESEARCH_POOL, catalogExec);

    for (const entry of OFFICIAL_CREW_RESEARCH_POOL) {
      if (entry.verdict === 'FAIL-to-publish') {
        expect(entry.executable_allowed).toBe(false);
        const crew = seed.crews.find((c) => c.id === entry.id);
        if (crew) expect(crew.executable).toBe(false);
      }
      if (entry.executable_allowed) {
        expect(entry.verdict).not.toBe('FAIL-to-publish');
        expect(entry.runtime_ready).toBe(true);
        expect(entry.mock_or_live).toBe('live');
        const crew = seed.crews.find((c) => c.id === entry.id)!;
        expect(crew.executable).toBe(true);
        expect(crew.poster?.is_scaffold).toBe(false);
      }
    }

    const snow = OFFICIAL_CREW_RESEARCH_POOL.find((e) => e.id === 'official.snow-scene-short')!;
    expect(snow.executable_allowed).toBe(true);
    expect(snow.verdict).toBe('PASS');
    expect(snow.mock_or_live).toBe('live');

    const photo = OFFICIAL_CREW_RESEARCH_POOL.find(
      (e) => e.id === 'official.photo-restyle-size-pack',
    )!;
    expect(photo.mock_or_live).toBe('live');
    expect(photo.executable_allowed).toBe(true);
    const projection = await projectPublishedCatalog(seed);
    expect(projection.crews).toHaveLength(12);
    expect(projection.crews.every((c) => c.executable === true)).toBe(true);
    expect(projection.crews.some((c) => c.id === 'official.social-post-pack')).toBe(true);
    expect(projection.crews.some((c) => c.id === 'official.snow-scene-short')).toBe(true);
    expect(projection.crews.some((c) => c.id === 'official.research-brief')).toBe(true);
    expect(projection.crews.some((c) => c.id === 'official.document-intelligence')).toBe(true);
    expect(projection.crews.some((c) => c.id === 'official.short-video-mux')).toBe(true);
  });

  it('marks Quote ceilings honestly (null = 未核定) for unpublished research', () => {
    for (const entry of OFFICIAL_CREW_RESEARCH_POOL) {
      if (!entry.executable_allowed) {
        if (entry.quote_ceiling_credits != null) {
          // Quote math may be ready before Markets publish (createQuote still blocked).
          expect(entry.quote_ceiling_credits).toBeGreaterThan(0);
          expect(entry.quote_ceiling_note).toMatch(
            /createQuote blocked|blocked until executable|hard_cap|未核定/i,
          );
        } else {
          expect(entry.quote_ceiling_note).toMatch(/未核定/);
        }
      } else {
        expect(entry.quote_ceiling_credits).toBeGreaterThan(0);
      }
    }
  });

  it('honest knowledge brief forbids live web search claims in copy notes', () => {
    const knowledge = OFFICIAL_CREW_RESEARCH_POOL.find((e) => e.id === 'official.research-brief')!;
    expect(knowledge.outcome).toMatch(/NOT live web search/i);
    expect(knowledge.safety_ip.join(' ')).toMatch(/non-live-search|live web search/i);
    expect(knowledge.executable_allowed).toBe(true);
    expect(knowledge.verdict).toBe('PASS');
  });
});
