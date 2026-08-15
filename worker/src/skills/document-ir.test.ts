/**
 * DocumentIR parse / fallback / noise-drop fixtures.
 */
import { describe, expect, it } from 'vitest';
import {
  extractJsonObject,
  irToMarkdown,
  parseDocumentIR,
  resolveWriterDocument,
  manifestFromDocumentIR,
  markdownToDocumentIR,
} from './document-ir';
import { assembleMarkdownToDocx } from './handlers/docx-from-markdown';
import { DOCUMENT_IR_WRITER_RULES, withDocumentIrGuardrails } from '../providers/text/official-text-rules';

const HARBOR_IR = {
  version: 2 as const,
  title: 'Harbor Loom 秋季快閃提案',
  locale: 'zh-TW' as const,
  dropped: ['美股大漲', '咖啡詩', '50萬下載'],
  unknowns: [],
  blocks: [
    { kind: 'heading' as const, level: 2 as const, text: '執行摘要' },
    {
      kind: 'paragraph' as const,
      text: 'Harbor Loom（台北松山）規劃 2026 秋季快閃店，預算區間 18–28 萬台幣，時程 8 週。',
    },
    { kind: 'heading' as const, level: 2 as const, text: '機會' },
    { kind: 'paragraph' as const, text: '松山在地手織家居客群。' },
    { kind: 'heading' as const, level: 2 as const, text: '方案' },
    { kind: 'paragraph' as const, text: '快閃展示與體驗工坊。' },
    { kind: 'heading' as const, level: 2 as const, text: '時程' },
    { kind: 'paragraph' as const, text: '共 8 週。' },
    { kind: 'heading' as const, level: 2 as const, text: '下一步' },
    { kind: 'list' as const, ordered: false, items: ['確認場地', '確認預算上限'] },
  ],
};

describe('document-ir', () => {
  it('parses DocumentIR JSON and rejects invented metrics in fixture content', () => {
    const ir = parseDocumentIR(HARBOR_IR);
    expect(ir).not.toBeNull();
    expect(ir!.dropped).toEqual(expect.arrayContaining(['咖啡詩', '美股大漲', '50萬下載']));
    const md = irToMarkdown(ir!);
    expect(md).toContain('18–28 萬');
    expect(md).toContain('8 週');
    expect(md).toContain('松山');
    expect(md).not.toContain('50 萬下載');
    expect(md).not.toMatch(/咖啡.*詩|美股/);
  });

  it('extractJsonObject strips fences', () => {
    const raw = '```json\n' + JSON.stringify(HARBOR_IR) + '\n```';
    const obj = extractJsonObject(raw);
    expect(parseDocumentIR(obj)).not.toBeNull();
  });

  it('falls back to markdown when JSON is broken', () => {
    const broken = '{not-json\n# Harbor Loom\n\n## 執行摘要\n\n預算 18–28 萬台幣，時程 8 週，地點松山。\n';
    const resolved = resolveWriterDocument(broken, { title: 'Harbor Loom', locale: 'zh-TW' });
    expect(resolved.source).toBe('markdown_fallback');
    expect(resolved.warning).toBe('WRITER_IR_PARSE_FALLBACK');
    const bytes = assembleMarkdownToDocx(manifestFromDocumentIR(resolved.ir));
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('word/styles.xml');
    expect(text).toContain('18–28');
  });

  it('official DocumentIR guardrails forbid inventing metrics', () => {
    expect(DOCUMENT_IR_WRITER_RULES).toMatch(/never invent/i);
    expect(DOCUMENT_IR_WRITER_RULES).toContain('dropped');
    const wrapped = withDocumentIrGuardrails('Write a proposal.');
    expect(wrapped).toContain('Never invent downloads');
    expect(wrapped).not.toMatch(/Invent plausible/);
  });

  it('extracts a real title from H2 markdown and infers zh-TW', () => {
    const ir = markdownToDocumentIR('## 台北電動車充電站布局\n\n使用體驗。');
    expect(ir.title).toBe('台北電動車充電站布局');
    expect(ir.locale).toBe('zh-TW');
  });
});
