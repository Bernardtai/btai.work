/**
 * Minimal native DOCX structure checks for proposal primary artifact.
 */
import { describe, expect, it } from 'vitest';
import { assembleMarkdownToDocx } from '../skills/handlers/docx-from-markdown';
import { manifestFromMarkdown } from '../skills/document-manifest';
import { createMockProviderRegistry } from '../providers/registry';

describe('proposal studio DOCX primary artifact', () => {
  it('mock proposal provider returns OOXML DOCX with native headings', async () => {
    const provider = createMockProviderRegistry();
    const result = await provider.runPdfStudio({
      text: 'Acme Series A proposal for regional expansion.',
    });
    expect(result.artifact_type).toBe('docx');
    expect(result.artifact_key).toMatch(/\.docx$/);
    expect(result.artifact_bytes?.[0]).toBe(0x50);
    const text = new TextDecoder().decode(result.artifact_bytes!);
    expect(text).toContain('word/document.xml');
    expect(text).toContain('w:val="Heading');
    expect(text).not.toMatch(/%PDF/);
  });

  it('assembler DOCX embeds heading styles for proposal markdown', () => {
    const bytes = assembleMarkdownToDocx(
      manifestFromMarkdown(
        '# Acme Proposal\n\n## Market\n\nGrowth opportunity.\n\n### Timeline\n\n- Q1\n- Q2',
        { title: 'Acme Proposal', locale: 'en' },
      ),
    );
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('word/styles.xml');
    expect(text).toContain('word/numbering.xml');
    expect(text).toContain('w:val="Heading1"');
    expect(text).toContain('w:val="Heading2"');
    expect(text).toContain('w:val="Heading3"');
    expect(text).toContain('Growth opportunity');
  });
});
