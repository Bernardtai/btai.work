/**
 * Illustrated PDF assembler: Markdown + images → PDF with embedded XObjects.
 * Supports CJK text with proper font embedding for zh-TW/zh-CN readability.
 * JPEG: DCTDecode; PNG: decode → DeviceRGB + FlateDecode (no silent drop).
 *
 * When cjkFontData is provided, the font is embedded as FontFile2 with Identity-H
 * encoding, ensuring the PDF renders correctly on any system (no tofu).
 */

import { assembleMarkdownToPdf, assembleMarkdownToPdfAsync } from './pdf-from-markdown';
import type { DocumentManifest } from '../document-manifest';
import { decodePngRgba, isPng } from './png-fit';
import { sanitizeMarkdownForPdf, extractCleanTitle } from './pdf-markdown-sanitize';
import { splitTextRuns, textToUtf16BeHex, hasCjkCharacters } from './pdf-cjk-font';
import { parseTtfMetrics, scaleToPdf, compressFontData } from './pdf-font-loader';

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

export interface AssembleManifestOptions {
  /** Optional: embedded CJK font data (TrueType). When provided, font is embedded in PDF. */
  cjkFontData?: Uint8Array;
}

/**
 * When no images: delegate to text PDF.
 * When JPEG/PNG images present: text pages (extractable) + illustration pages with XObjects.
 */
export async function assembleManifestToPdf(
  manifest: DocumentManifest,
  options?: AssembleManifestOptions,
): Promise<Uint8Array> {
  const embeds = await toEmbedImages(manifest.images);
  if (embeds.length === 0) {
    if (options?.cjkFontData) {
      return assembleMarkdownToPdfAsync(manifest.markdown, {
        title: manifest.title,
        locale: manifest.locale,
        cjkFontData: options.cjkFontData,
      });
    }
    return assembleMarkdownToPdf(manifest.markdown, {
      title: manifest.title,
      locale: manifest.locale,
    });
  }
  return buildIllustratedPdf(manifest.title, manifest.markdown, embeds, manifest.locale, options?.cjkFontData);
}

/**
 * Combine extractable text body with embedded illustration pages (XObjects).
 * Body text is re-emitted on text pages so phrases are extractable; images are true embeds.
 * When cjkFontData is provided, the font is embedded as FontFile2.
 */
async function buildIllustratedPdf(
  title: string,
  markdown: string,
  images: EmbedImage[],
  locale?: string,
  cjkFontData?: Uint8Array,
): Promise<Uint8Array> {
  // Sanitize markdown to remove artifacts (---, :---, chrome, etc.)
  const cleanedMarkdown = sanitizeMarkdownForPdf(markdown);
  const cleanTitle = title || extractCleanTitle(cleanedMarkdown, 'Document');

  const objects: string[] = [];
  const binaryObjects: Map<number, Uint8Array> = new Map();
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  // Check if content has CJK characters
  const needsCjk = hasCjkCharacters(cleanedMarkdown) || hasCjkCharacters(cleanTitle);

  // Fonts
  const fontLatinId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  let fontCjkId = fontLatinId;

  if (needsCjk) {
    // Build ToUnicode CMap for text extraction
    const toUnicodeContent = buildToUnicodeCMap(cleanedMarkdown + cleanTitle);
    const toUnicodeId = add(`<< /Length ${toUnicodeContent.length} >>\nstream\n${toUnicodeContent}\nendstream`);

    // CJK Font with Identity-H encoding
    const cjkBase = !locale || /zh-tw|zh_hant|tw|hk|mo/i.test(locale) ? 'NotoSansTC' : 'NotoSansSC';

    let fontDescriptorId: number;

    if (cjkFontData && cjkFontData.byteLength > 100) {
      // Embed font data as FontFile2
      const metrics = parseTtfMetrics(cjkFontData);
      const compressedFont = await compressFontData(cjkFontData);

      const fontFileId = add(
        `<< /Length ${compressedFont.byteLength} /Length1 ${cjkFontData.byteLength} /Filter /FlateDecode >>`,
      );
      binaryObjects.set(fontFileId, compressedFont);

      const unitsPerEm = metrics?.unitsPerEm || 1000;
      const bbox = metrics
        ? metrics.bbox.map((v) => scaleToPdf(v, unitsPerEm))
        : [-200, -200, 1200, 1000];
      const ascent = metrics ? scaleToPdf(metrics.ascent, unitsPerEm) : 880;
      const descent = metrics ? scaleToPdf(metrics.descent, unitsPerEm) : -120;
      const capHeight = metrics ? scaleToPdf(metrics.capHeight, unitsPerEm) : 700;
      const stemV = metrics?.stemV || 80;

      fontDescriptorId = add(
        `<< /Type /FontDescriptor /FontName /${cjkBase} /Flags 4 ` +
          `/FontBBox [${bbox.join(' ')}] /ItalicAngle 0 /Ascent ${ascent} /Descent ${descent} ` +
          `/CapHeight ${capHeight} /StemV ${stemV} /FontFile2 ${fontFileId} 0 R >>`,
      );
    } else {
      // No font data - use reference only
      fontDescriptorId = add(
        `<< /Type /FontDescriptor /FontName /${cjkBase} /Flags 4 ` +
          `/FontBBox [-200 -200 1200 1000] /ItalicAngle 0 /Ascent 880 /Descent -120 ` +
          `/CapHeight 700 /StemV 80 >>`,
      );
    }

    const cidFontId = add(
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${cjkBase} ` +
        `/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> ` +
        `/FontDescriptor ${fontDescriptorId} 0 R /DW 1000 /CIDToGIDMap /Identity >>`,
    );

    fontCjkId = add(
      `<< /Type /Font /Subtype /Type0 /BaseFont /${cjkBase} /Encoding /Identity-H ` +
        `/DescendantFonts [${cidFontId} 0 R] /ToUnicode ${toUnicodeId} 0 R >>`,
    );
  }

  const imageIds: number[] = [];
  const pageIds: number[] = [];

  // Parse cleaned markdown into text lines
  const rawLines = cleanedMarkdown
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*+]\s+/, '').trim())
    .filter((l) => l.length > 0);

  // Word-wrap lines (increased from 88 to 100 for better CJK handling)
  const wrapped: string[] = [];
  const maxCols = 100;
  for (const line of rawLines) {
    if ([...line].length <= maxCols) {
      wrapped.push(line);
      continue;
    }
    // For CJK text, wrap by character count; for Latin, wrap by words
    if (hasCjkCharacters(line)) {
      // CJK: wrap by character
      const chars = [...line];
      for (let i = 0; i < chars.length; i += maxCols) {
        wrapped.push(chars.slice(i, i + maxCols).join(''));
      }
    } else {
      // Latin: wrap by words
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
  }

  // Increased pagination limits to avoid body truncation
  const linesPerPage = 48; // Increased from 42
  const maxTextLines = 200; // Increased from 120
  const textPages = Math.max(1, Math.ceil(Math.min(wrapped.length, maxTextLines) / linesPerPage));

  for (let p = 0; p < textPages; p += 1) {
    const chunk = wrapped.slice(p * linesPerPage, (p + 1) * linesPerPage);

    // Build text content
    let textContent = 'BT\n';

    // Title - use CJK font if needed
    if (p === 0) {
      if (hasCjkCharacters(cleanTitle)) {
        textContent += `/F2 18 Tf 50 780 Td <${textToUtf16BeHex(cleanTitle.slice(0, 80))}> Tj\n`;
      } else {
        textContent += `/F1 18 Tf 50 780 Td (${escapePdf(cleanTitle.slice(0, 80))}) Tj\n`;
      }
      // Subtitle removed - no longer showing "Structured illustrated finalize" chrome
      textContent += `0 -28 Td\n`;
    } else {
      // Continuation pages
      const contTitle = `${cleanTitle.slice(0, 60)} (cont.)`;
      if (hasCjkCharacters(contTitle)) {
        textContent += `/F2 12 Tf 50 780 Td <${textToUtf16BeHex(contTitle)}> Tj\n`;
      } else {
        textContent += `/F1 12 Tf 50 780 Td (${escapePdf(contTitle)}) Tj\n`;
      }
    }

    let yOff = p === 0 ? -18 : -22;
    for (const line of chunk) {
      if (hasCjkCharacters(line)) {
        textContent += `/F2 10 Tf 0 ${yOff} Td <${textToUtf16BeHex(line)}> Tj\n`;
      } else {
        textContent += `/F1 10 Tf 0 ${yOff} Td (${escapePdf(line)}) Tj\n`;
      }
      yOff = -14;
    }
    textContent += 'ET';

    const textContentId = add(`<< /Length ${textContent.length} >>\nstream\n${textContent}\nendstream`);
    const textPageId = add(
      `<< /Type /Page /Parent 0 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontLatinId} 0 R /F2 ${fontCjkId} 0 R >> >> /Contents ${textContentId} 0 R >>`,
    );
    pageIds.push(textPageId);
  }

  // Image pages
  for (const img of images) {
    const maxW = 500;
    const scale = Math.min(1, maxW / img.width);
    const drawW = Math.round(img.width * scale);
    const drawH = Math.round(img.height * scale);

    const imgId = add(
      `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${img.filter} /Length ${img.bytes.byteLength} >>\nstream\n`,
    );
    imageIds.push(imgId);

    // Image page title - use CJK font if needed
    const imagePageTitle = `${cleanTitle.slice(0, 60)} - illustration`;
    let pageContent: string;
    if (hasCjkCharacters(cleanTitle)) {
      pageContent = `q\n${drawW} 0 0 ${drawH} 50 ${750 - drawH} cm\n/Im${imgId} Do\nQ\nBT /F2 12 Tf 50 780 Td <${textToUtf16BeHex(imagePageTitle)}> Tj ET`;
    } else {
      pageContent = `q\n${drawW} 0 0 ${drawH} 50 ${750 - drawH} cm\n/Im${imgId} Do\nQ\nBT /F1 12 Tf 50 780 Td (${escapePdf(imagePageTitle)}) Tj ET`;
    }

    const contentId = add(`<< /Length ${pageContent.length} >>\nstream\n${pageContent}\nendstream`);
    const pageId = add(
      `<< /Type /Page /Parent 0 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontLatinId} 0 R /F2 ${fontCjkId} 0 R >> /XObject << /Im${imgId} ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  // Metadata with proper UTF-16BE encoding for CJK title
  const titlePdf = hasCjkCharacters(cleanTitle)
    ? `<FEFF${textToUtf16BeHex(cleanTitle.slice(0, 120))}>`
    : `(${escapePdf(cleanTitle.slice(0, 120))})`;
  const infoId = add(
    `<< /Title ${titlePdf} /Producer (btai.work document_assembler) /Subject (Illustrated PDF) >>`,
  );

  const kids = pageIds.map((id) => `${id} 0 R`).join(' ');
  const pagesId = add(`<< /Type /Pages /Kids [${kids}] /Count ${pageIds.length} >>`);
  for (let i = 0; i < pageIds.length; i += 1) {
    const idx = pageIds[i]! - 1;
    objects[idx] = objects[idx]!.replace('/Parent 0 0 R', `/Parent ${pagesId} 0 R`);
  }
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  // Serialize PDF with binary data (images and optionally embedded fonts)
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

    // Check if this is an image object
    const isImage = imageIds.includes(objNum);
    // Check if this is a binary font object
    const fontBinary = binaryObjects.get(objNum);

    if (isImage) {
      const bin = images[imgCursor++]!.bytes;
      const dict = encoder.encode(`${objNum} 0 obj\n${objects[i]}`);
      const end = encoder.encode('\nendstream\nendobj\n');
      parts.push(dict, bin, end);
      offset += dict.length + bin.length + end.length;
    } else if (fontBinary) {
      // Embedded font data
      const dict = encoder.encode(`${objNum} 0 obj\n${objects[i]}\nstream\n`);
      const end = encoder.encode('\nendstream\nendobj\n');
      parts.push(dict, fontBinary, end);
      offset += dict.length + fontBinary.length + end.length;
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

/**
 * Build ToUnicode CMap for text extraction.
 */
function buildToUnicodeCMap(text: string): string {
  const chars = [...new Set(text)]
    .filter((c) => c.codePointAt(0)! > 127)
    .sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!);

  if (chars.length === 0) {
    return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
  }

  const bfCharEntries = chars
    .map((c) => {
      const cp = c.codePointAt(0)!;
      const hex = cp.toString(16).toUpperCase().padStart(4, '0');
      return `<${hex}> <${hex}>`;
    })
    .join('\n');

  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
${chars.length} beginbfchar
${bfCharEntries}
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
}

function escapePdf(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, '');
}
