/**
 * Document Intelligence — born-digital extract → structured report + source ledger.
 * Local-only (no OCR / no paid LLM). Distinct from Knowledge Brief / QA Brief / Proposal.
 */

import { createHash } from 'node:crypto';
import {
  extractDocument,
  type DocumentExtractResult,
  DOCX_MIME,
  PDF_MIME,
} from './document-extract';

export const DOC_INTEL_HONESTY = `## Honesty notice
This is **document extraction from a user-provided file**, not live web search and not OCR of scanned pages.
Facts below come only from extractable text in the uploaded DOCX/PDF. Missing content is **not invented**.
Scanned / image-only PDFs are **unsupported** until an OCR worker is runtime_ready.
Sensitive-looking patterns are flagged for human review — they are not redacted automatically.`;

export interface DocumentIntelligencePipelineInput {
  file_bytes: Uint8Array;
  mime_type?: string;
  filename?: string;
  taskId?: string;
  text?: string;
}

export interface DocumentIntelligencePipelineResult {
  report_markdown: string;
  report_key: string;
  ledger_markdown: string;
  ledger_key: string;
  extraction: DocumentExtractResult;
  provider_cost_usd: number;
  actual_credits: number;
  usage: {
    provider: string;
    model_route: string;
    job_count: number;
    provider_cost_usd: number;
  };
  source_sha256: string;
  prompt_summary: string;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function buildLedger(extract: DocumentExtractResult, sourceSha: string, filename?: string): string {
  const lines: string[] = [
    DOC_INTEL_HONESTY,
    '',
    '# Source / Assumption Ledger',
    '',
    '## Input artifact',
    `- format: ${extract.format}`,
    `- mime: ${extract.mime}`,
    `- sha256: ${sourceSha}`,
    filename ? `- filename: ${filename}` : '- filename: (not provided)',
    extract.page_count != null ? `- page_count: ${extract.page_count}` : '- page_count: unknown',
    `- paragraph_count: ${extract.paragraph_count}`,
    `- table_count: ${extract.tables.length}`,
    `- magic_ok: ${extract.magic_ok}`,
    '',
    '## Facts from provided materials',
  ];

  for (const h of extract.headings.slice(0, 40)) {
    lines.push(
      `- Heading L${h.level}: ${JSON.stringify(h.text)} (source: paragraph[${h.paragraph_index}])`,
    );
  }
  for (const p of extract.paragraphs.slice(0, 80)) {
    lines.push(`- Paragraph[${p.index}]: ${JSON.stringify(p.text.slice(0, 240))} (source: paragraph[${p.index}])`);
  }
  for (const t of extract.tables) {
    lines.push(
      `- Table[${t.index}] rows=${t.rows.length} cols≈${t.rows[0]?.length ?? 0} (source: table[${t.index}])`,
    );
    for (let r = 0; r < Math.min(t.rows.length, 12); r += 1) {
      lines.push(`  - row[${r}]: ${JSON.stringify(t.rows[r])}`);
    }
  }
  for (const f of extract.fields.slice(0, 40)) {
    lines.push(`- Field ${JSON.stringify(f.key)} = ${JSON.stringify(f.value)} (source: ${f.source})`);
  }
  if (
    extract.headings.length === 0 &&
    extract.paragraphs.length === 0 &&
    extract.tables.length === 0
  ) {
    lines.push('- (none — no extractable text found)');
  }

  lines.push('', '## Model inferences');
  lines.push('- None. This run used deterministic local extraction only (no generative model).');

  lines.push('', '## Assumptions');
  lines.push('- Uploaded file is user-owned / rights-clear for this Task.');
  lines.push('- Born-digital encoding; glyph order roughly matches reading order.');

  lines.push('', '## Unknowns');
  for (const lim of extract.limitations) {
    lines.push(`- ${lim}`);
  }
  if (extract.page_count == null) lines.push('- Exact page count unknown for this format/path.');
  lines.push('- Visual layout / fonts / images are not reconstructed as semantic content.');

  lines.push('', '## Needs human verification');
  lines.push('- Confirm extraction completeness against the original file.');
  if (extract.sensitive_flags.length) {
    for (const f of extract.sensitive_flags) {
      lines.push(`- Review sensitive pattern flag: ${f}`);
    }
  } else {
    lines.push('- No obvious sensitive patterns flagged; still review before sharing.');
  }
  lines.push('- Do not treat this as legal, compliance, or OCR-verified transcription.');

  return lines.join('\n') + '\n';
}

function buildReport(extract: DocumentExtractResult, sourceSha: string, filename?: string): string {
  const lines: string[] = [
    DOC_INTEL_HONESTY,
    '',
    '# Document Intelligence Report',
    '',
    '## Summary',
    `Extracted structured text from a user-provided ${extract.format.toUpperCase()} file` +
      (filename ? ` (${filename})` : '') +
      `. Source SHA-256 \`${sourceSha.slice(0, 16)}…\`. ` +
      `Paragraphs: ${extract.paragraph_count}; tables: ${extract.tables.length}; ` +
      `pages: ${extract.page_count ?? 'unknown'}.`,
    '',
    '## Document structure',
  ];

  if (extract.headings.length) {
    lines.push('### Headings');
    for (const h of extract.headings.slice(0, 30)) {
      lines.push(`- L${h.level}: ${h.text}`);
    }
  } else {
    lines.push('_No heading styles detected._');
  }

  lines.push('', '## Key fields');
  if (extract.fields.length) {
    for (const f of extract.fields.slice(0, 30)) {
      lines.push(`- **${f.key}**: ${f.value}`);
    }
  } else {
    lines.push('_No key:value fields detected in paragraph text._');
  }

  lines.push('', '## Tables');
  if (extract.tables.length) {
    for (const t of extract.tables.slice(0, 5)) {
      lines.push(`### Table ${t.index + 1}`);
      for (const row of t.rows.slice(0, 20)) {
        lines.push(`| ${row.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`);
      }
    }
  } else {
    lines.push(
      extract.format === 'pdf'
        ? '_PDF table grid reconstruction not available in this path._'
        : '_No tables found in document.xml._',
    );
  }

  lines.push('', '## Extracted paragraphs (sample)');
  for (const p of extract.paragraphs.slice(0, 40)) {
    lines.push(`${p.index + 1}. ${p.text}`);
  }
  if (extract.paragraphs.length > 40) {
    lines.push(`_… ${extract.paragraphs.length - 40} more paragraphs in source ledger._`);
  }
  if (!extract.paragraphs.length) {
    lines.push('_No paragraphs extracted._');
  }

  lines.push('', '## Limitations & risks');
  for (const lim of extract.limitations) {
    lines.push(`- ${lim}`);
  }
  if (extract.sensitive_flags.length) {
    lines.push('- Sensitive-looking patterns flagged (see ledger) — human review required.');
  }
  lines.push('- Not OCR; scanned pages unsupported.');
  lines.push('- Not a substitute for Proposal drafting, QA Brief polish, or Knowledge Brief synthesis.');

  lines.push('', '## Source / assumption pointer');
  lines.push(
    'Every factual bullet maps to the companion **source-assumption-ledger.md** (paragraph/table indices + input SHA).',
  );

  return lines.join('\n') + '\n';
}

/** Flat utility Credits for local extract job (catalog tool.text_normalize.per_job = 1). */
export const DOCUMENT_INTELLIGENCE_FLAT_CREDITS = 1;

export function runDocumentIntelligencePipeline(
  input: DocumentIntelligencePipelineInput,
): DocumentIntelligencePipelineResult {
  if (!input.file_bytes?.byteLength) {
    throw new Error('DOCUMENT_INTELLIGENCE_FILE_REQUIRED');
  }
  const source_sha256 = sha256(input.file_bytes);
  const extraction = extractDocument(input.file_bytes, input.mime_type);
  if (!extraction.magic_ok) {
    throw new Error(`DOCUMENT_INTELLIGENCE_BAD_MAGIC:${extraction.format}`);
  }

  const ledger_markdown = buildLedger(extraction, source_sha256, input.filename);
  const report_markdown = buildReport(extraction, source_sha256, input.filename);
  const taskId = input.taskId ?? crypto.randomUUID();

  return {
    report_markdown,
    report_key: `users/sample/artifacts/${taskId}/intelligence-report.md`,
    ledger_markdown,
    ledger_key: `users/sample/artifacts/${taskId}/source-assumption-ledger.md`,
    extraction,
    provider_cost_usd: 0,
    actual_credits: DOCUMENT_INTELLIGENCE_FLAT_CREDITS,
    usage: {
      provider: 'local',
      model_route: 'document-intelligence-local-extract',
      job_count: 1,
      provider_cost_usd: 0,
    },
    source_sha256,
    prompt_summary: `Document Intelligence extract ${extraction.format} sha=${source_sha256.slice(0, 12)}`,
  };
}

export function mockDocumentIntelligencePipeline(
  fileBytes: Uint8Array,
  mime?: string,
): DocumentIntelligencePipelineResult {
  return runDocumentIntelligencePipeline({
    file_bytes: fileBytes,
    mime_type: mime,
    filename: 'mock-fixture.docx',
    taskId: 'mock-doc-intel',
  });
}

export { DOCX_MIME, PDF_MIME };
