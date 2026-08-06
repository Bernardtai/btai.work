/**
 * Minimal Markdown → PDF assembler for Cloudflare Workers (no pdfkit).
 * Latin runs use Helvetica; CJK uses a non-embedded CID font (viewer substitutes).
 * Enough for MVP text PDFs (promo plans, briefs) — not illustrated layout.
 */

const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;
const MARGIN = 56;
const LINE_GAP = 4;
const FOOTER_H = 28;

export type PdfAssembleOptions = {
  title?: string;
  page_size?: 'a4' | 'letter';
  locale?: string;
};

type Block =
  | { kind: 'h1' | 'h2' | 'h3' | 'p' | 'li'; text: string }
  | { kind: 'blank' };

type TextRun = { font: 'latin' | 'cjk'; text: string };

type DrawOp =
  | { op: 'move'; x: number; y: number }
  | { op: 'text'; font: 'latin' | 'cjk'; size: number; text: string };

export function assembleMarkdownToPdf(
  markdown: string,
  options: PdfAssembleOptions = {},
): Uint8Array {
  const title =
    options.title?.trim() ||
    extractTitle(markdown) ||
    'Document';
  const blocks = parseMarkdownBlocks(markdown);
  const pages = layoutPages(title, blocks);
  return buildPdf(title, pages, options.locale);
}

function extractTitle(markdown: string): string | null {
  const m = /^#\s+(.+)$/m.exec(markdown);
  return m?.[1]?.trim() || null;
}

function parseMarkdownBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const blocks: Block[] = [];

  for (const raw of lines) {
    const line = raw.replace(/\s+$/g, '');
    if (!line.trim()) {
      if (blocks.length && blocks[blocks.length - 1]!.kind !== 'blank') {
        blocks.push({ kind: 'blank' });
      }
      continue;
    }
    if (/^###\s+/.test(line)) {
      blocks.push({ kind: 'h3', text: stripInlineMd(line.replace(/^###\s+/, '')) });
      continue;
    }
    if (/^##\s+/.test(line)) {
      blocks.push({ kind: 'h2', text: stripInlineMd(line.replace(/^##\s+/, '')) });
      continue;
    }
    if (/^#\s+/.test(line)) {
      blocks.push({ kind: 'h1', text: stripInlineMd(line.replace(/^#\s+/, '')) });
      continue;
    }
    if (/^[-*+]\s+/.test(line)) {
      blocks.push({ kind: 'li', text: stripInlineMd(line.replace(/^[-*+]\s+/, '')) });
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      blocks.push({ kind: 'li', text: stripInlineMd(line.replace(/^\d+\.\s+/, '')) });
      continue;
    }
    blocks.push({ kind: 'p', text: stripInlineMd(line) });
  }

  while (blocks.length && blocks[blocks.length - 1]!.kind === 'blank') blocks.pop();
  return blocks.length ? blocks : [{ kind: 'p', text: '(empty)' }];
}

function stripInlineMd(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

function styleFor(kind: Block['kind']): { size: number; prefix: string } {
  switch (kind) {
    case 'h1':
      return { size: 20, prefix: '' };
    case 'h2':
      return { size: 16, prefix: '' };
    case 'h3':
      return { size: 13, prefix: '' };
    case 'li':
      return { size: 11, prefix: '• ' };
    case 'p':
      return { size: 11, prefix: '' };
    default:
      return { size: 11, prefix: '' };
  }
}

function approxWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) {
    w += /[\u0000-\u00ff]/.test(ch) ? size * 0.5 : size;
  }
  return w;
}

function wrapLine(text: string, size: number, maxWidth: number): string[] {
  if (!text) return [''];
  const out: string[] = [];
  let current = '';
  for (const ch of text) {
    const next = current + ch;
    if (approxWidth(next, size) > maxWidth && current) {
      out.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) out.push(current);
  return out.length ? out : [''];
}

function splitRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  let buf = '';
  let mode: 'latin' | 'cjk' | null = null;

  const flush = () => {
    if (!buf || !mode) return;
    runs.push({ font: mode, text: buf });
    buf = '';
  };

  for (const ch of text) {
    const next: 'latin' | 'cjk' = /[\u0000-\u00ff]/.test(ch) ? 'latin' : 'cjk';
    if (mode && next !== mode) flush();
    mode = next;
    buf += ch;
  }
  flush();
  return runs;
}

function layoutPages(title: string, blocks: Block[]): DrawOp[][] {
  const contentW = PAGE_W - MARGIN * 2;
  const topY = PAGE_H - MARGIN;
  const bottomY = MARGIN + FOOTER_H;
  const pages: DrawOp[][] = [];
  let ops: DrawOp[] = [];
  let y = topY;

  const newPage = () => {
    if (ops.length) pages.push(ops);
    ops = [];
    y = topY;
  };

  // Cover title
  for (const line of wrapLine(title, 22, contentW)) {
    ops.push({ op: 'move', x: MARGIN, y });
    for (const run of splitRuns(line)) {
      ops.push({ op: 'text', font: run.font, size: 22, text: run.text });
    }
    y -= 22 + LINE_GAP + 2;
  }
  y -= 12;
  ops.push({ op: 'move', x: MARGIN, y });
  ops.push({ op: 'text', font: 'latin', size: 9, text: 'btai.work' });
  y -= 28;

  for (const block of blocks) {
    if (block.kind === 'blank') {
      y -= 10;
      continue;
    }
    const { size, prefix } = styleFor(block.kind);
    const lines = wrapLine(prefix + block.text, size, contentW);
    const needed = lines.length * (size + LINE_GAP) + (block.kind.startsWith('h') ? 6 : 0);
    if (y - needed < bottomY) newPage();

    if (block.kind.startsWith('h')) y -= 4;

    for (const line of lines) {
      ops.push({ op: 'move', x: MARGIN, y });
      for (const run of splitRuns(line)) {
        ops.push({ op: 'text', font: run.font, size, text: run.text });
      }
      y -= size + LINE_GAP;
    }
    if (block.kind.startsWith('h')) y -= 4;
  }

  if (ops.length) pages.push(ops);
  if (!pages.length) pages.push([]);
  return pages;
}

function buildPdf(title: string, pages: DrawOp[][], locale?: string): Uint8Array {
  const useCns = !locale || /zh-tw|zh_hant|tw|hk|mo/i.test(locale);
  const cjkBase = useCns ? 'MSung-Light' : 'STSong-Light';
  const cjkEnc = useCns ? 'UniCNS-UCS2-H' : 'UniGB-UCS2-H';
  const cjkOrder = useCns ? 'CNS1' : 'GB1';

  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  // Placeholder slots filled after page objects exist.
  const fontLatin = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontCjkDesc = add(
    `<< /Type /Font /Subtype /CIDFontType0 /BaseFont /${cjkBase} ` +
      `/CIDSystemInfo << /Registry (Adobe) /Ordering (${cjkOrder}) /Supplement 0 >> /DW 1000 >>`,
  );
  const fontCjk = add(
    `<< /Type /Font /Subtype /Type0 /BaseFont /${cjkBase} /Encoding /${cjkEnc} ` +
      `/DescendantFonts [${fontCjkDesc} 0 R] >>`,
  );

  const pageIds: number[] = [];
  const contentIds: number[] = [];

  for (let i = 0; i < pages.length; i++) {
    const stream = pageContentStream(pages[i]!, i + 1, pages.length, title);
    const contentId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    contentIds.push(contentId);
    const pageId = add(
      `<< /Type /Page /Parent PAGES_REF 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
        `/Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontLatin} 0 R /F2 ${fontCjk} 0 R >> >> >>`,
    );
    pageIds.push(pageId);
  }

  const kids = pageIds.map((id) => `${id} 0 R`).join(' ');
  const pagesId = add(`<< /Type /Pages /Kids [${kids}] /Count ${pageIds.length} >>`);
  // Patch Parent refs
  for (let i = 0; i < pageIds.length; i++) {
    const idx = pageIds[i]! - 1;
    objects[idx] = objects[idx]!.replace('PAGES_REF', String(pagesId));
  }

  const infoId = add(
    `<< /Title ${pdfLiteral(title)} /Producer (btai.work document_assembler) /Creator (btai.work) >>`,
  );
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  return serializePdf(objects, catalogId, infoId);
}

function pageContentStream(
  ops: DrawOp[],
  pageNum: number,
  pageCount: number,
  docTitle: string,
): string {
  const parts: string[] = ['BT'];
  let x = MARGIN;
  let y = PAGE_H - MARGIN;
  let font: 'latin' | 'cjk' | null = null;
  let size = 11;

  const setFont = (f: 'latin' | 'cjk', s: number) => {
    if (font === f && size === s) return;
    font = f;
    size = s;
    parts.push(`/${f === 'latin' ? 'F1' : 'F2'} ${s} Tf`);
  };

  for (const op of ops) {
    if (op.op === 'move') {
      x = op.x;
      y = op.y;
      parts.push(`1 0 0 1 ${fmt(x)} ${fmt(y)} Tm`);
      continue;
    }
    setFont(op.font, op.size);
    if (op.font === 'latin') {
      parts.push(`${pdfLiteral(op.text)} Tj`);
    } else {
      parts.push(`<${utf16BeHex(op.text)}> Tj`);
    }
    // Advance Tm for next run on same line (approx).
    x += approxWidth(op.text, op.size);
    parts.push(`1 0 0 1 ${fmt(x)} ${fmt(y)} Tm`);
  }

  // Footer
  setFont('latin', 8);
  parts.push(`1 0 0 1 ${fmt(MARGIN)} ${fmt(MARGIN - 8)} Tm`);
  parts.push(`${pdfLiteral(truncate(docTitle, 48))} Tj`);
  const footerRight = `${pageNum} / ${pageCount}`;
  parts.push(
    `1 0 0 1 ${fmt(PAGE_W - MARGIN - approxWidth(footerRight, 8))} ${fmt(MARGIN - 8)} Tm`,
  );
  parts.push(`${pdfLiteral(footerRight)} Tj`);
  parts.push('ET');
  return parts.join('\n');
}

function fmt(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}

function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

function pdfLiteral(text: string): string {
  const escaped = text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, (ch) => {
      const code = ch.charCodeAt(0);
      return code <= 255 ? `\\${code.toString(8).padStart(3, '0')}` : '?';
    });
  return `(${escaped})`;
}

function utf16BeHex(text: string): string {
  let hex = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp > 0xffff) {
      const s = cp - 0x10000;
      const hi = 0xd800 + (s >> 10);
      const lo = 0xdc00 + (s & 0x3ff);
      hex += hi.toString(16).toUpperCase().padStart(4, '0');
      hex += lo.toString(16).toUpperCase().padStart(4, '0');
    } else {
      hex += cp.toString(16).toUpperCase().padStart(4, '0');
    }
  }
  return hex;
}

function serializePdf(objects: string[], catalogId: number, infoId: number): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const offsets: number[] = [0];

  const push = (s: string | Uint8Array) => {
    const bytes = typeof s === 'string' ? encoder.encode(s) : s;
    chunks.push(bytes);
    offset += bytes.byteLength;
  };

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  for (let i = 0; i < objects.length; i++) {
    offsets.push(offset);
    push(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`);
  }

  const xrefStart = offset;
  push(`xref\n0 ${objects.length + 1}\n`);
  push('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\n`,
  );
  push(`startxref\n${xrefStart}\n%%EOF\n`);

  const total = chunks.reduce((n, c) => n + c.byteLength, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out;
}
