/**
 * Basic attachment security guards: magic bytes, OOXML ZIP caps, macro / external rel hints.
 * Fail-closed on zip bomb, path traversal, ZIP64, MIME/kind mismatch, encrypted PDF.
 * GP bit 3 / data descriptors are supported via central-directory sizes (see zip-reader).
 */

import {
  DOCX_MIME,
  PDF_MIME,
  PPTX_MIME,
  XLSX_MIME,
} from '../assets/mime-allowlist';
import {
  inflateZipEntryToString,
  listZipEntriesFromCentralDirectory,
  MAX_COMPRESSION_RATIO,
  MAX_SINGLE_ENTRY,
  MAX_UNCOMPRESSED_TOTAL,
  MAX_ZIP_ENTRIES,
} from './zip-reader';

export {
  MAX_ZIP_ENTRIES,
  MAX_UNCOMPRESSED_TOTAL,
  MAX_SINGLE_ENTRY,
  MAX_COMPRESSION_RATIO,
};

export type SecurityScanResult = {
  ok: boolean;
  magic_ok: boolean;
  flags: string[];
  /** Detected container kind when ZIP. */
  ooxml_kind?: 'docx' | 'xlsx' | 'pptx' | 'zip_unknown';
};

function isPdf(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  return (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function expectedKindFromMime(mime: string): 'docx' | 'xlsx' | 'pptx' | null {
  const m = mime.toLowerCase();
  if (m === DOCX_MIME || m.includes('wordprocessingml')) return 'docx';
  if (m === XLSX_MIME || m.includes('spreadsheetml')) return 'xlsx';
  if (m === PPTX_MIME || m.includes('presentationml')) return 'pptx';
  return null;
}

/** Prefer [Content_Types].xml Overrides; fall back to required part paths. */
export function detectOoxmlKindFromEntries(
  names: string[],
  contentTypesXml: string | null,
): SecurityScanResult['ooxml_kind'] {
  if (contentTypesXml) {
    if (
      /wordprocessingml\.document\.main/i.test(contentTypesXml) ||
      /PartName="\/word\/document\.xml"/i.test(contentTypesXml)
    ) {
      return 'docx';
    }
    if (
      /spreadsheetml\.sheet\.main/i.test(contentTypesXml) ||
      /PartName="\/xl\/workbook\.xml"/i.test(contentTypesXml)
    ) {
      return 'xlsx';
    }
    if (
      /presentationml\.presentation\.main/i.test(contentTypesXml) ||
      /PartName="\/ppt\/presentation\.xml"/i.test(contentTypesXml)
    ) {
      return 'pptx';
    }
  }
  const hasWord = names.includes('word/document.xml');
  const hasXl = names.includes('xl/workbook.xml');
  const hasPpt = names.includes('ppt/presentation.xml');
  const hits = [hasWord, hasXl, hasPpt].filter(Boolean).length;
  if (hits !== 1) return 'zip_unknown';
  if (hasWord) return 'docx';
  if (hasXl) return 'xlsx';
  if (hasPpt) return 'pptx';
  return 'zip_unknown';
}

function requiredPartForKind(kind: 'docx' | 'xlsx' | 'pptx'): string {
  if (kind === 'docx') return 'word/document.xml';
  if (kind === 'xlsx') return 'xl/workbook.xml';
  return 'ppt/presentation.xml';
}

/**
 * Scan bytes before parse. Does not follow external URLs.
 */
export function scanAttachmentBytes(
  bytes: Uint8Array,
  hintedMime?: string,
): SecurityScanResult {
  const flags: string[] = [];
  const mime = (hintedMime ?? '').toLowerCase();

  if (mime === PDF_MIME || mime.includes('pdf') || isPdf(bytes)) {
    const magic_ok = isPdf(bytes);
    if (!magic_ok) flags.push('invalid_pdf_magic');
    if (magic_ok) {
      const latin = Buffer.from(bytes.subarray(0, Math.min(bytes.length, 512_000))).toString(
        'latin1',
      );
      if (/\/Encrypt\b/.test(latin)) {
        flags.push('pdf_encrypted');
      }
    }
    const fatal = !magic_ok || flags.includes('pdf_encrypted');
    return { ok: !fatal, magic_ok, flags };
  }

  if (
    mime === DOCX_MIME ||
    mime === XLSX_MIME ||
    mime === PPTX_MIME ||
    mime.includes('openxmlformats') ||
    isZip(bytes)
  ) {
    if (!isZip(bytes)) {
      flags.push('invalid_ooxml_zip_magic');
      return { ok: false, magic_ok: false, flags };
    }
    const listed = listZipEntriesFromCentralDirectory(Buffer.from(bytes));
    if (!listed.ok) {
      flags.push(listed.error);
      return { ok: false, magic_ok: true, flags };
    }
    const entries = listed.entries;
    const names = entries.map((e) => e.name);

    if (!names.some((n) => n === '[Content_Types].xml')) {
      flags.push('missing_content_types');
    }

    const ctEntry = entries.find((e) => e.name === '[Content_Types].xml');
    const contentTypesXml = ctEntry ? inflateZipEntryToString(ctEntry) : null;
    const ooxml_kind = detectOoxmlKindFromEntries(names, contentTypesXml);

    if (ooxml_kind && ooxml_kind !== 'zip_unknown') {
      const required = requiredPartForKind(ooxml_kind);
      if (!names.includes(required)) {
        flags.push('missing_required_ooxml_part');
      }
    }

    const expected = expectedKindFromMime(mime);
    if (expected && ooxml_kind !== expected) {
      flags.push('mime_kind_mismatch');
    }
    if (expected && ooxml_kind === 'zip_unknown') {
      flags.push('zip_unknown');
    }
    if (!expected && ooxml_kind === 'zip_unknown' && mime.includes('openxmlformats')) {
      flags.push('zip_unknown');
    }

    if (names.some((n) => /vbaProject\.bin$/i.test(n) || /macrosheets\//i.test(n))) {
      flags.push('macro_project_present');
    }
    if (names.some((n) => /xl\/activeX\//i.test(n) || /embeddings\//i.test(n))) {
      flags.push('active_content_or_embedding');
    }

    for (const entry of entries) {
      if (!/\[Content_Types\]\.xml$|_rels\/.+\.rels$/i.test(entry.name)) continue;
      const xml = inflateZipEntryToString(entry);
      if (!xml) continue;
      if (/TargetMode\s*=\s*"External"/i.test(xml) || /Target\s*=\s*"https?:\/\//i.test(xml)) {
        flags.push('external_relationship');
      }
    }

    const fatal =
      flags.includes('zip_bomb_or_entry_limit') ||
      flags.includes('zip_path_traversal') ||
      flags.includes('zip64_unsupported') ||
      flags.includes('zip_eocd_missing') ||
      flags.includes('zip_truncated_or_corrupt') ||
      flags.includes('zip_compression_unsupported') ||
      flags.includes('missing_content_types') ||
      flags.includes('missing_required_ooxml_part') ||
      flags.includes('mime_kind_mismatch') ||
      flags.includes('zip_unknown');

    return {
      ok: !fatal,
      magic_ok: true,
      flags,
      ooxml_kind,
    };
  }

  if (mime.startsWith('image/')) {
    return { ok: true, magic_ok: true, flags };
  }
  if (mime.startsWith('text/')) {
    return { ok: true, magic_ok: true, flags };
  }

  flags.push('unsupported_mime_for_security_scan');
  return { ok: false, magic_ok: false, flags };
}
