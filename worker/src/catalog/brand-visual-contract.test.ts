import { beforeEach, describe, expect, it } from 'vitest';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from './store';
import {
  assertBrandVisualPublished,
  assertBrandVisualRuntimeReady,
  OFFICIAL_BRAND_VISUAL_CREW_ID,
  BRAND_VISUAL_CONTRACT,
  BRAND_VISUAL_SIZE_COUNT,
} from './brand-visual-contract';
import { computeBrandVisualQuote } from '../pricing/service';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from '../tasks/service';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { resetProviderRegistry } from '../providers/registry';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { loadSeedCatalog } from './seed';
import { OFFICIAL_CREW_RESEARCH_POOL } from './official-crew-research-pool';
import { mockBrandVisualPipeline } from '../providers/brand-visual-pipeline';
import { isPng } from '../skills/handlers/png-fit';

const BRAND_BRIEF =
  'Fictional brand: Harbor Loom — small-batch woven goods. Mood: coastal calm, linen texture, soft indigo. Audience: mindful home shoppers. Constraints: draft concept only — no trademark clearance claims.';

describe('Brand Visual Draft vertical slice (published)', () => {
  it('contract + three workers runtime_ready; seed executable after Launch Standard', () => {
    expect(BRAND_VISUAL_CONTRACT.id).toBe(OFFICIAL_BRAND_VISUAL_CREW_ID);
    expect(BRAND_VISUAL_CONTRACT.primary_output).toBe('image_set');
    expect(BRAND_VISUAL_CONTRACT.face_lock_guaranteed).toBe(false);
    expect(BRAND_VISUAL_CONTRACT.steps).toHaveLength(3);
    expect(BRAND_VISUAL_SIZE_COUNT).toBe(3);
    assertBrandVisualRuntimeReady();
    assertBrandVisualPublished();
  });

  it('Quote ceiling is 4506 Credits with direction + key visual + size pack', () => {
    const quote = computeBrandVisualQuote({ text: BRAND_BRIEF });
    expect(quote.max_reserved_credits).toBe(4506);
    expect(quote.estimated_credits).toBe(4506);
    expect(quote.line_items).toHaveLength(3);
    expect(quote.line_items.some((i) => /Key visual|設計師/i.test(i.label))).toBe(true);
    const snap = quote.execution_snapshot as {
      crew_id?: string;
      step_plans?: Array<{ writes: string[]; reads: string[] }>;
    };
    expect(snap.crew_id).toBe(OFFICIAL_BRAND_VISUAL_CREW_ID);
    expect(snap.step_plans?.[0]?.writes).toContain('brand-direction.md');
    expect(snap.step_plans?.[1]?.writes).toContain('key-visual.png');
    expect(snap.step_plans?.[2]?.writes).toContain('size-1080x1080.png');
  });

  it('research pool marks CONDITIONAL + executable_allowed after live gate', () => {
    const entry = OFFICIAL_CREW_RESEARCH_POOL.find((e) => e.id === OFFICIAL_BRAND_VISUAL_CREW_ID)!;
    expect(entry.executable_allowed).toBe(true);
    expect(entry.verdict).toBe('CONDITIONAL');
    expect(entry.quote_ceiling_credits).toBe(4506);
    const seed = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_BRAND_VISUAL_CREW_ID)!;
    expect(seed.executable).toBe(true);
  });

  it('mock pipeline emits draft-labeled direction + PNG key visual (no legal claims)', () => {
    const result = mockBrandVisualPipeline(BRAND_BRIEF);
    expect(result.direction_markdown).toMatch(/draft|concept/i);
    expect(result.direction_markdown).toMatch(/Palette|Mood/i);
    expect(result.direction_markdown).not.toMatch(
      /\b(has|with|provides|includes|grants|completed)\b.{0,40}\b(trademark clearance|legal approval)\b/i,
    );
    expect(isPng(result.key_visual.bytes)).toBe(true);
    expect(result.sizes).toHaveLength(3);
    expect(result.provider_cost_usd).toBe(0);
    const blob = JSON.stringify(result.direction_markdown);
    expect(blob).not.toMatch(/openrouter|runware|seedream|gemini/i);
  });
});

describe('Brand Visual Quote gate + mock E2E', () => {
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

  it('createQuote rejects when Brand Visual flipped non-executable (rollback gate)', async () => {
    const draft = await getDraftCatalog(db, { environment: 'test' });
    const crew = draft.payload.crews.find((c) => c.id === OFFICIAL_BRAND_VISUAL_CREW_ID)!;
    expect(crew.executable).toBe(true);
    crew.executable = false;
    await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
    await publishDraft(db, 'admin-1', 'test rollback brand-visual');

    await expect(
      createQuote(db, 'test-user-1', 'crew', OFFICIAL_BRAND_VISUAL_CREW_ID, { text: BRAND_BRIEF }, 'test'),
    ).rejects.toThrow('SOURCE_NOT_EXECUTABLE');
  });

  it('published Brand Visual Quote→Task mock pack succeeds', async () => {
    const math = computeBrandVisualQuote({ text: BRAND_BRIEF });
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_BRAND_VISUAL_CREW_ID,
      { text: BRAND_BRIEF },
      'test',
    );
    expect(quote.max_reserved_credits).toBe(math.max_reserved_credits);

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: BRAND_BRIEF });
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
    expect(settled!.steps).toHaveLength(3);
    expect(settled!.steps.every((s) => s.status === 'succeeded')).toBe(true);
  });
});
