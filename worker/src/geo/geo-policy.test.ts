import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from '../catalog/seed';
import { opaqueWorkerRef } from '../catalog/projection';
import type { MyCrew } from '../crews/types';
import {
  ASIA_PRIMARY_COUNTRIES,
  buildGeoPolicyContext,
  buildGeoUnavailableDetails,
  capabilityClassOf,
  ensureCatalogWorkerGeoProfiles,
  evaluateWorkerGeoEligibility,
  filterWorkersByGeoPolicy,
  geoContextFromMockCountry,
  isWorkerGeoEligible,
  NEEDS_REQUOTE_CODE,
  normalizeCountry,
  pickBestGeoReplacement,
  REGION_BLOCKED_NEEDS_REQUOTE_MESSAGE,
  resolveGeoRoutingMode,
  resolveMarketTier,
  resolveWorkerGeoProfile,
  suggestGeoReplacements,
  WORKER_GEO_UNAVAILABLE_CODE,
  WORKER_GEO_UNAVAILABLE_MESSAGE,
} from './index';
import {
  applyGeoRemapToOfficialQuote,
  resolveMyCrewStepsForExecution,
} from '../pricing/my-crew-quote';
import { computeQuote } from '../pricing/service';

describe('geo · normalizeCountry', () => {
  it('maps null / empty / XX / invalid → unknown + asia_primary', () => {
    for (const raw of [null, undefined, '', '  ', 'XX', 'xx', 'T1', 'USA', '1']) {
      const n = normalizeCountry(raw);
      expect(n.country).toBe('unknown');
      expect(n.market_tier).toBe('asia_primary');
    }
  });

  it('uppercases ISO alpha-2 and maps HK → asia_primary', () => {
    const n = normalizeCountry('hk');
    expect(n.country).toBe('HK');
    expect(n.provenance).toBe('cf_request');
    expect(n.market_tier).toBe('asia_primary');
    expect(ASIA_PRIMARY_COUNTRIES.has('HK')).toBe(true);
  });

  it('maps US → other_known (not unrestricted asia denylist)', () => {
    const n = normalizeCountry('US');
    expect(n.country).toBe('US');
    expect(n.market_tier).toBe('other_known');
  });
});

describe('geo · market tier + mode', () => {
  it('unknown resolves asia_primary', () => {
    expect(resolveMarketTier('unknown')).toBe('asia_primary');
  });

  it('GEO_ROUTING_MODE defaults to shadow; enforce is explicit', () => {
    expect(resolveGeoRoutingMode(undefined)).toBe('shadow');
    expect(resolveGeoRoutingMode('')).toBe('shadow');
    expect(resolveGeoRoutingMode('shadow')).toBe('shadow');
    expect(resolveGeoRoutingMode('enforce')).toBe('enforce');
    expect(resolveGeoRoutingMode('off')).toBe('off');
  });
});

describe('geo · asia_primary Gemini denylist', () => {
  const geminiWorker = {
    id: 'writer.mid.gemini-3.5-flash-lite',
    logical_model_id: 'gemini-3.5-flash-lite',
    model_route: 'lm.gemini-3.5-flash-lite',
    runtime_ready: true,
    bindings: [
      { provider: 'openrouter', provider_model_id: 'google/gemini-3.5-flash-lite', priority: 1 },
    ],
  };

  const deepseekWorker = {
    id: 'researcher.junior.deepseek-v4-flash',
    logical_model_id: 'deepseek-v4-flash',
    model_route: 'lm.deepseek-v4-flash',
    runtime_ready: true,
    bindings: [
      { provider: 'openrouter', provider_model_id: 'deepseek/deepseek-v4-flash-0731', priority: 1 },
    ],
  };

  it('denies Gemini under asia_primary (HK / unknown)', () => {
    for (const country of [null, 'XX', 'HK', 'TW']) {
      const ctx = geoContextFromMockCountry(country, 'enforce');
      const decision = evaluateWorkerGeoEligibility(geminiWorker, ctx.normalized);
      expect(decision.eligible).toBe(false);
      expect(decision.market_tier).toBe('asia_primary');
    }
  });

  it('allows DeepSeek under asia_primary', () => {
    const ctx = geoContextFromMockCountry('HK', 'enforce');
    expect(evaluateWorkerGeoEligibility(deepseekWorker, ctx.normalized).eligible).toBe(true);
  });

  it('suggestGeoReplacements returns asia-safe writer for denied Gemini writer', async () => {
    const catalog = loadSeedCatalog();
    const ctx = geoContextFromMockCountry('HK', 'enforce');
    expect(capabilityClassOf('writer.mid.gemini-3.5-flash-lite')).toBe('writer');
    const suggestions = await suggestGeoReplacements({
      deniedWorkerId: 'writer.mid.gemini-3.5-flash-lite',
      workers: catalog.workers ?? [],
      normalized: ctx.normalized,
    });
    expect(suggestions.capability_class).toBe('writer');
    expect(suggestions.suggested_worker_ids).toContain('writer.mid.deepseek-v4-flash');
    expect(suggestions.suggested_worker_ids).not.toContain('writer.mid.gemini-3.5-flash-lite');
    expect(suggestions.suggested_worker_refs.length).toBe(suggestions.suggested_worker_ids.length);
  });

  it('allows Gemini under other_known (US) in Phase 1 seed', () => {
    const ctx = geoContextFromMockCountry('US', 'enforce');
    expect(evaluateWorkerGeoEligibility(geminiWorker, ctx.normalized).eligible).toBe(true);
  });

  it('shadow mode does not apply (isWorkerGeoEligible via apply=false)', () => {
    const ctx = buildGeoPolicyContext({ countryRaw: 'HK', modeRaw: 'shadow' });
    expect(ctx.apply).toBe(false);
    expect(ctx.normalized.market_tier).toBe('asia_primary');
  });

  it('filterWorkersByGeoPolicy shrinks allowlist vs unrestricted', () => {
    const catalog = loadSeedCatalog();
    const workers = (catalog.workers ?? [])
      .filter((w) => w.runtime_ready === true)
      .map((w) => ({
        id: w.id,
        logical_model_id: w.logical_model_id,
        model_route: w.model_route,
        runtime_ready: w.runtime_ready,
        bindings: w.bindings,
      }));
    const unknown = geoContextFromMockCountry(null, 'enforce');
    const { eligible, denied } = filterWorkersByGeoPolicy(workers, unknown.normalized);
    expect(eligible.length).toBeLessThan(workers.length);
    expect(denied.some((d) => d.worker_id.includes('gemini'))).toBe(true);
    expect(eligible.some((w) => w.id.includes('deepseek'))).toBe(true);
    expect(eligible.some((w) => w.id === 'writer.mid.deepseek-v4-flash')).toBe(true);
    expect(eligible.some((w) => w.id === 'writer.mid.gemini-3.5-flash-lite')).toBe(false);
    // Not unrestricted full catalog
    expect(eligible.length).not.toBe(workers.length);
  });
});

describe('geo · My Crew resolve + quote preflight', () => {
  async function crewWithGeminiWriter(): Promise<MyCrew> {
    const junior = await opaqueWorkerRef('researcher.junior.deepseek-v4-flash');
    const writer = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    return {
      id: 'crew_geo_test',
      slug: 'user.geo',
      title: 'Geo test',
      description: '',
      icon: '📝',
      visibility: 'private',
      status: 'draft',
      step_count: 2,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: junior,
          prompt: 'Research',
          reads: ['user_input'],
          writes: ['notes'],
        },
        {
          id: 's2',
          step_order: 2,
          worker_ref: writer,
          prompt: 'Write',
          reads: ['notes'],
          writes: ['final'],
        },
      ],
    };
  }

  it('enforce + HK auto-remaps My Crew Gemini writer → DeepSeek', async () => {
    const catalog = loadSeedCatalog();
    const crew = await crewWithGeminiWriter();
    const geo = geoContextFromMockCountry('HK', 'enforce');
    const resolved = await resolveMyCrewStepsForExecution(catalog, crew, { geo });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.steps[1]?.worker_id).toBe('writer.mid.deepseek-v4-flash');
    expect(resolved.steps[1]?.remapped_from).toBe('writer.mid.gemini-3.5-flash-lite');
    expect(resolved.steps[1]?.remapped_to).toBe('writer.mid.deepseek-v4-flash');
    expect(resolved.geo_remaps?.[0]?.remapped_to).toBe('writer.mid.deepseek-v4-flash');
  });

  it('enforce + unknown (null) auto-remaps Gemini — asia_primary not unrestricted', async () => {
    const catalog = loadSeedCatalog();
    const crew = await crewWithGeminiWriter();
    const geo = geoContextFromMockCountry(null, 'enforce');
    const resolved = await resolveMyCrewStepsForExecution(catalog, crew, { geo });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.steps[1]?.worker_id).toBe('writer.mid.deepseek-v4-flash');
    expect(resolved.steps[1]?.remapped_from).toBe('writer.mid.gemini-3.5-flash-lite');
  });

  it('pickBestGeoReplacement prefers asia-safe DeepSeek writer for Gemini', async () => {
    const catalog = loadSeedCatalog();
    const ctx = geoContextFromMockCountry('HK', 'enforce');
    const asiaWriterRef = await opaqueWorkerRef('writer.mid.deepseek-v4-flash');
    const best = pickBestGeoReplacement({
      deniedWorkerId: 'writer.mid.gemini-3.5-flash-lite',
      workers: catalog.workers ?? [],
      normalized: ctx.normalized,
    });
    expect(best?.id).toBe('writer.mid.deepseek-v4-flash');
    const suggestions = await suggestGeoReplacements({
      deniedWorkerId: 'writer.mid.gemini-3.5-flash-lite',
      workers: catalog.workers ?? [],
      normalized: ctx.normalized,
    });
    expect(suggestions.capability_class).toBe('writer');
    expect(suggestions.suggested_worker_ids).toContain('writer.mid.deepseek-v4-flash');
    expect(suggestions.suggested_worker_refs).toContain(asiaWriterRef);
    expect(suggestions.suggested_worker_ids).not.toContain('writer.mid.gemini-3.5-flash-lite');
  });

  it('enforce + DeepSeek writer crew passes under HK / unknown', async () => {
    const catalog = loadSeedCatalog();
    const junior = await opaqueWorkerRef('researcher.junior.deepseek-v4-flash');
    const writer = await opaqueWorkerRef('writer.mid.deepseek-v4-flash');
    const crew: MyCrew = {
      id: 'crew_asia_writer',
      slug: 'user.asia-writer',
      title: 'Asia writer',
      description: '',
      icon: '📝',
      visibility: 'private',
      status: 'draft',
      step_count: 2,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: junior,
          prompt: 'Research',
          reads: ['user_input'],
          writes: ['notes'],
        },
        {
          id: 's2',
          step_order: 2,
          worker_ref: writer,
          prompt: 'Write',
          reads: ['notes'],
          writes: ['final'],
        },
      ],
    };
    for (const country of [null, 'XX', 'HK'] as const) {
      const geo = geoContextFromMockCountry(country, 'enforce');
      const resolved = await resolveMyCrewStepsForExecution(catalog, crew, { geo });
      expect(resolved.ok).toBe(true);
    }
  });

  it('shadow + HK still allows Gemini in resolve (no apply)', async () => {
    const catalog = loadSeedCatalog();
    const crew = await crewWithGeminiWriter();
    const geo = geoContextFromMockCountry('HK', 'shadow');
    const resolved = await resolveMyCrewStepsForExecution(catalog, crew, { geo });
    expect(resolved.ok).toBe(true);
  });

  it('enforce + DeepSeek-only crew passes under HK', async () => {
    const catalog = loadSeedCatalog();
    const junior = await opaqueWorkerRef('researcher.junior.deepseek-v4-flash');
    const qi = await opaqueWorkerRef('quality_inspector.junior.deepseek-v4-flash');
    const crew: MyCrew = {
      id: 'crew_asia_ok',
      slug: 'user.asia',
      title: 'Asia ok',
      description: '',
      icon: '📝',
      visibility: 'private',
      status: 'draft',
      step_count: 2,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: junior,
          prompt: 'Research',
          reads: ['user_input'],
          writes: ['notes'],
        },
        {
          id: 's2',
          step_order: 2,
          worker_ref: qi,
          prompt: 'QA',
          reads: ['notes'],
          writes: ['final'],
        },
      ],
    };
    const geo = geoContextFromMockCountry('HK', 'enforce');
    const resolved = await resolveMyCrewStepsForExecution(catalog, crew, { geo });
    expect(resolved.ok).toBe(true);
  });
});

describe('geo · per-worker geo_profile coverage', () => {
  it('every catalog worker has an explicit geo_profile after seed load', () => {
    const catalog = loadSeedCatalog();
    const stats = ensureCatalogWorkerGeoProfiles(catalog.workers);
    expect(stats.total).toBe(catalog.workers.length);
    expect(stats.total).toBeGreaterThanOrEqual(50);
    for (const worker of catalog.workers) {
      const profile = resolveWorkerGeoProfile(worker);
      expect(profile.capability_class).toBeTruthy();
      expect(Array.isArray(profile.allow_market_tiers)).toBe(true);
      expect(profile.allow_market_tiers.length).toBeGreaterThan(0);
      expect(typeof profile.asia_safe).toBe('boolean');
      expect(typeof profile.replacement_family).toBe('string');
      expect(typeof profile.multimodal).toBe('boolean');
      expect(worker.geo_profile).toBeTruthy();
    }
  });

  it('Gemini writer profile is not asia_safe; DeepSeek writer is', () => {
    const catalog = loadSeedCatalog();
    const gemini = catalog.workers.find((w) => w.id === 'writer.mid.gemini-3.5-flash-lite')!;
    const deepseek = catalog.workers.find((w) => w.id === 'writer.mid.deepseek-v4-flash')!;
    expect(resolveWorkerGeoProfile(gemini).asia_safe).toBe(false);
    expect(resolveWorkerGeoProfile(gemini).allow_market_tiers).toEqual(['other_known']);
    expect(resolveWorkerGeoProfile(gemini).preferred_replacement_family).toBe('deepseek');
    expect(resolveWorkerGeoProfile(deepseek).asia_safe).toBe(true);
    expect(resolveWorkerGeoProfile(deepseek).allow_market_tiers).toContain('asia_primary');
  });
});

describe('geo · Official Quote pre-quote remap (HK)', () => {
  it('structured-pdf-studio remaps Gemini writer → DeepSeek under enforce+HK', async () => {
    const catalog = loadSeedCatalog();
    const geo = geoContextFromMockCountry('HK', 'enforce');
    const base = computeQuote('crew', 'official.structured-pdf-studio', { text: 'hello' }, catalog);
    const before = (base.execution_snapshot as { crew_steps: Array<{ worker_id: string }> })
      .crew_steps;
    expect(before.some((s) => s.worker_id.includes('gemini'))).toBe(true);

    const remapped = await applyGeoRemapToOfficialQuote(
      catalog,
      'official.structured-pdf-studio',
      base,
      geo,
      { text: 'hello' },
    );
    expect(remapped.ok).toBe(true);
    if (!remapped.ok) return;
    expect(remapped.geo_remaps.length).toBeGreaterThan(0);
    expect(remapped.geo_remaps[0]?.remapped_from).toBe('writer.mid.gemini-3.5-flash-lite');
    expect(remapped.geo_remaps[0]?.remapped_to).toBe('writer.mid.deepseek-v4-flash');
    const after = (
      remapped.computation.execution_snapshot as {
        crew_steps: Array<{ worker_id: string; remapped_from?: string }>;
        geo_remaps?: unknown[];
        requires_requote?: boolean;
      }
    );
    expect(after.crew_steps.some((s) => s.worker_id === 'writer.mid.deepseek-v4-flash')).toBe(
      true,
    );
    expect(after.crew_steps.some((s) => s.worker_id.includes('gemini'))).toBe(false);
    expect(after.requires_requote).toBe(true);
  });

  it('shadow + HK does not remap Official PDF crew', async () => {
    const catalog = loadSeedCatalog();
    const geo = geoContextFromMockCountry('HK', 'shadow');
    const base = computeQuote('crew', 'official.structured-pdf-studio', { text: 'hello' }, catalog);
    const remapped = await applyGeoRemapToOfficialQuote(
      catalog,
      'official.structured-pdf-studio',
      base,
      geo,
      { text: 'hello' },
    );
    expect(remapped.ok).toBe(true);
    if (!remapped.ok) return;
    expect(remapped.geo_remaps).toHaveLength(0);
    const steps = (
      remapped.computation.execution_snapshot as { crew_steps: Array<{ worker_id: string }> }
    ).crew_steps;
    expect(steps.some((s) => s.worker_id === 'writer.mid.gemini-3.5-flash-lite')).toBe(true);
  });

  it('US other_known keeps Gemini on Official PDF crew', async () => {
    const catalog = loadSeedCatalog();
    const geo = geoContextFromMockCountry('US', 'enforce');
    const base = computeQuote('crew', 'official.structured-pdf-studio', { text: 'hello' }, catalog);
    const remapped = await applyGeoRemapToOfficialQuote(
      catalog,
      'official.structured-pdf-studio',
      base,
      geo,
      { text: 'hello' },
    );
    expect(remapped.ok).toBe(true);
    if (!remapped.ok) return;
    expect(remapped.geo_remaps).toHaveLength(0);
    const steps = (
      remapped.computation.execution_snapshot as { crew_steps: Array<{ worker_id: string }> }
    ).crew_steps;
    expect(steps.some((s) => s.worker_id === 'writer.mid.gemini-3.5-flash-lite')).toBe(true);
  });

  it('idea-to-video remaps Gemini writer but keeps asia-safe Seedance/Seedream', async () => {
    const catalog = loadSeedCatalog();
    const geo = geoContextFromMockCountry('HK', 'enforce');
    const base = computeQuote('crew', 'official.idea-to-video-concept', { text: 'snow' }, catalog);
    const remapped = await applyGeoRemapToOfficialQuote(
      catalog,
      'official.idea-to-video-concept',
      base,
      geo,
      { text: 'snow' },
    );
    expect(remapped.ok).toBe(true);
    if (!remapped.ok) return;
    const ids = (
      remapped.computation.execution_snapshot as { crew_steps: Array<{ worker_id: string }> }
    ).crew_steps.map((s) => s.worker_id);
    expect(ids).toContain('writer.mid.deepseek-v4-flash');
    expect(ids).toContain('graphic_designer.junior.seedream-5.0-lite');
    expect(ids).toContain('animator.mid.seedance-2.0-fast');
    expect(ids.some((id) => id.includes('gemini'))).toBe(false);
  });

  it('XX country matches HK asia_primary remap behavior', async () => {
    const catalog = loadSeedCatalog();
    const geo = geoContextFromMockCountry('XX', 'enforce');
    expect(geo.normalized.market_tier).toBe('asia_primary');
    const base = computeQuote('crew', 'official.structured-pdf-studio', { text: 'x' }, catalog);
    const remapped = await applyGeoRemapToOfficialQuote(
      catalog,
      'official.structured-pdf-studio',
      base,
      geo,
      { text: 'x' },
    );
    expect(remapped.ok).toBe(true);
    if (!remapped.ok) return;
    expect(remapped.geo_remaps[0]?.remapped_to).toBe('writer.mid.deepseek-v4-flash');
  });
});

describe('geo · multimedia remap honesty', () => {
  it('does not pretend DeepSeek can replace animator (same-class only)', async () => {
    const catalog = loadSeedCatalog();
    const ctx = geoContextFromMockCountry('HK', 'enforce');
    // Force a fake denied animator with no asia-safe peer by emptying pool — seedance is eligible.
    const best = pickBestGeoReplacement({
      deniedWorkerId: 'animator.mid.seedance-2.0-fast',
      workers: catalog.workers ?? [],
      normalized: ctx.normalized,
    });
    // Seedance itself is asia_safe+eligible, so pickBest is for *denied* worker.
    // When seedance is eligible, we wouldn't call pick — if called, peers exclude self.
    // No other runtime_ready animator → null (not DeepSeek).
    expect(best).toBeNull();
  });

  it('Minimax developer is preferred family for non-asia-safe developer profiles', () => {
    const catalog = loadSeedCatalog();
    const minimax = catalog.workers.find((w) => w.id === 'developer.mid.minimax-m3');
    expect(minimax).toBeTruthy();
    const profile = resolveWorkerGeoProfile(minimax!);
    expect(profile.replacement_family).toBe('minimax');
    expect(profile.asia_safe).toBe(true);
    expect(profile.multimodal).toBe(true);
  });
});

describe('P0-C · single Worker Quote geo hard gate', () => {
  it('enforce HK denies Gemini researcher single-worker Quote with suggestions (no silent remap)', async () => {
    const catalog = loadSeedCatalog();
    const geo = geoContextFromMockCountry('HK', 'enforce');
    const workerId = 'researcher.senior.gemini-3.1-pro-preview';
    expect(isWorkerGeoEligible(catalog.workers.find((w) => w.id === workerId)!, geo)).toBe(
      false,
    );
    const details = await buildGeoUnavailableDetails({
      deniedWorkerId: workerId,
      deniedWorkerRef: await opaqueWorkerRef(workerId),
      stepIndex: 0,
      workers: catalog.workers ?? [],
      geo,
    });
    expect(details.requires_requote).toBe(true);
    expect(Array.isArray(details.suggested_worker_ids)).toBe(true);
    expect(details.suggested_worker_ids).not.toContain(workerId);
  });

  it('enforce HK allows DeepSeek junior researcher single-worker path', () => {
    const catalog = loadSeedCatalog();
    const geo = geoContextFromMockCountry('HK', 'enforce');
    const worker = catalog.workers.find((w) => w.id === 'researcher.junior.deepseek-v4-flash');
    expect(worker).toBeTruthy();
    expect(isWorkerGeoEligible(worker!, geo)).toBe(true);
  });

  it('shadow mode does not apply single-worker deny', () => {
    const catalog = loadSeedCatalog();
    const geo = geoContextFromMockCountry('HK', 'shadow');
    expect(geo.apply).toBe(false);
    const worker = catalog.workers.find((w) => w.id === 'researcher.senior.gemini-3.1-pro-preview');
    expect(isWorkerGeoEligible(worker!, geo)).toBe(true);
  });
});

describe('P0-D · geo copy is Role-forward (no model/provider/key leak)', () => {
  it('codes are stable', () => {
    expect(WORKER_GEO_UNAVAILABLE_CODE).toBe('WORKER_GEO_UNAVAILABLE');
    expect(NEEDS_REQUOTE_CODE).toBe('NEEDS_REQUOTE');
  });

  it('unavailable message is human and Role-forward — no provider/model/key jargon', () => {
    const lower = WORKER_GEO_UNAVAILABLE_MESSAGE.toLowerCase();
    expect(lower).not.toMatch(/openrouter|runware|model|api ?key|binding/);
    expect(lower).toContain('role');
    expect(lower).toContain('region');
    expect(lower).toContain('equivalent');
  });

  it('region blocked message is human and Role-forward — no provider/model/key jargon', () => {
    const lower = REGION_BLOCKED_NEEDS_REQUOTE_MESSAGE.toLowerCase();
    expect(lower).not.toMatch(/openrouter|runware|api ?key|binding/);
    expect(lower).toContain('provider');
    expect(lower).toContain('role');
    expect(lower).toContain('quote');
  });
});
