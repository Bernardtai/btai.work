import { beforeEach, describe, expect, it } from 'vitest';
import {
  assertKnowledgeBriefPublished,
  assertKnowledgeBriefRuntimeReady,
  assertNoWebSearchToolBinding,
  OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
  KNOWLEDGE_BRIEF_CONTRACT,
} from './knowledge-brief-contract';
import { computeKnowledgeBriefQuote } from '../pricing/service';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from '../tasks/service';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { resetProviderRegistry } from '../providers/registry';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { loadSeedCatalog } from './seed';
import { OFFICIAL_CREW_RESEARCH_POOL } from './official-crew-research-pool';
import { mockKnowledgeBriefPipeline } from '../providers/knowledge-brief-pipeline';

const TOPIC =
  'Topic: small-batch linen care for coastal climates. User notes: wash cold; air dry preferred; avoid bleach. Locale: en.';

describe('Honest Knowledge Brief vertical slice (published)', () => {
  it('contract + workers runtime_ready; no web-search binding; seed executable', () => {
    expect(KNOWLEDGE_BRIEF_CONTRACT.id).toBe(OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID);
    expect(KNOWLEDGE_BRIEF_CONTRACT.honesty.not_live_web_search).toBe(true);
    expect(KNOWLEDGE_BRIEF_CONTRACT.steps).toHaveLength(2);
    assertNoWebSearchToolBinding();
    assertKnowledgeBriefRuntimeReady();
    assertKnowledgeBriefPublished();
  });

  it('Quote ceiling is 1000 Credits and never uses web_search.per_query', () => {
    const quote = computeKnowledgeBriefQuote({ text: TOPIC });
    expect(quote.max_reserved_credits).toBe(1000);
    expect(quote.line_items).toHaveLength(2);
    expect(JSON.stringify(quote)).not.toMatch(/web_search/i);
    const snap = quote.execution_snapshot as {
      crew_id?: string;
      step_plans?: Array<{ writes: string[] }>;
    };
    expect(snap.crew_id).toBe(OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID);
    expect(snap.step_plans?.[0]?.writes).toContain('source-assumption-ledger.md');
    expect(snap.step_plans?.[1]?.writes).toContain('brief.md');
  });

  it('research pool allows Markets after live PASS; copy forbids live web search', () => {
    const entry = OFFICIAL_CREW_RESEARCH_POOL.find((e) => e.id === OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID)!;
    expect(entry.executable_allowed).toBe(true);
    expect(entry.verdict).toBe('PASS');
    expect(entry.outcome).toMatch(/NOT live web search/i);
    expect(entry.quote_ceiling_credits).toBe(1000);
    expect(entry.blockers.join(' ')).toMatch(/NOT live web search|forbid live/i);
    const seed = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID)!;
    expect(seed.executable).toBe(true);
    expect(JSON.stringify(seed.description_i18n)).toMatch(/not live|非即時|非即时/i);
    expect(seed.title_en ?? seed.title).toMatch(/Honest Knowledge Brief|誠實知識簡報/);
  });

  it('ensureHonestyBanner prepends when writer omits notice', async () => {
    const { ensureHonestyBanner, HONESTY_BANNER } = await import(
      '../providers/knowledge-brief-pipeline'
    );
    const bare = '# Title\n\n## Summary\nSome text without banner.';
    const fixed = ensureHonestyBanner(bare);
    expect(fixed).toMatch(/not live web search/i);
    expect(fixed.startsWith(HONESTY_BANNER.slice(0, 20))).toBe(true);
    expect(ensureHonestyBanner(fixed)).toBe(fixed.trim());
  });

  it('mock pipeline emits honesty banner, ledger sections, no fake URLs', () => {
    const result = mockKnowledgeBriefPipeline(TOPIC);
    expect(result.ledger_markdown).toMatch(/not live web search/i);
    expect(result.brief_markdown).toMatch(/not live web search/i);
    expect(result.ledger_markdown).toMatch(/##\s*Facts from provided materials/i);
    expect(result.ledger_markdown).toMatch(/##\s*Needs human verification/i);
    expect(result.brief_markdown).not.toMatch(/https?:\/\//i);
    expect(result.ledger_markdown).not.toMatch(/https?:\/\//i);
    expect(result.provider_cost_usd).toBe(0);
    const blob = result.ledger_markdown + result.brief_markdown;
    expect(blob).not.toMatch(/openrouter|runware|gemini|deepseek/i);
  });
});

describe('Knowledge Brief Quote gate + mock E2E', () => {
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

  it('createQuote succeeds when Knowledge Brief is executable (seed)', async () => {
    const math = computeKnowledgeBriefQuote({ text: TOPIC });
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
      { text: TOPIC },
      'test',
    );
    expect(quote.max_reserved_credits).toBe(math.max_reserved_credits);
  });

  it('Quote→Task mock succeeds with researcher→writer', async () => {
    const math = computeKnowledgeBriefQuote({ text: TOPIC });
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
      { text: TOPIC },
      'test',
    );
    expect(quote.max_reserved_credits).toBe(math.max_reserved_credits);

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: TOPIC });
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
    expect(settled!.steps).toHaveLength(2);
    expect(settled!.steps.every((s) => s.status === 'succeeded')).toBe(true);
  });
});
