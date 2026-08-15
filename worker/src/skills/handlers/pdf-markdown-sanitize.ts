/**
 * Markdown sanitization for PDF generation.
 *
 * Removes markdown artifacts that should not appear in the final PDF:
 * - Horizontal rules (---)
 * - Table alignment syntax (:---, ---:, :---:)
 * - Illustration notes / image placeholder sections
 * - Writer-role chrome (STEP, READS, role annotations)
 * - Incomplete/truncated content markers
 */

/**
 * Patterns that indicate writer-role chrome or internal metadata.
 * These should be removed from customer-facing PDF output.
 */
const CHROME_PATTERNS = [
  // Role annotations
  /^研究角色[：:].*/gm,
  /^撰寫角色[：:].*/gm,
  /^Worker[：:].*/gim,
  /^Role[：:].*/gim,
  // Step markers
  /^STEP\s*\d+.*/gim,
  /^步驟\s*\d+.*/gm,
  // Read/Write markers
  /^READS?[：:].*/gim,
  /^WRITES?[：:].*/gim,
  /^讀取[：:].*/gm,
  /^寫入[：:].*/gm,
  // Internal comments
  /^\[Internal\].*/gim,
  /^\[內部\].*/gm,
  // Finalize markers that shouldn't be in output
  /^Structured illustrated finalize.*/gim,
  /^This document is a finalized illustrated PDF.*/gim,
  /^\*This document is a finalized illustrated PDF.*/gim,
  /^not an editable (Word )?source.*/gim,
  // Tier annotations
  /^中級文員.*/gm,
  /^高級文員.*/gm,
  /^實習生.*/gm,
];

/**
 * Patterns for illustration notes that should be stripped.
 */
const ILLUSTRATION_PATTERNS = [
  // Section headers for illustration notes
  /^##?\s*Illustration notes?\s*$/gim,
  /^##?\s*插圖說明\s*$/gm,
  /^##?\s*插圖備註\s*$/gm,
  // Individual illustration directives
  /^[-*]\s*Illus\s*\d+\s*[:：].*/gim,
  /^Illus\s*\d+\s*[:：].*/gim,
  /^[-*]\s*插圖\s*\d+\s*[:：].*/gm,
  /^插圖\s*\d+\s*[:：].*/gm,
];

/**
 * Patterns for markdown table syntax that should be cleaned.
 */
const TABLE_SYNTAX_PATTERNS = [
  // Table alignment row: | :--- | :---: | ---: |
  /^\|?\s*[:|-]+\s*\|[\s:|-]*\|?\s*$/gm,
  // Standalone alignment markers
  /^:?-{3,}:?\s*$/gm,
  // Pipe-only lines (empty table rows)
  /^\|\s*\|\s*$/gm,
];

/**
 * Remove horizontal rules that aren't part of YAML frontmatter.
 */
function removeHorizontalRules(text: string): string {
  // Split by lines and filter
  const lines = text.split('\n');
  const result: string[] = [];
  let inFrontmatter = false;
  let frontmatterEndIndex = -1;

  // Detect frontmatter boundaries
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (i === 0 && line === '---') {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter && line === '---') {
      frontmatterEndIndex = i;
      inFrontmatter = false;
      continue;
    }
  }

  // Process lines, skipping HR lines after frontmatter
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();

    // Skip frontmatter lines (already handled by text-normalize)
    if (i <= frontmatterEndIndex) {
      continue;
    }

    // Skip horizontal rule lines (---, ___, ***)
    if (/^[-_*]{3,}\s*$/.test(trimmed)) {
      // Add a blank line instead to preserve paragraph separation
      if (result.length > 0 && result[result.length - 1]!.trim() !== '') {
        result.push('');
      }
      continue;
    }

    result.push(line);
  }

  return result.join('\n');
}

function isTableAlignmentRow(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (/^\|?\s*[:|\-\s]+\s*\|?\s*$/.test(t) && /-{2,}/.test(t)) return true;
  return /^\|?\s*[:|-]+\s*\|[\s:|-]*\|?\s*$/.test(t);
}

function isPipeTableRow(line: string): boolean {
  const t = line.trim();
  if (!t.includes('|') || isTableAlignmentRow(t)) return false;
  return t.startsWith('|') || t.split('|').length >= 3;
}

function cellsFromPipeRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/**
 * Turn markdown pipe tables into space-separated rows (no literal `|`).
 */
export function rewritePipeTables(text: string): string {
  const lines = text.split('\n');
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (isTableAlignmentRow(line)) {
      i += 1;
      continue;
    }
    if (isPipeTableRow(line)) {
      while (i < lines.length) {
        const row = lines[i]!;
        if (isTableAlignmentRow(row)) {
          i += 1;
          continue;
        }
        if (!isPipeTableRow(row)) break;
        const cells = cellsFromPipeRow(row).filter((c) => c.length > 0);
        if (cells.length) out.push(cells.join('  '));
        i += 1;
      }
      if (out.length && out[out.length - 1] !== '') out.push('');
      continue;
    }
    out.push(line);
    i += 1;
  }
  return out.join('\n');
}

/**
 * Remove table syntax lines that don't belong in PDF body text.
 */
function removeTableSyntax(text: string): string {
  let result = rewritePipeTables(text);
  for (const pattern of TABLE_SYNTAX_PATTERNS) {
    result = result.replace(pattern, '');
  }
  return result;
}

/**
 * Remove writer-role chrome and internal annotations.
 */
function removeWriterChrome(text: string): string {
  let result = text;
  for (const pattern of CHROME_PATTERNS) {
    result = result.replace(pattern, '');
  }
  return result;
}

/**
 * Remove illustration notes sections.
 */
function removeIllustrationNotes(text: string): string {
  let result = text;
  for (const pattern of ILLUSTRATION_PATTERNS) {
    result = result.replace(pattern, '');
  }
  return result;
}

/**
 * Collapse multiple consecutive blank lines into at most two.
 */
function collapseBlankLines(text: string): string {
  return text.replace(/\n{3,}/g, '\n\n');
}

/**
 * Trim leading/trailing whitespace from each line and document.
 */
function trimWhitespace(text: string): string {
  return text
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

export interface SanitizeOptions {
  /** Remove horizontal rules (---). Default: true */
  removeHr?: boolean;
  /** Remove table alignment syntax. Default: true */
  removeTables?: boolean;
  /** Remove writer-role chrome. Default: true */
  removeChrome?: boolean;
  /** Remove illustration notes sections. Default: true */
  removeIllustrations?: boolean;
  /** Collapse multiple blank lines. Default: true */
  collapseBlank?: boolean;
}

/**
 * Sanitize markdown for PDF output.
 * Removes artifacts that should not appear in customer-facing documents.
 */
export function sanitizeMarkdownForPdf(
  markdown: string,
  options: SanitizeOptions = {},
): string {
  const {
    removeHr = true,
    removeTables = true,
    removeChrome = true,
    removeIllustrations = true,
    collapseBlank = true,
  } = options;

  let result = markdown;

  if (removeHr) {
    result = removeHorizontalRules(result);
  }

  if (removeTables) {
    result = removeTableSyntax(result);
  }

  if (removeChrome) {
    result = removeWriterChrome(result);
  }

  if (removeIllustrations) {
    result = removeIllustrationNotes(result);
  }

  if (collapseBlank) {
    result = collapseBlankLines(result);
  }

  return trimWhitespace(result);
}

const GENERIC_TITLE_RE =
  /^(document|untitled|illustrated pdf(?: finalize)?|文件|未命名)$/i;

/**
 * True for placeholder titles that must not ship when the body has real text.
 */
export function isGenericPdfTitle(title: string | undefined | null): boolean {
  const t = title?.trim() ?? '';
  if (!t) return true;
  if (/^[?\s]+$/.test(t)) return true;
  return GENERIC_TITLE_RE.test(t);
}

function isJunkTitleLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^[-_*]{3,}$/.test(t)) return true;
  if (/^:?-{3,}:?$/.test(t)) return true;
  if (/^\|?\s*[:|-]+\s*\|/.test(t)) return true;
  if (/^(研究角色|撰寫角色|Worker|Role|STEP|步驟|READS?|WRITES?|讀取|寫入)[：:]/i.test(t)) {
    return true;
  }
  if (/^(中級文員|高級文員|實習生)/.test(t)) return true;
  if (/structured illustrated finalize/i.test(t)) return true;
  if (/not an editable/i.test(t)) return true;
  if (/^Illus\s*\d+/i.test(t)) return true;
  if (/^插圖\s*\d+/.test(t)) return true;
  if (/^illustration notes?$/i.test(t)) return true;
  if (/^(插圖說明|插圖備註)$/.test(t)) return true;
  return false;
}

function stripInlineForTitle(text: string): string {
  return text
    .replace(/^#+\s*/, '')
    .replace(/^[-*+]\s+/, '')
    .replace(/^\d+\.\s+/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

function asTitleCandidate(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  if (!oneLine) return '';
  if (oneLine.length <= 80) return oneLine;
  const sentence = oneLine.split(/[。．.!?！？]/)[0]?.trim() || oneLine;
  if (sentence.length <= 80) return sentence;
  return `${[...oneLine].slice(0, 79).join('')}…`;
}

/**
 * Extract a clean title from markdown, preferring a heading.
 * If the writer emitted no `#` heading, use the first real content line.
 * Never returns the generic "Document" placeholder when the body has text.
 */
export function extractCleanTitle(markdown: string, fallback = 'Document'): string {
  const cleaned = sanitizeMarkdownForPdf(markdown);
  const lines = cleaned.split('\n');

  for (const raw of lines) {
    const m = /^(#{1,6})\s+(.+)$/.exec(raw);
    if (!m) continue;
    const heading = stripInlineForTitle(m[2] ?? '');
    if (heading && !isGenericPdfTitle(heading) && !isJunkTitleLine(heading)) {
      return heading.slice(0, 200);
    }
  }

  for (const raw of lines) {
    if (isJunkTitleLine(raw)) continue;
    const candidate = asTitleCandidate(stripInlineForTitle(raw));
    if (candidate && !isGenericPdfTitle(candidate)) {
      return candidate.slice(0, 200);
    }
  }

  if (cleaned.trim()) {
    const snippet = asTitleCandidate(stripInlineForTitle(cleaned));
    if (snippet && !isGenericPdfTitle(snippet)) return snippet.slice(0, 200);
  }

  return isGenericPdfTitle(fallback) && cleaned.trim() ? cleaned.trim().slice(0, 80) : fallback;
}

/**
 * Resolve the customer-facing PDF title.
 * Priority: real provided/manifest title → heading → first content line.
 * Generic "Document" is ignored whenever the body has text.
 */
export function resolvePdfTitle(provided: string | undefined, markdown: string): string {
  const explicit = provided?.trim();
  if (explicit && !isGenericPdfTitle(explicit)) {
    return explicit.slice(0, 200);
  }
  return extractCleanTitle(markdown, explicit || 'Document');
}
