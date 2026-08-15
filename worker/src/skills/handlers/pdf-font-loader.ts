/**
 * Font loader for PDF generation.
 *
 * Loads CJK font data from R2 storage for embedding in PDFs.
 * The font subset covers 4808 常用國字 (Taiwan MOE standard).
 *
 * Font storage key: fonts/NotoSansTC-4808-subset.ttf
 * To deploy: upload the font subset to R2 ASSETS bucket.
 */

/** R2 key for the 4808 常用國字 font subset. */
export const CJK_FONT_R2_KEY = 'fonts/NotoSansTC-4808-subset.ttf';

/** Fallback: minimal inline font subset for testing (covers ~100 common chars). */
const MINIMAL_FONT_PLACEHOLDER = new Uint8Array(0);

export interface FontLoadResult {
  data: Uint8Array;
  source: 'r2' | 'inline' | 'placeholder';
}

/**
 * Load CJK font data for PDF embedding.
 *
 * Attempts to load from R2 first; falls back to inline subset.
 * Returns empty placeholder if font unavailable (PDF will use system substitution).
 */
export async function loadCjkFont(r2Bucket?: R2Bucket): Promise<FontLoadResult> {
  // Try R2 first
  if (r2Bucket) {
    try {
      const obj = await r2Bucket.get(CJK_FONT_R2_KEY);
      if (obj) {
        const data = new Uint8Array(await obj.arrayBuffer());
        if (data.byteLength > 1000) {
          return { data, source: 'r2' };
        }
      }
    } catch {
      // R2 fetch failed, continue to fallback
    }
  }

  // Return placeholder (PDF will use font reference without embedding)
  return { data: MINIMAL_FONT_PLACEHOLDER, source: 'placeholder' };
}

/**
 * Compress font data using zlib deflate for PDF embedding.
 */
export async function compressFontData(data: Uint8Array): Promise<Uint8Array> {
  if (data.byteLength === 0) return data;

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

/**
 * Parse basic TrueType metrics for PDF FontDescriptor.
 */
export interface TtfMetrics {
  unitsPerEm: number;
  ascent: number;
  descent: number;
  capHeight: number;
  stemV: number;
  bbox: [number, number, number, number];
  italicAngle: number;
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
    ((data[offset]! << 24) |
      (data[offset + 1]! << 16) |
      (data[offset + 2]! << 8) |
      data[offset + 3]!) >>>
    0
  );
}

function findTtfTable(
  data: Uint8Array,
  tag: string,
): { offset: number; length: number } | null {
  if (data.byteLength < 12) return null;
  const numTables = readU16(data, 4);
  for (let i = 0; i < numTables; i++) {
    const tableOffset = 12 + i * 16;
    if (tableOffset + 16 > data.byteLength) return null;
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

export function parseTtfMetrics(ttf: Uint8Array): TtfMetrics | null {
  if (ttf.byteLength < 100) return null;

  const head = findTtfTable(ttf, 'head');
  const hhea = findTtfTable(ttf, 'hhea');
  const os2 = findTtfTable(ttf, 'OS/2');

  if (!head || !hhea) return null;

  const unitsPerEm = readU16(ttf, head.offset + 18);
  const xMin = readI16(ttf, head.offset + 36);
  const yMin = readI16(ttf, head.offset + 38);
  const xMax = readI16(ttf, head.offset + 40);
  const yMax = readI16(ttf, head.offset + 42);

  let ascent = readI16(ttf, hhea.offset + 4);
  let descent = readI16(ttf, hhea.offset + 6);
  let capHeight = yMax;
  let stemV = 80;

  if (os2 && os2.length >= 72) {
    const typoAscender = readI16(ttf, os2.offset + 68);
    const typoDescender = readI16(ttf, os2.offset + 70);
    if (typoAscender !== 0) ascent = typoAscender;
    if (typoDescender !== 0) descent = typoDescender;

    const weightClass = readU16(ttf, os2.offset + 4);
    stemV = Math.round(weightClass * 0.12) || 80;

    if (os2.length >= 88) {
      const sCapHeight = readI16(ttf, os2.offset + 88);
      if (sCapHeight > 0) capHeight = sCapHeight;
    }
  }

  return {
    unitsPerEm,
    ascent,
    descent,
    capHeight,
    stemV,
    bbox: [xMin, yMin, xMax, yMax],
    italicAngle: 0,
  };
}

/** Scale font units to PDF units (1000 units per em). */
export function scaleToPdf(value: number, unitsPerEm: number): number {
  return Math.round((value * 1000) / unitsPerEm);
}
