/**
 * Markdown + JPEG/PNG → PDF with heading-aware text and inline images.
 * Images follow placement.after_block (content-block index); layout full_page = own page.
 */

import {
  assembleMarkdownToPdf,
  PAGE_W,
  PAGE_H,
  MARGIN,
  LINE_GAP,
  FOOTER_H,
  splitRuns,
  utf16BeHex,
  pdfLiteral,
} from './pdf-from-markdown';
import type { DocumentManifest } from '../document-manifest';
import { extractTitleFromMarkdown, parseMarkdownToBlocks } from '../document-blocks';
import { decodePngRgba, isPng } from './png-fit';
import { cjkCidHex, registerEmbeddedCjkFont } from './cjk-font-embed';

type EmbedImage = {
  filter: 'DCTDecode' | 'FlateDecode';
  width: number;
  height: number;
  bytes: Uint8Array;
  after_block: number;
  alt: string;
  full_page: boolean;
};

function readJpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = bytes[i + 1]!;
    if (marker === 0xd9 || marker === 0xda) break;
    const len = (bytes[i + 2]! << 8) | bytes[i + 3]!;
    if (marker >= 0xc0 && marker <= 0xc3) {
      const height = (bytes[i + 5]! << 8) | bytes[i + 6]!;
      const width = (bytes[i + 7]! << 8) | bytes[i + 8]!;
      return { width, height };
    }
    i += 2 + len;
  }
  return null;
}

async function deflateBytes(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate');
  const stream = new Blob([data]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function pngToFlateRgb(
  png: Uint8Array,
): Promise<{ filter: 'FlateDecode'; width: number; height: number; bytes: Uint8Array }> {
  const decoded = await decodePngRgba(png);
  const rgb = new Uint8Array(decoded.width * decoded.height * 3);
  for (let i = 0, j = 0; i < decoded.rgba.length; i += 4, j += 3) {
    rgb[j] = decoded.rgba[i]!;
    rgb[j + 1] = decoded.rgba[i + 1]!;
    rgb[j + 2] = decoded.rgba[i + 2]!;
  }
  const compressed = await deflateBytes(rgb);
  return {
    filter: 'FlateDecode',
    width: decoded.width,
    height: decoded.height,
    bytes: compressed,
  };
}

async function toEmbedImages(images: DocumentManifest['images']): Promise<EmbedImage[]> {
  const out: EmbedImage[] = [];
  for (const img of images) {
    if (!img.bytes || img.bytes.byteLength === 0) continue;
    const full_page = img.layout === 'full_page';
    const meta = {
      after_block: img.placement.after_block,
      alt: img.alt,
      full_page,
    };
    if (img.mime === 'image/jpeg' || (img.bytes[0] === 0xff && img.bytes[1] === 0xd8)) {
      const size = readJpegSize(img.bytes) ?? { width: 800, height: 600 };
      out.push({
        filter: 'DCTDecode',
        width: size.width,
        height: size.height,
        bytes: img.bytes,
        ...meta,
      });
      continue;
    }
    if (img.mime === 'image/png' || isPng(img.bytes)) {
      const emb = await pngToFlateRgb(img.bytes);
      out.push({ ...emb, ...meta });
    }
  }
  return out;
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
  // Prefer word boundaries for Latin runs that contain spaces.
  if (/\s/.test(text) && /^[\x00-\xff\s]*$/.test(text)) {
    const words = text.split(/\s+/).filter(Boolean);
    const out: string[] = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (approxWidth(next, size) > maxWidth && cur) {
        out.push(cur);
        cur = approxWidth(w, size) > maxWidth ? w.slice(0, Math.max(1, Math.floor(maxWidth / (size * 0.5)))) : w;
      } else if (approxWidth(next, size) > maxWidth && !cur) {
        // Single oversized token — hard-split
        let rest = w;
        while (approxWidth(rest, size) > maxWidth && rest.length > 1) {
          let cut = Math.max(1, Math.floor(maxWidth / (size * 0.5)));
          cut = Math.min(cut, rest.length);
          out.push(rest.slice(0, cut));
          rest = rest.slice(cut);
        }
        cur = rest;
      } else {
        cur = next;
      }
    }
    if (cur) out.push(cur);
    return out.length ? out : [''];
  }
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

function resolveDocTitle(raw: string | undefined, markdown: string): string {
  const t = raw?.trim();
  if (t && t !== 'Document') return t;
  return extractTitleFromMarkdown(markdown) || t || 'Document';
}

function isCrewChrome(text: string): boolean {
  const t = text.trim();
  return (
    /^#?\s*btai-wi-v1/i.test(t) ||
    /^STEP\s+\d/i.test(t) ||
    /^(READS|WRITES|GOAL|CONSTRAINTS|ACCEPTANCE|TASK):/i.test(t) ||
    /^[-*_—]{3,}$/.test(t) ||
    (/^[:\-|+\s]+$/.test(t) && /-{2,}/.test(t)) ||
    /研究角色/.test(t) ||
    /預計篇幅/.test(t) ||
    (/角色[：:]/.test(t) && /(文員|研究員|設計師|組裝)/.test(t)) ||
    /^風格[：:]/.test(t)
  );
}

function drawTextLine(line: string, size: number, x: number, y: number): string {
  const parts: string[] = ['BT'];
  let cx = x;
  for (const run of splitRuns(line)) {
    if (run.font === 'latin') {
      parts.push(`/F1 ${size} Tf`);
      parts.push(`1 0 0 1 ${cx.toFixed(1)} ${y.toFixed(1)} Tm`);
      parts.push(`${pdfLiteral(run.text)} Tj`);
    } else {
      parts.push(`/F2 ${size} Tf`);
      parts.push(`1 0 0 1 ${cx.toFixed(1)} ${y.toFixed(1)} Tm`);
      parts.push(`<${cjkCidHex(run.text)}> Tj`);
    }
    cx += approxWidth(run.text, size);
  }
  parts.push('ET');
  return parts.join(' ');
}

type PageItem =
  | { type: 'text'; size: number; lines: string[] }
  | {
      type: 'image';
      embedIdx: number;
      drawW: number;
      drawH: number;
      caption: string;
      full_page: boolean;
    }
  | { type: 'spacer'; h: number };

/**
 * When no images: delegate to text PDF.
 * When images present: heading-aware body with inline figures (not stripped markdown).
 */
export async function assembleManifestToPdf(manifest: DocumentManifest): Promise<Uint8Array> {
  const title = resolveDocTitle(manifest.title, manifest.markdown);
  const embeds = await toEmbedImages(manifest.images);
  if (embeds.length === 0) {
    return assembleMarkdownToPdf(manifest.markdown, {
      title,
      locale: manifest.locale,
    });
  }
  return buildIllustratedPdf(title, manifest.markdown, embeds, manifest.locale);
}

function buildIllustratedPdf(
  title: string,
  markdown: string,
  images: EmbedImage[],
  locale?: string,
): Uint8Array {
  const contentW = PAGE_W - MARGIN * 2;
  const topY = PAGE_H - MARGIN;
  const bottomY = MARGIN + FOOTER_H;

  const contentBlocks = parseMarkdownToBlocks(markdown).filter((b) => b.kind !== 'blank');

  const items: PageItem[] = [];
  items.push({ type: 'text', size: 18, lines: wrapLine(title.slice(0, 120), 18, contentW) });
  items.push({ type: 'spacer', h: 12 });

  let contentIdx = -1;
  for (const block of contentBlocks) {
    contentIdx += 1;
    const chromeText =
      block.kind === 'heading' || block.kind === 'paragraph' ? block.text : '';
    if (chromeText && isCrewChrome(chromeText)) continue;
    if (block.kind === 'heading') {
      const size = block.level === 1 ? 20 : block.level === 2 ? 16 : 13;
      items.push({ type: 'spacer', h: 6 });
      items.push({ type: 'text', size, lines: wrapLine(block.text, size, contentW) });
      items.push({ type: 'spacer', h: 4 });
    } else if (block.kind === 'paragraph') {
      items.push({
        type: 'text',
        size: 11,
        lines: wrapLine(block.text, 11, contentW),
      });
    } else if (block.kind === 'list') {
      for (const item of block.items) {
        items.push({
          type: 'text',
          size: 11,
          lines: wrapLine(`• ${item}`, 11, contentW),
        });
      }
    } else if (block.kind === 'table') {
      items.push({
        type: 'text',
        size: 11,
        lines: wrapLine(block.headers.join(' | '), 11, contentW),
      });
      for (const row of block.rows) {
        items.push({
          type: 'text',
          size: 11,
          lines: wrapLine(row.join(' | '), 11, contentW),
        });
      }
    }

    for (let ei = 0; ei < images.length; ei += 1) {
      const img = images[ei]!;
      if (img.after_block !== contentIdx) continue;
      const maxW = contentW;
      const scale = Math.min(1, maxW / img.width);
      const drawW = Math.round(img.width * scale);
      const drawH = Math.round(img.height * scale);
      if (img.full_page) {
        items.push({
          type: 'image',
          embedIdx: ei,
          drawW,
          drawH,
          caption: img.alt,
          full_page: true,
        });
      } else {
        items.push({ type: 'spacer', h: 8 });
        items.push({
          type: 'image',
          embedIdx: ei,
          drawW,
          drawH,
          caption: img.alt,
          full_page: false,
        });
        if (img.alt) {
          items.push({ type: 'text', size: 9, lines: wrapLine(img.alt, 9, contentW) });
        }
        items.push({ type: 'spacer', h: 8 });
      }
    }
  }

  // Orphan images with after_block past end → append
  for (let ei = 0; ei < images.length; ei += 1) {
    const img = images[ei]!;
    if (img.after_block < contentBlocks.length) continue;
    const maxW = contentW;
    const scale = Math.min(1, maxW / img.width);
    items.push({
      type: 'image',
      embedIdx: ei,
      drawW: Math.round(img.width * scale),
      drawH: Math.round(img.height * scale),
      caption: img.alt,
      full_page: img.full_page,
    });
  }

  type PageBuf = {
    ops: string[];
    xobjects: Map<number, number>; // embedIdx → will be filled with obj id later
    pendingImages: number[];
  };

  const pages: PageBuf[] = [];
  let page: PageBuf = { ops: [], xobjects: new Map(), pendingImages: [] };
  let y = topY;

  const flushPage = () => {
    pages.push(page);
    page = { ops: [], xobjects: new Map(), pendingImages: [] };
    y = topY;
  };

  const need = (h: number) => {
    if (y - h < bottomY) flushPage();
  };

  for (const item of items) {
    if (item.type === 'spacer') {
      y -= item.h;
      continue;
    }
    if (item.type === 'text') {
      const lineH = item.size + LINE_GAP;
      for (const line of item.lines) {
        need(lineH);
        page.ops.push(drawTextLine(line, item.size, MARGIN, y));
        y -= lineH;
      }
      continue;
    }
    if (item.type === 'image') {
      if (item.full_page) {
        flushPage();
        page.ops.push(
          drawTextLine(item.caption.slice(0, 60) || 'Illustration', 12, MARGIN, PAGE_H - MARGIN),
        );
        const drawY = PAGE_H - MARGIN - 30 - item.drawH;
        page.ops.push(
          `q ${item.drawW} 0 0 ${item.drawH} ${MARGIN.toFixed(1)} ${Math.max(bottomY, drawY).toFixed(1)} cm /Im${item.embedIdx} Do Q`,
        );
        page.pendingImages.push(item.embedIdx);
        flushPage();
        continue;
      }
      const h = item.drawH + 4;
      need(h);
      page.ops.push(
        `q ${item.drawW} 0 0 ${item.drawH} ${MARGIN.toFixed(1)} ${(y - item.drawH).toFixed(1)} cm /Im${item.embedIdx} Do Q`,
      );
      page.pendingImages.push(item.embedIdx);
      y -= item.drawH + 4;
    }
  }
  if (page.ops.length || page.pendingImages.length) flushPage();
  if (!pages.length) {
    pages.push({
      ops: [drawTextLine(title, 12, MARGIN, topY)],
      xobjects: new Map(),
      pendingImages: [],
    });
  }

  return serializeIllustrated(title, images, pages, locale);
}

function serializeIllustrated(
  title: string,
  images: EmbedImage[],
  pages: Array<{ ops: string[]; pendingImages: number[] }>,
  locale?: string,
): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const embedded = registerEmbeddedCjkFont(add);
  const fontCjk = embedded.type0Id;

  // Image XObjects
  const imageObjIds: number[] = [];
  for (const img of images) {
    const id = add(
      `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${img.filter} /Length ${img.bytes.byteLength} >>\nstream\n`,
    );
    imageObjIds.push(id);
  }

  const pageIds: number[] = [];
  for (const p of pages) {
    const stream = p.ops.join('\n');
    const contentId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const xobjEntries = [...new Set(p.pendingImages)]
      .map((ei) => `/Im${ei} ${imageObjIds[ei]} 0 R`)
      .join(' ');
    const xobjDict = xobjEntries ? `/XObject << ${xobjEntries} >>` : '';
    const pageId = add(
      `<< /Type /Page /Parent 0 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontId} 0 R /F2 ${fontCjk} 0 R >> ${xobjDict} >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  const infoId = add(
    `<< /Title <FEFF${utf16BeHex(title.slice(0, 120))}> /Producer (btai.work document_assembler) >>`,
  );
  const kids = pageIds.map((id) => `${id} 0 R`).join(' ');
  const pagesId = add(`<< /Type /Pages /Kids [${kids}] /Count ${pageIds.length} >>`);
  for (let i = 0; i < pageIds.length; i += 1) {
    const idx = pageIds[i]! - 1;
    objects[idx] = objects[idx]!.replace('/Parent 0 0 R', `/Parent ${pagesId} 0 R`);
  }
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [0];
  let offset = 0;

  const header = encoder.encode('%PDF-1.4\n');
  parts.push(header);
  offset += header.length;

  let imgCursor = 0;
  for (let i = 0; i < objects.length; i += 1) {
    const objNum = i + 1;
    offsets.push(offset);
    const fontBin = embedded.streamBytes[objNum];
    const isImage = imageObjIds.includes(objNum);
    if (fontBin) {
      const dict = encoder.encode(`${objNum} 0 obj\n${objects[i]}`);
      const end = encoder.encode('\nendstream\nendobj\n');
      parts.push(dict, fontBin, end);
      offset += dict.length + fontBin.length + end.length;
    } else if (isImage) {
      const bin = images[imgCursor++]!.bytes;
      const dict = encoder.encode(`${objNum} 0 obj\n${objects[i]}`);
      const end = encoder.encode('\nendstream\nendobj\n');
      parts.push(dict, bin, end);
      offset += dict.length + bin.length + end.length;
    } else {
      const chunk = encoder.encode(`${objNum} 0 obj\n${objects[i]}\nendobj\n`);
      parts.push(chunk);
      offset += chunk.length;
    }
  }

  const xrefStart = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  parts.push(encoder.encode(xref + trailer));

  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
