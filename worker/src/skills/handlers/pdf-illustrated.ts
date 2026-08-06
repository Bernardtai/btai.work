/**
 * Minimal JPEG + PNG → PDF with image XObjects (Workers-safe).
 * JPEG: DCTDecode; PNG: decode → DeviceRGB + FlateDecode (no silent drop).
 */

import { assembleMarkdownToPdf } from './pdf-from-markdown';
import type { DocumentManifest } from '../document-manifest';
import { decodePngRgba, isPng } from './png-fit';

type EmbedImage = {
  filter: 'DCTDecode' | 'FlateDecode';
  width: number;
  height: number;
  bytes: Uint8Array;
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

async function pngToFlateRgb(png: Uint8Array): Promise<EmbedImage> {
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

async function toEmbedImages(
  images: DocumentManifest['images'],
): Promise<EmbedImage[]> {
  const out: EmbedImage[] = [];
  for (const img of images) {
    if (!img.bytes || img.bytes.byteLength === 0) continue;
    if (img.mime === 'image/jpeg' || (img.bytes[0] === 0xff && img.bytes[1] === 0xd8)) {
      const size = readJpegSize(img.bytes) ?? { width: 800, height: 600 };
      out.push({
        filter: 'DCTDecode',
        width: size.width,
        height: size.height,
        bytes: img.bytes,
      });
      continue;
    }
    if (img.mime === 'image/png' || isPng(img.bytes)) {
      out.push(await pngToFlateRgb(img.bytes));
    }
  }
  return out;
}

/**
 * When no images: delegate to text PDF.
 * When JPEG/PNG images present: text pages (extractable) + illustration pages with XObjects.
 */
export async function assembleManifestToPdf(
  manifest: DocumentManifest,
): Promise<Uint8Array> {
  const embeds = await toEmbedImages(manifest.images);
  if (embeds.length === 0) {
    return assembleMarkdownToPdf(manifest.markdown, {
      title: manifest.title,
      locale: manifest.locale,
    });
  }
  return buildIllustratedPdf(manifest.title, manifest.markdown, embeds);
}

/**
 * Combine extractable text body with embedded illustration pages (XObjects).
 * Body text is re-emitted on page 1 so phrases are extractable; images are true embeds.
 */
function buildIllustratedPdf(
  title: string,
  markdown: string,
  images: EmbedImage[],
): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const imageIds: number[] = [];
  const pageIds: number[] = [];

  // Page 1+: extractable title + body (word-wrapped; Latin Helvetica; CJK may substitute).
  const rawLines = markdown
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*+]\s+/, '').trim())
    .filter((l) => l.length > 0);
  const wrapped: string[] = [];
  const maxCols = 88;
  for (const line of rawLines) {
    if (line.length <= maxCols) {
      wrapped.push(line);
      continue;
    }
    const words = line.split(/\s+/);
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (next.length <= maxCols) {
        cur = next;
      } else {
        if (cur) wrapped.push(cur);
        cur = w.length <= maxCols ? w : w.slice(0, maxCols);
      }
    }
    if (cur) wrapped.push(cur);
  }
  // Paginate body so long outlines are not mid-word truncated on a single page.
  const linesPerPage = 42;
  const textPages = Math.max(1, Math.ceil(Math.min(wrapped.length, 120) / linesPerPage));
  for (let p = 0; p < textPages; p += 1) {
    const chunk = wrapped.slice(p * linesPerPage, (p + 1) * linesPerPage);
    let textContent =
      p === 0
        ? `BT /F1 18 Tf 50 780 Td (${escapePdf(title.slice(0, 80))}) Tj\n/F1 11 Tf 0 -28 Td (${escapePdf('Structured illustrated finalize - not an editable source.')}) Tj\n`
        : `BT /F1 12 Tf 50 780 Td (${escapePdf(`${title.slice(0, 60)} (cont.)`)}) Tj\n`;
    let yOff = p === 0 ? -18 : -22;
    for (const line of chunk) {
      textContent += `/F1 10 Tf 0 ${yOff} Td (${escapePdf(line)}) Tj\n`;
      yOff = -14;
    }
    textContent += 'ET';
    const textContentId = add(`<< /Length ${textContent.length} >>\nstream\n${textContent}\nendstream`);
    const textPageId = add(
      `<< /Type /Page /Parent 0 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${textContentId} 0 R >>`,
    );
    pageIds.push(textPageId);
  }

  for (const img of images) {
    const maxW = 500;
    const scale = Math.min(1, maxW / img.width);
    const drawW = Math.round(img.width * scale);
    const drawH = Math.round(img.height * scale);

    const imgId = add(
      `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${img.filter} /Length ${img.bytes.byteLength} >>\nstream\n`,
    );
    imageIds.push(imgId);

    const content = `q\n${drawW} 0 0 ${drawH} 50 ${750 - drawH} cm\n/Im${imgId} Do\nQ\nBT /F1 12 Tf 50 780 Td (${escapePdf((title + ' - illustration').slice(0, 60))}) Tj ET`;
    const contentId = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const pageId = add(
      `<< /Type /Page /Parent 0 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontId} 0 R >> /XObject << /Im${imgId} ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  // Basic metadata for accessibility / identity.
  const infoId = add(
    `<< /Title (${escapePdf(title.slice(0, 120))}) /Producer (btai.work document_assembler) /Subject (Illustrated PDF finalize) >>`,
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
    const isImage = imageIds.includes(objNum);
    if (isImage) {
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

function escapePdf(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
