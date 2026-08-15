/**
 * DocumentIR v2 — structured writer output for document assemblers.
 * Prefer JSON IR from glm; fall back to Markdown → blocks when parse fails.
 */

import type { DocumentManifest, DocumentManifestImage } from './document-manifest';
import { extractTitleFromMarkdown } from './document-blocks';
import { parseMarkdownToBlocks, type DocBlock } from './document-blocks';
import { manifestFromMarkdown } from './document-manifest';
import { detectPlannerContentLocale } from '../planner/language';

export type IrDocBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | {
      kind: 'figure';
      image_ref: string;
      caption: string;
      layout?: 'inline' | 'after_section' | 'full_page';
    }
  | { kind: 'note'; text: string };

export type DocumentIR = {
  version: 2;
  title: string;
  locale: 'en' | 'zh-TW' | 'zh-CN';
  dropped: string[];
  unknowns: string[];
  blocks: IrDocBlock[];
  images?: DocumentManifestImage[];
};

export type ResolveWriterDocumentResult = {
  ir: DocumentIR;
  markdown: string;
  source: 'ir' | 'markdown_fallback';
  warning?: string;
};

export const DOCUMENT_IR_WRITER_RULES = [
  'Output ONLY a single JSON object (DocumentIR). No prose before/after. Optional ```json fence is OK.',
  'Schema: {"version":2,"title":string,"locale":"en"|"zh-TW"|"zh-CN","dropped":string[],"unknowns":string[],"blocks":Block[]}',
  'Block kinds: heading{level:1|2|3,text}, paragraph{text}, list{ordered,items[]}, table{headers[],rows[][]}, figure{image_ref,caption,layout?}, note{text}',
  'Use ONLY facts present in the user brief. Missing numbers/facts go in unknowns — never invent downloads, revenue, URLs, or ratings.',
  'Off-topic sentences in the brief go in dropped and MUST NOT appear in blocks.',
  'Language matches the brief (zh-TW stays Traditional). Never mention models/providers/Credits.',
].join('\n');

function isLocale(v: unknown): v is DocumentIR['locale'] {
  return v === 'en' || v === 'zh-TW' || v === 'zh-CN';
}

function parseIrBlock(raw: unknown): IrDocBlock | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const b = raw as Record<string, unknown>;
  const kind = b.kind;
  if (kind === 'heading') {
    const level = b.level === 1 || b.level === 2 || b.level === 3 ? b.level : null;
    if (!level || typeof b.text !== 'string') return null;
    return { kind: 'heading', level, text: b.text.trim().slice(0, 500) };
  }
  if (kind === 'paragraph' || kind === 'note') {
    if (typeof b.text !== 'string') return null;
    return { kind, text: b.text.trim().slice(0, 8000) };
  }
  if (kind === 'list') {
    if (!Array.isArray(b.items)) return null;
    const items = b.items.filter((x): x is string => typeof x === 'string').map((s) => s.trim().slice(0, 1000));
    if (!items.length) return null;
    return { kind: 'list', ordered: Boolean(b.ordered), items };
  }
  if (kind === 'table') {
    if (!Array.isArray(b.headers) || !Array.isArray(b.rows)) return null;
    const headers = b.headers.filter((x): x is string => typeof x === 'string').map((s) => s.trim());
    const rows = b.rows
      .filter((r): r is unknown[] => Array.isArray(r))
      .map((r) => r.filter((c): c is string => typeof c === 'string').map((c) => c.trim()));
    if (!headers.length) return null;
    return { kind: 'table', headers, rows };
  }
  if (kind === 'figure') {
    if (typeof b.image_ref !== 'string' || typeof b.caption !== 'string') return null;
    const layout =
      b.layout === 'inline' || b.layout === 'after_section' || b.layout === 'full_page'
        ? b.layout
        : 'inline';
    return {
      kind: 'figure',
      image_ref: b.image_ref.trim().slice(0, 120),
      caption: b.caption.trim().slice(0, 400),
      layout,
    };
  }
  return null;
}

/** Extract first JSON object from model text (strips optional fences). */
export function extractJsonObject(text: string): unknown | null {
  let s = text.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(s);
  if (fence) s = fence[1]!.trim();
  // Find outermost { ... }
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(s.slice(start, end + 1));
  } catch {
    return null;
  }
}

export function parseDocumentIR(raw: unknown): DocumentIR | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 2) return null;
  if (typeof r.title !== 'string' || !r.title.trim()) return null;
  if (!isLocale(r.locale)) return null;
  if (!Array.isArray(r.blocks)) return null;
  const dropped = Array.isArray(r.dropped)
    ? r.dropped.filter((x): x is string => typeof x === 'string').map((s) => s.slice(0, 200))
    : [];
  const unknowns = Array.isArray(r.unknowns)
    ? r.unknowns.filter((x): x is string => typeof x === 'string').map((s) => s.slice(0, 200))
    : [];
  const blocks: IrDocBlock[] = [];
  for (const item of r.blocks) {
    const b = parseIrBlock(item);
    if (b) blocks.push(b);
  }
  if (!blocks.length) return null;
  return {
    version: 2,
    title: r.title.trim().slice(0, 200),
    locale: r.locale,
    dropped: dropped.slice(0, 40),
    unknowns: unknowns.slice(0, 40),
    blocks: blocks.slice(0, 200),
  };
}

export function irToMarkdown(ir: DocumentIR): string {
  const lines: string[] = [];
  // Prefer IR title as H1 if not already first heading
  const first = ir.blocks[0];
  if (!(first?.kind === 'heading' && first.level === 1 && first.text === ir.title)) {
    lines.push(`# ${ir.title}`, '');
  }
  for (const b of ir.blocks) {
    if (b.kind === 'heading') {
      lines.push(`${'#'.repeat(b.level)} ${b.text}`, '');
    } else if (b.kind === 'paragraph') {
      lines.push(b.text, '');
    } else if (b.kind === 'note') {
      lines.push(`> ${b.text}`, '');
    } else if (b.kind === 'list') {
      b.items.forEach((item, i) => {
        lines.push(b.ordered ? `${i + 1}. ${item}` : `- ${item}`);
      });
      lines.push('');
    } else if (b.kind === 'table') {
      lines.push(`| ${b.headers.join(' | ')} |`);
      lines.push(`| ${b.headers.map(() => '---').join(' | ')} |`);
      for (const row of b.rows) {
        const cells = b.headers.map((_, i) => row[i] ?? '');
        lines.push(`| ${cells.join(' | ')} |`);
      }
      lines.push('');
    } else if (b.kind === 'figure') {
      lines.push(`*[Figure: ${b.caption}]*`, '');
    }
  }
  if (ir.unknowns.length) {
    lines.push('## Pending confirmation', '');
    for (const u of ir.unknowns) lines.push(`- ${u}`);
    lines.push('');
  }
  return lines.join('\n').trim() + '\n';
}

export function markdownToDocumentIR(
  markdown: string,
  opts: { title?: string; locale?: DocumentIR['locale'] } = {},
): DocumentIR {
  const blocks = parseMarkdownToBlocks(markdown);
  const irBlocks: IrDocBlock[] = [];
  let title = opts.title?.trim() || extractTitleFromMarkdown(markdown) || 'Document';
  for (const b of blocks) {
    if (b.kind === 'blank') continue;
    if (b.kind === 'heading') {
      if (title === 'Document') title = b.text;
      irBlocks.push({ kind: 'heading', level: b.level, text: b.text });
    } else if (b.kind === 'paragraph') {
      irBlocks.push({ kind: 'paragraph', text: b.text });
    } else if (b.kind === 'list') {
      irBlocks.push({ kind: 'list', ordered: b.ordered, items: b.items });
    } else if (b.kind === 'table') {
      irBlocks.push({ kind: 'table', headers: b.headers, rows: b.rows });
    }
  }
  return {
    version: 2,
    title,
    locale: opts.locale ?? detectPlannerContentLocale(`${title}\n${markdown}`),
    dropped: [],
    unknowns: [],
    blocks: irBlocks.length ? irBlocks : [{ kind: 'paragraph', text: '(empty)' }],
  };
}

/**
 * Resolve writer model output → DocumentIR + markdown checkpoint.
 * Never throws on bad JSON — falls back to Markdown parse.
 */
export function resolveWriterDocument(
  writerText: string,
  opts: { title?: string; locale?: DocumentIR['locale'] } = {},
): ResolveWriterDocumentResult {
  const extracted = extractJsonObject(writerText);
  if (extracted) {
    const ir = parseDocumentIR(extracted);
    if (ir) {
      return { ir, markdown: irToMarkdown(ir), source: 'ir' };
    }
  }
  // Heuristic: if text looks like pure JSON but invalid, still try markdown body
  const markdown = writerText.trim();
  const ir = markdownToDocumentIR(markdown, opts);
  if (opts.title?.trim()) ir.title = opts.title.trim();
  return {
    ir,
    markdown: irToMarkdown(ir),
    source: 'markdown_fallback',
    warning: 'WRITER_IR_PARSE_FALLBACK',
  };
}

/** Build v1 DocumentManifest from IR + optional image bytes (matched by figure.image_ref / order). */
export function manifestFromDocumentIR(
  ir: DocumentIR,
  images: DocumentManifestImage[] = [],
): DocumentManifest {
  const markdown = irToMarkdown(ir);
  const placed: DocumentManifestImage[] = [];
  let contentIdx = -1;
  const used = new Set<string>();

  for (const b of ir.blocks) {
    contentIdx += 1;
    if (b.kind !== 'figure') continue;
    const match =
      images.find((img) => img.artifact_id === b.image_ref && !used.has(img.artifact_id)) ??
      images.find((img) => !used.has(img.artifact_id));
    if (match) {
      used.add(match.artifact_id);
      placed.push({
        ...match,
        placement: { after_block: contentIdx },
        alt: b.caption || match.alt,
        layout: b.layout ?? match.layout ?? 'inline',
      });
    }
  }

  // Remaining images: append after last content block
  for (const img of images) {
    if (used.has(img.artifact_id)) continue;
    placed.push({
      ...img,
      placement: { after_block: Math.max(0, contentIdx) },
    });
  }

  return manifestFromMarkdown(markdown, {
    title: ir.title,
    locale: ir.locale,
    images: placed.length ? placed : images,
  });
}

/** Count ##-level sections in IR (for metrics). */
export function countIrSections(ir: DocumentIR): number {
  const n = ir.blocks.filter((b) => b.kind === 'heading' && b.level === 2).length;
  return Math.max(1, n);
}

export type { DocBlock };
