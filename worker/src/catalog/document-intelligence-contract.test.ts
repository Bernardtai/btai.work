import { describe, expect, it, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertDocumentIntelligenceRuntimeReady,
  assertDocumentIntelligencePublished,
  DOCUMENT_INTELLIGENCE_CONTRACT,
  OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
} from './document-intelligence-contract';
import { computeDocumentIntelligenceQuote } from '../pricing/service';
import { extractDocument } from '../providers/document-extract';
import { runDocumentIntelligencePipeline } from '../providers/document-intelligence-pipeline';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from '../tasks/service';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { resetProviderRegistry } from '../providers/registry';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { loadSeedCatalog } from './seed';
import { DOCX_MIME } from '../providers/document-extract';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const FIXTURE = join(root, 'design/official-crews/document-intelligence/fixture-intake.docx');

describe('Document Intelligence contract (published)', () => {
  it('contract remaps OCR → local normalizer; runtime ready; seed executable', () => {
    expect(DOCUMENT_INTELLIGENCE_CONTRACT.id).toBe(OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID);
    expect(DOCUMENT_INTELLIGENCE_CONTRACT.honesty.not_ocr).toBe(true);
    expect(DOCUMENT_INTELLIGENCE_CONTRACT.steps[0]?.worker_id).toBe('text_normalizer.utility.local');
    assertDocumentIntelligenceRuntimeReady();
    assertDocumentIntelligencePublished();
    const seed = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID)!;
    expect(seed.executable).toBe(true);
    expect(seed.featured_rank).toBe(10);
    expect(JSON.stringify(seed.description_i18n)).toMatch(/not OCR|非掃描 OCR|非扫描 OCR/i);
  });

  it('Quote is flat utility Credits and never uses ocr.page', () => {
    const quote = computeDocumentIntelligenceQuote({});
    expect(quote.max_reserved_credits).toBe(1);
    expect(JSON.stringify(quote)).not.toMatch(/ocr\.page/i);
  });
});

describe('Document extract semantic gates', () => {
  it('extracts paragraphs, headings, fields, table from fixture DOCX', () => {
    expect(existsSync(FIXTURE)).toBe(true);
    const bytes = readFileSync(FIXTURE);
    const ex = extractDocument(bytes, DOCX_MIME);
    expect(ex.magic_ok).toBe(true);
    expect(ex.format).toBe('docx');
    expect(ex.paragraph_count).toBeGreaterThan(5);
    expect(ex.headings.some((h) => /Harbor Loom|Project scope|Deliverables/i.test(h.text))).toBe(
      true,
    );
    expect(ex.fields.some((f) => /Client/i.test(f.key))).toBe(true);
    expect(ex.tables.length).toBeGreaterThanOrEqual(1);
    expect(ex.tables[0]!.rows.some((r) => r.includes('HL-01'))).toBe(true);
    expect(ex.sensitive_flags.length).toBeGreaterThan(0);
    expect(ex.limitations.join(' ')).toMatch(/not_ocr|born_digital/i);
  });

  it('pipeline report+ledger are consistent and do not invent OCR', () => {
    const bytes = readFileSync(FIXTURE);
    const result = runDocumentIntelligencePipeline({
      file_bytes: bytes,
      filename: 'fixture-intake.docx',
    });
    expect(result.provider_cost_usd).toBe(0);
    expect(result.actual_credits).toBe(1);
    expect(result.report_markdown).toMatch(/Honesty notice/i);
    expect(result.ledger_markdown).toMatch(/Facts from provided materials/i);
    expect(result.report_markdown).toMatch(/Harbor Loom/i);
    expect(result.ledger_markdown).toMatch(/HL-01/);
    expect(result.report_markdown).not.toMatch(/OCR completed/i);
    expect(result.ledger_markdown).toMatch(/deterministic local extraction only/i);
    expect(result.source_sha256).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe('Document Intelligence Quote→Task E2E', () => {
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

  it('Quote→Task with DOCX asset succeeds (seed executable)', async () => {
    const bytes = readFileSync(FIXTURE);
    const assetId = `asset_di_${crypto.randomUUID().slice(0, 8)}`;
    const objectKey = `users/test-user-1/assets/${assetId}.docx`;
    await db
      .prepare(
        `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
         VALUES (?, 'test-user-1', ?, ?, ?, 'ready', ?)`,
      )
      .bind(assetId, objectKey, DOCX_MIME, bytes.byteLength, new Date().toISOString())
      .run();
    await env.ASSETS.put(objectKey, bytes);

    const input = { asset_ids: [assetId] };
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
      input,
      'test',
    );
    expect(quote.max_reserved_credits).toBe(1);
    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, input);
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
    const arts = await db
      .prepare(`SELECT COUNT(*) AS n FROM artifacts WHERE task_id = ?`)
      .bind(task.id)
      .first<{ n: number }>();
    expect(Number(arts?.n ?? 0)).toBeGreaterThanOrEqual(2);
  });
});
