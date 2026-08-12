import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from '../catalog/seed';
import { capabilityClassOf } from './capability';
import { evaluateWorkerGeoEligibility } from './filter';
import { normalizeCountry } from './normalize';
import { isRuntimeReadyWorker } from '../catalog/resolve-worker-ref';

/**
 * Geo capability coverage matrix (P1-A).
 *
 * Guards against the R3 failure mode: an AI-assistant Crew plan that dies with
 * WORKER_GEO_UNAVAILABLE / capability_gap because a capability class has NO
 * asia_primary-eligible worker. We asserted by hand this is currently GREEN for
 * every class (deny-list is Gemini-only per seed-policy.ts:11-20), and here we
 * codify it so a future catalog edit cannot silently regress it.
 */
describe('geo capability coverage under asia_primary', () => {
  const asia = normalizeCountry(undefined); // unknown → asia_primary (ADR-0015)
  const catalog = loadSeedCatalog();
  const workers = catalog.workers ?? [];

  // class → eligible runtime_ready worker ids (same gate the Planner allowlist uses)
  const matrix = new Map<string, string[]>();
  for (const w of workers) {
    if (!isRuntimeReadyWorker(w)) continue;
    const decision = evaluateWorkerGeoEligibility(
      {
        id: w.id,
        logical_model_id: w.logical_model_id,
        model_route: w.model_route,
        runtime_ready: w.runtime_ready,
        bindings: w.bindings,
        geo_profile: w.geo_profile,
        modality: w.modality,
        input_modalities: w.input_modalities,
        output_modalities: w.output_modalities,
      },
      asia,
    );
    if (decision.eligible) {
      const cls = capabilityClassOf(w.id);
      matrix.set(cls, [...(matrix.get(cls) ?? []), w.id]);
    }
  }

  /** Classes the Producer must be able to wire (CONTEXT §Worker 執行閘門 Day-1 ready).
   *  Provisional classes below (video_generator/voice_actor/musician/developer/
   *  clerk) are intentionally NOT required — they have no runtime_ready worker,
   *  so an Assistant ask degrades to an honest capability_gap → Grill (never a
   *  silent wrong result). That is the designed "honest closing path", not a bug. */
  const REQUIRED = [
    'researcher',
    'writer',
    'text_normalizer',
    'transcript_cleaner',
    'quality_inspector',
    'document_assembler',
    'animator',
    'graphic_designer',
    'image_editor',
    'image_converter',
    'image_extender',
    'video_processor',
  ];

  it('every required capability class has >=1 asia_primary-eligible runtime_ready worker (no HOLE)', () => {
    const holes = REQUIRED.filter((cls) => !(matrix.get(cls) ?? []).length);
    expect(holes).toEqual([]);
  });

  it('writer class keeps a non-Gemini (DeepSeek) asia-eligible peer', () => {
    const writers = matrix.get('writer') ?? [];
    expect(writers.some((id) => /gemini/i.test(id))).toBe(false);
    expect(writers.some((id) => /deepseek|qwen|kimi|local/i.test(id))).toBe(true);
  });

  it('animator (image->video) class stays asia-eligible (Seedance)', () => {
    const animators = matrix.get('animator') ?? [];
    expect(animators.length).toBeGreaterThan(0);
  });

  it('reports the full matrix for observability', () => {
    const rows = [...matrix.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([cls, ids]) => `${cls}: ${ids.length}`);
    // Non-empty; print for debugging via vitest stdout.
    console.info('GEO_COVERAGE_MATRIX', rows.join(' | '));
    expect(rows.length).toBeGreaterThan(0);
  });
});
