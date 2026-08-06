/**
 * Minimal Workers-compatible PPTX (OOXML ZIP, store-only) from Markdown.
 * One slide per heading/paragraph chunk — structured text only (no charts/images).
 * No PptxGenJS — hand-built slide XML.
 */

import type { DocumentManifest } from '../document-manifest';
import { encodeUtf8, zipStore } from './ooxml-zip';

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export type PptxSlide = { title: string; body: string };

/** Split markdown into slides: H1/H2 start a slide; body lines accumulate. */
export function markdownToSlides(markdown: string, fallbackTitle: string): PptxSlide[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const slides: PptxSlide[] = [];
  let title = fallbackTitle || 'Slide';
  let body: string[] = [];
  const flush = () => {
    const b = body.join('\n').trim();
    if (title.trim() || b) slides.push({ title: title.trim() || 'Slide', body: b });
    body = [];
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/g, '');
    if (/^#{1,2}\s+/.test(line)) {
      if (slides.length || body.length || title !== (fallbackTitle || 'Slide')) flush();
      title = line.replace(/^#{1,2}\s+/, '').replace(/[*_`]/g, '').trim();
      continue;
    }
    if (!line.trim()) {
      if (body.length) body.push('');
      continue;
    }
    body.push(line.replace(/^[-*+]\s+/, '• ').replace(/[*_`]/g, '').trim());
  }
  flush();
  if (!slides.length) slides.push({ title: fallbackTitle || 'Slide', body: '(empty)' });
  return slides.slice(0, 30);
}

function slideXml(slide: PptxSlide, index: number): string {
  const titleRuns = `<a:r><a:rPr lang="en-US" sz="2800" b="1"/><a:t>${xmlEscape(slide.title.slice(0, 200))}</a:t></a:r>`;
  const bodyLines = (slide.body || ' ').split('\n').slice(0, 20);
  const bodyParas = bodyLines
    .map(
      (line) =>
        `<a:p><a:r><a:rPr lang="en-US" sz="1600"/><a:t>${xmlEscape(line.slice(0, 500) || ' ')}</a:t></a:r></a:p>`,
    )
    .join('');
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
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

export const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

/**
 * Build a minimal but structurally valid PPTX.
 * Notes: no theme polish; readable by LibreOffice / PowerPoint as text slides.
 */
export function assembleMarkdownToPptx(manifest: DocumentManifest): Uint8Array {
  const slides = markdownToSlides(manifest.markdown, manifest.title || 'Presentation');
  const files: Array<{ name: string; data: Uint8Array }> = [];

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
    .map(
      (_, i) =>
        `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`,
    )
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

  // Minimal master + layout (required by many readers)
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
    files.push({
      name: `ppt/slides/slide${i + 1}.xml`,
      data: encodeUtf8(slideXml(slide, i + 1)),
    });
    files.push({
      name: `ppt/slides/_rels/slide${i + 1}.xml.rels`,
      data: encodeUtf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`),
    });
  });

  return zipStore(files);
}
