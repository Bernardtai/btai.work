import { describe, expect, it } from 'vitest';
import { buildAssemblerStepContext } from './step-context';

describe('buildAssemblerStepContext output formats', () => {
  it('supports xlsx/pptx with matching MIME and no image embed', () => {
    const xlsx = buildAssemblerStepContext({
      includeIllustrations: true,
      outputFormat: 'xlsx',
      markdownArtifactId: 'md_1',
      imageArtifactIds: ['img_1'],
      locale: 'en',
    });
    expect(xlsx.config.output_format).toBe('xlsx');
    expect(xlsx.config.embed_images).toBe(false);
    expect(xlsx.reads).toEqual(['md_1']);
    expect(xlsx.expected_mime).toContain('spreadsheetml');

    const pptx = buildAssemblerStepContext({
      includeIllustrations: false,
      outputFormat: 'pptx',
      markdownArtifactId: 'md_1',
      locale: 'zh-TW',
    });
    expect(pptx.config.output_format).toBe('pptx');
    expect(pptx.expected_mime).toContain('presentationml');
    expect(pptx.prompt).toMatch(/PPTX/);
  });

  it('still embeds images for pdf/docx when requested', () => {
    const pdf = buildAssemblerStepContext({
      includeIllustrations: true,
      outputFormat: 'pdf',
      markdownArtifactId: 'md_1',
      imageArtifactIds: ['img_1'],
    });
    expect(pdf.config.embed_images).toBe(true);
    expect(pdf.reads).toEqual(['md_1', 'img_1']);
    expect(pdf.expected_mime).toBe('application/pdf');
  });
});
