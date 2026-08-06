import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from '../catalog/seed';
import { opaqueWorkerRef } from '../catalog/projection';
import type { MyCrew } from '../crews/types';
import {
  computeCatalogStepsQuote,
  ensureStepArtifactContracts,
  resolveMyCrewStepsForExecution,
} from './my-crew-quote';

async function day1Crew(): Promise<MyCrew> {
  const junior = await opaqueWorkerRef('researcher.junior.deepseek-v4-flash');
  const writer = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
  return {
    id: 'crew_test123',
    slug: 'user.test',
    title: 'Research brief',
    description: 'text pipeline',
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
        role_label: '研究員',
        prompt: 'Research the user topic',
        reads: ['user_input'],
        writes: ['research_notes'],
      },
      {
        id: 's2',
        step_order: 2,
        worker_ref: writer,
        role_label: '作家',
        prompt: 'Turn notes into a short brief',
        reads: ['research_notes'],
        writes: ['final_brief'],
      },
    ],
  };
}

describe('my-crew-quote · resolve + quote', () => {
  it('resolves Day-1 text My Crew steps with runtime_ready gate', async () => {
    const catalog = loadSeedCatalog();
    const crew = await day1Crew();
    const resolved = await resolveMyCrewStepsForExecution(catalog, crew);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.steps).toHaveLength(2);
    expect(resolved.steps[0]?.worker_id).toBe('researcher.junior.deepseek-v4-flash');
    expect(resolved.steps[1]?.worker_id).toBe('writer.mid.gemini-3.5-flash-lite');
  });

  it('rejects unknown worker_ref', async () => {
    const catalog = loadSeedCatalog();
    const crew = await day1Crew();
    crew.steps[0]!.worker_ref = 'wkr_ffffffffffffffffffffffff';
    const resolved = await resolveMyCrewStepsForExecution(catalog, crew);
    expect(resolved.ok).toBe(false);
    if (!resolved.ok) expect(resolved.code).toBe('WORKER_REF_UNKNOWN');
  });

  it('accepts runtime_ready animator for I2V My Crew', async () => {
    const catalog = loadSeedCatalog();
    const animatorRef = await opaqueWorkerRef('animator.mid.seedance-2.0-fast');
    const crew = await day1Crew();
    crew.steps = [
      {
        id: 's1',
        step_order: 1,
        worker_ref: animatorRef,
        prompt: 'Make video ≤5s 480p',
        reads: ['user_input'],
        writes: ['video_out'],
      },
    ];
    const resolved = await resolveMyCrewStepsForExecution(catalog, crew);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.steps[0]?.worker_id).toBe('animator.mid.seedance-2.0-fast');
  });

  it('rejects non-runtime_ready media workers', async () => {
    const catalog = loadSeedCatalog();
    const audioConverterRef = await opaqueWorkerRef('audio_converter.utility.local');
    const crew = await day1Crew();
    crew.steps = [
      {
        id: 's1',
        step_order: 1,
        worker_ref: audioConverterRef,
        prompt: 'Convert audio',
        reads: ['user_input'],
        writes: ['out'],
      },
    ];
    const resolved = await resolveMyCrewStepsForExecution(catalog, crew);
    expect(resolved.ok).toBe(false);
    if (!resolved.ok) expect(resolved.code).toBe('WORKER_NOT_RUNTIME_READY');
  });

  it('accepts runtime_ready video_processor', async () => {
    const catalog = loadSeedCatalog();
    const videoProcessorRef = await opaqueWorkerRef('video_processor.utility.local');
    const crew = await day1Crew();
    crew.steps = [
      {
        id: 's1',
        step_order: 1,
        worker_ref: videoProcessorRef,
        prompt: 'Mux audio',
        reads: ['user_input'],
        writes: ['out'],
      },
    ];
    const resolved = await resolveMyCrewStepsForExecution(catalog, crew);
    expect(resolved.ok).toBe(true);
  });

  it('accepts runtime_ready image_converter', async () => {
    const catalog = loadSeedCatalog();
    const imageConverterRef = await opaqueWorkerRef('image_converter.utility.local');
    const crew = await day1Crew();
    crew.steps = [
      {
        id: 's1',
        step_order: 1,
        worker_ref: imageConverterRef,
        prompt: 'Fit to 9:16',
        reads: ['user_input'],
        writes: ['out'],
      },
    ];
    const resolved = await resolveMyCrewStepsForExecution(catalog, crew);
    expect(resolved.ok).toBe(true);
  });

  it('computes a quote with catalog_steps snapshot', async () => {
    const catalog = loadSeedCatalog();
    const crew = await day1Crew();
    const resolved = await resolveMyCrewStepsForExecution(catalog, crew);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const quote = computeCatalogStepsQuote(catalog, crew.id, resolved.steps, {
      text: 'Topic about Taipei cafes',
    });
    expect(quote.estimated_credits).toBeGreaterThan(0);
    expect(quote.max_reserved_credits).toBeGreaterThanOrEqual(quote.estimated_credits);
    expect(quote.line_items.length).toBe(2);
    const snap = quote.route_snapshot as Record<string, unknown>;
    expect(snap.execution_kind).toBe('catalog_steps');
    expect(Array.isArray(snap.crew_steps)).toBe(true);
    expect(Array.isArray(snap.step_plans)).toBe(true);
    const crewSteps = snap.crew_steps as Array<{
      worker_id: string;
      legacy_worker_id: string | null;
    }>;
    expect(crewSteps[0]?.worker_id).toBe('researcher.junior.deepseek-v4-flash');
    expect(crewSteps[1]?.legacy_worker_id).toBe('writer.standard');
  });

  it('ensureStepArtifactContracts fills legacy missing reads/writes', () => {
    const steps = ensureStepArtifactContracts([
      {
        id: 's1',
        step_order: 1,
        worker_ref: 'wkr_aaa',
        prompt: 'a',
      },
      {
        id: 's2',
        step_order: 2,
        worker_ref: 'wkr_bbb',
        prompt: 'b',
      },
    ]);
    expect(steps[0]?.reads).toEqual(['user_input']);
    expect(steps[0]?.writes?.[0]).toMatch(/^step_/);
    expect(steps[1]?.reads).toEqual(steps[0]?.writes);
  });
});
