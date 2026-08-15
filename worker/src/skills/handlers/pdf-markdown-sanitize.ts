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

/**
 * Remove table syntax lines that don't belong in PDF body text.
 */
function removeTableSyntax(text: string): string {
  let result = text;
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

/**
 * Extract a clean title from markdown, preferring H1 heading.
 * Falls back to first non-empty line if no H1 found.
 */
export function extractCleanTitle(markdown: string, fallback = 'Document'): string {
  // Try H1 heading first
  const h1Match = /^#\s+(.+)$/m.exec(markdown);
  if (h1Match) {
    return h1Match[1]!.trim().slice(0, 200);
  }

  // Try any heading
  const headingMatch = /^#{1,6}\s+(.+)$/m.exec(markdown);
  if (headingMatch) {
    return headingMatch[1]!.trim().slice(0, 200);
  }

  // First non-empty line
  const lines = markdown.split('\n').filter((l) => l.trim());
  if (lines.length > 0) {
    const firstLine = lines[0]!.trim();
    // Remove markdown formatting
    const cleaned = firstLine
      .replace(/^#+\s*/, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1');
    if (cleaned) {
      return cleaned.slice(0, 200);
    }
  }

  return fallback;
}
