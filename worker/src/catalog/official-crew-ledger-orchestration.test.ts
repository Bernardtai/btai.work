/**
 * Published official crews: real Quote→Task reserve→capture≤ceiling and fail→release.
 * Uses MOCK_AI_PROVIDERS (no paid API).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from '../catalog/store';
import {
  OFFICIAL_BRAND_VISUAL_CREW_ID,
  OFFICIAL_QA_BRIEF_CREW_ID,
  OFFICIAL_SOCIAL_POST_CREW_ID,
} from '../catalog/official-crew-contract';
import {
  computeBrandVisualQuote,
  computeQaBriefQuote,
  computeSocialPostQuote,
} from '../pricing/service';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from '../tasks/service';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import {
  createMockProviderRegistry,
  resetProviderRegistry,
  setProviderRegistry,
} from '../providers/registry';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';

const SOCIAL_BRIEF =
  'Fictional brand: Cedar & Steam cafe. Three Instagram posts promoting an autumn latte launch. No real trademarks.';
const QA_BRIEF =
  'Fictional product brief: Harbor Loom woven placemats launch for mindful home shoppers. Separate facts vs assumptions.';
const BRAND_BRIEF =
  'Fictional brand: Harbor Loom — small-batch woven goods. Mood: coastal calm. Draft concept only — no trademark clearance.';

async function walletReserved(db: Awaited<ReturnType<typeof createTestDatabase>>, userId: string) {
  const row = await db
    .prepare(`SELECT reserved_credits, balance_credits FROM wallets WHERE user_id = ?`)
    .bind(userId)
    .first<{ reserved_credits: number; balance_credits: number }>();
  return row!;
}

async function reservationStatus(
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  taskId: string,
) {
  return db
    .prepare(`SELECT reserved_credits, status FROM task_reservations WHERE task_id = ?`)
    .bind(taskId)
    .first<{ reserved_credits: number; status: string }>();
}

function throwingOfficialPackRegistry() {
  const base = createMockProviderRegistry();
  const boom = async () => {
    throw Object.assign(new Error('FORCED_PROVIDER_FAIL'), { code: 'FORCED_PROVIDER_FAIL' });
  };
  return {
    ...base,
    runSocialPostPack: boom,
    runQaBriefPack: boom,
    runBrandVisualDraft: boom,
  };
}

describe('official published crews ledger orchestration', () => {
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

  it.each([
    {
      id: OFFICIAL_SOCIAL_POST_CREW_ID,
      brief: SOCIAL_BRIEF,
      compute: computeSocialPostQuote,
      steps: 2,
    },
    {
      id: OFFICIAL_QA_BRIEF_CREW_ID,
      brief: QA_BRIEF,
      compute: computeQaBriefQuote,
      steps: 3,
    },
    {
      id: OFFICIAL_BRAND_VISUAL_CREW_ID,
      brief: BRAND_BRIEF,
      compute: computeBrandVisualQuote,
      steps: 3,
    },
  ])(
    '$id success: reserve→capture ≤ ceiling',
    async ({ id, brief, compute, steps }) => {
      const math = compute({ text: brief });
      const before = await walletReserved(db, 'test-user-1');
      const quote = await createQuote(db, 'test-user-1', 'crew', id, { text: brief }, 'test');
      expect(quote.max_reserved_credits).toBe(math.max_reserved_credits);

      const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: brief });
      const mid = await walletReserved(db, 'test-user-1');
      expect(mid.reserved_credits).toBe(math.max_reserved_credits);

      await getInlineTaskQueue().drain();
      const settled = await getTask(db, 'test-user-1', task.id);
      expect(settled?.status).toBe('succeeded');
      expect(settled!.steps).toHaveLength(steps);

      const after = await walletReserved(db, 'test-user-1');
      expect(after.reserved_credits).toBe(0);
      const captured = before.balance_credits - after.balance_credits;
      expect(captured).toBeGreaterThanOrEqual(0);
      expect(captured).toBeLessThanOrEqual(math.max_reserved_credits);

      const res = await reservationStatus(db, task.id);
      expect(res?.status).toMatch(/captured|released/);
    },
  );

  it.each([
    { id: OFFICIAL_SOCIAL_POST_CREW_ID, brief: SOCIAL_BRIEF },
    { id: OFFICIAL_QA_BRIEF_CREW_ID, brief: QA_BRIEF },
    { id: OFFICIAL_BRAND_VISUAL_CREW_ID, brief: BRAND_BRIEF },
  ])('$id fail path: reserved credits released', async ({ id, brief }) => {
    setProviderRegistry(throwingOfficialPackRegistry());
    const quote = await createQuote(db, 'test-user-1', 'crew', id, { text: brief }, 'test');
    const before = await walletReserved(db, 'test-user-1');
    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: brief });
    await getInlineTaskQueue().drain();

    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('failed');
    const after = await walletReserved(db, 'test-user-1');
    expect(after.reserved_credits).toBe(0);
    expect(after.balance_credits).toBe(before.balance_credits);
    const res = await reservationStatus(db, task.id);
    expect(res?.status).toBe('released');
  });

  it('createQuote works for published Snow after live PASS', async () => {
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      'official.snow-scene-short',
      { text: 'aurora landscape', asset_ids: ['a1'] },
      'test',
    );
    expect(quote.max_reserved_credits).toBeGreaterThan(0);
  });

  it('rollback flip releases createQuote for Social', async () => {
    const draft = await getDraftCatalog(db, { environment: 'test' });
    const crew = draft.payload.crews.find((c) => c.id === OFFICIAL_SOCIAL_POST_CREW_ID)!;
    crew.executable = false;
    await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
    await publishDraft(db, 'admin-1', 'rollback social');
    await expect(
      createQuote(db, 'test-user-1', 'crew', OFFICIAL_SOCIAL_POST_CREW_ID, { text: SOCIAL_BRIEF }, 'test'),
    ).rejects.toThrow('SOURCE_NOT_EXECUTABLE');
  });
});
