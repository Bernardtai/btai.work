/**
 * Markdown → PDF assembler for Cloudflare Workers.
 * Supports embedded CJK fonts for proper zh-TW/zh-CN rendering.
 * Latin runs use embedded Helvetica metrics; CJK uses embedded Noto Sans TC subset.
 *
 * Font embedding: When cjkFontData is provided, the TTF is embedded as FontFile2
 * with Identity-H encoding, ensuring the PDF renders correctly on any system.
 */

import { sanitizeMarkdownForPdf, resolvePdfTitle } from './pdf-markdown-sanitize';
import {
  splitTextRuns,
  textToUtf16BeHex,
  hasCjkCharacters,
  normalizePdfDrawText,
} from './pdf-cjk-font';
import {
  parseTtfMetrics,
  parseTtfCmap,
  buildCidToGidMapBytes,
  scaleToPdf,
  compressFontDataSync,
  requireCjkFontData,
} from './pdf-font-loader';

function cjkBaseFont(locale?: string): string {
  const useCns = !locale || /zh-tw|zh_hant|tw|hk|mo/i.test(locale);
  return useCns ? 'NotoSansTC' : 'NotoSansSC';
}

const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;
const MARGIN = 56;
const LINE_GAP = 4;
const FOOTER_H = 28;

export type PdfAssembleOptions = {
  title?: string;
  page_size?: 'a4' | 'letter';
  locale?: string;
  /** Optional: embedded CJK font data (TrueType). When provided, font is embedded in PDF. */
  cjkFontData?: Uint8Array;
};

type Block =
  | { kind: 'h1' | 'h2' | 'h3' | 'p' | 'li'; text: string }
  | { kind: 'blank' };

type TextRun = { font: 'latin' | 'cjk'; text: string };

type DrawOp =
  | { op: 'move'; x: number; y: number }
  | { op: 'text'; font: 'latin' | 'cjk'; size: number; text: string };

/**
 * Assemble markdown to PDF with proper CJK font handling.
 * Synchronous version - uses font references without embedding.
 * For font embedding, use assembleMarkdownToPdfAsync with cjkFontData.
 */
export function assembleMarkdownToPdf(
  markdown: string,
  options: PdfAssembleOptions = {},
): Uint8Array {
  const cleanedMarkdown = sanitizeMarkdownForPdf(markdown);
  const title = resolvePdfTitle(options.title, cleanedMarkdown);
  const drawTitle = normalizePdfDrawText(title);
  const blocks = parseMarkdownBlocks(normalizePdfDrawText(cleanedMarkdown));
  const pages = layoutPages(drawTitle, blocks);

  if (hasCjkCharacters(cleanedMarkdown) || hasCjkCharacters(title)) {
    const font = requireCjkFontData(options.cjkFontData);
    return buildPdfWithEmbeddedFont(
      drawTitle,
      pages,
      options.locale,
      normalizePdfDrawText(cleanedMarkdown),
      font,
    );
  }

  return buildPdfSync(drawTitle, pages, options.locale, normalizePdfDrawText(cleanedMarkdown));
}

/**
 * Assemble markdown to PDF with embedded CJK font (async).
 * CJK content always embeds FontFile2 (caller data or bundled 4808 subset).
 */
export async function assembleMarkdownToPdfAsync(
  markdown: string,
  options: PdfAssembleOptions = {},
): Promise<Uint8Array> {
  return assembleMarkdownToPdf(markdown, options);
}

function parseMarkdownBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const blocks: Block[] = [];

  for (const raw of lines) {
    const line = raw.replace(/\s+$/g, '');
    if (!line.trim()) {
      if (blocks.length && blocks[blocks.length - 1]!.kind !== 'blank') {
        blocks.push({ kind: 'blank' });
      }
      continue;
    }
    if (/^###\s+/.test(line)) {
      blocks.push({ kind: 'h3', text: stripInlineMd(line.replace(/^###\s+/, '')) });
      continue;
    }
    if (/^##\s+/.test(line)) {
      blocks.push({ kind: 'h2', text: stripInlineMd(line.replace(/^##\s+/, '')) });
      continue;
    }
    if (/^#\s+/.test(line)) {
      blocks.push({ kind: 'h1', text: stripInlineMd(line.replace(/^#\s+/, '')) });
      continue;
    }
    if (/^[-*+]\s+/.test(line)) {
      blocks.push({ kind: 'li', text: stripInlineMd(line.replace(/^[-*+]\s+/, '')) });
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      blocks.push({ kind: 'li', text: stripInlineMd(line.replace(/^\d+\.\s+/, '')) });
      continue;
    }
    blocks.push({ kind: 'p', text: stripInlineMd(line) });
  }

  while (blocks.length && blocks[blocks.length - 1]!.kind === 'blank') blocks.pop();
  return blocks.length ? blocks : [{ kind: 'p', text: '(empty)' }];
}

function stripInlineMd(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

function styleFor(kind: Block['kind']): { size: number; prefix: string } {
  switch (kind) {
    case 'h1':
      return { size: 20, prefix: '' };
    case 'h2':
      return { size: 16, prefix: '' };
    case 'h3':
      return { size: 13, prefix: '' };
    case 'li':
      return { size: 11, prefix: '• ' };
    case 'p':
      return { size: 11, prefix: '' };
    default:
      return { size: 11, prefix: '' };
  }
}

function approxWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) {
    w += /[\u0000-\u00ff]/.test(ch) ? size * 0.5 : size;
  }
  return w;
}

function wrapLine(text: string, size: number, maxWidth: number): string[] {
  if (!text) return [''];
  const out: string[] = [];
  let current = '';
  for (const ch of text) {
    const next = current + ch;
    if (approxWidth(next, size) > maxWidth && current) {
      out.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) out.push(current);
  return out.length ? out : [''];
}

function layoutPages(title: string, blocks: Block[]): DrawOp[][] {
  const contentW = PAGE_W - MARGIN * 2;
  const topY = PAGE_H - MARGIN;
  const bottomY = MARGIN + FOOTER_H;
  const pages: DrawOp[][] = [];
  let ops: DrawOp[] = [];
  let y = topY;

  const newPage = () => {
    if (ops.length) pages.push(ops);
    ops = [];
    y = topY;
  };

  // Cover title
  for (const line of wrapLine(title, 22, contentW)) {
    ops.push({ op: 'move', x: MARGIN, y });
    for (const run of splitTextRuns(line)) {
      ops.push({ op: 'text', font: run.font, size: 22, text: run.text });
    }
    y -= 22 + LINE_GAP + 2;
  }
  y -= 12;
  ops.push({ op: 'move', x: MARGIN, y });
  ops.push({ op: 'text', font: 'latin', size: 9, text: 'btai.work' });
  y -= 28;

  for (const block of blocks) {
    if (block.kind === 'blank') {
      y -= 10;
      continue;
    }
    const { size, prefix } = styleFor(block.kind);
    const lines = wrapLine(prefix + block.text, size, contentW);
    const needed = lines.length * (size + LINE_GAP) + (block.kind.startsWith('h') ? 6 : 0);
    if (y - needed < bottomY) newPage();

    if (block.kind.startsWith('h')) y -= 4;

    for (const line of lines) {
      ops.push({ op: 'move', x: MARGIN, y });
      for (const run of splitTextRuns(line)) {
        ops.push({ op: 'text', font: run.font, size, text: run.text });
      }
      y -= size + LINE_GAP;
    }
    if (block.kind.startsWith('h')) y -= 4;
  }

  if (ops.length) pages.push(ops);
  if (!pages.length) pages.push([]);
  return pages;
}

function buildPdfSync(title: string, pages: DrawOp[][], locale?: string, fullText?: string): Uint8Array {
  // Determine if we need CJK font based on content
  const needsCjk = hasCjkCharacters(fullText || title);
  const cjkBase = cjkBaseFont(locale);

  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  // Font: Helvetica for Latin
  const fontLatin = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  // CJK Font with proper embedding structure
  // Note: For full font embedding, use the async version with actual font data
  // This version uses a CID font with Identity-H encoding and ToUnicode CMap
  let fontCjk: number;
  let toUnicodeId: number | null = null;

  if (needsCjk) {
    // Build ToUnicode CMap for text extraction
    const toUnicodeContent = buildSimpleToUnicode(fullText || title);
    const toUnicodeStream = `<< /Length ${toUnicodeContent.length} >>\nstream\n${toUnicodeContent}\nendstream`;
    toUnicodeId = add(toUnicodeStream);

    // CID Font descriptor (reference font by name - viewer will substitute)
    // For proper embedding, the FontFile2 would contain actual TTF data
    const fontDescriptor = add(
      `<< /Type /FontDescriptor /FontName /${cjkBase} /Flags 4 ` +
        `/FontBBox [-200 -200 1200 1000] /ItalicAngle 0 /Ascent 880 /Descent -120 ` +
        `/CapHeight 700 /StemV 80 >>`,
    );

    const cidFont = add(
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${cjkBase} ` +
        `/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> ` +
        `/FontDescriptor ${fontDescriptor} 0 R /DW 1000 /CIDToGIDMap /Identity >>`,
    );

    fontCjk = add(
      `<< /Type /Font /Subtype /Type0 /BaseFont /${cjkBase} /Encoding /Identity-H ` +
        `/DescendantFonts [${cidFont} 0 R] /ToUnicode ${toUnicodeId} 0 R >>`,
    );
  } else {
    // No CJK needed, use a simple placeholder
    fontCjk = fontLatin;
  }

  const pageIds: number[] = [];

  for (let i = 0; i < pages.length; i++) {
    const stream = pageContentStream(pages[i]!, i + 1, pages.length, title);
    const contentId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = add(
      `<< /Type /Page /Parent PAGES_REF 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
        `/Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontLatin} 0 R /F2 ${fontCjk} 0 R >> >> >>`,
    );
    pageIds.push(pageId);
  }

  const kids = pageIds.map((id) => `${id} 0 R`).join(' ');
  const pagesId = add(`<< /Type /Pages /Kids [${kids}] /Count ${pageIds.length} >>`);
  // Patch Parent refs
  for (let i = 0; i < pageIds.length; i++) {
    const idx = pageIds[i]! - 1;
    objects[idx] = objects[idx]!.replace('PAGES_REF', String(pagesId));
  }

  // Info dictionary with proper UTF-16BE title encoding for CJK
  const titlePdf = needsCjk ? pdfUtf16BeString(title) : pdfLiteral(title);
  const infoId = add(
    `<< /Title ${titlePdf} /Producer (btai.work document_assembler) /Creator (btai.work) >>`,
  );
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  return serializePdf(objects, catalogId, infoId);
}

/**
 * Build PDF with embedded CJK font (FontFile2).
 * The font data is compressed and embedded, making the PDF self-contained.
 */
function buildPdfWithEmbeddedFont(
  title: string,
  pages: DrawOp[][],
  locale: string | undefined,
  fullText: string,
  fontData: Uint8Array,
): Uint8Array {
  const needsCjk = hasCjkCharacters(fullText || title);
  const cjkBase = cjkBaseFont(locale);
  const metrics = parseTtfMetrics(fontData);
  const unicodeToGid = parseTtfCmap(fontData);
  const unitsPerEm = metrics?.unitsPerEm || 1000;

  // Compress font data for embedding
  const compressedFont = compressFontDataSync(fontData);

  const objects: string[] = [];
  const binaryObjects: Map<number, Uint8Array> = new Map();

  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  // Latin font (Helvetica)
  const fontLatin = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  let fontCjk: number;

  if (needsCjk) {
    const toUnicodeContent = buildSimpleToUnicode(`${fullText}\n${title}`);
    const toUnicodeId = add(`<< /Length ${toUnicodeContent.length} >>\nstream\n${toUnicodeContent}\nendstream`);

    // FontFile2 - embedded TrueType font (compressed)
    const fontFileId = add(
      `<< /Length ${compressedFont.byteLength} /Length1 ${fontData.byteLength} /Filter /FlateDecode >>`,
    );
    binaryObjects.set(fontFileId, compressedFont);

    let cidToGidRef = '/Identity';
    if (unicodeToGid.size > 0) {
      const cidToGidBytes = compressFontDataSync(buildCidToGidMapBytes(unicodeToGid));
      const cidToGidId = add(
        `<< /Length ${cidToGidBytes.byteLength} /Filter /FlateDecode >>`,
      );
      binaryObjects.set(cidToGidId, cidToGidBytes);
      cidToGidRef = `${cidToGidId} 0 R`;
    }

    // FontDescriptor with FontFile2 reference
    const bbox = metrics
      ? metrics.bbox.map((v) => scaleToPdf(v, unitsPerEm))
      : [-200, -200, 1200, 1000];
    const ascent = metrics ? scaleToPdf(metrics.ascent, unitsPerEm) : 880;
    const descent = metrics ? scaleToPdf(metrics.descent, unitsPerEm) : -120;
    const capHeight = metrics ? scaleToPdf(metrics.capHeight, unitsPerEm) : 700;
    const stemV = metrics?.stemV || 80;

    const fontDescriptor = add(
      `<< /Type /FontDescriptor /FontName /${cjkBase} /Flags 4 ` +
        `/FontBBox [${bbox.join(' ')}] /ItalicAngle 0 /Ascent ${ascent} /Descent ${descent} ` +
        `/CapHeight ${capHeight} /StemV ${stemV} /FontFile2 ${fontFileId} 0 R >>`,
    );

    const cidFont = add(
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${cjkBase} ` +
        `/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> ` +
        `/FontDescriptor ${fontDescriptor} 0 R /DW 1000 /CIDToGIDMap ${cidToGidRef} >>`,
    );

    fontCjk = add(
      `<< /Type /Font /Subtype /Type0 /BaseFont /${cjkBase} /Encoding /Identity-H ` +
        `/DescendantFonts [${cidFont} 0 R] /ToUnicode ${toUnicodeId} 0 R >>`,
    );
  } else {
    fontCjk = fontLatin;
  }

  const pageIds: number[] = [];

  for (let i = 0; i < pages.length; i++) {
    const stream = pageContentStream(pages[i]!, i + 1, pages.length, title);
    const contentId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = add(
      `<< /Type /Page /Parent PAGES_REF 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
        `/Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontLatin} 0 R /F2 ${fontCjk} 0 R >> >> >>`,
    );
    pageIds.push(pageId);
  }

  const kids = pageIds.map((id) => `${id} 0 R`).join(' ');
  const pagesId = add(`<< /Type /Pages /Kids [${kids}] /Count ${pageIds.length} >>`);
  for (let i = 0; i < pageIds.length; i++) {
    const idx = pageIds[i]! - 1;
    objects[idx] = objects[idx]!.replace('PAGES_REF', String(pagesId));
  }

  const titlePdf = needsCjk ? pdfUtf16BeString(title) : pdfLiteral(title);
  const infoId = add(
    `<< /Title ${titlePdf} /Producer (btai.work document_assembler) /Creator (btai.work) >>`,
  );
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  return serializePdfWithBinary(objects, binaryObjects, catalogId, infoId);
}

/**
 * Serialize PDF with binary objects (for font embedding).
 */
function serializePdfWithBinary(
  objects: string[],
  binaryObjects: Map<number, Uint8Array>,
  catalogId: number,
  infoId: number,
): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const offsets: number[] = [0];

  const push = (s: string | Uint8Array) => {
    const bytes = typeof s === 'string' ? encoder.encode(s) : s;
    chunks.push(bytes);
    offset += bytes.byteLength;
  };

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  for (let i = 0; i < objects.length; i++) {
    const objNum = i + 1;
    offsets.push(offset);

    const binaryData = binaryObjects.get(objNum);
    if (binaryData) {
      // Binary object (font file)
      push(`${objNum} 0 obj\n${objects[i]}\nstream\n`);
      push(binaryData);
      push('\nendstream\nendobj\n');
    } else {
      push(`${objNum} 0 obj\n${objects[i]}\nendobj\n`);
    }
  }

  const xrefStart = offset;
  push(`xref\n0 ${objects.length + 1}\n`);
  push('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\n`,
  );
  push(`startxref\n${xrefStart}\n%%EOF\n`);

  const total = chunks.reduce((n, c) => n + c.byteLength, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out;
}

/**
 * Build a simple ToUnicode CMap for text extraction.
 * Maps CID values (Unicode codepoints) to themselves.
 */
function buildSimpleToUnicode(text: string): string {
  const chars = [...new Set(text)]
    .filter((c) => c.codePointAt(0)! > 127)
    .sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!);

  if (chars.length === 0) {
    return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
  }

  const bfCharEntries = chars
    .map((c) => {
      const cp = c.codePointAt(0)!;
      const hex = cp.toString(16).toUpperCase().padStart(4, '0');
      return `<${hex}> <${hex}>`;
    })
    .join('\n');

  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
${chars.length} beginbfchar
${bfCharEntries}
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
}

function pageContentStream(
  ops: DrawOp[],
  pageNum: number,
  pageCount: number,
  docTitle: string,
): string {
  const parts: string[] = ['BT'];
  let x = MARGIN;
  let y = PAGE_H - MARGIN;
  let font: 'latin' | 'cjk' | null = null;
  let size = 11;

  const setFont = (f: 'latin' | 'cjk', s: number) => {
    if (font === f && size === s) return;
    font = f;
    size = s;
    parts.push(`/${f === 'latin' ? 'F1' : 'F2'} ${s} Tf`);
  };

  for (const op of ops) {
    if (op.op === 'move') {
      x = op.x;
      y = op.y;
      parts.push(`1 0 0 1 ${fmt(x)} ${fmt(y)} Tm`);
      continue;
    }
    setFont(op.font, op.size);
    if (op.font === 'latin') {
      parts.push(`${pdfLiteral(op.text)} Tj`);
    } else {
      // Unicode-as-CID; /CIDToGIDMap (not /Identity) maps codepoint → real GID.
      parts.push(`<${textToUtf16BeHex(op.text)}> Tj`);
    }
    x += approxWidth(op.text, op.size);
    parts.push(`1 0 0 1 ${fmt(x)} ${fmt(y)} Tm`);
  }

  parts.push(`1 0 0 1 ${fmt(MARGIN)} ${fmt(MARGIN - 8)} Tm`);
  const footerTitle = truncate(docTitle, 48);
  let fx = MARGIN;
  for (const run of splitTextRuns(footerTitle)) {
    setFont(run.font, 8);
    if (run.font === 'latin') {
      parts.push(`${pdfLiteral(run.text)} Tj`);
    } else {
      parts.push(`<${textToUtf16BeHex(run.text)}> Tj`);
    }
    fx += approxWidth(run.text, 8);
    parts.push(`1 0 0 1 ${fmt(fx)} ${fmt(MARGIN - 8)} Tm`);
  }

  const footerRight = `${pageNum} / ${pageCount}`;
  setFont('latin', 8);
  parts.push(
    `1 0 0 1 ${fmt(PAGE_W - MARGIN - approxWidth(footerRight, 8))} ${fmt(MARGIN - 8)} Tm`,
  );
  parts.push(`${pdfLiteral(footerRight)} Tj`);
  parts.push('ET');
  return parts.join('\n');
}

function fmt(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}

function truncate(s: string, max: number): string {
  if ([...s].length <= max) return s;
  return [...s].slice(0, max - 1).join('') + '…';
}

/**
 * Escape text for PDF literal string (ASCII only).
 * Non-ASCII characters are replaced with '?' for literal strings.
 * Use pdfUtf16BeString for proper Unicode support.
 */
function pdfLiteral(text: string): string {
  const escaped = text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, (ch) => {
      const code = ch.charCodeAt(0);
      return code <= 255 ? `\\${code.toString(8).padStart(3, '0')}` : '';
    });
  return `(${escaped})`;
}

/**
 * Encode text as UTF-16BE PDF hex string with BOM.
 * This properly handles CJK and other Unicode characters.
 */
function pdfUtf16BeString(text: string): string {
  // UTF-16BE BOM
  let hex = 'FEFF';
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp > 0xffff) {
      // Surrogate pair
      const s = cp - 0x10000;
      const hi = 0xd800 + (s >> 10);
      const lo = 0xdc00 + (s & 0x3ff);
      hex += hi.toString(16).toUpperCase().padStart(4, '0');
      hex += lo.toString(16).toUpperCase().padStart(4, '0');
    } else {
      hex += cp.toString(16).toUpperCase().padStart(4, '0');
    }
  }
  return `<${hex}>`;
}

function serializePdf(objects: string[], catalogId: number, infoId: number): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const offsets: number[] = [0];

  const push = (s: string | Uint8Array) => {
    const bytes = typeof s === 'string' ? encoder.encode(s) : s;
    chunks.push(bytes);
    offset += bytes.byteLength;
  };

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  for (let i = 0; i < objects.length; i++) {
    offsets.push(offset);
    push(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`);
  }

  const xrefStart = offset;
  push(`xref\n0 ${objects.length + 1}\n`);
  push('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\n`,
  );
  push(`startxref\n${xrefStart}\n%%EOF\n`);

  const total = chunks.reduce((n, c) => n + c.byteLength, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out;
}
