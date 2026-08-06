import { beforeEach, describe, expect, it } from 'vitest';
import {
  assertWallpaperOutpaintPublished,
  assertWallpaperOutpaintRuntimeReady,
  OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
  WALLPAPER_BASE_SIZE,
  WALLPAPER_T2I_SIZE,
  WALLPAPER_OUTPAINT_CONTRACT,
  WALLPAPER_OUTPAINT_TARGET,
  WALLPAPER_SIZE_COUNT,
  WALLPAPER_SIZE_PACK,
} from './wallpaper-outpaint-contract';
import { computeWallpaperOutpaintQuote } from '../pricing/service';
import { assertHardCapCoversEstimate } from '../pricing/hard-cap';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from '../tasks/service';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { resetProviderRegistry } from '../providers/registry';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { loadSeedCatalog } from './seed';
import { OFFICIAL_CREW_RESEARCH_POOL } from './official-crew-research-pool';
import { computeOutpaintExtents } from '../execute/image-fulfillment';
import {
  clampSeedreamImageSize,
  parseSize,
  SEEDREAM_PIXEL_MIN,
} from '../providers/runware';
import {
  mockGenerativeOutpaintPad,
  mockWallpaperOutpaintPipeline,
} from '../providers/wallpaper-outpaint-pipeline';
import { isPng, decodePngRgba, encodePngRgba } from '../skills/handlers/png-fit';
import { assertPreviewLineage } from './preview-lineage';

const WALLPAPER_BRIEF =
  'Fictional soft aurora night wallpaper for a phone lock screen. Abstract gradients, gentle hills, no text, no logos, no people.';

describe('Mobile Wallpaper + Outpaint Set vertical slice (research)', () => {
  it('contract + three workers runtime_ready; seed executable after publish gate', () => {
    expect(WALLPAPER_OUTPAINT_CONTRACT.id).toBe(OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID);
    expect(WALLPAPER_OUTPAINT_CONTRACT.face_lock_guaranteed).toBe(false);
    expect(WALLPAPER_OUTPAINT_TARGET).toEqual({
      write_id: 'outpaint.png',
      width: 1080,
      height: 1920,
    });
    expect(WALLPAPER_SIZE_COUNT).toBe(2);
    expect(WALLPAPER_SIZE_PACK.map((s) => s.write_id)).toEqual([
      'size-1080x1920.png',
      'size-720x1280.png',
    ]);
    assertWallpaperOutpaintRuntimeReady();
    assertWallpaperOutpaintPublished();
  });

  it('Quote ceiling is 37337 Credits with outpaint + size step_plans', () => {
    const quote = computeWallpaperOutpaintQuote({ text: WALLPAPER_BRIEF });
    expect(quote.max_reserved_credits).toBe(37_337);
    expect(quote.estimated_credits).toBe(37_337);
    const snap = quote.execution_snapshot as {
      crew_id?: string;
      step_plans?: Array<{ writes: string[]; reads: string[] }>;
    };
    expect(snap.crew_id).toBe(OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID);
    expect(snap.step_plans?.[0]?.writes).toContain('wallpaper.png');
    expect(snap.step_plans?.[1]?.writes).toContain('outpaint.png');
    expect(snap.step_plans?.[2]?.writes).toHaveLength(2);
  });

  it('1024×1024 lock yields positive FLUX extents into 1080×1920 (blocker fix)', () => {
    expect(WALLPAPER_BASE_SIZE).toEqual({ width: 1024, height: 1024 });
    const extents = computeOutpaintExtents({
      srcWidth: WALLPAPER_BASE_SIZE.width,
      srcHeight: WALLPAPER_BASE_SIZE.height,
      targetWidth: WALLPAPER_OUTPAINT_TARGET.width,
      targetHeight: WALLPAPER_OUTPAINT_TARGET.height,
    });
    expect(extents).not.toBeNull();
    expect(extents!.top + extents!.bottom).toBeGreaterThan(0);
    expect(extents!.width).toBeGreaterThan(WALLPAPER_BASE_SIZE.width);
    expect(extents!.height).toBeGreaterThan(WALLPAPER_BASE_SIZE.height);
    // Prior failure mode: oversized square base (≥ target) → null extents.
    expect(
      computeOutpaintExtents({
        srcWidth: 2048,
        srcHeight: 2048,
        targetWidth: WALLPAPER_OUTPAINT_TARGET.width,
        targetHeight: WALLPAPER_OUTPAINT_TARGET.height,
      }),
    ).toBeNull();
  });

  it('Seedream T2I size is band-valid; outpaint base stays 1024 after local downscale', () => {
    expect(WALLPAPER_T2I_SIZE.width * WALLPAPER_T2I_SIZE.height).toBeGreaterThanOrEqual(
      SEEDREAM_PIXEL_MIN,
    );
    const clamped = clampSeedreamImageSize(
      `${WALLPAPER_T2I_SIZE.width}x${WALLPAPER_T2I_SIZE.height}`,
    );
    const { width, height } = parseSize(clamped);
    expect(width * height).toBeGreaterThanOrEqual(SEEDREAM_PIXEL_MIN);
    // Direct 1024² must not be sent as Seedream imageSize (clamped up).
    const tiny = parseSize(clampSeedreamImageSize('1024x1024'));
    expect(tiny.width * tiny.height).toBeGreaterThanOrEqual(SEEDREAM_PIXEL_MIN);
  });

  it('live hard_cap must cover Quote est (0.55 >= ~0.448)', () => {
    const quote = computeWallpaperOutpaintQuote({ text: WALLPAPER_BRIEF });
    const estUsd = +(quote.max_reserved_credits * (12 / 1_000_000)).toFixed(4);
    expect(estUsd).toBe(0.448);
    expect(() => assertHardCapCoversEstimate(estUsd, 0.35)).toThrow(/HARD_CAP_BELOW_ESTIMATE/);
    expect(() => assertHardCapCoversEstimate(estUsd, 0.55)).not.toThrow();
  });

  it('preview lineage accepts exact-artifact thumbnail for outpaint', () => {
    const gate = assertPreviewLineage({
      source_artifact_sha256: 'a'.repeat(64),
      preview_sha256: 'b'.repeat(64),
      renderer: 'image_thumbnail',
      renderer_version: 'sharp@cover-540x960',
      rendered_at: new Date().toISOString(),
      page_or_frame: 1,
      honesty_note_en: 'Thumbnail from exact outpaint.png',
    });
    expect(gate.ok).toBe(true);
  });

  it('research pool allows publish after live+quality gates', () => {
    const entry = OFFICIAL_CREW_RESEARCH_POOL.find((e) => e.id === OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID)!;
    expect(entry.executable_allowed).toBe(true);
    expect(entry.verdict).toBe('CONDITIONAL');
    expect(entry.quote_ceiling_credits).toBe(37_337);
    expect(entry.blockers).toEqual([]);
    const seed = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID)!;
    expect(seed.executable).toBe(true);
  });

  it('mock outpaint pads canvas (not stretch) and size pack is real PNG', async () => {
    const result = await mockWallpaperOutpaintPipeline(WALLPAPER_BRIEF);
    expect(result.size_count).toBe(2);
    expect(result.provider_cost_usd).toBe(0);
    expect(isPng(result.wallpaper.bytes)).toBe(true);
    expect(isPng(result.outpaint.bytes)).toBe(true);
    expect(result.outpaint.height).toBeGreaterThan(result.wallpaper.height);
    expect(result.outpaint_extents.top + result.outpaint_extents.bottom).toBeGreaterThan(0);
    expect(result.sizes.every((s) => isPng(s.bytes))).toBe(true);

    // Margin fill must differ from a naive edge-stretch: solid teal pad pixels.
    const rgba = await decodePngRgba(result.outpaint.bytes);
    const topPixel = rgba.rgba.slice(0, 4);
    expect([...topPixel]).toEqual([32, 96, 112, 255]);
  });

  it('mockGenerativeOutpaintPad rejects when target not larger', async () => {
    const tiny = await encodePngRgba({
      width: 8,
      height: 8,
      rgba: new Uint8Array(8 * 8 * 4).fill(200),
    });
    await expect(mockGenerativeOutpaintPad(tiny, 8, 8)).rejects.toThrow(/NO_EXTENTS/);
  });
});

describe('Wallpaper Outpaint Quote gate + mock E2E', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;

  beforeEach(async () => {
    resetProviderRegistry();
    resetInlineTaskQueue();
    db = await createTestDatabase(true);
    env = createTestEnv(db, { MOCK_AI_PROVIDERS: '1' });
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });
  });

  it('createQuote succeeds for published Wallpaper Outpaint', async () => {
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
      { text: WALLPAPER_BRIEF },
      'test',
    );
    expect(quote.max_reserved_credits).toBe(37_337);
  });

  it('published crew → Quote→Task mock wallpaper set succeeds', async () => {
    const math = computeWallpaperOutpaintQuote({ text: WALLPAPER_BRIEF });
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
      { text: WALLPAPER_BRIEF },
      'test',
    );
    expect(quote.max_reserved_credits).toBe(math.max_reserved_credits);

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: WALLPAPER_BRIEF });
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
    expect(settled!.steps).toHaveLength(3);
    expect(settled!.steps.every((s) => s.status === 'succeeded')).toBe(true);

    const artifacts = await db
      .prepare(`SELECT artifact_type FROM artifacts WHERE task_id = ?`)
      .bind(task.id)
      .all<{ artifact_type: string }>();
    expect((artifacts.results ?? []).filter((a) => a.artifact_type === 'image_png')).toHaveLength(4);

    const succeeded = await db
      .prepare(
        `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.succeeded' LIMIT 1`,
      )
      .bind(task.id)
      .first<{ payload_json: string }>();
    expect(succeeded?.payload_json).toMatch(/wallpaper\.png/);
    expect(succeeded?.payload_json).toMatch(/outpaint\.png/);
    expect(succeeded?.payload_json).toMatch(/size-1080x1920\.png/);
  });
});
