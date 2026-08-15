import { describe, expect, it } from 'vitest';
import { deflateSync } from 'node:zlib';
import { assembleMarkdownToPdf } from '../skills/handlers/pdf-from-markdown';
import { getBundledCjkFont } from '../skills/handlers/pdf-font-loader';
import { textToUtf16BeHex } from '../skills/handlers/pdf-cjk-font';
import { extractAssemblerPdfText, evaluateShortReportFloorFromPdf } from './assembler-pdf-text';
import { evaluateShortReportFloor, pdfPageCount } from './document-report-floor';

const STUB = `# 標題

兩段話就結束。這不是標準短篇研究報告。
`;

const STANDARD = `# btai.work 研究流程

## 目錄

1. 摘要
2. 研究員角色
3. 文員角色
4. 文件組裝

## 摘要

本報告說明研究員如何把證據交給文員，再由文件組裝員做成可讀的繁中 PDF。重點是結構完整，而不是兩頁 stub。

## 研究員角色

研究員先整理範圍、證據與假設，並交出足以支撐後續撰寫的大綱。每章都要有可核對的論點，而不是只有標題。

## 文員角色

文員依大綱寫成結構化 Markdown，包含目錄與摘要，並用實質段落展開各章，避免用裝飾線或模型名稱充篇幅。

## 文件組裝

組裝員只做確定性排版，不改寫正文。輸出必須是真實 PDF，且繁中可讀，讓讀者能從頭到尾核對章節。
`;

describe('evaluateShortReportFloor', () => {
  it('rejects a two-page stub', () => {
    const r = evaluateShortReportFloor(STUB);
    expect(r.ok).toBe(false);
    expect(r.reasons.join(' ')).toMatch(/目錄|摘要|body sections/);
  });

  it('accepts title + TOC + abstract + three prose sections', () => {
    const r = evaluateShortReportFloor(STANDARD);
    expect(r.ok).toBe(true);
    expect(r.hasTitle).toBe(true);
    expect(r.hasToc).toBe(true);
    expect(r.hasAbstract).toBe(true);
    expect(r.bodySectionCount).toBeGreaterThanOrEqual(3);
  });

  it('rejects chrome padding and model leaks', () => {
    const padded = `${STANDARD}\n\n---\n---\n---\nWritten by glm-4.7-flash\n`;
    const r = evaluateShortReportFloor(padded);
    expect(r.ok).toBe(false);
    expect(r.chromePadding).toBe(true);
    expect(r.modelLeak).toBe(true);
  });

  it('scores pdftotext-like 繁中 (一–五) without markdown #', () => {
    const plain = [
      'btai.work 如何把研究做成可讀的繁中 PDF',
      '目錄',
      '一、摘要',
      '二、研究員',
      '三、文員',
      '四、組裝員',
      '五、驗收',
      '摘要',
      '本報告說明研究員如何把證據交給文員，再由文件組裝員做成可讀的繁中 PDF。重點是結構完整，而不是兩頁 stub。',
      '一、研究員角色',
      '研究員先整理範圍、證據與假設，並交出足以支撐後續撰寫的大綱。每章都要有可核對的論點，而不是只有標題。',
      '二、文員角色',
      '文員依大綱寫成結構化正文，包含目錄與摘要，並用實質段落展開各章，避免用裝飾線或模型名稱充篇幅。',
      '三、文件組裝',
      '組裝員只做確定性排版，不改寫正文。輸出必須是真實 PDF，且繁中可讀，讓讀者能從頭到尾核對章節。',
      '四、驗收標準',
      '下限是標題、目錄、摘要與至少三個有段落的正文篇章，而不是兩頁裝飾線或讀不到繁中的探針。',
      '五、結論',
      '繁中使用者不該被一個讀不到 Identity-H 的探針誤判成產品失敗，這不是標準該被削弱。',
    ].join('\n');
    const r = evaluateShortReportFloor(plain);
    expect(r.hasTitle).toBe(true);
    expect(r.hasToc).toBe(true);
    expect(r.hasAbstract).toBe(true);
    expect(r.bodySectionCount).toBeGreaterThanOrEqual(3);
    expect(r.ok).toBe(true);
  });
});

describe('pdfPageCount', () => {
  it('reads /Type /Pages /Count', () => {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Pages /Kids [2 0 R] /Count 4 >> endobj\n', 'latin1');
    expect(pdfPageCount(pdf)).toBe(4);
  });
});

const CJK_NUMBERED = `# btai.work 研究流程

## 目錄

1. 摘要
2. 一、研究員角色
3. 二、文員角色
4. 三、文件組裝
5. 四、驗收
6. 五、結論

## 摘要

本報告說明研究員如何把證據交給文員，再由文件組裝員做成可讀的繁中 PDF。重點是結構完整，而不是兩頁 stub。

## 一、研究員角色

研究員先整理範圍、證據與假設，並交出足以支撐後續撰寫的大綱。每章都要有可核對的論點，而不是只有標題。

## 二、文員角色

文員依大綱寫成結構化 Markdown，包含目錄與摘要，並用實質段落展開各章，避免用裝飾線或模型名稱充篇幅。

## 三、文件組裝

組裝員只做確定性排版，不改寫正文。輸出必須是真實 PDF，且繁中可讀，讓讀者能從頭到尾核對章節。

## 四、驗收標準

下限是標題、目錄、摘要與至少三個有段落的正文篇章。探針必須讀得到 Identity-H 繁中。

## 五、結論

壓縮 CJK 流不是產品失敗；讀不到 繁中 的探針不能閘 compose_document。
`;

function buildToUnicode(text: string): string {
  const chars = [...new Set(text)].filter((c) => (c.codePointAt(0) ?? 0) > 127);
  const entries = chars.map((c) => {
    const hex = (c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0');
    return `<${hex}> <${hex}>`;
  });
  return [
    'begincmap',
    `${entries.length} beginbfchar`,
    ...entries,
    'endbfchar',
    'endcmap',
  ].join('\n');
}

/** Minimal Identity-H PDF with FlateDecode content + ToUnicode (Cycle-4 class). */
function buildCompressedCjkReportPdf(): Uint8Array {
  const title = 'btai.work 研究流程';
  const lines: Array<{ size: number; text: string }> = [
    { size: 22, text: title },
    { size: 16, text: '目錄' },
    { size: 16, text: '摘要' },
    { size: 11, text: '本報告說明研究員如何把證據交給文員，再由文件組裝員做成可讀的繁中 PDF。重點是結構完整，而不是兩頁 stub。' },
    { size: 16, text: '一、研究員角色' },
    { size: 11, text: '研究員先整理範圍、證據與假設，並交出足以支撐後續撰寫的大綱。每章都要有可核對的論點，而不是只有標題。' },
    { size: 16, text: '二、文員角色' },
    { size: 11, text: '文員依大綱寫成結構化正文，包含目錄與摘要，並用實質段落展開各章，避免用裝飾線或模型名稱充篇幅。' },
    { size: 16, text: '三、文件組裝' },
    { size: 11, text: '組裝員只做確定性排版，不改寫正文。輸出必須是真實 PDF，且繁中可讀，讓讀者能從頭到尾核對章節。' },
  ];
  const allText = lines.map((l) => l.text).join('');
  const ops = ['BT'];
  let y = 800;
  for (const line of lines) {
    ops.push(`/F2 ${line.size} Tf`);
    ops.push(`1 0 0 1 56 ${y} Tm`);
    ops.push(`<${textToUtf16BeHex(line.text)}> Tj`);
    y -= line.size + 8;
  }
  ops.push('ET');
  const content = ops.join('\n');
  const compressed = deflateSync(Buffer.from(content, 'utf8'));
  const cmap = buildToUnicode(allText);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F2 5 0 R >> >> >>',
    `<< /Length ${compressed.byteLength} /Filter /FlateDecode >>`,
    '<< /Type /Font /Subtype /Type0 /BaseFont /NotoSansTC /Encoding /Identity-H /ToUnicode 6 0 R >>',
    `<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`,
  ];
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets = [0];
  let offset = 0;
  const push = (s: string | Uint8Array) => {
    const b = typeof s === 'string' ? encoder.encode(s) : s;
    chunks.push(b);
    offset += b.byteLength;
  };
  push('%PDF-1.4\n');
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(offset);
    const n = i + 1;
    if (n === 4) {
      push(`${n} 0 obj\n${objects[i]}\nstream\n`);
      push(compressed);
      push('\nendstream\nendobj\n');
    } else {
      push(`${n} 0 obj\n${objects[i]}\nendobj\n`);
    }
  }
  const xref = offset;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= objects.length; i += 1) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out;
}

describe('evaluateShortReportFloorFromPdf', () => {
  it('scores a CJK-embedded assembler PDF as title/toc/abstract/body, not zeros', () => {
    const font = getBundledCjkFont();
    expect(font).not.toBeNull();
    const pdf = assembleMarkdownToPdf(STANDARD, { locale: 'zh-TW', cjkFontData: font! });
    const latin = new TextDecoder('latin1').decode(pdf);
    expect(latin.startsWith('%PDF')).toBe(true);
    expect(latin).toContain('/Encoding /Identity-H');
    expect(latin).toContain('/FontFile2');
    expect(latin).toContain('/Filter /FlateDecode');

    const utf8 = new TextDecoder('utf8').decode(pdf);
    expect(utf8).not.toMatch(/目錄/);
    expect(utf8).not.toMatch(/摘要/);
    const rawBytes = evaluateShortReportFloor(utf8);
    expect(rawBytes.ok).toBe(false);
    expect(rawBytes.hasToc && rawBytes.hasAbstract && rawBytes.bodySectionCount >= 3).toBe(false);

    const extracted = extractAssemblerPdfText(pdf);
    expect(extracted).toMatch(/目錄/);
    expect(extracted).toMatch(/摘要/);
    expect(extracted).toMatch(/研究員/);

    const floor = evaluateShortReportFloorFromPdf(pdf);
    expect(floor.hasTitle).toBe(true);
    expect(floor.hasToc).toBe(true);
    expect(floor.hasAbstract).toBe(true);
    expect(floor.bodySectionCount).toBeGreaterThanOrEqual(3);
    expect(floor.ok).toBe(true);
  });

  it('reads FlateDecode Identity-H content via ToUnicode (compressed-CJK fixture)', () => {
    const pdf = buildCompressedCjkReportPdf();
    const latin = new TextDecoder('latin1').decode(pdf);
    expect(latin).toContain('/Filter /FlateDecode');
    expect(latin).toContain('/Encoding /Identity-H');
    expect(latin).not.toContain('目錄');
    expect(latin).not.toContain('摘要');

    const rawBytes = evaluateShortReportFloor(new TextDecoder('utf8').decode(pdf));
    expect(rawBytes.ok).toBe(false);
    expect(rawBytes.hasToc && rawBytes.hasAbstract && rawBytes.bodySectionCount >= 3).toBe(false);

    const floor = evaluateShortReportFloorFromPdf(pdf);
    expect(floor.hasTitle).toBe(true);
    expect(floor.hasToc).toBe(true);
    expect(floor.hasAbstract).toBe(true);
    expect(floor.bodySectionCount).toBeGreaterThanOrEqual(3);
    expect(floor.ok).toBe(true);
  });

  it('scores assembler PDF with 一–五 body sections', () => {
    const font = getBundledCjkFont();
    const pdf = assembleMarkdownToPdf(CJK_NUMBERED, { locale: 'zh-TW', cjkFontData: font! });
    const floor = evaluateShortReportFloorFromPdf(pdf);
    expect(floor.hasTitle).toBe(true);
    expect(floor.hasToc).toBe(true);
    expect(floor.hasAbstract).toBe(true);
    expect(floor.bodySectionCount).toBeGreaterThanOrEqual(3);
    expect(floor.ok).toBe(true);
  });
});
