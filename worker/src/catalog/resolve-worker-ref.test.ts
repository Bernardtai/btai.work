import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from './seed';
import {
  buildWorkerRefMap,
  isRuntimeReadyWorker,
  resolveWorkerRef,
} from './resolve-worker-ref';
import { opaqueWorkerRef } from './projection';

describe('resolveWorkerRef', () => {
  it('reverse-resolves opaque wkr_* to canonical worker_id', async () => {
    const catalog = loadSeedCatalog();
    const canonical = 'researcher.junior.deepseek-v4-flash';
    const ref = await opaqueWorkerRef(canonical);
    expect(ref).toMatch(/^wkr_[a-f0-9]{24}$/);

    const resolved = await resolveWorkerRef(catalog, ref);
    expect(resolved?.worker_id).toBe(canonical);
    expect(resolved?.worker_ref).toBe(ref);
  });

  it('accepts canonical id pass-through', async () => {
    const catalog = loadSeedCatalog();
    const resolved = await resolveWorkerRef(
      catalog,
      'text_normalizer.utility.local',
    );
    expect(resolved?.worker_id).toBe('text_normalizer.utility.local');
    expect(resolved?.worker_ref).toMatch(/^wkr_/);
  });

  it('returns null for unknown refs (never invent)', async () => {
    const catalog = loadSeedCatalog();
    const resolved = await resolveWorkerRef(catalog, 'wkr_ffffffffffffffffffffffff');
    expect(resolved).toBeNull();
  });

  it('buildWorkerRefMap covers day-1 workers', async () => {
    const catalog = loadSeedCatalog();
    const map = await buildWorkerRefMap(catalog);
    const junior = await opaqueWorkerRef('researcher.junior.deepseek-v4-flash');
    expect(map.get(junior)?.worker_id).toBe('researcher.junior.deepseek-v4-flash');
  });
});

describe('isRuntimeReadyWorker', () => {
  it('requires runtime_ready true (executable alone insufficient)', () => {
    expect(
      isRuntimeReadyWorker({
        id: 'x',
        executable: true,
        status: 'active',
        runtime_ready: false,
      }),
    ).toBe(false);

    expect(
      isRuntimeReadyWorker({
        id: 'x',
        executable: true,
        status: 'active',
        runtime_ready: true,
      }),
    ).toBe(true);
  });

  it('excludes draft / disabled / hidden', () => {
    expect(
      isRuntimeReadyWorker({
        id: 'x',
        runtime_ready: true,
        status: 'draft',
      }),
    ).toBe(false);
    expect(
      isRuntimeReadyWorker({
        id: 'x',
        runtime_ready: true,
        status: 'active',
        visibility: 'hidden',
      }),
    ).toBe(false);
  });

  it('Day-1 runtime_ready workers are marked in seed', () => {
    const catalog = loadSeedCatalog();
    const day1 = [
      'researcher.junior.deepseek-v4-flash',
      'researcher.senior.gemini-3.1-pro-preview',
      'writer.mid.gemini-3.5-flash-lite',
      'writer.mid.deepseek-v4-flash',
      'text_normalizer.utility.local',
      'transcript_cleaner.utility.local',
      'quality_inspector.junior.deepseek-v4-flash',
      'document_assembler.utility.local',
      'animator.mid.seedance-2.0-fast',
      'graphic_designer.junior.seedream-5.0-lite',
      'image_converter.utility.local',
      'image_extender.utility.runware',
      'image_editor.mid.riverflow-2.0-fast',
      'video_processor.utility.local',
    ];
    for (const id of day1) {
      const worker = catalog.workers.find((w) => w.id === id);
      expect(worker, id).toBeTruthy();
      expect(isRuntimeReadyWorker(worker!), id).toBe(true);
    }

    // audio_converter stays not ready (needs container).
    const audioConverter = catalog.workers.find((w) => w.id === 'audio_converter.utility.local');
    expect(audioConverter?.runtime_ready === true).toBe(false);
  });
});
