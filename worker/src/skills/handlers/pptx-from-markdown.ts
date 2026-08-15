/**
 * Minimal Workers-compatible PPTX from shared document blocks.
 * Each heading(level<=2) starts a slide; images may attach to the current slide.
 */

import type { DocumentManifest } from '../document-manifest';
import { parseMarkdownToBlocks } from '../document-blocks';
import { encodeUtf8, zipStore } from './ooxml-zip';

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export type PptxSlide = {
  title: string;
  body: string;
  /** Optional embedded image bytes for this slide */
  image?: { bytes: Uint8Array; mime: 'image/png' | 'image/jpeg'; alt: string };
};

/** Split markdown into slides via shared blocks. */
export function markdownToSlides(markdown: string, fallbackTitle: string): PptxSlide[] {
  const blocks = parseMarkdownToBlocks(markdown);
  const slides: PptxSlide[] = [];
  let title = fallbackTitle || 'Slide';
  let body: string[] = [];
  const flush = () => {
    const b = body.join('\n').trim();
    if (title.trim() || b) slides.push({ title: title.trim() || 'Slide', body: b });
    body = [];
  };
  for (const block of blocks) {
    if (block.kind === 'heading' && block.level <= 2) {
      if (slides.length || body.length || title !== (fallbackTitle || 'Slide')) flush();
      title = block.text;
      continue;
    }
    if (block.kind === 'heading') {
      body.push(block.text);
    } else if (block.kind === 'paragraph') {
      body.push(block.text);
    } else if (block.kind === 'list') {
      for (const item of block.items) body.push(`• ${item}`);
    } else if (block.kind === 'table') {
      body.push(block.headers.join(' | '));
      for (const row of block.rows) body.push(row.join(' | '));
    }
  }
  flush();
  if (!slides.length) slides.push({ title: fallbackTitle || 'Slide', body: '(empty)' });
  return slides.slice(0, 30);
}

function attachImagesToSlides(
  slides: PptxSlide[],
  manifest: DocumentManifest,
): PptxSlide[] {
  const images = manifest.images.filter((i) => i.bytes && i.bytes.byteLength > 0);
  if (!images.length) return slides;
  // Map after_block (content index) → slide: approximate by walking blocks
  const blocks = parseMarkdownToBlocks(manifest.markdown).filter((b) => b.kind !== 'blank');
  let slideIdx = 0;
  blocks.forEach((b, contentIdx) => {
    if (b.kind === 'heading' && b.level <= 2) {
      const found = slides.findIndex((s) => s.title === b.text);
      if (found >= 0) slideIdx = found;
    }
    for (const img of images) {
      if (img.placement.after_block !== contentIdx) continue;
      const target = slides[slideIdx];
      if (target && !target.image) {
        target.image = {
          bytes: img.bytes!,
          mime: img.mime,
          alt: img.alt,
        };
      }
    }
  });
  return slides;
}

function slideXml(slide: PptxSlide, index: number, hasImage: boolean): string {
  const titleRuns = `<a:r><a:rPr lang="en-US" sz="2800" b="1"/><a:t>${xmlEscape(slide.title.slice(0, 200))}</a:t></a:r>`;
  const bodyLines = (slide.body || ' ').split('\n').slice(0, 20);
  const bodyParas = bodyLines
    .map(
      (line) =>
        `<a:p><a:r><a:rPr lang="en-US" sz="1600"/><a:t>${xmlEscape(line.slice(0, 500) || ' ')}</a:t></a:r></a:p>`,
    )
    .join('');

  const imageShape = hasImage
    ? `<p:pic>
        <p:nvPicPr><p:cNvPr id="4" name="${xmlEscape(slide.image?.alt || 'Image')}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="4572000" y="1371600"/><a:ext cx="4114800" cy="2743200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      </p:pic>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title ${index}"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:spPr/>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p>${titleRuns}</a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Body ${index}"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
        <p:spPr/>
        <p:txBody><a:bodyPr/><a:lstStyle/>${bodyParas}</p:txBody>
      </p:sp>
      ${imageShape}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

export const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export function assembleMarkdownToPptx(manifest: DocumentManifest): Uint8Array {
  let slides = markdownToSlides(manifest.markdown, manifest.title || 'Presentation');
  slides = attachImagesToSlides(slides, manifest);
  const files: Array<{ name: string; data: Uint8Array }> = [];

  const hasAnyImage = slides.some((s) => s.image);
  const mediaDefaults = hasAnyImage
    ? `<Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>`
    : '';

  const slideOverrides = slides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join('\n  ');

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${mediaDefaults}
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  ${slideOverrides}
</Types>`;

  files.push({ name: '[Content_Types].xml', data: encodeUtf8(contentTypes) });
  files.push({
    name: '_rels/.rels',
    data: encodeUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`),
  });

  const sldIdLst = slides
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
    .join('');
  files.push({
    name: 'ppt/presentation.xml',
    data: encodeUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIdLst}</p:sldIdLst>
  <p:sldSz cx="9144000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`),
  });

  const presRels = [
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
    ...slides.map(
      (_, i) =>
        `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    ),
  ].join('\n  ');
  files.push({
    name: 'ppt/_rels/presentation.xml.rels',
    data: encodeUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${presRels}
</Relationships>`),
  });

  files.push({
    name: 'ppt/slideMasters/slideMaster1.xml',
    data: encodeUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>
  </p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`),
  });
  files.push({
    name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    data: encodeUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`),
  });
  files.push({
    name: 'ppt/slideLayouts/slideLayout1.xml',
    data: encodeUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="title">
  <p:cSld name="Title Slide"><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>
  </p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`),
  });
  files.push({
    name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    data: encodeUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`),
  });

  slides.forEach((slide, i) => {
    const hasImage = Boolean(slide.image);
    files.push({
      name: `ppt/slides/slide${i + 1}.xml`,
      data: encodeUtf8(slideXml(slide, i + 1, hasImage)),
    });
    const relParts = [
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`,
    ];
    if (hasImage && slide.image) {
      const ext = slide.image.mime === 'image/png' ? 'png' : 'jpeg';
      const mediaName = `image${i + 1}.${ext}`;
      files.push({
        name: `ppt/media/${mediaName}`,
        data: slide.image.bytes,
      });
      relParts.push(
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`,
      );
    }
    files.push({
      name: `ppt/slides/_rels/slide${i + 1}.xml.rels`,
      data: encodeUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${relParts.join('\n  ')}
</Relationships>`),
    });
  });

  return zipStore(files);
}
