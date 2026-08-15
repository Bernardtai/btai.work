/**
 * Adversarial P0-1: production must not route intent via language keywords.
 * Misleading topic words (影片 inside a PDF request) must not flip modality.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { emptyBrief, mergeBrief, parseSessionBrief } from './session-brief';
import { parseIntentBrief } from './intent-brief';
import { compileSemanticSkeleton } from './modality-compiler';
import type { PlannerWorkerContext } from './types';

const PRODUCTION_GRAPH = [
  'worker/src/chats/service.ts',
  'worker/src/chats/routes.ts',
  'worker/src/planner/openrouter-planner.ts',
  'worker/src/planner/stub.ts',
  'worker/src/planner/scripted-planner.ts',
  'worker/src/planner/modality-compiler.ts',
  'worker/src/planner/draft.ts',
  'worker/src/planner/plan-verifier.ts',
  'worker/src/planner/worker-instruction.ts',
  'worker/src/planner/index.ts',
  'worker/src/planner/deterministic-draft.ts',
  'worker/src/planner/session-brief.ts',
];

const BANNED_IMPORTS = [
  /from\s+['"][^'"]*test-fixtures\/keyword-intent['"]/,
  /wantsPdfDeliverable|wantsT2iDeliverable|wantsI2vDeliverable|wantsI2iStyleTransform/,
];

function allowlist(): PlannerWorkerContext[] {
  return [
    {
      worker_ref: 'wkr_researcher',
      role_title: 'Researcher',
      abilities: {},
      search_tags: ['planning:use-for-research', 'research'],
      input_modalities: ['text'],
      output_modalities: ['text'],
      io_contract: { output_mimes: ['text/markdown'] },
    },
    {
      worker_ref: 'wkr_writer',
      role_title: 'Writer',
      abilities: {},
      search_tags: ['planning:use-for-drafting', 'writing'],
      input_modalities: ['text'],
      output_modalities: ['text'],
      io_contract: { output_mimes: ['text/markdown'] },
    },
    {
      worker_ref: 'wkr_designer',
      role_title: 'Designer',
      abilities: {},
      search_tags: ['planning:use-for-still-art', 't2i', 'illustration'],
      input_modalities: ['text'],
      output_modalities: ['image'],
      io_contract: { output_mimes: ['image/png'] },
    },
    {
      worker_ref: 'wkr_assembler',
      role_title: 'Assembler',
      abilities: {},
      search_tags: ['planning:use-for-document-packaging'],
      output_modalities: ['document'],
      io_contract: { output_mimes: ['application/pdf'] },
    },
    {
      worker_ref: 'wkr_animator',
      role_title: 'Animator',
      abilities: {},
      search_tags: ['i2v'],
      input_modalities: ['image'],
      output_modalities: ['video'],
      io_contract: { output_mimes: ['video/mp4'] },
    },
  ];
}

describe('P0-1 production keyword isolation', () => {
  it('production call-graph sources do not import wants*/extractBrief/applyExplicit overrides', () => {
    for (const rel of PRODUCTION_GRAPH) {
      const src = readFileSync(resolve(process.cwd(), rel), 'utf8');
      expect(src, rel).not.toMatch(/from\s+['"][^'"]*test-fixtures\/keyword-intent['"]/);
      // Production must not call keyword helpers (throws or fixture-only).
      if (rel.endsWith('chats/service.ts') || rel.endsWith('chats/routes.ts')) {
        expect(src, rel).not.toMatch(/\bapplyExplicitUserOverrides\s*\(/);
        expect(src, rel).not.toMatch(/\bextractBriefFromUserText\s*\(/);
        expect(src, rel).not.toMatch(/\bwantsPdfDeliverable\s*\(/);
        expect(src, rel).not.toMatch(/\bwantsT2iDeliverable\s*\(/);
        expect(src, rel).not.toMatch(/\bwantsI2vDeliverable\s*\(/);
        expect(src, rel).not.toMatch(/\bmaybeDeterministicDraftOverride\s*\(/);
      }
      if (rel.endsWith('planner/index.ts')) {
        expect(src, rel).not.toMatch(/export\s+\{[^}]*wantsPdfDeliverable/);
        expect(src, rel).not.toMatch(/export\s+\{[^}]*extractBriefFromUserText/);
        expect(src, rel).not.toMatch(/export\s+\{[^}]*applyExplicitUserOverrides/);
        expect(src, rel).not.toMatch(/export\s+\{[^}]*maybeDeterministicDraftOverride/);
      }
      if (rel.endsWith('planner/deterministic-draft.ts')) {
        expect(src, rel).not.toMatch(/export\s+function\s+wantsPdfDeliverable/);
        expect(src, rel).not.toMatch(/export\s+function\s+maybeDeterministicDraftOverride/);
      }
      void BANNED_IMPORTS;
    }
  });

  it('misleading「短影片」inside PDF topic does not flip goals to video', () => {
    const intent = parseIntentBrief({
      goal: 'Marketing analysis PDF about short-video campaigns',
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: {
        research: false,
        text: true,
        image: true,
        video: false,
        document: true,
        transform: false,
      },
      content_topic: '分析短影片行銷',
      style_media: 'illustrated editorial',
      scale: '2 pages',
      confirmation: { ready: true, confirmed: true },
      confidence: 0.9,
      unknowns: [],
    });
    expect(intent.goals.video).toBe(false);
    expect(intent.goals.document).toBe(true);

    const brief = parseSessionBrief(
      JSON.stringify(
        mergeBrief(emptyBrief(), {
          deliverable: 'pdf',
          deliverables: ['pdf'],
          goals: intent.goals,
          content_topic: '分析短影片行銷',
          style_media: 'illustrated editorial',
          scale: '2 pages',
          confirmed: true,
        }),
      ),
    );
    expect(brief.goals.video).toBe(false);
    expect(brief.goals.document).toBe(true);

    const compiled = compileSemanticSkeleton(
      { ...brief, confirmed: true },
      allowlist(),
    );
    expect(compiled.kind).toBe('skeleton');
    if (compiled.kind !== 'skeleton') return;
    expect(compiled.plan.steps.some((s) => s.worker_ref === 'wkr_animator')).toBe(false);
    expect(compiled.plan.steps.some((s) => s.worker_ref === 'wkr_assembler')).toBe(true);
  });

  it('English synonym「short video marketing PDF」keeps document goal when structured', () => {
    const brief = mergeBrief(emptyBrief(), {
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: {
        research: false,
        text: true,
        image: false,
        video: false,
        document: true,
        transform: false,
      },
      content_topic: 'short video marketing analysis',
      style_media: 'plain',
      scale: '900 words',
      confirmed: true,
    });
    const compiled = compileSemanticSkeleton(brief, allowlist());
    expect(compiled.kind).toBe('skeleton');
    if (compiled.kind !== 'skeleton') return;
    expect(compiled.plan.steps.every((s) => s.worker_ref !== 'wkr_animator')).toBe(true);
  });

  it('Cantonese/Japanese structured synonyms do not invent video step', () => {
    for (const topic of ['短片行銷分析 PDF', 'ショート動画マーケティングのPDF']) {
      const brief = mergeBrief(emptyBrief(), {
        deliverable: 'pdf',
        deliverables: ['pdf'],
        goals: {
          research: false,
          text: true,
          image: false,
          video: false,
          document: true,
          transform: false,
        },
        content_topic: topic,
        confirmed: true,
      });
      const compiled = compileSemanticSkeleton(brief, allowlist());
      expect(compiled.kind, topic).toBe('skeleton');
      if (compiled.kind !== 'skeleton') continue;
      expect(
        compiled.plan.steps.every((s) => s.worker_ref !== 'wkr_animator'),
        topic,
      ).toBe(true);
    }
  });
});
