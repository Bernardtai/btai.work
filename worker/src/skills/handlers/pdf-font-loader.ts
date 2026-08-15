/**
 * CJK font loader for PDF generation.
 *
 * Order: R2 `fonts/NotoSansTC-4808-subset.ttf` → bundled 4808 常用國字 subset.
 * Never returns a 0-byte placeholder. If CJK is required and both sources fail,
 * throws CjkFontUnavailableError so the assembler cannot emit tofu.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import bundledCjkFont from './fonts/NotoSansTC-4808-subset.ttf';

/** R2 key for the 4808 常用國字 font subset. Do not change. */
export const CJK_FONT_R2_KEY = 'fonts/NotoSansTC-4808-subset.ttf';

/**
 * zh-TW report extras that must have real GIDs (not .notdef).
 * Fullwidth digits/punctuation, 個, and common quotation/dash marks.
 */
export const REPORT_CJK_EXTRA_CODEPOINTS: readonly number[] = [
  0x500b, // 個
  0x994b, // 饋 (電力饋線 — not in 4808 常用國字)
  0x2013, // – en-dash
  0x2014, // —
  0x2026, // …
  0x300c, // 「
  0x300d, // 」
  0x300e, // 『
  0x300f, // 』
  0xff08, // （
  0xff09, // ）
  0xff05, // ％
  0xff10, 0xff11, 0xff12, 0xff13, 0xff14,
  0xff15, 0xff16, 0xff17, 0xff18, 0xff19, // ０-９
  0xff0c, // ，
  0xff0e, // ．
  0xff1a, // ：
  0xff1b, // ；
  0xff01, // ！
  0xff1f, // ？
  0x3001, // 、
  0x3002, // 。
];

/** Minimum bytes for a usable TrueType subset (rejects empty / truncated objects). */
export const MIN_CJK_FONT_BYTES = 1000;

export const CJK_FONT_UNAVAILABLE = 'CJK_FONT_UNAVAILABLE';

export class CjkFontUnavailableError extends Error {
  readonly code = CJK_FONT_UNAVAILABLE;
  constructor(
    message = 'CJK font unavailable: R2 object missing/empty and bundled fallback unreadable',
  ) {
    super(message);
    this.name = CJK_FONT_UNAVAILABLE;
  }
}

export interface FontLoadResult {
  data: Uint8Array;
  source: 'r2' | 'bundled';
}

function toUint8(data: ArrayBuffer | Uint8Array): Uint8Array {
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}

function isUsableFont(data: Uint8Array | null | undefined): data is Uint8Array {
  return Boolean(data && data.byteLength >= MIN_CJK_FONT_BYTES);
}

function readBundledFromDisk(): Uint8Array | null {
  try {
    const dir = dirname(fileURLToPath(import.meta.url));
    const p = join(dir, 'fonts/NotoSansTC-4808-subset.ttf');
    if (!existsSync(p)) return null;
    const bytes = new Uint8Array(readFileSync(p));
    return isUsableFont(bytes) ? bytes : null;
  } catch {
    return null;
  }
}

function readBundledFromImport(): Uint8Array | null {
  try {
    const raw = bundledCjkFont as unknown;
    if (raw instanceof Uint8Array) return isUsableFont(raw) ? raw : null;
    if (raw instanceof ArrayBuffer) {
      const bytes = new Uint8Array(raw);
      return isUsableFont(bytes) ? bytes : null;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Bundled 4808 常用國字 subset shipped with the Worker.
 * Disk path works in Node/vitest; Data-module import works in wrangler.
 */
export function getBundledCjkFont(): Uint8Array | null {
  return readBundledFromDisk() ?? readBundledFromImport();
}

/**
 * Load CJK font data for PDF embedding.
 * R2 first; bundled fallback if the object is missing or empty.
 * Throws instead of returning a 0-byte placeholder.
 */
async function readR2FontBytes(obj: R2Object): Promise<Uint8Array | null> {
  try {
    if (typeof obj.arrayBuffer === 'function') {
      const data = toUint8(await obj.arrayBuffer());
      return isUsableFont(data) ? data : null;
    }
  } catch {
    // fall through to body
  }
  const body = (obj as { body?: unknown }).body;
  if (body instanceof Uint8Array) return isUsableFont(body) ? body : null;
  if (body instanceof ArrayBuffer) {
    const data = new Uint8Array(body);
    return isUsableFont(data) ? data : null;
  }
  return null;
}

export async function loadCjkFont(r2Bucket?: R2Bucket): Promise<FontLoadResult> {
  if (r2Bucket) {
    try {
      const obj = await r2Bucket.get(CJK_FONT_R2_KEY);
      if (obj) {
        const data = await readR2FontBytes(obj);
        if (isUsableFont(data) && fontCoversReportExtras(data)) {
          return { data, source: 'r2' };
        }
      }
    } catch {
      // R2 miss / read error — try bundled
    }
  }

  const bundled = getBundledCjkFont();
  if (isUsableFont(bundled)) {
    return { data: bundled, source: 'bundled' };
  }

  throw new CjkFontUnavailableError();
}

/**
 * Resolve font bytes for a CJK assemble.
 * Prefers caller-supplied data, then bundled subset. Never returns empty.
 */
export function requireCjkFontData(provided?: Uint8Array): Uint8Array {
  if (isUsableFont(provided)) return provided;
  const bundled = getBundledCjkFont();
  if (isUsableFont(bundled)) return bundled;
  throw new CjkFontUnavailableError();
}

/**
 * Compress font data using zlib deflate (sync — Workers nodejs_compat + Node tests).
 */
export function compressFontDataSync(data: Uint8Array): Uint8Array {
  if (data.byteLength === 0) {
    throw new CjkFontUnavailableError('Cannot embed empty CJK font data');
  }
  return new Uint8Array(deflateSync(data));
}

/** @deprecated use compressFontDataSync — kept for existing async call sites */
export async function compressFontData(data: Uint8Array): Promise<Uint8Array> {
  return compressFontDataSync(data);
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

/**
 * Parse TTF cmap (format 4 and 12) → Unicode codepoint → glyph ID.
 * Used to build a real /CIDToGIDMap so Unicode-as-CID does not look up GID=codepoint.
 */
export function parseTtfCmap(ttf: Uint8Array): Map<number, number> {
  const cmap = findTtfTable(ttf, 'cmap');
  if (!cmap || cmap.offset + 4 > ttf.byteLength) return new Map();

  const numTables = readU16(ttf, cmap.offset + 2);
  type Subtable = { platformID: number; encodingID: number; offset: number; format: number };
  const subtables: Subtable[] = [];
  for (let i = 0; i < numTables; i++) {
    const rec = cmap.offset + 4 + i * 8;
    if (rec + 8 > ttf.byteLength) break;
    const platformID = readU16(ttf, rec);
    const encodingID = readU16(ttf, rec + 2);
    const subOffset = readU32(ttf, rec + 4);
    const abs = cmap.offset + subOffset;
    if (abs + 2 > ttf.byteLength) continue;
    subtables.push({
      platformID,
      encodingID,
      offset: abs,
      format: readU16(ttf, abs),
    });
  }

  const rank = (s: Subtable): number => {
    if (s.format === 12) return 0;
    if (s.format === 4) return 1;
    return 9;
  };
  subtables.sort((a, b) => rank(a) - rank(b));

  for (const sub of subtables) {
    if (sub.format === 12) {
      const map = parseCmapFormat12(ttf, sub.offset);
      if (map.size > 0) return map;
    }
    if (sub.format === 4) {
      const map = parseCmapFormat4(ttf, sub.offset);
      if (map.size > 0) return map;
    }
  }
  return new Map();
}

function parseCmapFormat4(data: Uint8Array, offset: number): Map<number, number> {
  const map = new Map<number, number>();
  if (offset + 14 > data.byteLength) return map;
  const segCount = readU16(data, offset + 6) / 2;
  if (!Number.isInteger(segCount) || segCount <= 0) return map;

  const endCodesOffset = offset + 14;
  const startCodesOffset = endCodesOffset + segCount * 2 + 2;
  const idDeltasOffset = startCodesOffset + segCount * 2;
  const idRangeOffsetsOffset = idDeltasOffset + segCount * 2;
  if (idRangeOffsetsOffset + segCount * 2 > data.byteLength) return map;

  for (let i = 0; i < segCount; i++) {
    const end = readU16(data, endCodesOffset + i * 2);
    const start = readU16(data, startCodesOffset + i * 2);
    const idDelta = readI16(data, idDeltasOffset + i * 2);
    const idRangeOffset = readU16(data, idRangeOffsetsOffset + i * 2);
    if (start > end) continue;
    for (let c = start; c <= end; c++) {
      let gid: number;
      if (idRangeOffset === 0) {
        gid = (c + idDelta) & 0xffff;
      } else {
        const glyphOffset = idRangeOffsetsOffset + i * 2 + idRangeOffset + (c - start) * 2;
        if (glyphOffset + 2 > data.byteLength) break;
        gid = readU16(data, glyphOffset);
        if (gid !== 0) gid = (gid + idDelta) & 0xffff;
      }
      if (gid !== 0) map.set(c, gid);
    }
  }
  return map;
}

function parseCmapFormat12(data: Uint8Array, offset: number): Map<number, number> {
  const map = new Map<number, number>();
  if (offset + 16 > data.byteLength) return map;
  const nGroups = readU32(data, offset + 12);
  let p = offset + 16;
  for (let i = 0; i < nGroups; i++) {
    if (p + 12 > data.byteLength) break;
    const start = readU32(data, p);
    const end = readU32(data, p + 4);
    const startGid = readU32(data, p + 8);
    p += 12;
    if (start > end) continue;
    for (let c = start; c <= end; c++) {
      const gid = startGid + (c - start);
      if (gid !== 0) map.set(c, gid);
    }
  }
  return map;
}

/**
 * PDF CIDToGIDMap stream body: 2-byte big-endian GID per CID, CID 0 first.
 * Unicode-as-CID (Identity-H) indexes this table by codepoint, not by GID.
 */
export function buildCidToGidMapBytes(unicodeToGid: Map<number, number>): Uint8Array {
  let maxCid = 0;
  for (const cid of unicodeToGid.keys()) {
    if (cid > maxCid && cid <= 0xffff) maxCid = cid;
  }
  const table = new Uint8Array((maxCid + 1) * 2);
  for (const [cid, gid] of unicodeToGid) {
    if (cid < 0 || cid > 0xffff) continue;
    const off = cid * 2;
    const g = gid & 0xffff;
    table[off] = (g >> 8) & 0xff;
    table[off + 1] = g & 0xff;
  }
  return table;
}

export function gidFromCidToGidMap(table: Uint8Array, cid: number): number {
  const off = cid * 2;
  if (off + 1 >= table.length) return 0;
  return (table[off]! << 8) | table[off + 1]!;
}

/** True when every zh-TW report extra has a non-zero GID in the TTF cmap. */
export function fontCoversReportExtras(ttf: Uint8Array): boolean {
  const cmap = parseTtfCmap(ttf);
  return REPORT_CJK_EXTRA_CODEPOINTS.every((cp) => (cmap.get(cp) ?? 0) > 0);
}
