#!/usr/bin/env npx tsx
/**
 * Honest Proposal sample preview (no LibreOffice on CI/dev by default).
 *
 * - Validates OOXML text from the exact downloadable sample.docx
 * - Renders an honest text-extract card (NOT a Word/LibreOffice page raster)
 * - Writes preview JPG/WebP + updates manifest.preview_lineage
 *
 * Forbidden: HTML marketing restyle claiming to be a DOCX page screenshot.
 *
 * Usage: npx tsx scripts/render-proposal-preview.mts
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { inflateSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCX = join(root, 'design/official-crews/structured-pdf-studio/sample.docx');
const MANIFEST = join(root, 'design/official-crews/structured-pdf-studio/manifest.json');
const WEB_SAMPLES = join(root, 'apps/web/public/crew-samples');
const OUT_JPG = join(WEB_SAMPLES, 'proposal-preview.jpg');
const OUT_WEBP = join(WEB_SAMPLES, 'proposal-preview.webp');
const RENDERER_VERSION = 'render-proposal-preview@honest-extract-1';

type DocxPreview = {
  sha256: string;
  title: string;
  brand: string;
  sections: Array<{ heading: string; body: string }>;
  textChars: number;
};

function readZipEntry(buf: Buffer, entryName: string): Buffer {
  let offset = 0;
  while (offset + 30 < buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const compression = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const data = buf.subarray(dataStart, dataStart + compSize);
    if (name === entryName) {
      if (compression === 0) return Buffer.from(data);
      if (compression === 8) return inflateSync(data);
      throw new Error(`Unsupported ZIP compression ${compression} for ${entryName}`);
    }
    offset = dataStart + compSize;
  }
  throw new Error(`ZIP entry missing: ${entryName}`);
}

function extractTextRuns(xml: string): string[] {
  const runs: string[] = [];
  const re = /<w:t[^>]*>([^<]*)<\/w:t>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const decoded = m[1]!
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");
    if (decoded) runs.push(decoded);
  }
  return runs;
}

function parseDocx(path: string): DocxPreview {
  if (!existsSync(path)) throw new Error(`DOCX missing: ${path}`);
  const bytes = readFileSync(path);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error('Not a ZIP/DOCX (missing PK header)');
  }
  const xml = readZipEntry(bytes, 'word/document.xml').toString('utf8');
  if (!xml.includes('<w:body') || xml.length < 500) {
    throw new Error('DOCX document.xml looks empty / skeleton-only');
  }

  const paragraphs: Array<{ style: string; text: string }> = [];
  const pRe = /<w:p[\s\S]*?<\/w:p>/g;
  let pm: RegExpExecArray | null;
  while ((pm = pRe.exec(xml))) {
    const block = pm[0];
    const styleMatch = block.match(/<w:pStyle[^>]*w:val="([^"]+)"/);
    const style = styleMatch?.[1] ?? 'Normal';
    const text = extractTextRuns(block).join('').trim();
    if (text) paragraphs.push({ style, text });
  }

  const titlePara =
    paragraphs.find((p) => p.style === 'Title' || p.style === 'Heading1') ?? paragraphs[0];
  if (!titlePara || titlePara.text.length < 8) {
    throw new Error('DOCX missing readable title');
  }

  const h2Indexes = paragraphs
    .map((p, i) => (p.style === 'Heading2' ? i : -1))
    .filter((i) => i >= 0);
  if (h2Indexes.length < 3) {
    throw new Error(`DOCX needs ≥3 Heading2 sections, got ${h2Indexes.length}`);
  }

  const sections: DocxPreview['sections'] = [];
  for (let s = 0; s < h2Indexes.length; s++) {
    const start = h2Indexes[s]!;
    const end = s + 1 < h2Indexes.length ? h2Indexes[s + 1]! : paragraphs.length;
    const heading = paragraphs[start]!.text;
    const body = paragraphs
      .slice(start + 1, end)
      .filter((p) => p.style === 'Normal' || p.style.startsWith('Heading'))
      .map((p) => p.text)
      .join(' ')
      .trim();
    sections.push({ heading, body });
  }

  const textChars = paragraphs.reduce((n, p) => n + p.text.length, 0);
  if (textChars < 800) {
    throw new Error(`DOCX text too short (${textChars} chars) — refuse fake preview`);
  }

  const joined = paragraphs.map((p) => p.text).join(' ');
  const brand = joined.includes('Northwind Analytics')
    ? 'Northwind Analytics'
    : 'Editable proposal sample';

  return {
    sha256,
    title: titlePara.text,
    brand,
    sections,
    textChars,
  };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Honest extract card: linear document outline from OOXML text.
 * Intentionally NOT a 3-column marketing mock or Word page facsimile.
 */
function buildHonestExtractHtml(doc: DocxPreview): string {
  const outline = doc.sections
    .slice(0, 6)
    .map((sec) => {
      const snippet = (sec.body || '').slice(0, 160);
      return `<li><strong>${escapeHtml(sec.heading)}</strong><span>${escapeHtml(snippet)}${
        sec.body.length > 160 ? '…' : ''
      }</span></li>`;
    })
    .join('\n');

  const lead = (doc.sections[0]?.body || '').slice(0, 320);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 960px; height: 540px; overflow: hidden;
    font-family: "Noto Sans", "Noto Sans TC", Helvetica, Arial, sans-serif;
    background: #121018;
    color: #1a1520;
  }
  .stage {
    width: 960px; height: 540px;
    display: grid;
    place-items: center;
    background: linear-gradient(165deg, #14111a 0%, #1c1724 55%, #121018 100%);
    padding: 24px 28px;
  }
  .paper {
    width: 100%; height: 100%;
    background: #f7f5f2;
    border-radius: 12px;
    border: 1px solid #d8d2c8;
    padding: 22px 26px 18px;
    display: grid;
    grid-template-rows: auto auto auto 1fr auto;
    gap: 10px;
    overflow: hidden;
  }
  .meta {
    display: flex; justify-content: space-between; align-items: center; gap: 12px;
    font-size: 11px; color: #5c5666; letter-spacing: 0.04em; text-transform: uppercase;
  }
  .badge {
    font-size: 11px; font-weight: 600; color: #3d3548;
    background: #ebe6df; border-radius: 6px; padding: 4px 8px;
    text-transform: none; letter-spacing: 0;
  }
  h1 { font-size: 26px; line-height: 1.2; font-weight: 700; color: #1a1520; max-width: 22ch; }
  .lead { font-size: 13px; line-height: 1.45; color: #3d3548; max-width: 68ch; }
  ul {
    list-style: none; display: grid; gap: 8px; overflow: hidden;
  }
  li {
    display: grid; gap: 2px;
    padding-bottom: 6px; border-bottom: 1px solid #e4ddd3;
  }
  li strong { font-size: 12.5px; color: #2a2433; }
  li span { font-size: 11.5px; line-height: 1.35; color: #5a5263; }
  .foot {
    display: flex; justify-content: space-between; align-items: center; gap: 12px;
    border-top: 1px solid #d8d2c8; padding-top: 10px;
    font-size: 11px; color: #5c5666;
  }
  .foot strong { color: #2a2433; }
</style>
</head>
<body>
  <div class="stage">
    <article class="paper">
      <div class="meta">
        <span>${escapeHtml(doc.brand)} · DOCX text extract</span>
        <span class="badge">Not a Word page screenshot · download to view layout</span>
      </div>
      <h1>${escapeHtml(doc.title)}</h1>
      <p class="lead">${escapeHtml(lead)}${doc.sections[0] && doc.sections[0].body.length > 320 ? '…' : ''}</p>
      <ul>${outline}</ul>
      <div class="foot">
        <span><strong>Text extract from downloadable DOCX</strong> · no PDF reference · no tables/illustrations</span>
        <span>SHA ${doc.sha256.slice(0, 12)}…</span>
      </div>
    </article>
  </div>
</body>
</html>`;
}

async function assertNonSolidPreview(path: string) {
  const meta = await sharp(path).metadata();
  if (meta.width !== 960 || meta.height !== 540) {
    throw new Error(`Preview size ${meta.width}x${meta.height}, expected 960x540`);
  }
  const { data, info } = await sharp(path)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixels = info.width * info.height;
  const unique = new Set<string>();
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    unique.add(`${r >> 3},${g >> 3},${b >> 3}`);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += lum;
    sumSq += lum * lum;
  }
  const mean = sum / pixels;
  const std = Math.sqrt(Math.max(0, sumSq / pixels - mean * mean));
  if (unique.size < 40) {
    throw new Error(`Preview too flat: unique≈${unique.size}`);
  }
  if (std < 18) {
    throw new Error(`Preview luminance std ${std.toFixed(2)} too low`);
  }
  const bytes = readFileSync(path).byteLength;
  if (bytes < 12_000) {
    throw new Error(`Preview file too small (${bytes} B)`);
  }
  return { unique: unique.size, std, bytes };
}

async function main() {
  const doc = parseDocx(DOCX);
  if (existsSync(MANIFEST)) {
    const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
      artifact_hash?: { sample_docx?: string };
    };
    const expected = manifest.artifact_hash?.sample_docx;
    if (expected && expected !== doc.sha256) {
      throw new Error(`DOCX hash mismatch vs manifest: ${doc.sha256} ≠ ${expected}`);
    }
  }

  console.log(
    `DOCX ok: title="${doc.title}" sections=${doc.sections.length} chars=${doc.textChars} sha=${doc.sha256.slice(0, 12)}…`,
  );

  mkdirSync(WEB_SAMPLES, { recursive: true });
  const html = buildHonestExtractHtml(doc);
  const htmlDir = join(root, 'design/tmp');
  mkdirSync(htmlDir, { recursive: true });
  const htmlPath = join(htmlDir, 'proposal-preview-render.html');
  writeFileSync(htmlPath, html);

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 960, height: 540 },
      deviceScaleFactor: 1,
    });
    await page.goto(`file://${htmlPath}`, { waitUntil: 'load' });
    await page.waitForTimeout(120);
    const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 960, height: 540 } });
    await sharp(png).jpeg({ quality: 88, mozjpeg: true }).toFile(OUT_JPG);
    await sharp(png).webp({ quality: 86 }).toFile(OUT_WEBP);
  } finally {
    await browser.close();
  }

  const stats = await assertNonSolidPreview(OUT_JPG);
  const previewSha = createHash('sha256').update(readFileSync(OUT_JPG)).digest('hex');
  const renderedAt = new Date().toISOString();
  const honestyNote =
    'Text extract from the exact downloadable DOCX — not a Word/LibreOffice page raster; download DOCX to view layout.';

  writeFileSync(
    join(WEB_SAMPLES, 'proposal-sample-note.txt'),
    [
      'DOCX text extract preview (Pulse Desk / Northwind Analytics).',
      'Not a Word page screenshot — download the DOCX to view real layout.',
      'No PDF reference. No native tables or illustrations.',
      '可編輯 DOCX 文字摘錄預覽 — 非 Word 頁面截圖；請下載 DOCX 查看版面。',
      '',
    ].join('\n'),
  );

  if (existsSync(MANIFEST)) {
    const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as Record<string, unknown>;
    manifest.preview_lineage = {
      source_artifact_sha256: doc.sha256,
      preview_sha256: previewSha,
      renderer: 'honest_text_extract',
      renderer_version: RENDERER_VERSION,
      rendered_at: renderedAt,
      page_or_frame: 1,
      honesty_note_en: honestyNote,
    };
    manifest.limitations = [
      'No PDF reference in this download',
      'No native DOCX tables',
      'No illustrations (Seedream soft-fail); text-only DOCX',
      'Markets preview = honest OOXML text extract card (not Word/LibreOffice page raster; no LibreOffice in env)',
      'Cross-app Word/LO/GDocs smoke not run in this batch',
    ];
    writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  }

  // Mirror public sample
  writeFileSync(join(WEB_SAMPLES, 'proposal-sample.docx'), readFileSync(DOCX));

  console.log(
    `Wrote ${OUT_JPG} + ${OUT_WEBP} (unique≈${stats.unique} std≈${stats.std.toFixed(1)} bytes=${stats.bytes})`,
  );
  console.log(`preview_lineage renderer=honest_text_extract sha=${previewSha.slice(0, 12)}…`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
