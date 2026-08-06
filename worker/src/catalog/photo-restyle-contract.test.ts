import { beforeEach, describe, expect, it } from 'vitest';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from './store';
import {
  assertPhotoRestylePublished,
  assertPhotoRestyleRuntimeReady,
  OFFICIAL_PHOTO_RESTYLE_CREW_ID,
  PHOTO_RESTYLE_CONTRACT,
  PHOTO_RESTYLE_SIZE_COUNT,
  PHOTO_RESTYLE_SIZE_PACK,
} from './photo-restyle-contract';
import { computePhotoRestyleQuote } from '../pricing/service';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from '../tasks/service';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { resetProviderRegistry } from '../providers/registry';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { loadSeedCatalog } from './seed';
import { OFFICIAL_CREW_RESEARCH_POOL } from './official-crew-research-pool';
import { mockPhotoRestylePipeline } from '../providers/photo-restyle-pipeline';
import { mockPngBytes, isPng } from '../providers/mock-ai';
import { isPng as isPngFit } from '../skills/handlers/png-fit';

const STYLE_BRIEF =
  'Restyle as a soft flat illustration with limited palette. No logos, no readable text, no celebrity likeness.';

async function seedPhotoAsset(db: Awaited<ReturnType<typeof createTestDatabase>>, env: ReturnType<typeof createTestEnv>) {
  const assetId = 'asset_photo_restyle_01';
  const objectKey = `users/test-user-1/assets/${assetId}`;
  const bytes = mockPngBytes();
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
       VALUES (?, 'test-user-1', ?, 'image/png', ?, 'ready', ?)`,
    )
    .bind(assetId, objectKey, bytes.byteLength, now)
    .run();
  await env.ASSETS.put(objectKey, bytes);
  return assetId;
}

describe('Photo Restyle → Size Pack vertical slice (research)', () => {
  it('contract + both workers runtime_ready; seed executable after Launch Standard', () => {
    expect(PHOTO_RESTYLE_CONTRACT.id).toBe(OFFICIAL_PHOTO_RESTYLE_CREW_ID);
    expect(PHOTO_RESTYLE_CONTRACT.face_lock_guaranteed).toBe(false);
    expect(PHOTO_RESTYLE_SIZE_COUNT).toBe(3);
    expect(PHOTO_RESTYLE_SIZE_PACK.map((s) => s.write_id)).toEqual([
      'size-1080x1080.png',
      'size-1080x1350.png',
      'size-1920x1080.png',
    ]);
    assertPhotoRestyleRuntimeReady();
    assertPhotoRestylePublished();
  });

  it('Quote ceiling is 3339 Credits with step_plans', () => {
    const quote = computePhotoRestyleQuote({ text: STYLE_BRIEF, asset_ids: ['a'] });
    expect(quote.max_reserved_credits).toBe(3339);
    expect(quote.estimated_credits).toBe(3339);
    const snap = quote.execution_snapshot as {
      crew_id?: string;
      step_plans?: Array<{ writes: string[]; reads: string[] }>;
    };
    expect(snap.crew_id).toBe(OFFICIAL_PHOTO_RESTYLE_CREW_ID);
    expect(snap.step_plans?.[0]?.writes).toContain('restyle.png');
    expect(snap.step_plans?.[1]?.writes).toHaveLength(3);
    expect(snap.step_plans?.[1]?.reads).toContain('restyle.png');
  });

  it('research pool marks CONDITIONAL + executable_allowed after live gate', () => {
    const entry = OFFICIAL_CREW_RESEARCH_POOL.find((e) => e.id === OFFICIAL_PHOTO_RESTYLE_CREW_ID)!;
    expect(entry.executable_allowed).toBe(true);
    expect(entry.verdict).toBe('CONDITIONAL');
    const seed = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_PHOTO_RESTYLE_CREW_ID)!;
    expect(seed.executable).toBe(true);
  });

  it('mock pipeline uses real PNG converter path (not scaffold LLM)', async () => {
    const result = await mockPhotoRestylePipeline(mockPngBytes(), STYLE_BRIEF);
    expect(result.size_count).toBe(3);
    expect(isPngFit(result.restyle.bytes) || isPng(result.restyle.bytes)).toBe(true);
    expect(result.sizes.every((s) => isPngFit(s.bytes))).toBe(true);
    expect(result.provider_cost_usd).toBe(0);
    expect(result.usage.provider).toBe('mock');
  });
});

describe('Photo Restyle Quote gate + mock E2E', () => {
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

  it('createQuote rejects when Photo Restyle flipped non-executable (rollback gate)', async () => {
    const draft = await getDraftCatalog(db, { environment: 'test' });
    const crew = draft.payload.crews.find((c) => c.id === OFFICIAL_PHOTO_RESTYLE_CREW_ID)!;
    expect(crew.executable).toBe(true);
    crew.executable = false;
    await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
    await publishDraft(db, 'admin-1', 'test rollback photo-restyle');

    await expect(
      createQuote(
        db,
        'test-user-1',
        'crew',
        OFFICIAL_PHOTO_RESTYLE_CREW_ID,
        { text: STYLE_BRIEF, asset_ids: ['x'] },
        'test',
      ),
    ).rejects.toThrow('SOURCE_NOT_EXECUTABLE');
  });

  it('published Photo Restyle Quote→Task mock size pack succeeds', async () => {
    const assetId = await seedPhotoAsset(db, env);
    const math = computePhotoRestyleQuote({ text: STYLE_BRIEF });
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_PHOTO_RESTYLE_CREW_ID,
      { text: STYLE_BRIEF, asset_ids: [assetId] },
      'test',
    );
    expect(quote.max_reserved_credits).toBe(math.max_reserved_credits);

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
      text: STYLE_BRIEF,
      asset_ids: [assetId],
    });
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
    expect(settled!.steps).toHaveLength(2);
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
    expect(succeeded?.payload_json).toMatch(/restyle\.png/);
    expect(succeeded?.payload_json).toMatch(/size-1080x1080\.png/);
  });
});
