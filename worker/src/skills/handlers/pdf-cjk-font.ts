/**
 * CJK font embedding for PDF generation in Cloudflare Workers.
 *
 * Identity-H + /CIDToGIDMap /Identity: content-stream hex CIDs are glyph IDs
 * from the TTF cmap, not UTF-16BE codepoints. ToUnicode maps GID → Unicode.
 */

import { parseTtfCmap } from './pdf-font-loader';

// Noto Sans TC Regular - minimal subset for common Traditional Chinese
// Generated with: python3 -m fontTools.subset --unicodes=U+0020-007E,U+3000-303F,<common-tc>
// This is a base64-encoded, zlib-compressed TrueType font file.
// For production, load from R2: ASSETS.get('fonts/NotoSansTC-Regular-subset.ttf')

/** Minimal TTF parsing to extract required metrics for PDF embedding. */
interface TtfMetrics {
  unitsPerEm: number;
  ascent: number;
  descent: number;
  capHeight: number;
  stemV: number;
  bbox: [number, number, number, number];
  italicAngle: number;
  flags: number;
}

function readU16(data: Uint8Array, offset: number): number {
  return (data[offset]! << 8) | data[offset + 1]!;
}

function readI16(data: Uint8Array, offset: number): number {
  const u = readU16(data, offset);
  return u >= 0x8000 ? u - 0x10000 : u;
}

function readU32(data: Uint8Array, offset: number): number {
  return (
    (data[offset]! << 24) |
    (data[offset + 1]! << 16) |
    (data[offset + 2]! << 8) |
    data[offset + 3]!
  ) >>> 0;
}

function findTtfTable(data: Uint8Array, tag: string): { offset: number; length: number } | null {
  const numTables = readU16(data, 4);
  for (let i = 0; i < numTables; i++) {
    const tableOffset = 12 + i * 16;
    const tableTag = String.fromCharCode(
      data[tableOffset]!,
      data[tableOffset + 1]!,
      data[tableOffset + 2]!,
      data[tableOffset + 3]!,
    );
    if (tableTag === tag) {
      return {
        offset: readU32(data, tableOffset + 8),
        length: readU32(data, tableOffset + 12),
      };
    }
  }
  return null;
}

export function parseTtfMetrics(ttf: Uint8Array): TtfMetrics {
  const head = findTtfTable(ttf, 'head');
  const os2 = findTtfTable(ttf, 'OS/2');
  const hhea = findTtfTable(ttf, 'hhea');
  const post = findTtfTable(ttf, 'post');

  if (!head || !hhea) {
    throw new Error('Invalid TTF: missing required tables');
  }

  const unitsPerEm = readU16(ttf, head.offset + 18);
  const xMin = readI16(ttf, head.offset + 36);
  const yMin = readI16(ttf, head.offset + 38);
  const xMax = readI16(ttf, head.offset + 40);
  const yMax = readI16(ttf, head.offset + 42);

  let ascent = readI16(ttf, hhea.offset + 4);
  let descent = readI16(ttf, hhea.offset + 6);

  // Use OS/2 metrics if available (more accurate for CJK)
  let capHeight = yMax;
  let stemV = 80; // Default estimate
  if (os2) {
    const version = readU16(ttf, os2.offset);
    const typoAscender = readI16(ttf, os2.offset + 68);
    const typoDescender = readI16(ttf, os2.offset + 70);
    if (typoAscender !== 0) ascent = typoAscender;
    if (typoDescender !== 0) descent = typoDescender;
    if (version >= 2 && os2.length >= 88) {
      const sCapHeight = readI16(ttf, os2.offset + 88);
      if (sCapHeight > 0) capHeight = sCapHeight;
    }
    // Estimate stemV from weight class
    const weightClass = readU16(ttf, os2.offset + 4);
    stemV = Math.round(weightClass * 0.12);
  }

  let italicAngle = 0;
  if (post) {
    const mantissa = readI16(ttf, post.offset + 4);
    const fraction = readU16(ttf, post.offset + 6);
    italicAngle = mantissa + fraction / 65536;
  }

  // PDF font flags
  const flags =
    (1 << 2) | // Symbolic (non-Latin)
    (1 << 5); // Nonsymbolic for text extraction

  return {
    unitsPerEm,
    ascent,
    descent,
    capHeight,
    stemV: stemV || 80,
    bbox: [xMin, yMin, xMax, yMax],
    italicAngle,
    flags: 4, // Symbolic
  };
}

/** Scale font units to PDF units (1000 units per em). */
function scaleToPdf(value: number, unitsPerEm: number): number {
  return Math.round((value * 1000) / unitsPerEm);
}

const TO_UNICODE_HEADER = `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
`;

const TO_UNICODE_FOOTER = `endcmap
CMapName currentdict /CMap defineresource pop
end
end`;

function chunkBeginBfChar(entries: string[]): string {
  if (entries.length === 0) return '';
  const chunks: string[] = [];
  for (let i = 0; i < entries.length; i += 100) {
    const slice = entries.slice(i, i + 100);
    chunks.push(`${slice.length} beginbfchar\n${slice.join('\n')}\nendbfchar`);
  }
  return `${chunks.join('\n')}\n`;
}

/**
 * ToUnicode CMap for Identity-H + /CIDToGIDMap /Identity.
 * Maps glyph IDs (the CIDs written in the content stream) → Unicode.
 */
export function buildGidToUnicodeCMap(
  text: string,
  unicodeToGid: Map<number, number>,
): string {
  const entries: string[] = [];
  const seen = new Set<number>();
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const gid = unicodeToGid.get(cp);
    if (!gid || seen.has(gid)) continue;
    seen.add(gid);
    const gidHex = gid.toString(16).toUpperCase().padStart(4, '0');
    entries.push(`<${gidHex}> <${textToUtf16BeHex(ch)}>`);
  }
  entries.sort();
  return `${TO_UNICODE_HEADER}${chunkBeginBfChar(entries)}${TO_UNICODE_FOOTER}`;
}

/**
 * @deprecated Identity-H CIDs are GIDs, not Unicode. Use buildGidToUnicodeCMap.
 * Kept so older call sites that assumed CID === codepoint still compile.
 */
export function buildToUnicodeCMap(text: string): string {
  const chars = [...new Set(text)].filter((c) => c.codePointAt(0)! > 127).sort();
  if (chars.length === 0) {
    return `${TO_UNICODE_HEADER}${TO_UNICODE_FOOTER}`;
  }
  const bfCharEntries = chars.map((c) => {
    const cp = c.codePointAt(0)!;
    const hex = cp.toString(16).toUpperCase().padStart(4, '0');
    return `<${hex}> <${hex}>`;
  });
  return `${TO_UNICODE_HEADER}${chunkBeginBfChar(bfCharEntries)}${TO_UNICODE_FOOTER}`;
}

/** Compress data using zlib deflate (available in Workers via CompressionStream). */
async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate');
  const writer = cs.writable.getWriter();
  writer.write(data);
  writer.close();
  const chunks: Uint8Array[] = [];
  const reader = cs.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const total = chunks.reduce((n, c) => n + c.byteLength, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export interface PdfFontObjects {
  /** Object numbers allocated for font structures. */
  fontRefId: number;
  descendantFontId: number;
  fontDescriptorId: number;
  fontFileId: number;
  toUnicodeId: number;
  /** PDF object definitions (without obj/endobj wrappers). */
  objects: Map<number, string | Uint8Array>;
  /** For inline font file embedding (binary). */
  fontFileStream: Uint8Array;
  fontFileLength: number;
  fontFileLength1: number;
}

/**
 * Build PDF objects for embedded CJK font.
 * Returns object definitions that should be added to the PDF.
 *
 * @param ttf - TrueType font data (Uint8Array)
 * @param text - Text content for ToUnicode CMap generation
 * @param startObjectId - First available object ID
 */
export async function buildCjkFontObjects(
  ttf: Uint8Array,
  text: string,
  startObjectId: number,
): Promise<PdfFontObjects> {
  const metrics = parseTtfMetrics(ttf);
  const compressed = await deflate(ttf);

  const fontFileId = startObjectId;
  const fontDescriptorId = startObjectId + 1;
  const descendantFontId = startObjectId + 2;
  const toUnicodeId = startObjectId + 3;
  const fontRefId = startObjectId + 4;

  const bbox = metrics.bbox.map((v) => scaleToPdf(v, metrics.unitsPerEm));

  const objects = new Map<number, string | Uint8Array>();

  // FontFile2 (embedded TrueType font program)
  // Note: The stream content is handled separately for binary data
  const fontFileDict = `<< /Length ${compressed.byteLength} /Length1 ${ttf.byteLength} /Filter /FlateDecode >>`;

  // FontDescriptor
  const fontDescriptor = `<< /Type /FontDescriptor
/FontName /NotoSansTC
/Flags ${metrics.flags}
/FontBBox [${bbox.join(' ')}]
/ItalicAngle ${metrics.italicAngle}
/Ascent ${scaleToPdf(metrics.ascent, metrics.unitsPerEm)}
/Descent ${scaleToPdf(metrics.descent, metrics.unitsPerEm)}
/CapHeight ${scaleToPdf(metrics.capHeight, metrics.unitsPerEm)}
/StemV ${metrics.stemV}
/FontFile2 ${fontFileId} 0 R >>`;

  // CIDFont (DescendantFont)
  const cidFont = `<< /Type /Font
/Subtype /CIDFontType2
/BaseFont /NotoSansTC
/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>
/FontDescriptor ${fontDescriptorId} 0 R
/DW 1000
/CIDToGIDMap /Identity >>`;

  // ToUnicode CMap: GID → Unicode (Identity-H CIDs are glyph IDs)
  const toUnicodeContent = buildGidToUnicodeCMap(text, parseTtfCmap(ttf));
  const toUnicodeBytes = new TextEncoder().encode(toUnicodeContent);
  const toUnicodeCompressed = await deflate(toUnicodeBytes);
  const toUnicodeDict = `<< /Length ${toUnicodeCompressed.byteLength} /Filter /FlateDecode >>`;

  // Type0 font (main font reference)
  const type0Font = `<< /Type /Font
/Subtype /Type0
/BaseFont /NotoSansTC
/Encoding /Identity-H
/DescendantFonts [${descendantFontId} 0 R]
/ToUnicode ${toUnicodeId} 0 R >>`;

  objects.set(fontDescriptorId, fontDescriptor);
  objects.set(descendantFontId, cidFont);
  objects.set(fontRefId, type0Font);

  return {
    fontRefId,
    descendantFontId,
    fontDescriptorId,
    fontFileId,
    toUnicodeId,
    objects,
    fontFileStream: compressed,
    fontFileLength: compressed.byteLength,
    fontFileLength1: ttf.byteLength,
  };
}

/** Encode text as UTF-16BE hex (Info /Title strings, ToUnicode values). Not for Identity-H CIDs. */
export function textToUtf16BeHex(text: string): string {
  let hex = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp > 0xffff) {
      const s = cp - 0x10000;
      const hi = 0xd800 + (s >> 10);
      const lo = 0xdc00 + (s & 0x3ff);
      hex += hi.toString(16).toUpperCase().padStart(4, '0');
      hex += lo.toString(16).toUpperCase().padStart(4, '0');
    } else {
      hex += cp.toString(16).toUpperCase().padStart(4, '0');
    }
  }
  return hex;
}

/**
 * Encode text as Identity-H CID hex (2 bytes per glyph = TTF GID).
 * Viewers with /CIDToGIDMap /Identity paint these GIDs; Unicode codepoints are wrong.
 */
export function textToIdentityGidHex(
  text: string,
  unicodeToGid: Map<number, number>,
): string {
  let hex = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const gid = unicodeToGid.get(cp) ?? 0;
    hex += gid.toString(16).toUpperCase().padStart(4, '0');
  }
  return hex;
}

/**
 * En-dash (U+2013) is stripped from Helvetica WinAnsi literals (code > 255)
 * and is often .notdef in Thin R2 fonts — titles become "20242026".
 * Map to ASCII hyphen so year ranges stay readable on F1 and F2.
 */
export function normalizePdfDrawText(text: string): string {
  return text.replace(/\u2013/g, '-');
}

/**
 * Check if text contains CJK characters requiring embedded font.
 */
export function hasCjkCharacters(text: string): boolean {
  return /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/.test(
    text,
  );
}

/**
 * Split text into Latin and CJK runs for mixed-font rendering.
 */
export function splitTextRuns(text: string): Array<{ font: 'latin' | 'cjk'; text: string }> {
  const runs: Array<{ font: 'latin' | 'cjk'; text: string }> = [];
  let buf = '';
  let mode: 'latin' | 'cjk' | null = null;

  const flush = () => {
    if (!buf || !mode) return;
    runs.push({ font: mode, text: buf });
    buf = '';
  };

  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    // CJK ranges: CJK Punctuation, CJK Unified, Fullwidth, etc.
    const isCjk =
      (cp >= 0x3000 && cp <= 0x303f) ||
      (cp >= 0x3400 && cp <= 0x4dbf) ||
      (cp >= 0x4e00 && cp <= 0x9fff) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe30 && cp <= 0xfe4f) ||
      (cp >= 0xff00 && cp <= 0xffef);
    const next: 'latin' | 'cjk' = isCjk ? 'cjk' : 'latin';
    if (mode && next !== mode) flush();
    mode = next;
    buf += ch;
  }
  flush();
  return runs;
}
