import { describe, expect, it } from 'vitest';
import {
  inferCapabilityFamily,
  isCropConvertOnly,
  isReadyToBuild,
  missingBriefSlots,
  workerBudgetFor,
  type BriefAssetState,
} from './capability-family';
import { compileSemanticSkeleton } from './modality-compiler';
import { lockGoalsFromText } from './lock-goals-from-text';
import { accelerateOfficialCrewFromIntent } from './official-crew-acceleration';
import { sessionBriefToIntentBrief } from './intent-brief';
import {
  applyChoiceToBrief,
  emptyBrief,
  mergeBrief,
  normalizeConfirmedBrief,
  type SessionBrief,
} from './session-brief';
import { buildMissingFieldGrill } from './grill-clarify';
import type { PlannerWorkerContext } from './types';

const noAssets: BriefAssetState = {
  ready_image: false,
  ready_video: false,
  ready_document: false,
};
const imageAssets: BriefAssetState = {
  ready_image: true,
  ready_video: false,
  ready_document: false,
};

const R_ZH = '幫我做研究並做成 PDF';
const R_EN = 'create a research and result as pdf';
const S_ZH = '把我的圖改成 16:9 jpg';
const S_EN = 'Convert my image to 16:9 jpg';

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
      worker_ref: 'wkr_converter',
      role_title: 'Image Converter',
      abilities: {},
      search_tags: ['planning:use-for-image-convert', 'image-convert'],
      input_modalities: ['image'],
      output_modalities: ['image'],
      io_contract: { output_mimes: ['image/jpeg', 'image/png'] },
    },
    {
      worker_ref: 'wkr_editor',
      role_title: 'Image Editor',
      abilities: {},
      search_tags: ['planning:use-for-image-edits', 'image-edit'],
      input_modalities: ['image'],
      output_modalities: ['image'],
      io_contract: { output_mimes: ['image/png'] },
    },
  ];
}

function fillResearchPdf(locked: SessionBrief): SessionBrief {
  let next = applyChoiceToBrief(locked, 'research_kind', 'market') ?? locked;
  next = mergeBrief(next, { content_topic: 'Taipei EV charging' });
  next = applyChoiceToBrief(next, 'style_media', 'text-only') ?? next;
  next = applyChoiceToBrief(next, 'scale', 'medium') ?? next;
  return next;
}

describe('language-stable crew sizing (R + S × zh/en)', () => {
  it('zh and en research+PDF lock the same family, roles, and PDF mime', () => {
    const zh = lockGoalsFromText(emptyBrief(), R_ZH);
    const en = lockGoalsFromText(emptyBrief(), R_EN);
    expect(inferCapabilityFamily(zh)).toBe('compose_document');
    expect(inferCapabilityFamily(en)).toBe(inferCapabilityFamily(zh));
    expect(zh.goals.document).toBe(true);
    expect(zh.goals.research).toBe(true);
    expect(en.goals).toEqual(zh.goals);

    const zhFilled = fillResearchPdf(zh);
    const enFilled = fillResearchPdf(en);
    const zhBudget = workerBudgetFor('compose_document', zhFilled);
    const enBudget = workerBudgetFor('compose_document', enFilled);
    expect(zhBudget.roles).toEqual(['researcher', 'writer', 'assembler']);
    expect(enBudget.roles).toEqual(zhBudget.roles);
    expect(zhBudget.output_mime).toBe('application/pdf');
    expect(enBudget.output_mime).toBe(zhBudget.output_mime);

    const zhCompiled = compileSemanticSkeleton(normalizeConfirmedBrief({ ...zhFilled, confirmed: true }), allowlist());
    const enCompiled = compileSemanticSkeleton(normalizeConfirmedBrief({ ...enFilled, confirmed: true }), allowlist());
    expect(zhCompiled.kind).toBe('skeleton');
    expect(enCompiled.kind).toBe('skeleton');
    if (zhCompiled.kind !== 'skeleton' || enCompiled.kind !== 'skeleton') return;
    expect(zhCompiled.plan.steps).toHaveLength(3);
    expect(enCompiled.plan.steps).toHaveLength(3);
    expect(zhCompiled.plan.steps.map((s) => s.expected_output)).toEqual(['text', 'text', 'pdf']);
    expect(enCompiled.plan.steps.map((s) => s.expected_output)).toEqual(
      zhCompiled.plan.steps.map((s) => s.expected_output),
    );
    expect(zhCompiled.plan.steps[0]!.worker_ref).toBe('wkr_researcher');
    expect(zhCompiled.plan.steps[2]!.expected_output).toBe('pdf');
  });

  it('zh and en 16:9 jpg with attachment compile to one converter', () => {
    const zh = lockGoalsFromText(emptyBrief(), S_ZH, { ready_image: true });
    const en = lockGoalsFromText(emptyBrief(), S_EN, { ready_image: true });
    expect(inferCapabilityFamily(zh, imageAssets)).toBe('transform_still');
    expect(inferCapabilityFamily(en, imageAssets)).toBe('transform_still');
    expect(isCropConvertOnly(zh)).toBe(true);
    expect(isCropConvertOnly(en)).toBe(true);
    expect(workerBudgetFor('transform_still', zh).roles).toEqual(['image_converter']);
    expect(workerBudgetFor('transform_still', en).roles).toEqual(['image_converter']);
    expect(missingBriefSlots(zh, imageAssets)).toEqual([]);
    expect(missingBriefSlots(en, imageAssets)).toEqual([]);
    expect(missingBriefSlots(zh, imageAssets)).not.toContain('research_kind');

    const zhCompiled = compileSemanticSkeleton(normalizeConfirmedBrief({ ...zh, confirmed: true }), allowlist());
    const enCompiled = compileSemanticSkeleton(normalizeConfirmedBrief({ ...en, confirmed: true }), allowlist());
    expect(zhCompiled.kind).toBe('skeleton');
    expect(enCompiled.kind).toBe('skeleton');
    if (zhCompiled.kind !== 'skeleton' || enCompiled.kind !== 'skeleton') return;
    expect(zhCompiled.plan.steps).toHaveLength(1);
    expect(enCompiled.plan.steps).toHaveLength(1);
    expect(zhCompiled.plan.steps[0]!.worker_ref).toBe('wkr_converter');
    expect(enCompiled.plan.steps[0]!.worker_ref).toBe('wkr_converter');
    expect(zhCompiled.plan.steps[0]!.expected_output).toBe('image');
    expect(zhCompiled.plan.steps[0]!.config?.output_mime).toBe('image/jpeg');
  });

  it('PDF request cannot become writer-only markdown ready', () => {
    const locked = lockGoalsFromText(emptyBrief(), R_ZH);
    const composeTextReady: SessionBrief = {
      ...emptyBrief(),
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: { ...emptyBrief().goals, research: true, text: true, document: false },
      content_topic: 'Taipei EV charging',
      research_kind: 'market',
      scale: '中（約 1500–2500 字）',
      constraints: { format: 'pdf' },
      confirmed: true,
    };
    expect(inferCapabilityFamily(composeTextReady)).toBe('compose_text');
    expect(
      isReadyToBuild(composeTextReady, noAssets, {
        kind: 'skeleton',
        plan: {
          title: 'Writing crew',
          description: 'md',
          steps: [{ worker_ref: 'wkr_writer', expected_output: 'text' }],
        },
      }),
    ).toBe(false);

    const filled = fillResearchPdf(locked);
    expect(missingBriefSlots(filled, noAssets)).toEqual([]);
    expect(
      isReadyToBuild({ ...filled, confirmed: false }, noAssets, {
        kind: 'skeleton',
        plan: { title: 't', description: 'd', steps: [{ expected_output: 'pdf' }] },
      }),
    ).toBe(false);
  });

  it('glm cannot unset document once server locked', () => {
    const locked = lockGoalsFromText(emptyBrief(), R_EN);
    const patched = mergeBrief(locked, {
      goals: { ...locked.goals, document: false },
      deliverable: 'markdown',
      deliverables: ['markdown'],
      constraints: { format: 'markdown' },
    });
    expect(patched.goals.document).toBe(true);
    expect(patched.deliverables).toContain('pdf');
    expect(patched.constraints.format).toBe('pdf');
    expect(inferCapabilityFamily(patched)).toBe('compose_document');
  });

  it('isCropConvertOnly is true for 16:9 jpg and false for restyle', () => {
    const crop = lockGoalsFromText(emptyBrief(), S_ZH, { ready_image: true });
    expect(isCropConvertOnly(crop)).toBe(true);
    const restyle = mergeBrief(emptyBrief(), {
      goals: { ...emptyBrief().goals, image: true, transform: true },
      deliverable: 'image',
      content_topic: '改成賽博龐克風格',
      style_media: 'cyberpunk restyle',
    });
    expect(isCropConvertOnly(restyle)).toBe(false);
    expect(workerBudgetFor('transform_still', restyle).roles).toEqual(['image_editor']);
  });

  it('research PDF grill asks research_kind then topic; 16:9 does not', () => {
    const r = lockGoalsFromText(emptyBrief(), R_ZH);
    expect(missingBriefSlots(r)[0]).toBe('research_kind');
    const grill = buildMissingFieldGrill(r, R_ZH);
    expect(grill.brief_field).toBe('research_kind');

    const s = lockGoalsFromText(emptyBrief(), S_EN, { ready_image: true });
    expect(missingBriefSlots(s, imageAssets)).toEqual([]);
    expect(missingBriefSlots(s, noAssets)[0]).toBe('source_asset');
  });

  it('official acceleration does not pick research-brief or photo-restyle for these intents', () => {
    const r = fillResearchPdf(lockGoalsFromText(emptyBrief(), R_ZH));
    const rHint = accelerateOfficialCrewFromIntent(
      sessionBriefToIntentBrief({ ...r, confirmed: true }, { goal: R_ZH }),
    );
    expect(rHint.hint?.crew_id ?? null).not.toBe('official.research-brief');

    const s = lockGoalsFromText(emptyBrief(), S_EN, { ready_image: true });
    const sHint = accelerateOfficialCrewFromIntent(
      sessionBriefToIntentBrief(
        { ...s, confirmed: true },
        {
          goal: S_EN,
          input_artifacts: [{ kind: 'asset', mime: 'image/jpeg' }],
        },
      ),
    );
    expect(sHint.hint?.crew_id ?? null).not.toBe('official.photo-restyle-size-pack');
  });
});
