/**
 * Extract readable text from btai.work assembler PDFs.
 *
 * Assembler CJK is Identity-H hex (`<UTF16BE> Tj`) plus a ToUnicode CMap.
 * FontFile2 / CIDToGIDMap are FlateDecode; content and ToUnicode may be
 * uncompressed or compressed. Grepping raw PDF bytes or UTF-8 therefore
 * misses 繁中 — pdftotext sees it because it follows ToUnicode.
 *
 * This path inflates FlateDecode streams, reads ToUnicode (bfchar / bfrange),
 * then maps page-content Tj/TJ hex through the CMap. Font size (Tf) is used
 * to reconstruct markdown headings so the short-report floor can score the
 * PDF itself, not only the writer artifact.
 */

import { inflateSync } from 'node:zlib';
import { evaluateShortReportFloor, type ShortReportFloorResult } from './document-report-floor';

type PdfObject = {
  num: number;
  dict: string;
  stream: Uint8Array | null;
};

type TextRun = {
  page: number;
  y: number;
  size: number;
  text: string;
};

const FOOTER_SIZE = 8.5;
const H1_SIZE = 19.5;
const H2_SIZE = 15.5;
const H3_SIZE = 12.5;

function streamStartIndex(raw: string, keywordAt: number): number {
  let i = keywordAt + 'stream'.length;
  if (raw.charCodeAt(i) === 0x0d) i += 1;
  if (raw.charCodeAt(i) === 0x0a) i += 1;
  return i;
}

function parseIndirectObjects(bytes: Uint8Array): PdfObject[] {
  const raw = new TextDecoder('latin1').decode(bytes);
  const objects: PdfObject[] = [];
  let cursor = 0;
  while (cursor < raw.length) {
    const objMatch = raw.slice(cursor).match(/(\d+)\s+0\s+obj\b/);
    if (!objMatch || objMatch.index == null) break;
    const num = Number(objMatch[1]);
    const headerAt = cursor + objMatch.index;
    const bodyStart = headerAt + objMatch[0].length;
    const streamKw = raw.indexOf('stream', bodyStart);
    const endobj = raw.indexOf('endobj', bodyStart);
    if (endobj < 0) break;

    if (streamKw >= 0 && streamKw < endobj) {
      const dict = raw.slice(bodyStart, streamKw);
      const start = streamStartIndex(raw, streamKw);
      const lengthMatch = dict.match(/\/Length\s+(\d+)/);
      let stream: Uint8Array;
      let afterStream: number;
      if (lengthMatch) {
        const len = Number(lengthMatch[1]);
        stream = bytes.subarray(start, start + len);
        afterStream = start + len;
      } else {
        const endstream = raw.indexOf('endstream', start);
        stream = bytes.subarray(start, endstream > start ? endstream : endobj);
        afterStream = endstream > start ? endstream : endobj;
      }
      objects.push({ num, dict, stream });
      const nextEnd = raw.indexOf('endobj', afterStream);
      cursor = nextEnd >= 0 ? nextEnd + 'endobj'.length : raw.length;
    } else {
      objects.push({ num, dict: raw.slice(bodyStart, endobj), stream: null });
      cursor = endobj + 'endobj'.length;
    }
  }
  return objects;
}

function isFlateDecode(dict: string): boolean {
  return /\/Filter\s*(?:\/FlateDecode|\[\s*\/FlateDecode\s*\])/.test(dict);
}

function decodeStream(dict: string, stream: Uint8Array): Uint8Array {
  if (!isFlateDecode(dict) || stream.byteLength === 0) return stream;
  try {
    return new Uint8Array(inflateSync(stream));
  } catch {
    try {
      return new Uint8Array(inflateSync(stream, { windowBits: -15 }));
    } catch {
      return stream;
    }
  }
}

function hexToString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  let s = '';
  for (let i = 0; i + 3 < clean.length; i += 4) {
    s += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16));
  }
  return s;
}

function decodeLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\(\d{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
}

function parseToUnicode(cmapText: string): Map<number, string> {
  const cmap = new Map<number, string>();

  const bfCharRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
  const bfcharBlocks = cmapText.match(/beginbfchar[\s\S]*?endbfchar/g) ?? [];
  for (const block of bfcharBlocks) {
    bfCharRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = bfCharRe.exec(block))) {
      cmap.set(parseInt(m[1]!, 16), hexToString(m[2]!));
    }
  }

  const bfrangeBlocks = cmapText.match(/beginbfrange[\s\S]*?endbfrange/g) ?? [];
  for (const block of bfrangeBlocks) {
    const arrayRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([^\]]+)\]/g;
    let m: RegExpExecArray | null;
    while ((m = arrayRe.exec(block))) {
      const start = parseInt(m[1]!, 16);
      const dests = [...m[3]!.matchAll(/<([0-9A-Fa-f]+)>/g)].map((x) => hexToString(x[1]!));
      dests.forEach((s, i) => cmap.set(start + i, s));
    }
    const seqRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    while ((m = seqRe.exec(block))) {
      const start = parseInt(m[1]!, 16);
      const end = parseInt(m[2]!, 16);
      const destStart = m[3]!;
      const base = parseInt(destStart, 16);
      for (let cid = start; cid <= end; cid += 1) {
        const hex = (base + (cid - start)).toString(16).toUpperCase().padStart(destStart.length, '0');
        cmap.set(cid, hexToString(hex));
      }
    }
  }

  return cmap;
}

function mapHexTj(hex: string, cmap: Map<number, string>): string {
  const clean = hex.replace(/\s+/g, '');
  let out = '';
  for (let i = 0; i + 3 < clean.length; i += 4) {
    const cid = parseInt(clean.slice(i, i + 4), 16);
    out += cmap.get(cid) ?? String.fromCharCode(cid);
  }
  return out;
}

function collectCmaps(objects: PdfObject[]): Map<number, string> {
  const cmap = new Map<number, string>();
  for (const obj of objects) {
    if (!obj.stream) continue;
    if (/\/FontFile2\b/.test(obj.dict) || /\/CIDToGIDMap\b/.test(obj.dict)) continue;
    const decoded = decodeStream(obj.dict, obj.stream);
    const text = new TextDecoder('latin1').decode(decoded);
    if (!/begincmap|beginbfchar|beginbfrange/.test(text)) continue;
    for (const [k, v] of parseToUnicode(text)) cmap.set(k, v);
  }
  return cmap;
}

function contentObjectIds(objects: PdfObject[]): number[] {
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const obj of objects) {
    if (!/\/Type\s*\/Page[^s]/.test(obj.dict)) continue;
    const single = obj.dict.match(/\/Contents\s+(\d+)\s+0\s+R/);
    if (single && !seen.has(Number(single[1]))) {
      seen.add(Number(single[1]));
      ids.push(Number(single[1]));
    }
    const bracket = obj.dict.match(/\/Contents\s*\[([^\]]+)\]/);
    if (bracket) {
      for (const m of bracket[1]!.matchAll(/(\d+)\s+0\s+R/g)) {
        const id = Number(m[1]);
        if (seen.has(id)) continue;
        seen.add(id);
        ids.push(id);
      }
    }
  }
  return ids;
}

function extractRunsFromContent(content: string, cmap: Map<number, string>, page: number): TextRun[] {
  const runs: TextRun[] = [];
  let size = 11;
  let y = 0;
  const opRe =
    /\/F[12]\s+(\d+(?:\.\d+)?)\s+Tf|1 0 0 1\s+[-+\d.]+\s+([-+]?\d+(?:\.\d+)?)\s+Tm|<([0-9A-Fa-f\s]+)>\s*Tj|\(((?:\\.|[^\\)])*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
  let m: RegExpExecArray | null;
  while ((m = opRe.exec(content))) {
    if (m[1] != null) {
      size = Number(m[1]);
      continue;
    }
    if (m[2] != null) {
      y = Number(m[2]);
      continue;
    }
    if (m[3] != null) {
      const text = mapHexTj(m[3], cmap);
      if (text) runs.push({ page, y, size, text });
      continue;
    }
    if (m[4] != null) {
      const text = decodeLiteral(m[4]);
      if (text) runs.push({ page, y, size, text });
      continue;
    }
    if (m[5] != null) {
      const parts: string[] = [];
      const hexRe = /<([0-9A-Fa-f\s]+)>/g;
      let hm: RegExpExecArray | null;
      while ((hm = hexRe.exec(m[5]))) parts.push(mapHexTj(hm[1]!, cmap));
      const litRe = /\(((?:\\.|[^\\)])*)\)/g;
      while ((hm = litRe.exec(m[5]))) parts.push(decodeLiteral(hm[1]!));
      const text = parts.join('');
      if (text) runs.push({ page, y, size, text });
    }
  }
  return runs;
}

function headingPrefix(size: number): string {
  if (size >= H1_SIZE) return '# ';
  if (size >= H2_SIZE) return '## ';
  if (size >= H3_SIZE) return '### ';
  return '';
}

function reconstructMarkdown(runs: TextRun[]): string {
  const lines: string[] = [];
  let buf = '';
  let bufSize = 0;
  let bufY = Number.NaN;
  let bufPage = -1;

  const flush = () => {
    const text = buf.replace(/\s+/g, ' ').trim();
    buf = '';
    if (!text) return;
    if (bufSize <= FOOTER_SIZE) return;
    if (text === 'btai.work') return;
    if (/^\d+\s*\/\s*\d+$/.test(text)) return;
    lines.push(`${headingPrefix(bufSize)}${text}`);
  };

  for (const run of runs) {
    const newLine =
      run.page !== bufPage || !Number.isFinite(bufY) || Math.abs(run.y - bufY) > 1.5;
    if (newLine) {
      flush();
      buf = run.text;
      bufSize = run.size;
      bufY = run.y;
      bufPage = run.page;
    } else {
      buf += run.text;
      if (run.size > bufSize) bufSize = run.size;
    }
  }
  flush();
  return lines.join('\n');
}

function extractInfoTitle(objects: PdfObject[]): string {
  for (const obj of objects) {
    const hex = obj.dict.match(/\/Title\s*<([0-9A-Fa-f]+)>/);
    if (hex) {
      let h = hex[1]!;
      if (h.startsWith('FEFF') || h.startsWith('feff')) h = h.slice(4);
      return hexToString(h).trim();
    }
    const lit = obj.dict.match(/\/Title\s*\(((?:\\.|[^\\)])*)\)/);
    if (lit) return decodeLiteral(lit[1]!).trim();
  }
  return '';
}

/** Reconstructed markdown-ish text from an assembler (or ToUnicode) PDF. */
export function extractAssemblerPdfText(bytes: Uint8Array): string {
  if (bytes.byteLength < 5) return '';
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 5));
  if (!head.startsWith('%PDF-')) return '';

  const objects = parseIndirectObjects(bytes);
  const cmap = collectCmaps(objects);
  const contentIds = contentObjectIds(objects);
  const byNum = new Map(objects.map((o) => [o.num, o]));
  const runs: TextRun[] = [];

  const targets = contentIds.length
    ? contentIds
    : objects.filter((o) => o.stream && !/\/FontFile2\b/.test(o.dict)).map((o) => o.num);

  let page = 0;
  for (const id of targets) {
    const obj = byNum.get(id);
    if (!obj?.stream) continue;
    const decoded = decodeStream(obj.dict, obj.stream);
    const text = new TextDecoder('latin1').decode(decoded);
    if (!/\bTj\b|\bTJ\b/.test(text)) continue;
    page += 1;
    runs.push(...extractRunsFromContent(text, cmap, page));
  }

  const reconstructed = reconstructMarkdown(runs);
  if (reconstructed.trim()) return reconstructed;

  const title = extractInfoTitle(objects);
  return title;
}

export function assemblerPdfHasCjk(bytes: Uint8Array): boolean {
  return /[\u3400-\u9fff]/.test(extractAssemblerPdfText(bytes));
}

/** Score an assembler PDF via ToUnicode extract — not raw bytes / Latin grep. */
export function evaluateShortReportFloorFromPdf(bytes: Uint8Array): ShortReportFloorResult {
  return evaluateShortReportFloor(extractAssemblerPdfText(bytes));
}
