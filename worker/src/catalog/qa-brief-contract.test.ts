import { beforeEach, describe, expect, it } from 'vitest';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from './store';
import {
  assertQaBriefPublished,
  assertQaBriefRuntimeReady,
  OFFICIAL_QA_BRIEF_CREW_ID,
  QA_BRIEF_CONTRACT,
} from './qa-brief-contract';
import { computeQaBriefQuote } from '../pricing/service';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from '../tasks/service';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { resetProviderRegistry } from '../providers/registry';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { loadSeedCatalog } from './seed';
import { OFFICIAL_CREW_RESEARCH_POOL } from './official-crew-research-pool';
import { mockQaBriefPipeline } from '../providers/qa-brief-pipeline';

const QA_BRIEF =
  'Draft product brief for a fictional Cedar Steam cafe autumn launch. Audience: neighborhood regulars. Goals: weekend foot traffic. Constraints: no paid ads. Open questions: outdoor seating capacity.';

describe('QA-Polished Brief Pack vertical slice (published)', () => {
  it('contract + three workers runtime_ready; seed executable after Launch Standard', () => {
    expect(QA_BRIEF_CONTRACT.id).toBe(OFFICIAL_QA_BRIEF_CREW_ID);
    expect(QA_BRIEF_CONTRACT.primary_output).toBe('docx');
    expect(QA_BRIEF_CONTRACT.face_lock_guaranteed).toBe(false);
    expect(QA_BRIEF_CONTRACT.steps).toHaveLength(3);
    assertQaBriefRuntimeReady();
    assertQaBriefPublished();
  });

  it('Quote ceiling is 810 Credits with distinct QI step_plans', () => {
    const quote = computeQaBriefQuote({ text: QA_BRIEF });
    expect(quote.max_reserved_credits).toBe(810);
    expect(quote.estimated_credits).toBe(810);
    expect(quote.line_items).toHaveLength(3);
    expect(quote.line_items.some((i) => /質檢|Checklist/i.test(i.label))).toBe(true);
    const snap = quote.execution_snapshot as {
      crew_id?: string;
      step_plans?: Array<{ writes: string[]; reads: string[] }>;
    };
    expect(snap.crew_id).toBe(OFFICIAL_QA_BRIEF_CREW_ID);
    expect(snap.step_plans?.[0]?.writes).toContain('draft-brief.md');
    expect(snap.step_plans?.[1]?.writes).toContain('qa-checklist.md');
    expect(snap.step_plans?.[1]?.reads).toContain('draft-brief.md');
    expect(snap.step_plans?.[2]?.writes).toContain('brief.docx');
  });

  it('research pool marks CONDITIONAL + executable_allowed after live gate', () => {
    const entry = OFFICIAL_CREW_RESEARCH_POOL.find((e) => e.id === OFFICIAL_QA_BRIEF_CREW_ID)!;
    expect(entry.executable_allowed).toBe(true);
    expect(entry.verdict).toBe('CONDITIONAL');
    expect(entry.quote_ceiling_credits).toBe(810);
    const seed = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_QA_BRIEF_CREW_ID)!;
    expect(seed.executable).toBe(true);
  });

  it('mock pipeline emits distinct draft + checklist + OOXML DOCX (not relabeled blob)', () => {
    const result = mockQaBriefPipeline(QA_BRIEF);
    expect(result.draft_markdown).toContain('## Facts');
    expect(result.draft_markdown).toContain('## Assumptions');
    expect(result.checklist_markdown).toContain('# QA Checklist');
    expect(result.checklist_markdown).toContain('## Verdict');
    expect(result.checklist_markdown).toContain('## Fix suggestions');
    expect(result.draft_markdown).not.toEqual(result.checklist_markdown);
    expect(result.docx_bytes[0]).toBe(0x50);
    expect(result.docx_bytes[1]).toBe(0x4b);
    expect(result.qi_finding_count).toBeGreaterThan(3);
    expect(result.provider_cost_usd).toBe(0);
    const blob = JSON.stringify(result.draft_markdown + result.checklist_markdown);
    expect(blob).not.toMatch(/openrouter|runware|gemini|deepseek/i);
  });
});

describe('QA Brief Quote gate + mock E2E', () => {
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

  it('createQuote rejects when QA Brief flipped non-executable (rollback gate)', async () => {
    const draft = await getDraftCatalog(db, { environment: 'test' });
    const crew = draft.payload.crews.find((c) => c.id === OFFICIAL_QA_BRIEF_CREW_ID)!;
    expect(crew.executable).toBe(true);
    crew.executable = false;
    await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
    await publishDraft(db, 'admin-1', 'test rollback qa-brief');

    await expect(
      createQuote(db, 'test-user-1', 'crew', OFFICIAL_QA_BRIEF_CREW_ID, { text: QA_BRIEF }, 'test'),
    ).rejects.toThrow('SOURCE_NOT_EXECUTABLE');
  });

  it('published QA Brief Quote→Task mock pack succeeds', async () => {
    const math = computeQaBriefQuote({ text: QA_BRIEF });
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_QA_BRIEF_CREW_ID,
      { text: QA_BRIEF },
      'test',
    );
    expect(quote.max_reserved_credits).toBe(math.max_reserved_credits);

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: QA_BRIEF });
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
    expect(settled!.steps).toHaveLength(3);
    expect(settled!.steps.every((s) => s.status === 'succeeded')).toBe(true);

    const artifacts = await db
      .prepare(`SELECT artifact_type FROM artifacts WHERE task_id = ?`)
      .bind(task.id)
      .all<{ artifact_type: string }>();
    const types = (artifacts.results ?? []).map((a) => a.artifact_type);
    expect(types.filter((t) => t === 'markdown')).toHaveLength(2);
    expect(types.filter((t) => t === 'docx')).toHaveLength(1);

    const succeeded = await db
      .prepare(
        `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.succeeded' LIMIT 1`,
      )
      .bind(task.id)
      .first<{ payload_json: string }>();
    expect(succeeded?.payload_json).toMatch(/draft-brief\.md/);
    expect(succeeded?.payload_json).toMatch(/qa-checklist\.md/);
    expect(succeeded?.payload_json).toMatch(/brief\.docx/);
  });
});
