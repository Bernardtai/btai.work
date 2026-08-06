/**
 * Minimal Workers-compatible DOCX (OOXML ZIP, store-only) from Markdown + images.
 * No Chromium / Pandoc / Container.
 */

import type { DocumentManifest } from '../document-manifest';
import { encodeUtf8, zipStore } from './ooxml-zip';

type Block =
  | { kind: 'h1' | 'h2' | 'h3' | 'p' | 'li'; text: string }
  | { kind: 'blank' };

function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const blocks: Block[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\s+$/g, '');
    if (!line.trim()) {
      if (blocks.length && blocks[blocks.length - 1]!.kind !== 'blank') blocks.push({ kind: 'blank' });
      continue;
    }
    if (/^###\s+/.test(line)) {
      blocks.push({ kind: 'h3', text: strip(line.replace(/^###\s+/, '')) });
    } else if (/^##\s+/.test(line)) {
      blocks.push({ kind: 'h2', text: strip(line.replace(/^##\s+/, '')) });
    } else if (/^#\s+/.test(line)) {
      blocks.push({ kind: 'h1', text: strip(line.replace(/^#\s+/, '')) });
    } else if (/^[-*+]\s+/.test(line)) {
      blocks.push({ kind: 'li', text: strip(line.replace(/^[-*+]\s+/, '')) });
    } else if (/^\d+\.\s+/.test(line)) {
      blocks.push({ kind: 'li', text: strip(line.replace(/^\d+\.\s+/, '')) });
    } else {
      blocks.push({ kind: 'p', text: strip(line) });
    }
  }
  return blocks;
}

function strip(s: string): string {
  return s.replace(/[*_`]/g, '').trim();
}

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function assembleMarkdownToDocx(manifest: DocumentManifest): Uint8Array {
  const blocks = parseBlocks(manifest.markdown);
  const images = manifest.images.filter((i) => i.bytes && i.bytes.byteLength > 0);
  const mediaFiles: Array<{ name: string; data: Uint8Array; relId: string; ext: string }> = [];

  for (let i = 0; i < images.length; i += 1) {
    const img = images[i]!;
    const ext = img.mime === 'image/png' ? 'png' : 'jpeg';
    const relId = `rId${i + 2}`;
    mediaFiles.push({
      name: `word/media/image${i + 1}.${ext}`,
      data: img.bytes!,
      relId,
      ext,
    });
  }

  const bodyParts: string[] = [];
  bodyParts.push(
    `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>${xmlEscape(manifest.title)}</w:t></w:r></w:p>`,
  );

  blocks.forEach((block, idx) => {
    if (block.kind === 'blank') return;
    if (block.kind === 'h1') {
      bodyParts.push(
        `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>${xmlEscape(block.text)}</w:t></w:r></w:p>`,
      );
    } else if (block.kind === 'h2') {
      bodyParts.push(
        `<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>${xmlEscape(block.text)}</w:t></w:r></w:p>`,
      );
    } else if (block.kind === 'h3') {
      bodyParts.push(
        `<w:p><w:pPr><w:pStyle w:val="Heading3"/></w:pPr><w:r><w:t>${xmlEscape(block.text)}</w:t></w:r></w:p>`,
      );
    } else if (block.kind === 'li') {
      bodyParts.push(
        `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>${xmlEscape(block.text)}</w:t></w:r></w:p>`,
      );
    } else {
      bodyParts.push(`<w:p><w:r><w:t>${xmlEscape(block.text)}</w:t></w:r></w:p>`);
    }

    for (const img of images) {
      if (img.placement.after_block !== idx) continue;
      const media = mediaFiles.find((m) => m.data === img.bytes);
      if (!media) continue;
      bodyParts.push(
        `<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="5486400" cy="3086100"/><wp:docPr id="1" name="${xmlEscape(img.alt)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="${xmlEscape(img.alt)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${media.relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`,
      );
    }
  });

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyParts.join('\n')}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`;

  const rels = [
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>`,
    ...mediaFiles.map(
      (m, i) =>
        `<Relationship Id="${m.relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i + 1}.${m.ext}"/>`,
    ),
  ];

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${rels.filter((r) => r.includes('image')).join('\n  ')}
</Relationships>`;

  const files: Array<{ name: string; data: Uint8Array }> = [
    { name: '[Content_Types].xml', data: encodeUtf8(contentTypes) },
    { name: '_rels/.rels', data: encodeUtf8(rootRels) },
    { name: 'word/document.xml', data: encodeUtf8(documentXml) },
    { name: 'word/_rels/document.xml.rels', data: encodeUtf8(docRels) },
    ...mediaFiles.map((m) => ({ name: m.name, data: m.data })),
  ];

  return zipStore(files);
}
