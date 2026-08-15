/**
 * Tests for CJK font handling and markdown sanitization in PDF generation.
 */
import { describe, expect, it } from 'vitest';
import { assembleMarkdownToPdf, assembleMarkdownToPdfAsync } from './pdf-from-markdown';
import { assembleManifestToPdf } from './pdf-illustrated';
import {
  sanitizeMarkdownForPdf,
  extractCleanTitle,
  resolvePdfTitle,
  isGenericPdfTitle,
} from './pdf-markdown-sanitize';
import {
  splitTextRuns,
  textToUtf16BeHex,
  hasCjkCharacters,
  normalizePdfDrawText,
} from './pdf-cjk-font';
import {
  loadCjkFont,
  getBundledCjkFont,
  requireCjkFontData,
  CjkFontUnavailableError,
  CJK_FONT_R2_KEY,
  parseTtfCmap,
  buildCidToGidMapBytes,
  gidFromCidToGidMap,
  REPORT_CJK_EXTRA_CODEPOINTS,
  fontCoversReportExtras,
} from './pdf-font-loader';
import { inflateSync } from 'node:zlib';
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

  it('bundled 4808 cmap GID for 台 is not Unicode-as-GID 21488', () => {
    const bundled = getBundledCjkFont();
    expect(bundled).not.toBeNull();
    const cmap = parseTtfCmap(bundled!);
    const gid = cmap.get(0x53f0);
    expect(gid).toBeGreaterThan(0);
    expect(gid).not.toBe(0x53f0);
    expect(gid).not.toBe(21488);
    const table = buildCidToGidMapBytes(cmap);
    expect(gidFromCidToGidMap(table, 0x53f0)).toBe(gid);
    expect(gidFromCidToGidMap(table, 0x53f0)).not.toBe(21488);
  });
});

function readEmbeddedCidToGidMap(pdf: Uint8Array): Uint8Array | null {
  const raw = new TextDecoder('latin1').decode(pdf);
  const ref = raw.match(/\/CIDToGIDMap\s+(\d+)\s+0\s+R/);
  if (!ref) return null;
  const header = `${ref[1]} 0 obj\n`;
  const objStart = raw.indexOf(header);
  if (objStart < 0) return null;
  const streamAt = raw.indexOf('stream\n', objStart);
  if (streamAt < 0) return null;
  const start = streamAt + 'stream\n'.length;
  const end = raw.indexOf('\nendstream', start);
  if (end < 0) return null;
  return inflateSync(pdf.subarray(start, end));
}

/**
 * Extract page text via ToUnicode + content-stream Tj (Unicode-as-CID).
 */
function extractPdfTextViaToUnicode(pdf: Uint8Array): string {
  const raw = new TextDecoder('latin1').decode(pdf);
  const cmap = new Map<number, string>();
  const cmapBlocks = raw.match(/begincmap[\s\S]*?endcmap/g) ?? [];
  for (const block of cmapBlocks) {
    const re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(block))) {
      const cid = parseInt(m[1]!, 16);
      const uniHex = m[2]!;
      let s = '';
      for (let i = 0; i < uniHex.length; i += 4) {
        s += String.fromCharCode(parseInt(uniHex.slice(i, i + 4), 16));
      }
      cmap.set(cid, s);
    }
  }

  const texts: string[] = [];
  const streams = raw.match(/stream\r?\nBT[\s\S]*?ET\r?\nendstream/g) ?? [];
  for (const stream of streams) {
    const hexRe = /<([0-9A-Fa-f]+)>\s*Tj/g;
    let m: RegExpExecArray | null;
    while ((m = hexRe.exec(stream))) {
      const hex = m[1]!;
      for (let i = 0; i < hex.length; i += 4) {
        const cid = parseInt(hex.slice(i, i + 4), 16);
        texts.push(cmap.get(cid) ?? '');
      }
    }
    const litRe = /\(((?:\\.|[^\\)])*)\)\s*Tj/g;
    while ((m = litRe.exec(stream))) {
      texts.push(m[1]!.replace(/\\([()\\])/g, '$1'));
    }
  }
  return texts.join('');
}

function contentStreamHex(pdf: Uint8Array): string {
  const raw = new TextDecoder('latin1').decode(pdf);
  return (raw.match(/stream\r?\nBT[\s\S]*?ET\r?\nendstream/g) ?? []).join('\n');
}

describe('pdf-markdown-sanitize', () => {
  it('removes horizontal rules', () => {
    const input = `# Title\n\n---\n\nContent here\n\n---\n\nMore content`;
    const result = sanitizeMarkdownForPdf(input);
    expect(result).not.toContain('---');
    expect(result).toContain('Title');
    expect(result).toContain('Content here');
  });

  it('rewrites pipe tables without literal pipe characters', () => {
    const input = `| Header | Header |\n|:---|:---:|\n| Cell | Cell |`;
    const result = sanitizeMarkdownForPdf(input);
    expect(result).not.toContain(':---');
    expect(result).not.toContain('|');
    expect(result).toContain('Header');
    expect(result).toContain('Cell');
  });

  it('normalizePdfDrawText maps en-dash to hyphen', () => {
    expect(normalizePdfDrawText('2024–2026')).toBe('2024-2026');
    expect(normalizePdfDrawText('2024–2026')).not.toContain('\u2013');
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

  it('uses first real content line when writer emits no heading', () => {
    const md = '研究角色：中級文員\n\n遠距工作的晨間儀式是固定起床、伸展、再開電腦。';
    expect(extractCleanTitle(md)).toBe('遠距工作的晨間儀式是固定起床、伸展、再開電腦。');
    expect(extractCleanTitle(md)).not.toBe('Document');
  });

  it('ignores generic Document / manifest placeholder when body has text', () => {
    expect(isGenericPdfTitle('Document')).toBe(true);
    expect(isGenericPdfTitle('文件')).toBe(true);
    expect(isGenericPdfTitle('My Document')).toBe(false);
    const title = resolvePdfTitle(
      'Document',
      '遠距工作的晨間儀式\n\n固定起床時間、十五分鐘伸展。',
    );
    expect(title).toBe('遠距工作的晨間儀式');
    expect(title).not.toBe('Document');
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
    // CJK must embed a real font file (bundled 4808 subset if R2 empty)
    expect(latin).toContain('/FontFile2');
    expect(latin).not.toContain('/Title (Document)');
  });

  it('never ships Info title Document when body has zh-TW text and no heading', () => {
    const markdown = '研究角色：中級文員\n\n遠距工作的晨間儀式是固定起床再開電腦。';
    const pdf = assembleMarkdownToPdf(markdown, { title: 'Document', locale: 'zh-TW' });
    const latin = new TextDecoder('latin1').decode(pdf);
    expect(latin).not.toContain('/Title (Document)');
    expect(latin).toContain('/Title <FEFF');
    expect(latin).toContain('/FontFile2');
    // Footer uses CJK font (F2), not Helvetica literals of "?"
    expect(latin).not.toMatch(/\(Document\)\s*Tj/);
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

describe('pdf font embedding', () => {
  it('embeds FontFile2 when font data is provided (async version)', async () => {
    // Create a minimal TTF-like structure for testing
    // This won't render but will test the embedding code path
    const fakeTtf = new Uint8Array(256);
    // TTF header
    fakeTtf[0] = 0x00; fakeTtf[1] = 0x01; fakeTtf[2] = 0x00; fakeTtf[3] = 0x00;
    // numTables = 2
    fakeTtf[4] = 0x00; fakeTtf[5] = 0x02;
    // searchRange, entrySelector, rangeShift
    fakeTtf[6] = 0x00; fakeTtf[7] = 0x20;
    fakeTtf[8] = 0x00; fakeTtf[9] = 0x01;
    fakeTtf[10] = 0x00; fakeTtf[11] = 0x00;
    // Table entry 1: head
    fakeTtf[12] = 0x68; fakeTtf[13] = 0x65; fakeTtf[14] = 0x61; fakeTtf[15] = 0x64; // 'head'
    fakeTtf[16] = 0x00; fakeTtf[17] = 0x00; fakeTtf[18] = 0x00; fakeTtf[19] = 0x00; // checksum
    fakeTtf[20] = 0x00; fakeTtf[21] = 0x00; fakeTtf[22] = 0x00; fakeTtf[23] = 0x40; // offset 64
    fakeTtf[24] = 0x00; fakeTtf[25] = 0x00; fakeTtf[26] = 0x00; fakeTtf[27] = 0x36; // length 54
    // Table entry 2: hhea
    fakeTtf[28] = 0x68; fakeTtf[29] = 0x68; fakeTtf[30] = 0x65; fakeTtf[31] = 0x61; // 'hhea'
    fakeTtf[32] = 0x00; fakeTtf[33] = 0x00; fakeTtf[34] = 0x00; fakeTtf[35] = 0x00;
    fakeTtf[36] = 0x00; fakeTtf[37] = 0x00; fakeTtf[38] = 0x00; fakeTtf[39] = 0x80; // offset 128
    fakeTtf[40] = 0x00; fakeTtf[41] = 0x00; fakeTtf[42] = 0x00; fakeTtf[43] = 0x24; // length 36
    // head table data at offset 64
    // unitsPerEm at offset 18 (64+18=82)
    fakeTtf[82] = 0x03; fakeTtf[83] = 0xE8; // 1000
    // bbox at offset 36 (64+36=100)
    fakeTtf[100] = 0xFF; fakeTtf[101] = 0x38; // xMin = -200
    fakeTtf[102] = 0xFF; fakeTtf[103] = 0x38; // yMin = -200
    fakeTtf[104] = 0x04; fakeTtf[105] = 0xB0; // xMax = 1200
    fakeTtf[106] = 0x03; fakeTtf[107] = 0xE8; // yMax = 1000
    // hhea table data at offset 128
    // ascent at offset 4 (128+4=132)
    fakeTtf[132] = 0x03; fakeTtf[133] = 0x70; // 880
    // descent at offset 6 (128+6=134)
    fakeTtf[134] = 0xFF; fakeTtf[135] = 0x88; // -120

    const markdown = '# 測試文件\n\n這是嵌入字型測試。';
    const pdf = await assembleMarkdownToPdfAsync(markdown, {
      locale: 'zh-TW',
      cjkFontData: fakeTtf,
    });

    const latin = new TextDecoder('latin1').decode(pdf);
    // Should have FontFile2 reference in FontDescriptor
    expect(latin).toContain('/FontFile2');
    // Should have FlateDecode filter for compressed font
    expect(latin).toContain('/Filter /FlateDecode');
    // Should have Identity-H encoding
    expect(latin).toContain('/Encoding /Identity-H');
  });

  it('embeds bundled 4808 subset when no cjkFontData / R2 is empty', () => {
    const bundled = getBundledCjkFont();
    expect(bundled).not.toBeNull();
    expect(bundled!.byteLength).toBeGreaterThan(1000);

    const markdown = '# 測試文件\n\n這是內建字型測試。';
    const pdf = assembleMarkdownToPdf(markdown, { locale: 'zh-TW' });

    const latin = new TextDecoder('latin1').decode(pdf);
    expect(latin).toContain('/Encoding /Identity-H');
    expect(latin).toContain('/FontDescriptor');
    expect(latin).toContain('/FontFile2');
  });

  it('maps CID U+53F0 to the font GID, not Identity GID 21488', () => {
    const bundled = getBundledCjkFont();
    expect(bundled).not.toBeNull();
    const cmap = parseTtfCmap(bundled!);
    const realGid = cmap.get(0x53f0);
    expect(realGid).toBeGreaterThan(0);
    expect(realGid).not.toBe(21488);

    const markdown = '# 台北充電\n\n台北公共充電站研究。';
    const pdf = assembleMarkdownToPdf(markdown, {
      locale: 'zh-TW',
      cjkFontData: bundled!,
    });

    const latin = new TextDecoder('latin1').decode(pdf);
    expect(latin).toContain('/FontFile2');
    expect(latin).toMatch(/\/CIDToGIDMap\s+\d+\s+0\s+R/);
    expect(latin).not.toMatch(/\/CIDToGIDMap\s+\/Identity/);

    const streams = contentStreamHex(pdf);
    expect(streams).toMatch(/<53F0/);

    const table = readEmbeddedCidToGidMap(pdf);
    expect(table).not.toBeNull();
    const mapped = gidFromCidToGidMap(table!, 0x53f0);
    expect(mapped).toBe(realGid);
    expect(mapped).not.toBe(21488);

    const extracted = extractPdfTextViaToUnicode(pdf);
    expect(extracted.includes('台北') || extracted.includes('充電')).toBe(true);
    expect(extracted).not.toContain('QOQ');
  });

  it('CIDToGIDMap has real GIDs for zh-TW report extras (個 / fullwidth / quotes)', () => {
    const bundled = getBundledCjkFont();
    expect(bundled).not.toBeNull();
    expect(fontCoversReportExtras(bundled!)).toBe(true);

    const cmap = parseTtfCmap(bundled!);
    const table = buildCidToGidMapBytes(cmap);
    expect(REPORT_CJK_EXTRA_CODEPOINTS.length).toBeGreaterThan(10);
    for (const cp of REPORT_CJK_EXTRA_CODEPOINTS) {
      const gid = gidFromCidToGidMap(table, cp);
      expect(gid, `U+${cp.toString(16).toUpperCase()} must not be .notdef`).toBeGreaterThan(0);
      expect(gid).toBe(cmap.get(cp));
    }

    const markdown = '# 台北（2024）：「充電」個數…100％\n\n共 ３ 個站。';
    const pdf = assembleMarkdownToPdf(markdown, {
      locale: 'zh-TW',
      cjkFontData: bundled!,
    });
    const embedded = readEmbeddedCidToGidMap(pdf);
    expect(embedded).not.toBeNull();
    expect(gidFromCidToGidMap(embedded!, 0x500b)).toBeGreaterThan(0);
    expect(gidFromCidToGidMap(embedded!, 0xff05)).toBeGreaterThan(0);
    expect(gidFromCidToGidMap(embedded!, 0x2014)).toBeGreaterThan(0);
    expect(gidFromCidToGidMap(embedded!, 0x994b)).toBeGreaterThan(0);
    expect(gidFromCidToGidMap(embedded!, 0x2013)).toBeGreaterThan(0);
  });

  it('饋 U+994B has a real GID in the bundled subset CIDToGIDMap', () => {
    const bundled = getBundledCjkFont();
    expect(bundled).not.toBeNull();
    const cmap = parseTtfCmap(bundled!);
    const gid = cmap.get(0x994b) ?? 0;
    expect(gid).toBeGreaterThan(0);
    expect(gidFromCidToGidMap(buildCidToGidMapBytes(cmap), 0x994b)).toBe(gid);

    const pdf = assembleMarkdownToPdf('# 電力饋線\n\n電力饋線容量不足。', {
      locale: 'zh-TW',
      cjkFontData: bundled!,
    });
    const table = readEmbeddedCidToGidMap(pdf);
    expect(table).not.toBeNull();
    expect(gidFromCidToGidMap(table!, 0x994b)).toBeGreaterThan(0);
    const extracted = extractPdfTextViaToUnicode(pdf);
    expect(extracted).toContain('饋');
  });

  it('year range stays readable (not 20242026) when title uses en-dash', () => {
    const bundled = getBundledCjkFont();
    const markdown = '# 台北公共充電站研究（2024–2026）：布局\n\n內文。';
    const pdf = assembleMarkdownToPdf(markdown, {
      locale: 'zh-TW',
      title: '台北公共充電站研究（2024–2026）：布局與使用體驗',
      cjkFontData: bundled!,
    });
    const extracted = extractPdfTextViaToUnicode(pdf);
    expect(extracted).toContain('2024');
    expect(extracted).toContain('2026');
    expect(extracted).not.toContain('20242026');
    expect(extracted).toMatch(/2024\s*[-–—]\s*2026/);
  });

  it('markdown pipe table does not leak | into extracted page text', () => {
    const bundled = getBundledCjkFont();
    const markdown = `# 站點\n\n| 站名 | 容量 |\n|:---|---:|\n| 台北站 | 120 |\n| 饋線A | 80 |\n`;
    const pdf = assembleMarkdownToPdf(markdown, {
      locale: 'zh-TW',
      cjkFontData: bundled!,
    });
    const extracted = extractPdfTextViaToUnicode(pdf);
    expect(extracted).toContain('站名');
    expect(extracted).toContain('台北站');
    expect(extracted).not.toContain('|');
  });

  it('loadCjkFont uses bundled fallback when R2 is missing or empty', async () => {
    expect(CJK_FONT_R2_KEY).toBe('fonts/NotoSansTC-4808-subset.ttf');

    const missing: R2Bucket = {
      get: async () => null,
    } as unknown as R2Bucket;
    const fromMissing = await loadCjkFont(missing);
    expect(fromMissing.source).toBe('bundled');
    expect(fromMissing.data.byteLength).toBeGreaterThan(1000);

    const empty: R2Bucket = {
      get: async () => ({ arrayBuffer: async () => new ArrayBuffer(0) }),
    } as unknown as R2Bucket;
    const fromEmpty = await loadCjkFont(empty);
    expect(fromEmpty.source).toBe('bundled');
    expect(fromEmpty.data.byteLength).toBeGreaterThan(1000);

    expect(() => requireCjkFontData(new Uint8Array(0))).not.toThrow(CjkFontUnavailableError);
    expect(requireCjkFontData(new Uint8Array(0)).byteLength).toBeGreaterThan(1000);
  });

  it('loadCjkFont falls back to bundled when R2 font misses report extras', async () => {
    const thinLike = new Uint8Array(2048);
    thinLike[0] = 0x00;
    thinLike[1] = 0x01;
    thinLike[2] = 0x00;
    thinLike[3] = 0x00;
    const incomplete: R2Bucket = {
      get: async () => ({ arrayBuffer: async () => thinLike.buffer }),
    } as unknown as R2Bucket;
    const loaded = await loadCjkFont(incomplete);
    expect(loaded.source).toBe('bundled');
    expect(fontCoversReportExtras(loaded.data)).toBe(true);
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
