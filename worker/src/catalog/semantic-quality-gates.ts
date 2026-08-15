/**
 * Semantic quality gates for official Crew artifacts (beyond magic-bytes existence).
 */

import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

export type SemanticGateResult = {
  gate_id: string;
  ok: boolean;
  detail: string;
};

function readZipEntry(buf: Buffer, entryName: string): Buffer | null {
  let offset = 0;
  while (offset + 30 < buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const compression = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const data = buf.subarray(dataStart, dataStart + compSize);
    if (name === entryName) {
      if (compression === 0) return Buffer.from(data);
      if (compression === 8) return inflateSync(data);
      return null;
    }
    offset = dataStart + compSize;
  }
  return null;
}

function extractDocxText(bytes: Buffer): {
  text: string;
  headings: string[];
  hasTable: boolean;
  hasEmbeddedImage: boolean;
} {
  const xmlBuf = readZipEntry(bytes, 'word/document.xml');
  if (!xmlBuf) {
    return { text: '', headings: [], hasTable: false, hasEmbeddedImage: false };
  }
  const xml = xmlBuf.toString('utf8');
  const runs: string[] = [];
  const tRe = /<w:t[^>]*>([^<]*)<\/w:t>/g;
  let m: RegExpExecArray | null;
  while ((m = tRe.exec(xml))) {
    runs.push(
      m[1]!
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>'),
    );
  }
  const headings: string[] = [];
  const pRe = /<w:p[\s\S]*?<\/w:p>/g;
  let pm: RegExpExecArray | null;
  while ((pm = pRe.exec(xml))) {
    const block = pm[0];
    const style = block.match(/<w:pStyle[^>]*w:val="([^"]+)"/)?.[1] ?? '';
    if (/Heading|Title/i.test(style)) {
      const parts: string[] = [];
      const tr = /<w:t[^>]*>([^<]*)<\/w:t>/g;
      let tm: RegExpExecArray | null;
      while ((tm = tr.exec(block))) parts.push(tm[1]!);
      const h = parts.join('').trim();
      if (h) headings.push(h);
    }
  }
  const hasEmbeddedImage =
    xml.includes('a:blip') || Boolean(readZipEntry(bytes, 'word/media/image1.png'));
  return {
    text: runs.join(' '),
    headings,
    hasTable: xml.includes('<w:tbl'),
    hasEmbeddedImage,
  };
}

export function validateDocxSemantics(
  bytes: Buffer,
  opts: {
    requiredPhrases?: string[];
    minChars?: number;
    minHeadings?: number;
    requireTable?: boolean;
    requireImage?: boolean;
  } = {},
): SemanticGateResult[] {
  const results: SemanticGateResult[] = [];
  const pk = bytes[0] === 0x50 && bytes[1] === 0x4b;
  results.push({
    gate_id: 'DOCX-A1-pk-ooxml',
    ok: pk && Boolean(readZipEntry(bytes, 'word/document.xml')),
    detail: pk ? 'PK+document.xml' : 'missing PK/OOXML',
  });
  if (!pk) return results;

  results.push({
    gate_id: 'DOCX-A2-styles',
    ok: Boolean(readZipEntry(bytes, 'word/styles.xml')),
    detail: readZipEntry(bytes, 'word/styles.xml') ? 'styles.xml present' : 'missing word/styles.xml',
  });
  results.push({
    gate_id: 'DOCX-A3-numbering',
    ok: Boolean(readZipEntry(bytes, 'word/numbering.xml')),
    detail: readZipEntry(bytes, 'word/numbering.xml')
      ? 'numbering.xml present'
      : 'missing word/numbering.xml',
  });

  const { text, headings, hasTable, hasEmbeddedImage } = extractDocxText(bytes);
  const minChars = opts.minChars ?? 400;
  results.push({
    gate_id: 'DOCX-S1-body-length',
    ok: text.length >= minChars,
    detail: `chars=${text.length} min=${minChars}`,
  });
  const minHeadings = opts.minHeadings ?? 2;
  results.push({
    gate_id: 'DOCX-S2-headings',
    ok: headings.length >= minHeadings,
    detail: `headings=${headings.length} min=${minHeadings}`,
  });
  for (const phrase of opts.requiredPhrases ?? []) {
    results.push({
      gate_id: `DOCX-S3-phrase:${phrase.slice(0, 24)}`,
      ok: text.toLowerCase().includes(phrase.toLowerCase()),
      detail: phrase,
    });
  }
  if (opts.requireTable) {
    results.push({
      gate_id: 'DOCX-S4-table',
      ok: hasTable,
      detail: hasTable ? 'w:tbl present' : 'no w:tbl — claim unsupported',
    });
  }
  if (opts.requireImage) {
    results.push({
      gate_id: 'DOCX-S5-image',
      ok: hasEmbeddedImage,
      detail: hasEmbeddedImage ? 'embedded image' : 'no embedded image',
    });
  }
  return results;
}

export function validatePdfSemantics(bytes: Buffer, opts: { minBytes?: number } = {}): SemanticGateResult[] {
  const minBytes = opts.minBytes ?? 200;
  const header = bytes.subarray(0, 5).toString('utf8') === '%PDF-';
  return [
    {
      gate_id: 'PDF-A1-header',
      ok: header,
      detail: header ? '%PDF-' : 'missing %PDF-',
    },
    {
      gate_id: 'PDF-S1-size',
      ok: bytes.length >= minBytes,
      detail: `bytes=${bytes.length}`,
    },
  ];
}

export function validateMp4Semantics(
  bytes: Buffer,
  opts: { minBytes?: number } = {},
): SemanticGateResult[] {
  const minBytes = opts.minBytes ?? 10_000;
  const head = bytes.subarray(0, 64);
  const ftyp = head.includes(Buffer.from('ftyp'));
  return [
    {
      gate_id: 'MP4-A1-ftyp',
      ok: ftyp,
      detail: ftyp ? 'ftyp' : 'missing ftyp',
    },
    {
      gate_id: 'MP4-S1-size',
      ok: bytes.length >= minBytes,
      detail: `bytes=${bytes.length}`,
    },
  ];
}

export function validateImageSemantics(
  bytes: Buffer,
  opts: { minBytes?: number; rejectExactDuplicateOf?: Buffer } = {},
): SemanticGateResult[] {
  const minBytes = opts.minBytes ?? 2_000;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const results: SemanticGateResult[] = [
    {
      gate_id: 'IMG-A1-magic',
      ok: isPng || isJpeg,
      detail: isPng ? 'PNG' : isJpeg ? 'JPEG' : 'unknown',
    },
    {
      gate_id: 'IMG-S1-size',
      ok: bytes.length >= minBytes,
      detail: `bytes=${bytes.length}`,
    },
  ];
  if (opts.rejectExactDuplicateOf) {
    const a = createHash('sha256').update(bytes).digest('hex');
    const b = createHash('sha256').update(opts.rejectExactDuplicateOf).digest('hex');
    results.push({
      gate_id: 'IMG-S2-not-duplicate',
      ok: a !== b,
      detail: a === b ? 'exact duplicate of reference' : 'unique',
    });
  }
  return results;
}

export function validateTextPackSemantics(
  text: string,
  opts: {
    requiredSections?: string[];
    forbiddenClaims?: RegExp[];
    minChars?: number;
  } = {},
): SemanticGateResult[] {
  const results: SemanticGateResult[] = [];
  const minChars = opts.minChars ?? 200;
  results.push({
    gate_id: 'TEXT-S1-length',
    ok: text.length >= minChars,
    detail: `chars=${text.length}`,
  });
  for (const section of opts.requiredSections ?? []) {
    results.push({
      gate_id: `TEXT-S2-section:${section.slice(0, 32)}`,
      ok: text.toLowerCase().includes(section.toLowerCase()),
      detail: section,
    });
  }
  for (const re of opts.forbiddenClaims ?? []) {
    results.push({
      gate_id: `TEXT-S3-forbidden:${re.source.slice(0, 32)}`,
      ok: !re.test(text),
      detail: re.source,
    });
  }
  return results;
}

export function allGatesPass(results: SemanticGateResult[]): boolean {
  return results.every((r) => r.ok);
}
