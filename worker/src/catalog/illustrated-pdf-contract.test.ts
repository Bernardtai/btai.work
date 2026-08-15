import { beforeEach, describe, expect, it } from 'vitest';
import {
  assertIllustratedPdfPublished,
  assertIllustratedPdfRuntimeReady,
  ILLUSTRATED_PDF_CONTRACT,
  ILLUSTRATED_PDF_IMAGE_CAP,
  OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
} from './illustrated-pdf-contract';
import { computeIllustratedPdfQuote } from '../pricing/service';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from '../tasks/service';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { resetProviderRegistry } from '../providers/registry';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { loadSeedCatalog } from './seed';
import { OFFICIAL_CREW_RESEARCH_POOL } from './official-crew-research-pool';
import { mockIllustratedPdfPipelineAsync } from '../providers/illustrated-pdf-pipeline';

const PDF_BRIEF =
  'Create a 2-page illustrated promo PDF for a fictional community cafe weekend market. English only. Include one cover illustration direction and one interior scene. No real trademarks.';

describe('Structured Illustrated PDF Studio vertical slice (research)', () => {
  it('contract + three workers runtime_ready; seed executable after publish gate', () => {
    expect(ILLUSTRATED_PDF_CONTRACT.id).toBe(OFFICIAL_ILLUSTRATED_PDF_CREW_ID);
    expect(ILLUSTRATED_PDF_CONTRACT.primary_output).toBe('pdf');
    expect(ILLUSTRATED_PDF_CONTRACT.face_lock_guaranteed).toBe(false);
    expect(ILLUSTRATED_PDF_IMAGE_CAP).toBe(5);
    expect(ILLUSTRATED_PDF_CONTRACT.assembler.embed_images).toBe(true);
    assertIllustratedPdfRuntimeReady();
    assertIllustratedPdfPublished();
  });

  it('Quote ceiling is 8510 Credits with PDF step_plans (not DOCX)', () => {
    const quote = computeIllustratedPdfQuote({ text: PDF_BRIEF });
    expect(quote.max_reserved_credits).toBe(8510);
    expect(quote.estimated_credits).toBe(8510);
    expect(quote.line_items.some((i) => /PDF/i.test(i.label))).toBe(true);
    expect(quote.line_items.every((i) => !/DOCX/i.test(i.label))).toBe(true);
    const snap = quote.execution_snapshot as {
      crew_id?: string;
      step_plans?: Array<{ writes: string[]; reads: string[] }>;
    };
    expect(snap.crew_id).toBe(OFFICIAL_ILLUSTRATED_PDF_CREW_ID);
    expect(snap.step_plans?.[0]?.writes).toContain('outline.md');
    expect(snap.step_plans?.[1]?.writes).toEqual(['illus-1.png', 'illus-2.png']);
    expect(snap.step_plans?.[2]?.writes).toContain('output.pdf');
  });

  it('research pool allows publish after live+quality gates', () => {
    const entry = OFFICIAL_CREW_RESEARCH_POOL.find((e) => e.id === OFFICIAL_ILLUSTRATED_PDF_CREW_ID)!;
    expect(entry.executable_allowed).toBe(true);
    expect(entry.verdict).toBe('CONDITIONAL');
    expect(entry.quote_ceiling_credits).toBe(8510);
    expect(entry.blockers).toEqual([]);
    const seed = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_ILLUSTRATED_PDF_CREW_ID)!;
    expect(seed.executable).toBe(true);
  });

  it('mock pipeline produces %PDF with embedded images + extractable text (not scaffold)', async () => {
    const result = await mockIllustratedPdfPipelineAsync(PDF_BRIEF);
    expect(result.image_count).toBe(2);
    expect(result.provider_cost_usd).toBe(0);
    expect(result.usage.provider).toBe('mock');
    const head = new TextDecoder().decode(result.pdf_bytes.slice(0, 5));
    expect(head).toBe('%PDF-');
    const asText = new TextDecoder('latin1').decode(result.pdf_bytes);
    expect(asText).toMatch(/\/Subtype\s*\/Image/);
    expect(asText).toMatch(/FlateDecode|DCTDecode/);
    expect(asText).toContain('Community Cafe Weekend');
    expect(asText).toContain('not an editable source');
    // Inline figures may fit on one page with tiny mock PNGs; require ≥1 page + image Do ops.
    expect(result.page_count).toBeGreaterThanOrEqual(1);
    expect(asText).toMatch(/\sDo\b/);
    expect(asText).toMatch(/\/F1 20 Tf|\/F1 18 Tf/);
    expect(JSON.stringify(result.outline_markdown)).not.toMatch(
      /openrouter|runware|seedream|gemini|deepseek/i,
    );
  });
});

describe('Illustrated PDF Quote gate + mock E2E', () => {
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

  it('createQuote succeeds for published Illustrated PDF', async () => {
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
      { text: PDF_BRIEF },
      'test',
    );
    expect(quote.max_reserved_credits).toBe(8510);
  });

  it('published crew → Quote→Task mock PDF succeeds', async () => {
    const math = computeIllustratedPdfQuote({ text: PDF_BRIEF });
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
      { text: PDF_BRIEF },
      'test',
    );
    expect(quote.max_reserved_credits).toBe(math.max_reserved_credits);

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: PDF_BRIEF });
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
    expect(types.filter((t) => t === 'markdown')).toHaveLength(1);
    expect(types.filter((t) => t === 'image_png')).toHaveLength(2);
    expect(types.filter((t) => t === 'pdf')).toHaveLength(1);

    const succeeded = await db
      .prepare(
        `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.succeeded' LIMIT 1`,
      )
      .bind(task.id)
      .first<{ payload_json: string }>();
    expect(succeeded?.payload_json).toMatch(/outline\.md/);
    expect(succeeded?.payload_json).toMatch(/output\.pdf/);
  });
});
