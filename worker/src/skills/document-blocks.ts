/**
 * Shared Markdown → document blocks for DOCX / PDF / XLSX / PPTX assemblers.
 * Transitional path until DocumentIR v2 is the primary writer output.
 */

export type DocBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'blank' };

/** Legacy aliases used by older layout code. */
export type LegacyBlockKind = 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'blank';

export function stripInlineMd(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`]/g, '')
    .trim();
}

/** Strip outer ``` fences (optionally with language tag). */
export function stripOuterFences(markdown: string): string {
  let text = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const fence = /^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/;
  const m = fence.exec(text);
  if (m) text = m[1]!.trim();
  return text;
}

function isTableSep(line: string): boolean {
  const s = line.trim();
  return s.length > 0 && /^[:\-|+\s]+$/.test(s) && /-{2,}/.test(s);
}

function parseTableCells(line: string): string[] {
  return line
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => stripInlineMd(c.trim()));
}

function headingMatch(line: string): { level: 1 | 2 | 3; text: string } | null {
  const withSpace = /^(#{1,3})\s+(.+)$/.exec(line);
  if (withSpace) {
    return {
      level: Math.min(3, withSpace[1]!.length) as 1 | 2 | 3,
      text: stripInlineMd(withSpace[2]!),
    };
  }
  // `#Title` without space
  const noSpace = /^(#{1,3})([^#\s].*)$/.exec(line);
  if (noSpace) {
    return {
      level: Math.min(3, noSpace[1]!.length) as 1 | 2 | 3,
      text: stripInlineMd(noSpace[2]!),
    };
  }
  return null;
}

/**
 * Parse markdown into structured blocks.
 * - Strips outer code fences
 * - Merges consecutive paragraph lines
 * - Groups list items
 * - Parses simple pipe tables
 */
export function parseMarkdownToBlocks(markdown: string): DocBlock[] {
  const text = stripOuterFences(markdown);
  const lines = text.split('\n');
  const blocks: DocBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    const raw = lines[i]!.replace(/\s+$/g, '');
    const line = raw;

    if (!line.trim()) {
      if (blocks.length && blocks[blocks.length - 1]!.kind !== 'blank') {
        blocks.push({ kind: 'blank' });
      }
      i += 1;
      continue;
    }

    if (/^[-*_—]{3,}$/.test(line.trim()) || isTableSep(line)) {
      i += 1;
      continue;
    }

    // Pipe table
    if (/^\|/.test(line.trim()) || (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]!.trim()))) {
      const tableLines: string[] = [];
      while (i < lines.length) {
        const t = lines[i]!.trim();
        if (!t || (!t.includes('|') && !/^\|/.test(t))) break;
        if (isTableSep(t)) {
          i += 1;
          continue;
        }
        tableLines.push(t);
        i += 1;
      }
      if (tableLines.length >= 1) {
        const headers = parseTableCells(tableLines[0]!);
        const rows = tableLines.slice(1).map(parseTableCells);
        if (headers.some((c) => c.length > 0)) {
          blocks.push({ kind: 'table', headers, rows });
        }
      }
      continue;
    }

    const heading = headingMatch(line);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading.level, text: heading.text });
      i += 1;
      continue;
    }

    const bullet = /^[-*+]\s+(.+)$/.exec(line);
    const ordered = /^\d+\.\s+(.+)$/.exec(line);
    if (bullet || ordered) {
      const items: string[] = [];
      const isOrdered = Boolean(ordered);
      while (i < lines.length) {
        const l = lines[i]!.replace(/\s+$/g, '');
        if (!l.trim()) break;
        const b = /^[-*+]\s+(.+)$/.exec(l);
        const o = /^\d+\.\s+(.+)$/.exec(l);
        if (isOrdered ? o : b) {
          items.push(stripInlineMd((isOrdered ? o![1]! : b![1]!)));
          i += 1;
        } else {
          break;
        }
      }
      if (items.length) blocks.push({ kind: 'list', ordered: isOrdered, items });
      continue;
    }

    // Merge consecutive paragraph lines
    const paraParts: string[] = [stripInlineMd(line)];
    i += 1;
    while (i < lines.length) {
      const next = lines[i]!.replace(/\s+$/g, '');
      if (!next.trim()) break;
      if (headingMatch(next)) break;
      if (/^[-*+]\s+/.test(next) || /^\d+\.\s+/.test(next)) break;
      if (/^\|/.test(next.trim())) break;
      if (/^#{1,3}/.test(next)) break;
      paraParts.push(stripInlineMd(next));
      i += 1;
    }
    blocks.push({ kind: 'paragraph', text: paraParts.join(' ') });
  }

  while (blocks.length && blocks[blocks.length - 1]!.kind === 'blank') blocks.pop();
  return blocks.length ? blocks : [{ kind: 'paragraph', text: '(empty)' }];
}

/** Flatten to legacy h1/h2/h3/p/li/blank for PDF layout helpers. */
export function toLegacyBlocks(blocks: DocBlock[]): Array<
  | { kind: 'h1' | 'h2' | 'h3' | 'p' | 'li'; text: string }
  | { kind: 'blank' }
> {
  const out: Array<
    | { kind: 'h1' | 'h2' | 'h3' | 'p' | 'li'; text: string }
    | { kind: 'blank' }
  > = [];
  for (const b of blocks) {
    if (b.kind === 'blank') {
      out.push({ kind: 'blank' });
    } else if (b.kind === 'heading') {
      const k = (`h${b.level}` as 'h1' | 'h2' | 'h3');
      out.push({ kind: k, text: b.text });
    } else if (b.kind === 'paragraph') {
      out.push({ kind: 'p', text: b.text });
    } else if (b.kind === 'list') {
      for (const item of b.items) {
        out.push({ kind: 'li', text: item });
      }
    } else if (b.kind === 'table') {
      out.push({ kind: 'p', text: b.headers.join(' | ') });
      for (const row of b.rows) {
        out.push({ kind: 'p', text: row.join(' | ') });
      }
    }
  }
  return out;
}

export function extractTitleFromMarkdown(markdown: string): string | null {
  const blocks = parseMarkdownToBlocks(markdown);
  for (const b of blocks) {
    if (b.kind === 'heading') return b.text;
  }
  for (const b of blocks) {
    if (b.kind === 'paragraph' && b.text.trim() && b.text !== '(empty)') {
      return b.text.trim().slice(0, 80);
    }
  }
  const m = /^#{1,6}\s*(.+)$/m.exec(markdown);
  return m?.[1]?.trim() ? stripInlineMd(m[1]!) : null;
}

/** Content blocks only (no blank) — index used for image after_block placement. */
export function contentBlockIndices(blocks: DocBlock[]): number[] {
  const idxs: number[] = [];
  blocks.forEach((b, i) => {
    if (b.kind !== 'blank') idxs.push(i);
  });
  return idxs;
}
