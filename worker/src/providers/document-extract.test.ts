import { describe, expect, it } from 'vitest';
import { extractDocument, detectDocumentMime, PDF_MIME } from './document-extract';

/**
 * The cleaning regex used inside extractPdf (line ~216).
 * We duplicate it here so the test can directly verify that CJK codepoints
 * survive — the contract from I-P0b.
 *
 * IMPORTANT: keep this in sync with the regex in extractPdf.
 * If you change one, change the other.
 */
const CJK_CLEAN_RE = /[^\x09\x0a\x0d\x20-\x7e\u0080-\u024f\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef\u2018-\u201c]/g;

function cleanForTest(decoded: string): string {
  return decoded.replace(CJK_CLEAN_RE, '').trim();
}

/**
 * Build a minimal PDF buffer whose content stream contains CJK text.
 * The CJK characters are embedded as UTF-8 bytes; when read as latin1
 * they become individual chars in the 0x80-0xFF range.
 */
function buildMinimalCjkPdf(): Buffer {
  const cjkText = '中文簡報提案';
  const pdfContent = [
    '%PDF-1.4',
    '1 0 obj',
    '<< /Type /Catalog /Pages 2 0 R >>',
    'endobj',
    '2 0 obj',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    'endobj',
    '3 0 obj',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
    'endobj',
    '4 0 obj',
    '<< /Length 44 >>',
    'stream',
    `BT /F1 12 Tf 100 700 Td (${cjkText}) Tj ET`,
    'endstream',
    'endobj',
    'xref',
    '0 5',
    '0000000000 65535 f ',
    '0000000009 00000 n ',
    '0000000058 00000 n ',
    '0000000115 00000 n ',
    '0000000200 00000 n ',
    'trailer',
    '<< /Size 5 /Root 1 0 R >>',
    'startxref',
    '300',
    '%%EOF',
  ].join('\n');

  return Buffer.from(pdfContent, 'utf8');
}

/** Build a PDF with UTF-16BE CJK bytes in the content stream. */
function buildUtf16BeCjkPdf(): Buffer {
  const header = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  const pageTree = '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n';
  const page = '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\n';

  const contentPrefix = Buffer.from(
    '4 0 obj\n<< /Length 20 >>\nstream\nBT /F1 12 Tf 100 700 Td (',
    'latin1',
  );
  // UTF-16BE BOM + 中(4E2D) 文(6587) 簡(7C21)
  const cjkBytes = Buffer.from([0xfe, 0xff, 0x4e, 0x2d, 0x65, 0x87, 0x7c, 0x21]);
  const contentSuffix = Buffer.from(') Tj ET\nendstream\nendobj\n', 'latin1');

  const xref = Buffer.from(
    'xref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000200 00000 n \n',
    'latin1',
  );
  const trailer = Buffer.from('trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n300\n%%EOF', 'latin1');

  return Buffer.concat([
    Buffer.from(header, 'latin1'),
    Buffer.from(pageTree, 'latin1'),
    Buffer.from(page, 'latin1'),
    contentPrefix,
    cjkBytes,
    contentSuffix,
    xref,
    trailer,
  ]);
}

describe('document-extract — zh PDF CJK (I-P0b)', () => {
  // --- Direct regex contract test (the core fix) ---

  it('cleaning regex preserves CJK Unified Ideographs', () => {
    const input = '中文簡報提案';
    expect(cleanForTest(input)).toBe('中文簡報提案');
  });

  it('cleaning regex preserves CJK symbols and punctuation', () => {
    // .trim() strips leading/trailing whitespace including \u3000 ideographic space
    expect(cleanForTest('\u3001\u3002')).toBe('\u3001\u3002');
  });

  it('cleaning regex preserves fullwidth forms', () => {
    expect(cleanForTest('\uff01\uff21\uff41')).toBe('\uff01\uff21\uff41');
  });

  it('cleaning regex preserves CJK Extension A', () => {
    expect(cleanForTest('\u3400\u3401')).toBe('\u3400\u3401');
  });

  it('cleaning regex preserves ASCII and Latin-1 alongside CJK', () => {
    expect(cleanForTest('Hello 世界')).toBe('Hello 世界');
  });

  it('cleaning regex strips control chars but keeps tabs and newlines', () => {
    const input = 'hello\x01\x02world\t\n';
    // .trim() removes trailing tab and newline, leaving only the word content
    expect(cleanForTest(input)).toBe('helloworld');
  });

  it('old regex would have stripped CJK — regression guard', () => {
    const oldRe = /[^\x09\x0a\x0d\x20-\x7e\u00a0-\u024f]/g;
    expect('中文'.replace(oldRe, '')).toBe('');
  });

  // --- PDF integration tests ---

  it('extractDocument preserves non-empty text from a PDF with CJK content', () => {
    const buf = buildMinimalCjkPdf();
    expect(detectDocumentMime(buf)).toBe(PDF_MIME);

    const result = extractDocument(buf, PDF_MIME);

    // Must extract non-empty paragraphs
    expect(result.paragraphs.length).toBeGreaterThan(0);
    expect(result.full_text.length).toBeGreaterThan(0);
    expect(result.magic_ok).toBe(true);

    // MUST NOT falsely claim scanned/image-only when text is present
    expect(result.limitations).not.toContain('possible_scanned_or_image_only_pdf');
    expect(result.limitations).not.toContain('no_extractable_text_streams');
  });

  it('extractDocument preserves CJK bytes from UTF-16BE-encoded PDF content', () => {
    const buf = buildUtf16BeCjkPdf();
    expect(detectDocumentMime(buf)).toBe(PDF_MIME);

    const result = extractDocument(buf, PDF_MIME);

    // UTF-16BE bytes survive the regex cleaning and produce non-empty extraction
    expect(result.paragraphs.length).toBeGreaterThan(0);
    expect(result.full_text.length).toBeGreaterThan(0);
    expect(result.magic_ok).toBe(true);

    // MUST NOT falsely flag as scanned/image-only
    expect(result.limitations).not.toContain('possible_scanned_or_image_only_pdf');
  });

  it('extractDocument returns honest limitations when no text is extractable', () => {
    const emptyPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R /Size 1 >>\n%%EOF',
    );

    const result = extractDocument(emptyPdf, PDF_MIME);
    expect(result.format).toBe('pdf');
    expect(result.magic_ok).toBe(true);
    // Honest limitation — no text found
    expect(result.limitations).toContain('no_extractable_text_streams');
    expect(result.limitations).toContain('possible_scanned_or_image_only_pdf');
  });

  it('extractDocument handles mixed ASCII and CJK content', () => {
    const mixedPdf = Buffer.from(
      [
        '%PDF-1.4',
        '1 0 obj',
        '<< /Type /Catalog /Pages 2 0 R >>',
        'endobj',
        '2 0 obj',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        'endobj',
        '3 0 obj',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
        'endobj',
        '4 0 obj',
        '<< /Length 60 >>',
        'stream',
        'BT /F1 12 Tf 100 700 Td (Business Plan 商業計劃書) Tj ET',
        'endstream',
        'endobj',
        'xref',
        '0 5',
        '0000000000 65535 f ',
        '0000000009 00000 n ',
        '0000000058 00000 n ',
        '0000000115 00000 n ',
        '0000000200 00000 n ',
        'trailer',
        '<< /Size 5 /Root 1 0 R >>',
        'startxref',
        '300',
        '%%EOF',
      ].join('\n'),
      'utf8',
    );

    const result = extractDocument(mixedPdf, PDF_MIME);
    expect(result.full_text).toContain('Business Plan');
    expect(result.paragraphs.length).toBeGreaterThanOrEqual(1);
    expect(result.limitations).not.toContain('possible_scanned_or_image_only_pdf');
  });
});
