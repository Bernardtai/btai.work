import { readFileSync } from 'node:fs';

/**
 * Lightweight PDF validation — page count + detect likely blank pages.
 * Returns { ok, pageCount, blankPages, issues }.
 */
export function validatePdfFile(
  pdfPath,
  { minPages = 2, expectedPages = null, maxBlankPages = 0 } = {},
) {
  const buf = readFileSync(pdfPath);
  const binary = buf.toString('binary');
  const issues = [];

  const countMatch = binary.match(/\/Type\s*\/Pages[\s\S]{0,200}?\/Count\s+(\d+)/);
  const pageCount = countMatch ? Number(countMatch[1]) : 0;
  if (!pageCount) issues.push('could not determine page count');

  if (pageCount < minPages) {
    issues.push(`page count ${pageCount} < minimum ${minPages}`);
  }

  if (expectedPages != null && pageCount !== expectedPages) {
    issues.push(`page count mismatch: pdf=${pageCount}, expected=${expectedPages}`);
  }

  // Heuristic: split by page objects and check for very small content streams
  const pageChunks = binary.split('/Type /Page');
  const blankPages = [];
  for (let i = 1; i < pageChunks.length; i++) {
    const chunk = pageChunks[i].slice(0, 8000);
    const streamLen = [...chunk.matchAll(/stream[\s\S]*?endstream/g)].reduce(
      (sum, m) => sum + m[0].length,
      0,
    );
    const hasText = /\(.*[\u4e00-\u9fffA-Za-z]{3,}/.test(chunk) || /Tj|TJ/.test(chunk);
    if (streamLen < 120 && !hasText) {
      blankPages.push(i);
    }
  }

  if (blankPages.length > maxBlankPages) {
    issues.push(`likely blank pages at indices: ${blankPages.join(', ')}`);
  }

  if (buf.length < 3000) {
    issues.push(`file too small (${buf.length} bytes)`);
  }

  return {
    ok: issues.length === 0,
    pageCount,
    blankPages,
    fileBytes: buf.length,
    issues,
  };
}
