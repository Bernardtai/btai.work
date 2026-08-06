/**
 * Local attachment extract → AttachmentManifest (deterministic; no network).
 */

import {
  DOCX_MIME,
  PDF_MIME,
  PPTX_MIME,
  XLSX_MIME,
} from '../assets/mime-allowlist';
import {
  extractDocument,
  type DocumentExtractResult,
} from '../providers/document-extract';
import { scanAttachmentBytes } from './security';
import {
  ATTACHMENT_PARSER_VERSION,
  type AttachmentExcerpt,
  type AttachmentManifest,
  type AttachmentParseStatus,
} from './types';
import { readZipEntryByName } from './zip-reader';

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function readZipEntry(buf: Buffer, entryName: string): Buffer | null {
  return readZipEntryByName(buf, entryName);
}

function applySecurityPartial(
  status: AttachmentParseStatus,
  securityFlags: string[],
): AttachmentParseStatus {
  if (status === 'failed' || status === 'unsupported' || status === 'pending') return status;
  if (
    securityFlags.includes('macro_project_present') ||
    securityFlags.includes('external_relationship') ||
    securityFlags.includes('active_content_or_embedding')
  ) {
    return 'partial';
  }
  return status;
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractXlsx(bytes: Buffer): {
  sheet_names: string[];
  excerpts: AttachmentExcerpt[];
  full_text: string;
  limitations: string[];
  status: AttachmentParseStatus;
} {
  const limitations: string[] = ['born_digital_xlsx_extract_only'];
  const sharedBuf = readZipEntry(bytes, 'xl/sharedStrings.xml');
  const workbookBuf = readZipEntry(bytes, 'xl/workbook.xml');
  if (!workbookBuf) {
    return {
      sheet_names: [],
      excerpts: [],
      full_text: '',
      limitations: [...limitations, 'missing_workbook_xml'],
      status: 'failed',
    };
  }

  const shared: string[] = [];
  if (sharedBuf) {
    const xml = sharedBuf.toString('utf8');
    const siRe = /<si[\s\S]*?<\/si>/g;
    let sm: RegExpExecArray | null;
    while ((sm = siRe.exec(xml))) {
      const parts: string[] = [];
      const tRe = /<t[^>]*>([^<]*)<\/t>/g;
      let tm: RegExpExecArray | null;
      while ((tm = tRe.exec(sm[0]))) parts.push(decodeXmlEntities(tm[1]!));
      shared.push(parts.join(''));
    }
  } else {
    limitations.push('no_shared_strings');
  }

  const wb = workbookBuf.toString('utf8');
  const sheet_names: string[] = [];
  const sheetRe = /<sheet[^>]*name="([^"]+)"[^>]*\/?>/g;
  let shm: RegExpExecArray | null;
  while ((shm = sheetRe.exec(wb))) sheet_names.push(decodeXmlEntities(shm[1]!));

  const excerpts: AttachmentExcerpt[] = [];
  const textParts: string[] = [];
  const maxSheets = Math.min(sheet_names.length || 1, 8);
  for (let i = 0; i < maxSheets; i += 1) {
    const path = `xl/worksheets/sheet${i + 1}.xml`;
    const sheetBuf = readZipEntry(bytes, path);
    if (!sheetBuf) continue;
    const sheetName = sheet_names[i] ?? `Sheet${i + 1}`;
    const xml = sheetBuf.toString('utf8');
    const cellRe =
      /<c\b([^>]*)>(?:[\s\S]*?<v>([^<]*)<\/v>)?/g;
    let cm: RegExpExecArray | null;
    const rows = new Map<number, string[]>();
    while ((cm = cellRe.exec(xml))) {
      const attrs = cm[1] ?? '';
      const ref = /r="([A-Z]+)(\d+)"/.exec(attrs);
      if (!ref) continue;
      const row = Number(ref[2]);
      const t = /t="([^"]*)"/.exec(attrs)?.[1] ?? '';
      const v = cm[2] ?? '';
      let val = v;
      if (t === 's') {
        const idx = Number(v);
        val = Number.isFinite(idx) ? shared[idx] ?? '' : '';
      }
      if (!val.trim()) continue;
      const arr = rows.get(row) ?? [];
      arr.push(val.trim());
      rows.set(row, arr);
    }
    const sorted = [...rows.entries()].sort((a, b) => a[0] - b[0]).slice(0, 80);
    for (const [row, cells] of sorted) {
      const line = cells.join('\t');
      textParts.push(`${sheetName}!R${row}: ${line}`);
      if (excerpts.length < 40) {
        excerpts.push({ loc: { kind: 'sheet', sheet: sheetName, row }, text: line });
      }
    }
  }

  const full_text = textParts.join('\n');
  if (!full_text.trim()) {
    limitations.push('no_extractable_cell_text');
    return { sheet_names, excerpts, full_text: '', limitations, status: 'partial' };
  }
  return { sheet_names, excerpts, full_text, limitations, status: 'ready' };
}

function extractPptx(bytes: Buffer): {
  slide_count: number | null;
  excerpts: AttachmentExcerpt[];
  full_text: string;
  limitations: string[];
  status: AttachmentParseStatus;
} {
  const limitations: string[] = [
    'pptx_local_slide_text_extract',
    'pptx_layout_not_reconstructed',
    'workers_ai_tomarkdown_does_not_support_pptx',
  ];
  const excerpts: AttachmentExcerpt[] = [];
  const parts: string[] = [];
  let slide = 1;
  let found = 0;
  // Scan first 30 slides
  while (slide <= 30) {
    const buf = readZipEntry(bytes, `ppt/slides/slide${slide}.xml`);
    if (!buf) break;
    found += 1;
    const xml = buf.toString('utf8');
    const texts: string[] = [];
    const tRe = /<a:t[^>]*>([^<]*)<\/a:t>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tRe.exec(xml))) {
      const t = decodeXmlEntities(tm[1]!).trim();
      if (t) texts.push(t);
    }
    const joined = texts.join(' ').trim();
    if (joined) {
      parts.push(`Slide ${slide}: ${joined}`);
      excerpts.push({ loc: { kind: 'slide', slide }, text: joined.slice(0, 2_000) });
    }
    slide += 1;
  }

  if (found === 0) {
    return {
      slide_count: null,
      excerpts: [],
      full_text: '',
      limitations: [...limitations, 'no_slides_found', 'pptx_capability_gap_partial'],
      status: 'unsupported',
    };
  }
  const full_text = parts.join('\n');
  if (!full_text.trim()) {
    return {
      slide_count: found,
      excerpts: [],
      full_text: '',
      limitations: [...limitations, 'no_extractable_slide_text'],
      status: 'partial',
    };
  }
  return {
    slide_count: found,
    excerpts,
    full_text,
    limitations,
    status: 'partial', // honest: no full layout / notes / charts
  };
}

function fromDocumentExtract(
  assetId: string,
  hash: string,
  byteSize: number,
  extract: DocumentExtractResult,
  securityFlags: string[],
): AttachmentManifest {
  const limitations = [...extract.limitations];
  let status: AttachmentParseStatus = 'ready';
  if (!extract.magic_ok) status = 'failed';
  else if (
    extract.paragraph_count === 0 ||
    limitations.includes('possible_scanned_or_image_only_pdf') ||
    limitations.includes('no_extractable_text_streams')
  ) {
    status = 'partial';
    if (!limitations.includes('needs_ocr')) limitations.push('needs_ocr');
  } else if (securityFlags.includes('macro_project_present') || securityFlags.includes('external_relationship')) {
    status = 'partial';
  }

  const excerpts: AttachmentExcerpt[] = extract.paragraphs.slice(0, 40).map((p) => ({
    loc: { kind: 'paragraph' as const, index: p.index },
    text: p.text,
  }));

  return {
    asset_id: assetId,
    content_hash: hash,
    mime: extract.mime,
    byte_size: byteSize,
    status,
    parser: { id: 'local.document-extract', version: ATTACHMENT_PARSER_VERSION },
    provenance: {
      page_count: extract.page_count,
      paragraph_count: extract.paragraph_count,
      excerpts,
    },
    limitations,
    security_flags: securityFlags,
    full_text: extract.full_text,
    evidence: { text_chars: extract.full_text.length, untrusted: true },
  };
}

export async function parseAttachmentLocal(input: {
  asset_id: string;
  bytes: Uint8Array;
  mime: string;
}): Promise<AttachmentManifest> {
  const hash = await sha256Hex(input.bytes);
  const byte_size = input.bytes.byteLength;
  const scan = scanAttachmentBytes(input.bytes, input.mime);

  if (!scan.ok) {
    return {
      asset_id: input.asset_id,
      content_hash: hash,
      mime: input.mime,
      byte_size,
      status: 'failed',
      parser: { id: 'local.security-scan', version: ATTACHMENT_PARSER_VERSION },
      provenance: { excerpts: [] },
      limitations: ['security_scan_failed', ...scan.flags],
      security_flags: scan.flags,
      evidence: { text_chars: 0, untrusted: true },
    };
  }

  const mime = input.mime;
  const buf = Buffer.from(input.bytes);

  if (mime === PDF_MIME || mime === DOCX_MIME || mime.includes('pdf') || mime.includes('wordprocessingml')) {
    const extract = extractDocument(input.bytes, mime);
    return fromDocumentExtract(input.asset_id, hash, byte_size, extract, scan.flags);
  }

  if (mime === XLSX_MIME || mime.includes('spreadsheetml') || scan.ooxml_kind === 'xlsx') {
    const x = extractXlsx(buf);
    const status = applySecurityPartial(x.status, scan.flags);
    return {
      asset_id: input.asset_id,
      content_hash: hash,
      mime: XLSX_MIME,
      byte_size,
      status,
      parser: { id: 'local.xlsx-extract', version: ATTACHMENT_PARSER_VERSION },
      provenance: { sheet_names: x.sheet_names, excerpts: x.excerpts },
      limitations:
        status === 'partial' && status !== x.status
          ? [...x.limitations, 'security_flags_forced_partial']
          : x.limitations,
      security_flags: scan.flags,
      full_text: x.full_text,
      evidence: { text_chars: x.full_text.length, untrusted: true },
    };
  }

  if (mime === PPTX_MIME || mime.includes('presentationml') || scan.ooxml_kind === 'pptx') {
    const p = extractPptx(buf);
    const status = applySecurityPartial(p.status, scan.flags);
    return {
      asset_id: input.asset_id,
      content_hash: hash,
      mime: PPTX_MIME,
      byte_size,
      status,
      parser: { id: 'local.pptx-extract', version: ATTACHMENT_PARSER_VERSION },
      provenance: { slide_count: p.slide_count, excerpts: p.excerpts },
      limitations:
        status === 'partial' && status !== p.status
          ? [...p.limitations, 'security_flags_forced_partial']
          : p.limitations,
      security_flags: scan.flags,
      full_text: p.full_text,
      evidence: { text_chars: p.full_text.length, untrusted: true },
    };
  }

  if (mime.startsWith('text/')) {
    const text = new TextDecoder('utf-8').decode(input.bytes).slice(0, 200_000);
    return {
      asset_id: input.asset_id,
      content_hash: hash,
      mime,
      byte_size,
      status: 'ready',
      parser: { id: 'local.text', version: ATTACHMENT_PARSER_VERSION },
      provenance: {
        excerpts: text.trim()
          ? [{ loc: { kind: 'document' }, text: text.slice(0, 4_000) }]
          : [],
      },
      limitations: [],
      security_flags: scan.flags,
      full_text: text,
      evidence: { text_chars: text.length, untrusted: true },
    };
  }

  if (mime.startsWith('image/')) {
    return {
      asset_id: input.asset_id,
      content_hash: hash,
      mime,
      byte_size,
      // Not "understood": no OCR/vision in this baseline — partial + limitations.
      status: 'partial',
      parser: { id: 'local.image-meta', version: ATTACHMENT_PARSER_VERSION },
      provenance: { excerpts: [] },
      limitations: [
        'image_bytes_not_ocr_transcribed_for_planner',
        'image_content_not_understood',
        'needs_vision_or_ocr',
      ],
      security_flags: scan.flags,
      evidence: { text_chars: 0, untrusted: true },
    };
  }

  return {
    asset_id: input.asset_id,
    content_hash: hash,
    mime,
    byte_size,
    status: 'unsupported',
    parser: { id: 'local.unsupported', version: ATTACHMENT_PARSER_VERSION },
    provenance: { excerpts: [] },
    limitations: ['unsupported_mime_for_chat_ingest'],
    security_flags: scan.flags,
    evidence: { text_chars: 0, untrusted: true },
  };
}

export { sha256Hex };
