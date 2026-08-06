import { describe, expect, it } from 'vitest';
import { compileSemanticSkeleton } from './modality-compiler';
import { emptyBrief, normalizeConfirmedBrief } from './session-brief';
import type { PlannerWorkerContext } from './types';

function allowlist(): PlannerWorkerContext[] {
  return [
    {
      worker_ref: 'wkr_writer00000000000000001',
      role_title: '中級文員',
      abilities: {},
      output_modalities: ['text'],
      io_contract: { input_mimes: ['text/plain'], output_mimes: ['text/markdown'] },
      search_tags: ['writing', 'pdf-body', 'planning:use-for-drafting'],
    },
    {
      worker_ref: 'wkr_designer000000000000001',
      role_title: '初級設計師',
      abilities: {},
      output_modalities: ['image'],
      io_contract: {
        input_mimes: ['text/plain', 'text/markdown'],
        output_mimes: ['image/png'],
      },
      search_tags: ['t2i', 'illustration'],
    },
    {
      worker_ref: 'wkr_assembler00000000000001',
      role_title: '文件組裝員',
      abilities: { local: true },
      output_modalities: ['document'],
      io_contract: {
        input_mimes: ['text/plain', 'text/markdown'],
        output_mimes: [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        ],
      },
      search_tags: ['assemble', 'docx', 'xlsx', 'pptx', 'planning:use-for-document-packaging'],
    },
  ];
}

describe('compileSemanticSkeleton document formats', () => {
  it('drafts DOCX skeleton (runtime_ready) instead of PDF-fallback gap', () => {
    const brief = normalizeConfirmedBrief({
      ...emptyBrief(),
      deliverable: 'docx',
      deliverables: ['docx'],
      content_topic: '青蛙变成荧光 — 五頁技術分析',
      style_media: '科技感深色霓虹',
      scale: '5 pages',
      goals: {
        ...emptyBrief().goals,
        text: true,
        document: true,
        image: false,
      },
      confirmed: true,
    });
    const compiled = compileSemanticSkeleton(brief, allowlist());
    expect(compiled.kind).toBe('skeleton');
    if (compiled.kind !== 'skeleton') return;
    const last = compiled.plan.steps[compiled.plan.steps.length - 1]!;
    expect(last.expected_output).toBe('docx');
    expect(last.config?.output_format).toBe('docx');
  });

  it('drafts PPTX skeleton when assembler is runtime_ready', () => {
    const brief = normalizeConfirmedBrief({
      ...emptyBrief(),
      deliverable: 'pptx',
      deliverables: ['pptx'],
      content_topic: 'slide deck',
      goals: {
        ...emptyBrief().goals,
        text: true,
        document: true,
      },
      confirmed: true,
    });
    const compiled = compileSemanticSkeleton(brief, allowlist());
    expect(compiled.kind).toBe('skeleton');
    if (compiled.kind !== 'skeleton') return;
    const last = compiled.plan.steps[compiled.plan.steps.length - 1]!;
    expect(last.expected_output).toBe('pptx');
    expect(last.config?.output_format).toBe('pptx');
  });

  it('gaps truly unsupported formats (e.g. keynote) with PDF offer', () => {
    const brief = normalizeConfirmedBrief({
      ...emptyBrief(),
      deliverable: 'keynote',
      deliverables: ['keynote'],
      content_topic: 'apple keynote',
      goals: {
        ...emptyBrief().goals,
        text: true,
        document: true,
      },
      confirmed: true,
    });
    const compiled = compileSemanticSkeleton(brief, allowlist());
    expect(compiled.kind).toBe('capability_gap');
    if (compiled.kind !== 'capability_gap') return;
    expect(compiled.message).toMatch(/not runtime-ready/i);
    expect(compiled.questions?.[0]).toMatch(/PDF/i);
  });
});
