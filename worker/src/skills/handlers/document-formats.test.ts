import { describe, expect, it } from 'vitest';
import { defaultSkillRunner } from '../index';
import { DOCX_MIME, manifestFromMarkdown } from '../document-manifest';
import { assembleMarkdownToDocx } from './docx-from-markdown';
import { assembleManifestToPdf } from './pdf-illustrated';

/** Minimal 1x1 JPEG */
const TINY_JPEG = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
  0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
  0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20,
  0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27,
  0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
  0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00, 0x01, 0x05, 0x01, 0x01,
  0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04,
  0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0xff, 0xc4, 0x00, 0xb5, 0x10, 0x00, 0x02, 0x01, 0x03,
  0x03, 0x02, 0x04, 0x03, 0x05, 0x05, 0x04, 0x04, 0x00, 0x00, 0x01, 0x7d, 0x01, 0x02, 0x03, 0x00,
  0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32,
  0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33, 0x62, 0x72,
  0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x34, 0x35,
  0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55,
  0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75,
  0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x92, 0x93, 0x94,
  0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2,
  0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9,
  0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6,
  0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa, 0xff, 0xda,
  0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7b, 0xdf, 0xff, 0xd9,
]);

describe('document assemble Phase 2 bytes', () => {
  it('illustrated JPEG PDF starts with %PDF and contains DCTDecode', async () => {
    const manifest = manifestFromMarkdown('# Fluorescent Frog\n\nTechnical analysis body.', {
      title: 'Fluorescent Frog',
      locale: 'en',
      images: [
        {
          artifact_id: 'art_img_1',
          mime: 'image/jpeg',
          placement: { after_block: 0 },
          alt: 'frog',
          bytes: TINY_JPEG,
        },
      ],
    });
    const bytes = await assembleManifestToPdf(manifest);
    const head = new TextDecoder().decode(bytes.slice(0, 8));
    expect(head.startsWith('%PDF')).toBe(true);
    const asText = new TextDecoder().decode(bytes);
    expect(asText).toContain('/DCTDecode');
    expect(asText).toContain('/Subtype /Image');
    expect(asText).toContain('Fluorescent Frog');
    expect(asText).toContain('Technical analysis body');
    expect(asText).toContain('/Title');
    expect(asText).toMatch(/\/Type\s*\/Page[^s]/);
  });

  it('illustrated PNG PDF embeds FlateDecode without PNG warning', async () => {
    const { encodePngRgba } = await import('./png-fit');
    const png = await encodePngRgba({
      width: 2,
      height: 2,
      rgba: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255]),
    });
    const manifest = manifestFromMarkdown('# PNG embed\n\nBody.', {
      title: 'PNG',
      locale: 'en',
      images: [
        {
          artifact_id: 'png1',
          mime: 'image/png',
          placement: { after_block: 0 },
          alt: 'px',
          bytes: png,
        },
      ],
    });
    const bytes = await assembleManifestToPdf(manifest);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const asText = new TextDecoder().decode(bytes);
    expect(asText).toContain('/FlateDecode');
    expect(asText).toContain('/Subtype /Image');

    const outcome = await defaultSkillRunner.run({
      skill_id: 'skill.document.assemble',
      input: {
        markdown: '# Report\n\nBody',
        images: [
          {
            artifact_id: 'img1',
            mime: 'image/png',
            placement: { after_block: 0 },
            alt: 'x',
            bytes: png,
          },
        ],
      },
      config: { output_format: 'pdf', embed_images: true },
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.warnings ?? []).toEqual([]);
      expect(outcome.artifact?.meta?.illustrated).toBe(true);
    }
  });

  it('DOCX is OOXML ZIP with styles.xml, numbering.xml, headings, and media', () => {
    const manifest = manifestFromMarkdown('# Title\n\n## Section\n\nHello world.', {
      title: 'Title',
      locale: 'en',
      images: [
        {
          artifact_id: 'a1',
          mime: 'image/jpeg',
          placement: { after_block: 1 },
          alt: 'pic',
          bytes: TINY_JPEG,
        },
      ],
    });
    const bytes = assembleMarkdownToDocx(manifest);
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('[Content_Types].xml');
    expect(text).toContain('word/document.xml');
    expect(text).toContain('word/styles.xml');
    expect(text).toContain('word/numbering.xml');
    expect(text).toContain('word/media/');
    expect(text).toContain('w:val="Heading1"');
    expect(text).toContain('w:val="Heading2"');
    expect(text).toContain('Hello world');
    expect(text).toContain('w:styleId="Heading1"');
  });

  it('DOCX emits native w:tbl for markdown pipe tables', () => {
    const md = '# Report\n\n## Pricing\n\n| Item | Cost |\n| --- | --- |\n| A | 10 |\n| B | 20 |\n';
    const bytes = assembleMarkdownToDocx(
      manifestFromMarkdown(md, { title: 'Report', locale: 'en' }),
    );
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('<w:tbl>');
    expect(text).toContain('Item');
    expect(text).toContain('Cost');
  });

  it('handler returns DOCX MIME for output_format=docx', async () => {
    const outcome = await defaultSkillRunner.run({
      skill_id: 'skill.document.assemble',
      input: {
        markdown: '# Report\n\nBody',
        images: [
          {
            artifact_id: 'img1',
            mime: 'image/jpeg',
            placement: { after_block: 0 },
            alt: 'x',
            bytes: TINY_JPEG,
          },
        ],
      },
      config: { output_format: 'docx' },
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.runtime_status).toBe('ready');
      expect(outcome.artifact?.mime).toBe(DOCX_MIME);
      expect(outcome.artifact?.meta?.illustrated).toBe(true);
      expect(outcome.artifact?.bytes?.[0]).toBe(0x50);
    }
  });
});
