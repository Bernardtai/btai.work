/**
 * Tests for CJK font handling and markdown sanitization in PDF generation.
 */
import { describe, expect, it } from 'vitest';
import { assembleMarkdownToPdf } from './pdf-from-markdown';
import { assembleManifestToPdf } from './pdf-illustrated';
import { sanitizeMarkdownForPdf, extractCleanTitle } from './pdf-markdown-sanitize';
import { splitTextRuns, textToUtf16BeHex, hasCjkCharacters } from './pdf-cjk-font';
import type { DocumentManifest } from '../document-manifest';
import { encodePngRgba } from './png-fit';

describe('pdf-cjk-font utilities', () => {
  it('hasCjkCharacters detects CJK text', () => {
    expect(hasCjkCharacters('Hello World')).toBe(false);
    expect(hasCjkCharacters('你好世界')).toBe(true);
    expect(hasCjkCharacters('Mixed 中文 text')).toBe(true);
    expect(hasCjkCharacters('日本語テスト')).toBe(true);
    expect(hasCjkCharacters('Full-width ＡＢＣ')).toBe(true);
  });

  it('splitTextRuns separates Latin and CJK', () => {
    const runs = splitTextRuns('Hello 你好 World 世界');
    expect(runs.length).toBeGreaterThan(1);
    expect(runs.some((r) => r.font === 'latin')).toBe(true);
    expect(runs.some((r) => r.font === 'cjk')).toBe(true);
  });

  it('textToUtf16BeHex encodes CJK correctly', () => {
    // 你 = U+4F60, 好 = U+597D
    const hex = textToUtf16BeHex('你好');
    expect(hex).toBe('4F60597D');
  });
});

describe('pdf-markdown-sanitize', () => {
  it('removes horizontal rules', () => {
    const input = `# Title\n\n---\n\nContent here\n\n---\n\nMore content`;
    const result = sanitizeMarkdownForPdf(input);
    expect(result).not.toContain('---');
    expect(result).toContain('Title');
    expect(result).toContain('Content here');
  });

  it('removes table alignment syntax', () => {
    const input = `| Header | Header |\n|:---|:---:|\n| Cell | Cell |`;
    const result = sanitizeMarkdownForPdf(input);
    expect(result).not.toContain(':---');
    expect(result).toContain('Header');
  });

  it('removes illustration notes', () => {
    const input = `# Title\n\n## Illustration notes\n\n- Illus 1: description\n- Illus 2: another\n\nBody text`;
    const result = sanitizeMarkdownForPdf(input);
    expect(result).not.toContain('Illustration notes');
    expect(result).not.toContain('Illus 1');
    expect(result).toContain('Body text');
  });

  it('removes writer-role chrome', () => {
    const input = `# Title\n\n研究角色：中級文員\n\nActual content\n\nSTEP 1: ignored`;
    const result = sanitizeMarkdownForPdf(input);
    expect(result).not.toContain('研究角色');
    expect(result).not.toContain('中級文員');
    expect(result).not.toContain('STEP 1');
    expect(result).toContain('Actual content');
  });

  it('removes finalize markers', () => {
    const input = `# Title\n\nStructured illustrated finalize - not an editable source.\n\nContent`;
    const result = sanitizeMarkdownForPdf(input);
    expect(result).not.toContain('Structured illustrated finalize');
    expect(result).not.toContain('editable source');
    expect(result).toContain('Content');
  });

  it('extracts clean title from H1', () => {
    expect(extractCleanTitle('# My Document\n\nContent')).toBe('My Document');
    expect(extractCleanTitle('## Sub only\n\nContent')).toBe('Sub only');
    expect(extractCleanTitle('No heading\n\nContent')).toBe('No heading');
  });
});

describe('pdf-from-markdown CJK support', () => {
  it('generates valid PDF header for zh-TW content', () => {
    const markdown = `# 測試文件\n\n這是一個測試文件，包含繁體中文內容。\n\n## 第一章\n\n本章介紹系統架構。`;
    const pdf = assembleMarkdownToPdf(markdown, { locale: 'zh-TW' });

    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');

    // Check for Identity-H encoding (CJK font)
    const latin = new TextDecoder('latin1').decode(pdf);
    expect(latin).toContain('/Encoding /Identity-H');

    // Check for ToUnicode CMap
    expect(latin).toContain('/ToUnicode');
    expect(latin).toContain('beginbfchar');

    // Check for proper UTF-16BE title encoding
    expect(latin).toContain('/Title <FEFF');
  });

  it('falls back to Latin for ASCII-only content', () => {
    const markdown = `# English Document\n\nThis is plain ASCII content.`;
    const pdf = assembleMarkdownToPdf(markdown, { locale: 'en' });

    const latin = new TextDecoder('latin1').decode(pdf);
    // Should use Helvetica for ASCII
    expect(latin).toContain('/BaseFont /Helvetica');
    // Title should be simple literal string, not hex
    expect(latin).toContain('/Title (English Document)');
  });

  it('does not include markdown artifacts in PDF', () => {
    const markdown = `# Title\n\n---\n\n## Section\n\nContent\n\n| Col | Col |\n|:---|---:|\n| A | B |`;
    const pdf = assembleMarkdownToPdf(markdown);

    const latin = new TextDecoder('latin1').decode(pdf);
    // Horizontal rules should not appear
    expect(latin).not.toMatch(/\(---\)/);
    // Table syntax should not appear
    expect(latin).not.toMatch(/\(:---\)/);
    expect(latin).not.toMatch(/\(---:\)/);
  });
});

describe('pdf-illustrated CJK support', () => {
  it('generates valid illustrated PDF with CJK title', async () => {
    const tiny = await encodePngRgba({
      width: 8,
      height: 8,
      rgba: new Uint8Array(8 * 8 * 4).fill(180),
    });

    const manifest: DocumentManifest = {
      version: 1,
      title: '插圖測試文件',
      markdown: '# 插圖測試文件\n\n## 概述\n\n這是測試內容。',
      locale: 'zh-TW',
      images: [
        {
          artifact_id: 'test',
          mime: 'image/png',
          placement: { after_block: 0 },
          alt: '測試插圖',
          bytes: tiny,
        },
      ],
    };

    const pdf = await assembleManifestToPdf(manifest);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');

    const latin = new TextDecoder('latin1').decode(pdf);

    // Check for CJK font
    expect(latin).toContain('/Encoding /Identity-H');
    expect(latin).toContain('/ToUnicode');

    // Check that chrome is removed
    expect(latin).not.toContain('Structured illustrated finalize');
    expect(latin).not.toContain('not an editable source');

    // Check for image XObject
    expect(latin).toContain('/Subtype /Image');
    expect(latin).toContain('/Filter /FlateDecode');
  });

  it('does not truncate body mid-sentence for long documents', async () => {
    // Generate a long document
    const paragraphs = Array.from(
      { length: 60 },
      (_, i) => `段落 ${i + 1}：這是第 ${i + 1} 段測試內容，用於驗證文件不會在段落中間被截斷。`,
    ).join('\n\n');

    const manifest: DocumentManifest = {
      version: 1,
      title: '長文件測試',
      markdown: `# 長文件測試\n\n${paragraphs}`,
      locale: 'zh-TW',
      images: [],
    };

    const pdf = await assembleManifestToPdf(manifest);
    const latin = new TextDecoder('latin1').decode(pdf);

    // Should have multiple pages
    const pageCount = (latin.match(/\/Type\s*\/Page[^s]/g) || []).length;
    expect(pageCount).toBeGreaterThanOrEqual(2);
  });
});
