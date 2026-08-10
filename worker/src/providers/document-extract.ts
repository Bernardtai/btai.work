/**
 * Born-digital DOCX / PDF text+structure extraction (deterministic, no OCR).
 * Scanned/image-only PDFs are honestly reported as unsupported.
 */

import { readZipEntryByName } from '../attachments/zip-reader';

export type ExtractedParagraph = {
  index: number;
  text: string;
  style?: string;
};

export type ExtractedHeading = {
  level: number;
  text: string;
  paragraph_index: number;
};

export type ExtractedTable = {
  index: number;
  rows: string[][];
};

export type ExtractedField = {
  key: string;
  value: string;
  source: string;
};

export type DocumentExtractResult = {
  format: 'docx' | 'pdf' | 'unknown';
  mime: string;
  page_count: number | null;
  paragraph_count: number;
  headings: ExtractedHeading[];
  paragraphs: ExtractedParagraph[];
  tables: ExtractedTable[];
  fields: ExtractedField[];
  full_text: string;
  limitations: string[];
  sensitive_flags: string[];
  magic_ok: boolean;
};

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PDF_MIME = 'application/pdf';

function readZipEntry(buf: Buffer, entryName: string): Buffer | null {
  return readZipEntryByName(buf, entryName);
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function detectSensitive(text: string): string[] {
  const flags: string[] = [];
  if (/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(text)) {
    flags.push('email_pattern_detected');
  }
  if (/\b(?:\+?\d[\d\s().-]{7,}\d)\b/.test(text)) {
    flags.push('phone_like_pattern_detected');
  }
  if (/\b(?:\d[ -]*?){13,19}\b/.test(text)) {
    flags.push('long_digit_sequence_detected');
  }
  return flags;
}

function extractFieldsFromText(paragraphs: ExtractedParagraph[]): ExtractedField[] {
  const fields: ExtractedField[] = [];
  for (const p of paragraphs) {
    const m = /^([^:\n]{2,48})\s*:\s*(.+)$/.exec(p.text.trim());
    if (!m) continue;
    const key = m[1]!.trim();
    const value = m[2]!.trim();
    if (key.length < 2 || value.length < 1) continue;
    if (/^https?:\/\//i.test(key)) continue;
    fields.push({
      key,
      value,
      source: `paragraph[${p.index}]`,
    });
  }
  return fields;
}

function extractDocx(bytes: Buffer): DocumentExtractResult {
  const limitations: string[] = [];
  const magic_ok = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!magic_ok) {
    return emptyResult('docx', DOCX_MIME, ['invalid_docx_magic'], false);
  }
  const xmlBuf = readZipEntry(bytes, 'word/document.xml');
  if (!xmlBuf) {
    return emptyResult('docx', DOCX_MIME, ['missing_word_document_xml'], magic_ok);
  }
  const xml = xmlBuf.toString('utf8');
  const paragraphs: ExtractedParagraph[] = [];
  const headings: ExtractedHeading[] = [];
  const tables: ExtractedTable[] = [];

  const pRe = /<w:p[\s\S]*?<\/w:p>/g;
  let pm: RegExpExecArray | null;
  let pIndex = 0;
  while ((pm = pRe.exec(xml))) {
    const block = pm[0];
    const style = block.match(/<w:pStyle[^>]*w:val="([^"]+)"/)?.[1] ?? '';
    const parts: string[] = [];
    const tRe = /<w:t[^>]*>([^<]*)<\/w:t>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tRe.exec(block))) {
      parts.push(decodeXmlEntities(tm[1]!));
    }
    const text = parts.join('').trim();
    if (!text) continue;
    paragraphs.push({ index: pIndex, text, style: style || undefined });
    const headingMatch = style.match(/Heading(\d)|Title/i);
    if (headingMatch) {
      const level = /Title/i.test(style) ? 1 : Number(headingMatch[1] || 1);
      headings.push({ level, text, paragraph_index: pIndex });
    } else if (/^Heading/i.test(style)) {
      headings.push({ level: 2, text, paragraph_index: pIndex });
    }
    pIndex += 1;
  }

  const tblRe = /<w:tbl[\s\S]*?<\/w:tbl>/g;
  let tblIdx = 0;
  let tm2: RegExpExecArray | null;
  while ((tm2 = tblRe.exec(xml))) {
    const tbl = tm2[0];
    const rows: string[][] = [];
    const trRe = /<w:tr[\s\S]*?<\/w:tr>/g;
    let tr: RegExpExecArray | null;
    while ((tr = trRe.exec(tbl))) {
      const cells: string[] = [];
      const tcRe = /<w:tc[\s\S]*?<\/w:tc>/g;
      let tc: RegExpExecArray | null;
      while ((tc = tcRe.exec(tr[0]))) {
        const cellParts: string[] = [];
        const ct = /<w:t[^>]*>([^<]*)<\/w:t>/g;
        let ctm: RegExpExecArray | null;
        while ((ctm = ct.exec(tc[0]))) cellParts.push(decodeXmlEntities(ctm[1]!));
        cells.push(cellParts.join('').trim());
      }
      if (cells.some((c) => c.length > 0)) rows.push(cells);
    }
    if (rows.length) {
      tables.push({ index: tblIdx, rows });
      tblIdx += 1;
    }
  }

  if (!readZipEntry(bytes, 'word/media/image1.png') && !xml.includes('a:blip')) {
    // ok — no images
  } else {
    limitations.push('embedded_images_present_but_not_ocr_transcribed');
  }

  limitations.push('born_digital_docx_extract_only');
  limitations.push('not_ocr_scanned_pages');

  const full_text = paragraphs.map((p) => p.text).join('\n');
  const fields = extractFieldsFromText(paragraphs);
  return {
    format: 'docx',
    mime: DOCX_MIME,
    page_count: null,
    paragraph_count: paragraphs.length,
    headings,
    paragraphs,
    tables,
    fields,
    full_text,
    limitations,
    sensitive_flags: detectSensitive(full_text),
    magic_ok,
  };
}

/** Extract printable strings from PDF content streams (born-digital text PDFs). */
function extractPdf(bytes: Buffer): DocumentExtractResult {
  const limitations: string[] = [];
  const head = bytes.subarray(0, 5).toString('latin1');
  const magic_ok = head.startsWith('%PDF-');
  if (!magic_ok) {
    return emptyResult('pdf', PDF_MIME, ['invalid_pdf_magic'], false);
  }

  const asLatin = bytes.toString('latin1');
  const pageMatches = asLatin.match(/\/Type\s*\/Page[^s]/g) ?? [];
  const page_count = pageMatches.length || null;

  const strings: string[] = [];
  // Literal strings (...)
  const litRe = /\((?:\\.|[^\\)])*\)/g;
  let lm: RegExpExecArray | null;
  while ((lm = litRe.exec(asLatin))) {
    const raw = lm[0].slice(1, -1);
    const decoded = raw
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\')
      .replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
    const cleaned = decoded.replace(/[^\x09\x0a\x0d\x20-\x7e\u0080-\u024f\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef\u2018-\u201c]/g, '').trim();
    if (cleaned.length >= 2) strings.push(cleaned);
  }

  // Also pick Tj operators' nearby strings already captured; dedupe consecutive.
  const paragraphs: ExtractedParagraph[] = [];
  let last = '';
  let idx = 0;
  for (const s of strings) {
    if (s === last) continue;
    // Skip PDF internals
    if (/^(Identity|Adobe|Helvetica|Times|Courier|F\d+|DeviceRGB|Font)/i.test(s)) continue;
    if (s.length < 2) continue;
    paragraphs.push({ index: idx, text: s });
    last = s;
    idx += 1;
  }

  if (paragraphs.length === 0) {
    limitations.push('no_extractable_text_streams');
    limitations.push('possible_scanned_or_image_only_pdf');
    limitations.push('ocr_not_available_in_this_crew');
  }

  limitations.push('born_digital_pdf_string_extract');
  limitations.push('not_ocr_scanned_pages');
  limitations.push('pdf_table_structure_not_reconstructed');

  const headings: ExtractedHeading[] = [];
  for (const p of paragraphs.slice(0, 40)) {
    if (p.text.length <= 80 && /^[A-Z0-9][A-Za-z0-9 .,&/-]{2,}$/.test(p.text) && !/[.!?]$/.test(p.text)) {
      headings.push({ level: 2, text: p.text, paragraph_index: p.index });
    }
  }

  const full_text = paragraphs.map((p) => p.text).join('\n');
  return {
    format: 'pdf',
    mime: PDF_MIME,
    page_count,
    paragraph_count: paragraphs.length,
    headings: headings.slice(0, 20),
    paragraphs,
    tables: [],
    fields: extractFieldsFromText(paragraphs),
    full_text,
    limitations,
    sensitive_flags: detectSensitive(full_text),
    magic_ok,
  };
}

function emptyResult(
  format: DocumentExtractResult['format'],
  mime: string,
  limitations: string[],
  magic_ok: boolean,
): DocumentExtractResult {
  return {
    format,
    mime,
    page_count: null,
    paragraph_count: 0,
    headings: [],
    paragraphs: [],
    tables: [],
    fields: [],
    full_text: '',
    limitations,
    sensitive_flags: [],
    magic_ok,
  };
}

export function detectDocumentMime(bytes: Uint8Array, hintedMime?: string): string {
  if (bytes.length >= 5) {
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 5));
    if (head.startsWith('%PDF-')) return PDF_MIME;
  }
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) return DOCX_MIME;
  if (hintedMime?.includes('pdf')) return PDF_MIME;
  if (hintedMime?.includes('wordprocessingml') || hintedMime?.includes('docx')) return DOCX_MIME;
  return hintedMime || 'application/octet-stream';
}

export function extractDocument(
  bytes: Uint8Array,
  hintedMime?: string,
): DocumentExtractResult {
  const buf = Buffer.from(bytes);
  const mime = detectDocumentMime(bytes, hintedMime);
  if (mime === PDF_MIME) return extractPdf(buf);
  if (mime === DOCX_MIME) return extractDocx(buf);
  return emptyResult('unknown', mime, ['unsupported_mime_for_born_digital_extract'], false);
}

export { DOCX_MIME, PDF_MIME };
