import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../test/sqlite-db';
import { loadSeedCatalog } from '../catalog/seed';
import { countRuntimeReadyWorkers, ensureCatalogBootstrapped } from '../catalog/store';
import { geoContextFromMockCountry } from '../geo';
import { listPlannerWorkerContext } from './worker-context';
import { opaqueWorkerRef } from '../catalog/projection';

const DAY1_IDS = [
  'researcher.junior.deepseek-v4-flash',
  'researcher.senior.gemini-3.1-pro-preview',
  'writer.mid.gemini-3.5-flash-lite',
  'writer.mid.deepseek-v4-flash',
  'writer.mid.glm-4.7-flash',
  'researcher.junior.glm-4.7-flash',
  'quality_inspector.junior.glm-4.7-flash',
  'text_normalizer.utility.local',
  'transcript_cleaner.utility.local',
  'quality_inspector.junior.deepseek-v4-flash',
  'document_assembler.utility.local',
  'animator.mid.seedance-2.0-fast',
  'graphic_designer.junior.seedream-5.0-lite',
  'graphic_designer.junior.flux-1-schnell',
  'doc_image_assistant.junior.flux-1-schnell-sheet',
  'image_editor.mid.riverflow-2.0-fast',
  'image_converter.utility.local',
  'image_extender.utility.runware',
  'video_processor.utility.local',
] as const;

function countPublicRuntimeReady(seed: ReturnType<typeof loadSeedCatalog>): number {
  return seed.workers.filter(
    (w) => w.runtime_ready === true && w.visibility !== 'internal',
  ).length;
}

describe('listPlannerWorkerContext', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeEach(async () => {
    db = await createTestDatabase(false);
  });

  it('returns non-empty Day-1 allowlist after bootstrap from seed', async () => {
    const seed = loadSeedCatalog();
    expect(countRuntimeReadyWorkers(seed)).toBeGreaterThan(0);

    await ensureCatalogBootstrapped(db, { environment: 'test' });
    const allowlist = await listPlannerWorkerContext(db, { environment: 'test' });

    // Empty allowlist incorrectly triggers build-crew capability_gap.
    // Internal workers (e.g. planner.assistant.*) are excluded from allowlist.
    expect(allowlist.length).toBeGreaterThan(0);
    expect(allowlist.length).toBe(countPublicRuntimeReady(seed));

    for (const entry of allowlist) {
      expect(entry.worker_ref).toMatch(/^wkr_[a-f0-9]{24}$/);
      expect(entry.role_title.trim().length).toBeGreaterThan(0);
      // Never leak provider route strings into planner context.
      expect(JSON.stringify(entry)).not.toMatch(/deepseek\/|openrouter|runware:|@cf\//i);
    }
  });

  it('recovers allowlist when same-version published lacks runtime_ready', async () => {
    const seed = loadSeedCatalog();
    const stale = {
      ...seed,
      workers: seed.workers.map((w) => {
        const { runtime_ready: _drop, ...rest } = w;
        return rest;
      }),
    };
    expect(countRuntimeReadyWorkers(stale)).toBe(0);

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO catalog_documents (lane, catalog_version, payload_json, updated_at, updated_by_admin_id)
         VALUES (?, ?, ?, ?, NULL)`,
      )
      .bind('published', seed.catalog_version, JSON.stringify(stale), now)
      .run();

    // Without refresh this would be length 0 → opaque build-crew 400.
    const allowlist = await listPlannerWorkerContext(db, { environment: 'development' });
    expect(allowlist.length).toBeGreaterThan(0);
    expect(allowlist.length).toBe(DAY1_IDS.length);
  });

  it('never includes draft or non-runtime_ready workers', async () => {
    await ensureCatalogBootstrapped(db, { environment: 'test' });
    const allowlist = await listPlannerWorkerContext(db, { environment: 'test' });
    const seed = loadSeedCatalog();

    const readyIds = new Set(
      seed.workers
        .filter((w) => w.runtime_ready === true && w.visibility !== 'internal')
        .map((w) => w.id),
    );
    expect(readyIds.size).toBe(DAY1_IDS.length);
    for (const id of DAY1_IDS) {
      expect(readyIds.has(id)).toBe(true);
    }

    // audio_converter remains not ready (needs container).
    const audioConverter = seed.workers.find((w) => w.id === 'audio_converter.utility.local');
    expect(audioConverter?.runtime_ready === true).toBe(false);
    expect(allowlist.length).toBe(readyIds.size);
  });

  it('enforce + unknown/HK excludes Gemini from Planner allowlist (asia_primary)', async () => {
    await ensureCatalogBootstrapped(db, { environment: 'test' });
    const full = await listPlannerWorkerContext(db, { environment: 'test' });
    const geminiWriterRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const geminiSeniorRef = await opaqueWorkerRef('researcher.senior.gemini-3.1-pro-preview');
    const deepseekRef = await opaqueWorkerRef('researcher.junior.deepseek-v4-flash');
    const asiaWriterRef = await opaqueWorkerRef('writer.mid.deepseek-v4-flash');

    expect(full.some((w) => w.worker_ref === geminiWriterRef)).toBe(true);
    expect(full.some((w) => w.worker_ref === asiaWriterRef)).toBe(true);

    for (const country of [null, 'XX', 'HK'] as const) {
      const geo = geoContextFromMockCountry(country, 'enforce');
      const filtered = await listPlannerWorkerContext(db, {
        environment: 'test',
        geo,
      });
      expect(filtered.length).toBeLessThan(full.length);
      expect(filtered.some((w) => w.worker_ref === geminiWriterRef)).toBe(false);
      expect(filtered.some((w) => w.worker_ref === geminiSeniorRef)).toBe(false);
      expect(filtered.some((w) => w.worker_ref === deepseekRef)).toBe(true);
      // Asia-safe writer remains so Planner is not left without a writer role.
      expect(filtered.some((w) => w.worker_ref === asiaWriterRef)).toBe(true);
    }
  });

  it('shadow mode ALSO excludes Gemini from Planner allowlist (region-blocked never offered)', async () => {
    await ensureCatalogBootstrapped(db, { environment: 'test' });
    const geo = geoContextFromMockCountry('HK', 'shadow');
    const allowlist = await listPlannerWorkerContext(db, { environment: 'test', geo });
    const geminiWriterRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const geminiSeniorRef = await opaqueWorkerRef('researcher.senior.gemini-3.1-pro-preview');
    const deepseekResearcherRef = await opaqueWorkerRef('researcher.junior.deepseek-v4-flash');
    const deepseekWriterRef = await opaqueWorkerRef('writer.mid.deepseek-v4-flash');
    // A geo-blocked model (OpenRouter 403 for asia_primary) must never be selectable,
    // even in shadow mode — the Assistant must choose a non-geo-blocked worker.
    expect(allowlist.some((w) => w.worker_ref === geminiWriterRef)).toBe(false);
    expect(allowlist.some((w) => w.worker_ref === geminiSeniorRef)).toBe(false);
    // Asia-safe peers remain so the researcher / writer classes stay covered.
    expect(allowlist.some((w) => w.worker_ref === deepseekResearcherRef)).toBe(true);
    expect(allowlist.some((w) => w.worker_ref === deepseekWriterRef)).toBe(true);
  });

  it('explicit GEO_ROUTING_MODE=off disables geo filtering entirely (opt-out)', async () => {
    await ensureCatalogBootstrapped(db, { environment: 'test' });
    const geo = geoContextFromMockCountry('HK', 'off');
    const allowlist = await listPlannerWorkerContext(db, { environment: 'test', geo });
    const geminiWriterRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const deepseekResearcherRef = await opaqueWorkerRef('researcher.junior.deepseek-v4-flash');
    expect(allowlist.some((w) => w.worker_ref === geminiWriterRef)).toBe(true);
    expect(allowlist.some((w) => w.worker_ref === deepseekResearcherRef)).toBe(true);
  });
});
