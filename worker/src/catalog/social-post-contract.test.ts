import { describe, expect, it } from 'vitest';
import { computeSocialPostQuote } from '../pricing/service';
import {
  assertSocialPostPublished,
  assertSocialPostRuntimeReady,
  OFFICIAL_SOCIAL_POST_CREW_ID,
  SOCIAL_POST_CONTRACT,
  SOCIAL_POST_IMAGE_SIZE,
} from './social-post-contract';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from '../tasks/service';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { resetProviderRegistry } from '../providers/registry';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { loadSeedCatalog } from './seed';
import { OFFICIAL_CREW_RESEARCH_POOL } from './official-crew-research-pool';
import { mockSocialPostPipeline } from '../providers/social-post-pipeline';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from './store';
import { beforeEach } from 'vitest';

const SOCIAL_BRIEF =
  'Fictional brand: Cedar & Steam cafe. Three Instagram posts promoting an autumn latte launch. No real trademarks.';

describe('Social Post Pack vertical slice (published)', () => {
  it('contract + runtime_ready workers; seed executable after Launch Standard', () => {
    expect(SOCIAL_POST_CONTRACT.id).toBe(OFFICIAL_SOCIAL_POST_CREW_ID);
    expect(SOCIAL_POST_CONTRACT.face_lock_guaranteed).toBe(false);
    expect(SOCIAL_POST_CONTRACT.image_cap).toBe(3);
    expect(SOCIAL_POST_CONTRACT.image_size).toBe(SOCIAL_POST_IMAGE_SIZE);
    assertSocialPostRuntimeReady();
    assertSocialPostPublished();
  });

  it('Quote ceiling is 12500 Credits with step_plans', () => {
    const quote = computeSocialPostQuote({ text: SOCIAL_BRIEF });
    expect(quote.max_reserved_credits).toBe(12_500);
    expect(quote.estimated_credits).toBe(12_500);
    const snap = quote.execution_snapshot as {
      crew_id?: string;
      step_plans?: Array<{ writes: string[]; reads: string[] }>;
    };
    expect(snap.crew_id).toBe(OFFICIAL_SOCIAL_POST_CREW_ID);
    expect(snap.step_plans?.[0]?.writes).toContain('captions.md');
    expect(snap.step_plans?.[1]?.writes).toEqual(['post-1.png', 'post-2.png', 'post-3.png']);
    expect(snap.step_plans?.[1]?.reads).toContain('captions.md');
  });

  it('research pool marks CONDITIONAL + executable_allowed after live gate', () => {
    const entry = OFFICIAL_CREW_RESEARCH_POOL.find((e) => e.id === OFFICIAL_SOCIAL_POST_CREW_ID)!;
    expect(entry.executable_allowed).toBe(true);
    expect(entry.verdict).toBe('CONDITIONAL');
    expect(entry.quote_ceiling_credits).toBe(12_500);
    const seed = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_SOCIAL_POST_CREW_ID)!;
    expect(seed.executable).toBe(true);
  });

  it('mock pipeline produces captions + 3 PNGs without provider leak strings', () => {
    const result = mockSocialPostPipeline(SOCIAL_BRIEF);
    expect(result.image_count).toBe(3);
    expect(result.captions_markdown.length).toBeGreaterThan(80);
    expect(result.images.every((i) => i.mime === 'image/png')).toBe(true);
    const blob = JSON.stringify(result.captions_markdown);
    expect(blob).not.toMatch(/openrouter|runware|seedream|gemini|deepseek/i);
  });
});

describe('Social Post Pack Quote gate + mock E2E', () => {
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

  it('createQuote rejects when Social Post flipped non-executable (rollback gate)', async () => {
    const draft = await getDraftCatalog(db, { environment: 'test' });
    const crew = draft.payload.crews.find((c) => c.id === OFFICIAL_SOCIAL_POST_CREW_ID)!;
    expect(crew.executable).toBe(true);
    crew.executable = false;
    await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
    await publishDraft(db, 'admin-1', 'test rollback social-post');

    await expect(
      createQuote(db, 'test-user-1', 'crew', OFFICIAL_SOCIAL_POST_CREW_ID, { text: SOCIAL_BRIEF }, 'test'),
    ).rejects.toThrow('SOURCE_NOT_EXECUTABLE');
  });

  it('published Social Post Quote→Task mock pack succeeds', async () => {
    const math = computeSocialPostQuote({ text: SOCIAL_BRIEF });
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_SOCIAL_POST_CREW_ID,
      { text: SOCIAL_BRIEF },
      'test',
    );
    expect(quote.max_reserved_credits).toBe(math.max_reserved_credits);

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: SOCIAL_BRIEF });
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
    expect(settled!.steps).toHaveLength(2);
    expect(settled!.steps.every((s) => s.status === 'succeeded')).toBe(true);

    const artifacts = await db
      .prepare(`SELECT artifact_type FROM artifacts WHERE task_id = ? ORDER BY created_at ASC`)
      .bind(task.id)
      .all<{ artifact_type: string }>();
    const types = (artifacts.results ?? []).map((a) => a.artifact_type);
    expect(types.filter((t) => t === 'markdown')).toHaveLength(1);
    expect(types.filter((t) => t === 'image_png')).toHaveLength(3);

    const succeeded = await db
      .prepare(
        `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.succeeded' LIMIT 1`,
      )
      .bind(task.id)
      .first<{ payload_json: string }>();
    expect(succeeded?.payload_json).toMatch(/captions\.md/);
    expect(succeeded?.payload_json).toMatch(/post-1\.png/);
  });

  it('snow scene can Quote after live PASS publish', async () => {
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      'official.snow-scene-short',
      { text: 'aurora landscape brief', asset_ids: ['asset-placeholder'] },
      'test',
    );
    expect(quote.max_reserved_credits).toBeGreaterThan(0);
  });
});
