import PDFDocument from 'pdfkit';
import { createWriteStream } from 'node:fs';
import { registerCjkFont } from './fonts.mjs';
import { BTAi_PALETTE } from './prompts.mjs';

const MARGIN = 56;
const HEADER_TOP = 36;
const HEADER_LINE_Y = 68;
const CONTENT_TOP = 88;
const IMAGE_HEIGHT = 180;
const FOOTER_HEIGHT = 32;
const COVER_IMAGE_HEIGHT = 220;

/**
 * PROTOTYPE — locked simple-modern PDF (cover + header/footer + sections)
 * Uses embedded CJK font; fixed layout grid; explicit pagination (no blank pages).
 */
export async function renderPdf({ title, subtitle, sections, coverImagePath, imagePaths, destPath }) {
  const doc = new PDFDocument({ size: 'A4', margin: MARGIN, bufferPages: true, autoFirstPage: true });
  const stream = createWriteStream(destPath);
  doc.pipe(stream);

  const fontInfo = registerCjkFont(doc);
  const bodyFont = fontInfo.family;
  const pageW = doc.page.width;
  const pageH = doc.page.height;
  const contentW = pageW - MARGIN * 2;
  const footerTop = pageH - MARGIN - FOOTER_HEIGHT;
  const footerReserve = footerTop;

  const palette = {
    ink: BTAi_PALETTE.bg,
    muted: BTAi_PALETTE.textMuted,
    accent: BTAi_PALETTE.accent,
    line: BTAi_PALETTE.border,
    bg: '#f0f3f8',
    card: BTAi_PALETTE.bgElevated,
  };

  let pageNum = 1;

  // Cover
  doc.rect(0, 0, pageW, pageH).fill(palette.bg);
  let coverY = 72;

  if (coverImagePath) {
    try {
      doc.image(coverImagePath, MARGIN, coverY, {
        fit: [contentW, COVER_IMAGE_HEIGHT],
        align: 'center',
        valign: 'center',
      });
      coverY += COVER_IMAGE_HEIGHT + 28;
    } catch {
      doc.fillColor(palette.accent).rect(MARGIN, coverY, contentW, 6).fill();
      coverY += 24;
    }
  } else {
    doc.fillColor(palette.accent).rect(MARGIN, coverY, 48, 6).fill();
    coverY += 24;
  }

  doc.fillColor(palette.ink).font(bodyFont).fontSize(30).text(title, MARGIN, coverY, {
    width: contentW,
    align: 'left',
  });
  if (subtitle) {
    doc.fillColor(palette.muted).fontSize(14).text(subtitle, MARGIN, doc.y + 12, {
      width: contentW,
      align: 'left',
    });
  }

  const pageLog = [{ page: 1, type: 'cover', title }];

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    const imagePath = imagePaths[i];

    doc.addPage();
    pageNum++;
    drawHeaderFooter(doc, title, section.heading, pageNum, palette, bodyFont, pageW, pageH);

    let y = CONTENT_TOP;
    doc.fillColor(palette.ink).font(bodyFont).fontSize(20).text(section.heading, MARGIN, y, {
      width: contentW,
      align: 'left',
    });
    y = doc.y + 14;

    if (imagePath) {
      try {
        doc.image(imagePath, MARGIN, y, {
          fit: [contentW, IMAGE_HEIGHT],
          align: 'center',
          valign: 'center',
        });
        y += IMAGE_HEIGHT + 16;
      } catch {
        doc.fillColor(palette.muted).fontSize(10).text('[illustration unavailable]', MARGIN, y);
        y = doc.y + 12;
      }
    }

    y = renderFlowingText(doc, section.text, {
      x: MARGIN,
      y,
      width: contentW,
      footerReserve,
      bodyFont,
      palette,
      onNewPage: () => {
        pageNum++;
        drawHeaderFooter(doc, title, section.heading, pageNum, palette, bodyFont, pageW, pageH);
        return CONTENT_TOP;
      },
    });

    pageLog.push({
      page: pageNum,
      type: 'section',
      heading: section.heading,
      endY: y,
    });
  }

  doc.end();
  await new Promise((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  return {
    fontSource: fontInfo.source,
    fontPath: fontInfo.path,
    pageCount: pageNum,
    pageLog,
  };
}

/**
 * PROTOTYPE — preserve mode: dynamic pages, content illustrations distributed across sections.
 */
export async function renderPreservePdf({
  title,
  subtitle,
  sections,
  coverImagePath,
  contentImagePaths = [],
  illustrationPlacements = [],
  destPath,
}) {
  const doc = new PDFDocument({ size: 'A4', margin: MARGIN, bufferPages: true, autoFirstPage: true });
  const stream = createWriteStream(destPath);
  doc.pipe(stream);

  const fontInfo = registerCjkFont(doc);
  const bodyFont = fontInfo.family;
  const pageW = doc.page.width;
  const pageH = doc.page.height;
  const contentW = pageW - MARGIN * 2;
  const footerReserve = pageH - MARGIN - FOOTER_HEIGHT;

  const palette = {
    ink: BTAi_PALETTE.bg,
    muted: BTAi_PALETTE.textMuted,
    accent: BTAi_PALETTE.accent,
    line: BTAi_PALETTE.border,
    bg: '#f0f3f8',
    card: BTAi_PALETTE.bgElevated,
  };

  let pageNum = 1;

  // Cover
  doc.rect(0, 0, pageW, pageH).fill(palette.bg);
  let coverY = 72;

  if (coverImagePath) {
    try {
      doc.image(coverImagePath, MARGIN, coverY, {
        fit: [contentW, COVER_IMAGE_HEIGHT],
        align: 'center',
        valign: 'center',
      });
      coverY += COVER_IMAGE_HEIGHT + 28;
    } catch {
      doc.fillColor(palette.accent).rect(MARGIN, coverY, contentW, 6).fill();
      coverY += 24;
    }
  } else {
    doc.fillColor(palette.accent).rect(MARGIN, coverY, 48, 6).fill();
    coverY += 24;
  }

  doc.fillColor(palette.ink).font(bodyFont).fontSize(30).text(title, MARGIN, coverY, {
    width: contentW,
    align: 'left',
  });
  if (subtitle) {
    doc.fillColor(palette.muted).fontSize(14).text(subtitle, MARGIN, doc.y + 12, {
      width: contentW,
      align: 'left',
    });
  }

  const pageLog = [{ page: 1, type: 'cover', title }];
  const placementMap = new Map();
  illustrationPlacements.forEach((sectionIdx, illusIdx) => {
    placementMap.set(sectionIdx, contentImagePaths[illusIdx]);
  });

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    const imagePath = placementMap.get(i);

    doc.addPage();
    pageNum++;
    const sectionLabel = section.heading || title;
    drawHeaderFooter(doc, title, sectionLabel, pageNum, palette, bodyFont, pageW, pageH);

    let y = CONTENT_TOP;

    if (section.heading) {
      doc.fillColor(palette.ink).font(bodyFont).fontSize(20).text(section.heading, MARGIN, y, {
        width: contentW,
        align: 'left',
      });
      y = doc.y + 14;
    }

    if (imagePath) {
      try {
        doc.image(imagePath, MARGIN, y, {
          fit: [contentW, IMAGE_HEIGHT],
          align: 'center',
          valign: 'center',
        });
        y += IMAGE_HEIGHT + 16;
      } catch {
        doc.fillColor(palette.muted).fontSize(10).text('[illustration unavailable]', MARGIN, y);
        y = doc.y + 12;
      }
    }

    y = renderFlowingText(doc, section.text, {
      x: MARGIN,
      y,
      width: contentW,
      footerReserve,
      bodyFont,
      palette,
      onNewPage: () => {
        pageNum++;
        drawHeaderFooter(doc, title, sectionLabel, pageNum, palette, bodyFont, pageW, pageH);
        return CONTENT_TOP;
      },
    });

    pageLog.push({
      page: pageNum,
      type: 'section',
      heading: section.heading,
      endY: y,
    });
  }

  doc.end();
  await new Promise((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  return {
    fontSource: fontInfo.source,
    fontPath: fontInfo.path,
    pageCount: pageNum,
    pageLog,
  };
}

const SHORT_IMAGE_HEIGHT = 100;
const SHORT_IMAGE_GAP = 12;

/**
 * PROTOTYPE — 2-page layout: cover (1 image) + single content page (2 illus + 2 sections).
 * Used by short-2p mode; production layout would live in format_converter server crew.
 */
export async function renderShortPdf({
  title,
  subtitle,
  sections,
  coverImagePath,
  contentImagePaths = [],
  destPath,
}) {
  const doc = new PDFDocument({ size: 'A4', margin: MARGIN, bufferPages: true, autoFirstPage: true });
  const stream = createWriteStream(destPath);
  doc.pipe(stream);

  const fontInfo = registerCjkFont(doc);
  const bodyFont = fontInfo.family;
  const pageW = doc.page.width;
  const pageH = doc.page.height;
  const contentW = pageW - MARGIN * 2;
  const footerReserve = pageH - MARGIN - FOOTER_HEIGHT;

  const palette = {
    ink: BTAi_PALETTE.bg,
    muted: BTAi_PALETTE.textMuted,
    accent: BTAi_PALETTE.accent,
    line: BTAi_PALETTE.border,
    bg: '#f0f3f8',
  };

  // Page 1 — cover
  doc.rect(0, 0, pageW, pageH).fill(palette.bg);
  let coverY = 72;

  if (coverImagePath) {
    try {
      doc.image(coverImagePath, MARGIN, coverY, {
        fit: [contentW, COVER_IMAGE_HEIGHT],
        align: 'center',
        valign: 'center',
      });
      coverY += COVER_IMAGE_HEIGHT + 28;
    } catch {
      doc.fillColor(palette.accent).rect(MARGIN, coverY, contentW, 6).fill();
      coverY += 24;
    }
  } else {
    doc.fillColor(palette.accent).rect(MARGIN, coverY, 48, 6).fill();
    coverY += 24;
  }

  doc.fillColor(palette.ink).font(bodyFont).fontSize(28).text(title, MARGIN, coverY, {
    width: contentW,
    align: 'left',
  });
  if (subtitle) {
    doc.fillColor(palette.muted).fontSize(13).text(subtitle, MARGIN, doc.y + 10, {
      width: contentW,
      align: 'left',
    });
  }

  const pageLog = [{ page: 1, type: 'cover', title }];

  // Page 2 — content (2 illustrations + 2 sections, single page)
  doc.addPage();
  const pageNum = 2;
  drawHeaderFooter(doc, title, sections[0]?.heading || title, pageNum, palette, bodyFont, pageW, pageH);

  let y = CONTENT_TOP;
  const halfW = (contentW - SHORT_IMAGE_GAP) / 2;
  const illus = contentImagePaths.filter(Boolean).slice(0, 2);

  for (let i = 0; i < 2; i++) {
    const x = MARGIN + i * (halfW + SHORT_IMAGE_GAP);
    if (illus[i]) {
      try {
        doc.image(illus[i], x, y, {
          fit: [halfW, SHORT_IMAGE_HEIGHT],
          align: 'center',
          valign: 'center',
        });
      } catch {
        doc.fillColor(palette.muted).fontSize(8).text('[illus]', x, y + SHORT_IMAGE_HEIGHT / 2);
      }
    } else {
      doc.fillColor(palette.line).rect(x, y, halfW, SHORT_IMAGE_HEIGHT).stroke();
    }
  }
  y += SHORT_IMAGE_HEIGHT + 18;

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    doc.fillColor(palette.ink).font(bodyFont).fontSize(16).text(section.heading, MARGIN, y, {
      width: contentW,
      align: 'left',
    });
    y = doc.y + 8;
    doc.fillColor(palette.ink).font(bodyFont).fontSize(10).lineGap(4);
    doc.text(section.text, MARGIN, y, { width: contentW, align: 'left' });
    y = doc.y + 14;
  }

  pageLog.push({ page: 2, type: 'content', sections: sections.length, endY: y });

  doc.end();
  await new Promise((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  return {
    fontSource: fontInfo.source,
    fontPath: fontInfo.path,
    pageCount: 2,
    pageLog,
  };
}

function wrapTextToLines(doc, text, width) {
  const lines = [];
  let line = '';
  for (const ch of text) {
    if (ch === '\n') {
      if (line) lines.push(line);
      line = '';
      continue;
    }
    const probe = line + ch;
    if (line && doc.widthOfString(probe) > width) {
      lines.push(line);
      line = ch;
    } else {
      line = probe;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Manual line-by-line pagination — never rely on PDFKit auto page breaks. */
function renderFlowingText(doc, text, { x, y, width, footerReserve, bodyFont, palette, onNewPage }) {
  doc.fillColor(palette.ink).font(bodyFont).fontSize(11).lineGap(5);
  const lineHeight = doc.currentLineHeight(true);
  const paragraphs = text.split(/\n\n+/).filter(Boolean);

  const ensureSpace = (needed) => {
    if (y + needed <= footerReserve) return;
    doc.addPage();
    y = onNewPage();
    doc.fillColor(palette.ink).font(bodyFont).fontSize(11).lineGap(5);
  };

  for (let p = 0; p < paragraphs.length; p++) {
    const lines = wrapTextToLines(doc, paragraphs[p], width);
    for (let l = 0; l < lines.length; l++) {
      ensureSpace(lineHeight);
      doc.text(lines[l], x, y, { width, lineBreak: false });
      y += lineHeight;
    }
    if (p < paragraphs.length - 1) {
      ensureSpace(10);
      y += 10;
    }
  }
  return y;
}

function drawHeaderFooter(doc, docTitle, sectionTitle, pageNum, palette, bodyFont, pageW, pageH) {
  const footerTop = pageH - MARGIN - FOOTER_HEIGHT;
  const footerMidY = footerTop + FOOTER_HEIGHT / 2;
  const footerTextY = footerMidY - 4;
  const pageLabel = String(pageNum);

  doc.save();

  // Header — section title only, no brand mark
  doc.strokeColor(palette.line).lineWidth(0.5);
  doc.moveTo(MARGIN, HEADER_LINE_Y).lineTo(pageW - MARGIN, HEADER_LINE_Y).stroke();
  doc.fillColor(palette.muted).font(bodyFont).fontSize(9);
  doc.text(sectionTitle || docTitle, MARGIN, HEADER_TOP, {
    width: pageW - MARGIN * 2,
    align: 'left',
    lineBreak: false,
  });

  // Footer — accent rule + page indicator, fully inside bottom margin
  const accentW = 24;
  doc.fillColor(palette.accent).rect(MARGIN, footerTop + 2, accentW, 2).fill();
  doc.strokeColor(palette.line).lineWidth(0.5);
  doc.moveTo(MARGIN + accentW + 8, footerTop + 3).lineTo(pageW - MARGIN, footerTop + 3).stroke();

  doc.fillColor(palette.muted).font(bodyFont).fontSize(8);
  const sectionLabel = sectionTitle || docTitle;
  doc.text(sectionLabel, MARGIN, footerTextY, {
    width: pageW - MARGIN * 2 - 48,
    align: 'left',
    lineBreak: false,
    ellipsis: true,
  });

  doc.fillColor(palette.ink).font(bodyFont).fontSize(9);
  doc.text(pageLabel, pageW - MARGIN - 32, footerTextY, {
    width: 32,
    align: 'right',
    lineBreak: false,
  });

  doc.restore();
}
