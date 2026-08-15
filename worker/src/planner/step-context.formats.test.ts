import { describe, expect, it } from 'vitest';
import {
  buildAssemblerStepContext,
  buildResearcherStepContext,
  buildWriterStepContext,
  parseIllustratedImageCount,
} from './step-context';
import { emptyBrief } from './session-brief';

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

describe('illustrated image count + zh-TW step prompts', () => {
  it('parses medium 3–5 as 5, short as 3, long as 5', () => {
    expect(parseIllustratedImageCount('中（約 1500–2500 字／3–5 張圖）')).toBe(2);
    expect(parseIllustratedImageCount('短（約 800 字／2–3 張圖）')).toBe(2);
    expect(parseIllustratedImageCount('較長（3000+ 字／6–10 張圖）')).toBe(2);
    expect(parseIllustratedImageCount('medium')).toBe(2);
  });

  it('locks researcher/writer TASK to 繁體 when topic is zh-TW', () => {
    const brief = {
      ...emptyBrief(),
      content_topic: '台北電動車公共充電站布局與使用體驗（2024–2026）',
      style_media: '插画风',
      scale: '中（約 1500–2500 字／3–5 張圖）',
      deliverable: 'pdf',
      goals: { ...emptyBrief().goals, text: true, document: true, research: true, image: true },
    };
    const researcher = buildResearcherStepContext(brief);
    expect(researcher.prompt).toMatch(/研究範圍/);
    expect(researcher.prompt).not.toMatch(/研究范围/);
    const writer = buildWriterStepContext(brief);
    expect(writer.prompt).toMatch(/撰寫/);
    expect(writer.prompt).not.toMatch(/撰写/);
    expect(writer.prompt).toMatch(/短篇研究報告下限/);
    expect(writer.prompt).toMatch(/至少 3 個正文篇章/);
    expect(researcher.prompt).toMatch(/不要只交 stub/);
  });
});
