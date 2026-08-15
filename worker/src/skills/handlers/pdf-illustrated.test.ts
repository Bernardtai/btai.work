/**
 * Word-wrap + pagination regression for illustrated PDF assembler.
 * Prior FAIL: mid-word truncation on a single page; now wrap by words and paginate.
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
  it('wraps long paragraphs on word boundaries (no mid-word clip of normal English)', async () => {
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
          placement: { after_block: 0 },
          alt: 'test',
          bytes: tiny,
        },
      ],
    };
    const pdf = await assembleManifestToPdf(manifest);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
    const strings = extractPdfStrings(pdf);
    // No string should contain a hard mid-cut of marketstallN like "marketst" without digits
    // unless the token itself exceeds maxCols — our tokens are short.
    // maxCols increased to 100 for better CJK handling.
    for (const s of strings) {
      if (/marketstall\d+/.test(s)) {
        expect(s.length).toBeLessThanOrEqual(100);
        expect(s).toMatch(/marketstall\d+/);
      }
    }
    // Full token set should still be reconstructable from joined extractables.
    const joined = strings.join(' ');
    for (let i = 0; i < 60; i += 1) {
      expect(joined).toContain(`marketstall${i}`);
    }
  });

  it('paginates long outlines across multiple text pages before image pages', async () => {
    const paragraphs = Array.from({ length: 80 }, (_, i) => `Sentence number ${i} about the outdoor courtyard market.`).join(
      '\n\n',
    );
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
    // >1 text page + 2 image pages
    expect(pages.length).toBeGreaterThanOrEqual(3);
    // Second text page title is PDF-escaped as \(cont.\)
    expect(latin).toMatch(/cont\./);
  });
});
