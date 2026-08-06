/**
 * Regression: Proposal sample.docx must stay contentful, and Markets preview
 * must not regress to a solid/empty placeholder JPEG.
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import sharp from 'sharp';
import { loadSeedCatalog } from './seed';
import { OFFICIAL_PROPOSAL_CREW_ID } from './official-crew-contract';

const root = join(import.meta.dirname, '../../..');
const DOCX = join(root, 'design/official-crews/structured-pdf-studio/sample.docx');
const PREVIEW_JPG = join(root, 'apps/web/public/crew-samples/proposal-preview.jpg');
const PREVIEW_WEBP = join(root, 'apps/web/public/crew-samples/proposal-preview.webp');
const MANIFEST = join(root, 'design/official-crews/structured-pdf-studio/manifest.json');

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
      throw new Error(`Unsupported ZIP compression ${compression}`);
    }
    offset = dataStart + compSize;
  }
  throw new Error(`ZIP entry missing: ${entryName}`);
}

function extractDocxStructure(path: string) {
  const bytes = readFileSync(path);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  expect(bytes[0]).toBe(0x50);
  expect(bytes[1]).toBe(0x4b);
  const xml = readZipEntry(bytes, 'word/document.xml').toString('utf8');
  const paragraphs: Array<{ style: string; text: string }> = [];
  const pRe = /<w:p[\s\S]*?<\/w:p>/g;
  let pm: RegExpExecArray | null;
  while ((pm = pRe.exec(xml))) {
    const block = pm[0];
    const style = block.match(/<w:pStyle[^>]*w:val="([^"]+)"/)?.[1] ?? 'Normal';
    const runs: string[] = [];
    const tRe = /<w:t[^>]*>([^<]*)<\/w:t>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tRe.exec(block))) runs.push(tm[1]!);
    const text = runs.join('').trim();
    if (text) paragraphs.push({ style, text });
  }
  const title =
    paragraphs.find((p) => p.style === 'Title' || p.style === 'Heading1')?.text ?? '';
  const headings = paragraphs.filter((p) => p.style === 'Heading2').map((p) => p.text);
  const textChars = paragraphs.reduce((n, p) => n + p.text.length, 0);
  return { sha256, title, headings, textChars, joined: paragraphs.map((p) => p.text).join('\n') };
}

describe('proposal sample DOCX + preview assets', () => {
  it('validates sample.docx hash, title, and ≥3 real sections', () => {
    expect(existsSync(DOCX)).toBe(true);
    const doc = extractDocxStructure(DOCX);
    const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
      artifact_hash?: { sample_docx?: string };
    };
    expect(doc.sha256).toBe(manifest.artifact_hash?.sample_docx);
    expect(doc.title).toMatch(/Pulse Desk/i);
    expect(doc.headings.length).toBeGreaterThanOrEqual(3);
    expect(doc.textChars).toBeGreaterThan(800);
    expect(doc.joined).toMatch(/Northwind Analytics/i);
    expect(doc.joined).toMatch(/Executive Summary/i);
    expect(doc.joined).toMatch(/Market Opportunity|Solution Overview|Pricing/i);
    // Not ZIP-skeleton-only
    expect(doc.headings.slice(0, 3)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/\w{4,}/),
        expect.stringMatching(/\w{4,}/),
        expect.stringMatching(/\w{4,}/),
      ]),
    );
  });

  it('keeps catalog poster/sample URL wired with honest non-scaffold alt', () => {
    const proposal = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_PROPOSAL_CREW_ID)!;
    expect(proposal.poster?.is_scaffold).toBe(false);
    expect(proposal.poster?.url).toBe('/crew-samples/proposal-preview.jpg');
    expect(proposal.samples?.[0]?.url).toBe('/crew-samples/proposal-preview.jpg');
    expect(proposal.samples?.[0]?.['download_url']).toBe('/crew-samples/proposal-sample.docx');
    expect(existsSync(join(root, 'apps/web/public/crew-samples/proposal-sample.docx'))).toBe(true);
    expect(proposal.poster?.alt?.en).toMatch(/text extract|downloadable/i);
    expect(proposal.poster?.alt?.en).toMatch(/not a Word page/i);
    expect(proposal.poster?.alt?.['zh-TW']).toMatch(/文字摘錄|下載/);
    expect(proposal.poster?.alt?.['zh-CN']).toMatch(/文字摘录|下载/);
    expect(proposal.poster?.alt?.en).toMatch(/no PDF reference/i);
    expect(proposal.poster?.alt?.en).toMatch(/no tables|illustrations/i);
    expect(proposal.poster?.caption?.en).toMatch(/download.*DOCX|real layout/i);
    const serialized = JSON.stringify(proposal.poster);
    expect(serialized).not.toMatch(/runware|openrouter|seedance|seedream|api[_-]?key/i);
  });

  it('rejects solid/empty proposal-preview.jpg (size + color variance)', async () => {
    expect(existsSync(PREVIEW_JPG)).toBe(true);
    expect(statSync(PREVIEW_JPG).size).toBeGreaterThan(12_000);
    expect(existsSync(PREVIEW_WEBP)).toBe(true);
    expect(statSync(PREVIEW_WEBP).size).toBeGreaterThan(8_000);

    const meta = await sharp(PREVIEW_JPG).metadata();
    expect(meta.width).toBe(960);
    expect(meta.height).toBe(540);

    const { data, info } = await sharp(PREVIEW_JPG)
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
    expect(unique.size).toBeGreaterThan(40);
    expect(std).toBeGreaterThan(18);
  });
});
