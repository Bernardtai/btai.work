/**
 * Word-wrap + pagination + inline figure regression for illustrated PDF assembler.
 */
import { describe, expect, it } from 'vitest';
import { assembleManifestToPdf } from './pdf-illustrated';
import type { DocumentManifest } from '../document-manifest';
import { encodePngRgba } from './png-fit';

function extractPdfStrings(pdf: Uint8Array): string[] {
  const latin = new TextDecoder('latin1').decode(pdf);
  const out: string[] = [];
  const re = /\((?:\\.|[^\\)])*\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(latin))) {
    const raw = m[0].slice(1, m[0].lastIndexOf(')'));
    out.push(raw.replace(/\\([()\\])/g, '$1'));
  }
  return out;
}

describe('pdf-illustrated word-wrap + pagination', () => {
  it('wraps long paragraphs and preserves heading hierarchy (distinct Tf sizes)', async () => {
    const words = Array.from({ length: 60 }, (_, i) => `marketstall${i}`).join(' ');
    const markdown = `# Courtyard Market\n\n## Overview\n\n${words}\n\n## Highlights\n\n- Open courtyard\n`;
    const tiny = await encodePngRgba({
      width: 8,
      height: 8,
      rgba: new Uint8Array(8 * 8 * 4).fill(180),
    });
    const manifest: DocumentManifest = {
      version: 1,
      title: 'Courtyard Market',
      markdown,
      locale: 'en',
      images: [
        {
          artifact_id: 't',
          mime: 'image/png',
          placement: { after_block: 1 },
          alt: 'test',
          bytes: tiny,
        },
      ],
    };
    const pdf = await assembleManifestToPdf(manifest);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
    const latin = new TextDecoder('latin1').decode(pdf);
    // Heading sizes retained (not all stripped to body 10pt)
    expect(latin).toMatch(/\/F1 20 Tf/);
    expect(latin).toMatch(/\/F1 16 Tf/);
    expect(latin).toMatch(/\/F1 11 Tf/);
    // Text + image on same flow (Tj and Do present)
    expect(latin).toMatch(/Tj/);
    expect(latin).toMatch(/\sDo\b/);

    const strings = extractPdfStrings(pdf);
    for (const s of strings) {
      if (/marketstall\d+/.test(s)) {
        expect(s.length).toBeLessThanOrEqual(100);
        expect(s).toMatch(/marketstall\d+/);
      }
    }
    const joined = strings.join(' ');
    for (let i = 0; i < 60; i += 1) {
      expect(joined).toContain(`marketstall${i}`);
    }
    expect(joined).toContain('Overview');
    expect(joined).toContain('Highlights');
  });

  it('paginates long outlines and keeps inline images (not only trailing image pages)', async () => {
    const paragraphs = Array.from(
      { length: 80 },
      (_, i) => `Sentence number ${i} about the outdoor courtyard market.`,
    ).join('\n\n');
    const markdown = `# Long Outline\n\n## Overview\n\n${paragraphs}`;
    const tiny = await encodePngRgba({
      width: 8,
      height: 8,
      rgba: new Uint8Array(8 * 8 * 4).fill(120),
    });
    const pdf = await assembleManifestToPdf({
      version: 1,
      title: 'Long Outline',
      markdown,
      locale: 'en',
      images: [
        { artifact_id: 'a', mime: 'image/png', placement: { after_block: 0 }, alt: 'a', bytes: tiny },
        { artifact_id: 'b', mime: 'image/png', placement: { after_block: 1 }, alt: 'b', bytes: tiny },
      ],
    });
    const latin = new TextDecoder('latin1').decode(pdf);
    const pages = latin.match(/\/Type\s*\/Page[^s]/g) ?? [];
    expect(pages.length).toBeGreaterThanOrEqual(2);
    expect(latin).toMatch(/\/F1 20 Tf/);
    expect(latin).toMatch(/\sDo\b/);
    expect(latin).toContain('Long Outline');
  });

  it('zh-TW illustrated PDF uses CJK CID font and a real title', async () => {
    const markdown = `## 台北電動車公共充電站布局\n\n充電站使用體驗 2024–2026。\n\n---\n\n研究角色：中級文員 風格：插畫風 預計篇幅：約 2000 字\n\n# btai-wi-v1\n\nSTEP 3 designer\n`;
    const tiny = await encodePngRgba({
      width: 8,
      height: 8,
      rgba: new Uint8Array(8 * 8 * 4).fill(180),
    });
    const pdf = await assembleManifestToPdf({
      version: 1,
      title: 'Document',
      markdown,
      locale: 'zh-TW',
      images: [
        {
          artifact_id: 't',
          mime: 'image/png',
          placement: { after_block: 1 },
          alt: '圖 1',
          bytes: tiny,
        },
      ],
    });
    const latin = new TextDecoder('latin1').decode(pdf);
    expect(latin).toMatch(/NotoSansTC/);
    expect(latin).toMatch(/FontFile3/);
    expect(latin).toMatch(/Identity-H/);
    expect(latin).not.toMatch(/MSung-Light/);
    expect(latin).not.toContain('Illustrated PDF finalize');
    expect(latin).toMatch(/\/F2 /);
    expect(latin).not.toContain('/Title (Document)');
    expect(latin).not.toMatch(/btai-wi-v1/);
    expect(latin).not.toMatch(/STEP 3 designer/);
    expect(latin).not.toMatch(/研究角色/);
    expect(latin).not.toMatch(/中級文員/);
    expect(latin).toMatch(/<[0-9A-F]{8,}>\s*Tj/);
  });
  it('text PDF embeds CJK and drops table-sep / HR chrome', async () => {
    const markdown = `# 台北研究簡報\n\n---\n\n| 角色 | 產出 |\n| :--- | :--- |\n| Writer | PDF |\n`;
    const pdf = await assembleManifestToPdf({
      version: 1,
      title: '台北研究簡報',
      markdown,
      locale: 'zh-TW',
      images: [],
    });
    const latin = new TextDecoder('latin1').decode(pdf);
    expect(latin).toMatch(/NotoSansTC/);
    expect(latin).toMatch(/FontFile3/);
    expect(latin).not.toMatch(/:---/);
    expect(latin).not.toContain('?????');
    expect(latin).not.toContain('Illustrated PDF finalize');
  });
});
