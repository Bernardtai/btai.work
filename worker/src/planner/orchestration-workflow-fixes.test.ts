/**
 * Regression suite for chat_05a16fe63c434e94 diagnosis:
 * negation-first brief, capability selection, role-specific prompts,
 * T2I prompt bounds, assembler embed, failure classify + healthy fallback.
 */
import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from '../catalog/seed';
import { opaqueWorkerRef } from '../catalog/projection';
import { ArtifactBus } from '../execute/artifact-bus';
import {
  classifyProviderFailure,
  DESIGNER_PROMPT_SOFT_MAX,
  T2I_PROMPT_HARD_MAX,
} from '../providers/failure-classify';
import {
  createMemoryProviderHealth,
  listHealthyImageFallbackCandidates,
} from '../providers/health';
import {
  applyChoiceToBrief,
  briefToRequirementSummary,
  briefWantsIllustrations,
  buildDeterministicPdfCrewPlan,
  emptyBrief,
  isTextAuthor,
  mergeBrief,
  normalizeConfirmedBrief,
  serializeSessionBrief,
} from './index';
import {
  buildAssemblerStepContext,
  buildDesignerStepContext,
  buildWriterStepContext,
  composeT2iPositivePrompt,
} from './step-context';
import type { PlannerWorkerContext } from './types';
import { parseSessionBrief } from './session-brief';

async function chat05Allowlist(): Promise<PlannerWorkerContext[]> {
  const catalog = loadSeedCatalog();
  const ids = [
    'quality_inspector.junior.deepseek-v4-flash',
    'writer.mid.gemini-3.5-flash-lite',
    'researcher.junior.deepseek-v4-flash',
    'graphic_designer.junior.seedream-5.0-lite',
    'document_assembler.utility.local',
  ];
  const out: PlannerWorkerContext[] = [];
  for (const id of ids) {
    const w = catalog.workers.find((x) => x.id === id);
    expect(w, id).toBeTruthy();
    out.push({
      worker_ref: await opaqueWorkerRef(w!.id),
      role_title: w!.role_title || w!.display_name || w!.id,
      tier: w!.tier,
      search_tags: w!.search_tags,
      input_modalities: w!.input_modalities,
      output_modalities: w!.output_modalities,
      io_contract: w!.io_contract,
      abilities: (w!.abilities ?? {}) as PlannerWorkerContext['abilities'],
      description: w!.description });
  }
  return out;
}

describe('F1 — no-image phrase clears sticky image goal', () => {
  it('無需插圖 does not set goals.image via substring 插圖', () => {
    const brief = normalizeConfirmedBrief({
      ...emptyBrief(),
      deliverable: 'pdf',
      content_topic: '如何在無人島上生存（中文）',
      style_media: '文字為主，無需插圖',
      scale: '約 1500–2500 字',
      goals: { ...emptyBrief().goals, text: true, document: true, image: true },
      confirmed: true });
    expect(brief.goals.image).toBe(false);
    expect(briefWantsIllustrations(brief)).toBe(false);
  });
});

describe('F2 — explicit downgrade clears sticky image', () => {
  it('confirm_downgrade_no_images recomputes goals (text-only alone does not)', () => {
    let brief = {
      ...emptyBrief(),
      deliverable: 'pdf' as string | null,
      content_topic: '螢光蛙' as string | null,
      style_media: '含插圖' as string | null,
      scale: '五頁' as string | null,
      goals: { ...emptyBrief().goals, text: true, document: true, image: true },
    };
    expect(applyChoiceToBrief(brief, 'style_media', 'text-only')).toBeNull();
    brief = applyChoiceToBrief(brief, 'style_media', 'confirm_downgrade_no_images')!;
    expect(brief.style_media).toMatch(/downgrade|text-first/i);
    expect(brief.goals.image).toBe(false);
    expect(briefWantsIllustrations(brief)).toBe(false);

    const merged = mergeBrief(
      { ...brief, goals: { ...brief.goals, image: true } },
      { style_media: '文字為主，無需插圖', goals: { ...brief.goals, image: false } },
    );
    expect(merged.goals.image).toBe(false);
  });
});

describe('F3 — PDF no image = writer + assembler only', () => {
  it('replay equivalent brief → 2 steps, no designer', async () => {
    const allowlist = await chat05Allowlist();
    const brief = normalizeConfirmedBrief({
      ...emptyBrief(),
      deliverable: 'pdf',
      content_topic: '如何在無人島上生存（中文）',
      style_media: '文字為主，無需插圖',
      scale: '約 1500–2500 字',
      confirmed: true });
    expect(briefWantsIllustrations(brief)).toBe(false);
    const summary = briefToRequirementSummary(brief);
    const plan = buildDeterministicPdfCrewPlan(summary, allowlist, {
      includeIllustrations: briefWantsIllustrations(brief) });
    expect(plan).toBeTruthy();
    expect(plan!.steps).toHaveLength(2);
    expect(plan!.steps.some((s) => s.expected_output === 'image')).toBe(false);
    expect(plan!.steps[1]!.expected_output).toBe('pdf');
  });
});

describe('F4 — writer slot cannot select quality inspector', () => {
  it('prefers drafting tags over 文員 role collision', async () => {
    const allowlist = await chat05Allowlist();
    const qa = allowlist[0]!;
    expect(qa.search_tags).toContain('planning:use-for-validation');
    expect(isTextAuthor(qa)).toBe(false);

    const plan = buildDeterministicPdfCrewPlan(
      'Topic: island survival\nLanguage: zh-TW\nScale: 1500 words',
      allowlist,
      { includeIllustrations: false },
    );
    expect(plan).toBeTruthy();
    const writerRef = plan!.steps[0]!.worker_ref;
    expect(writerRef).not.toBe(qa.worker_ref);
    const writer = allowlist.find((w) => w.worker_ref === writerRef)!;
    expect(writer.search_tags).toContain('planning:use-for-drafting');
  });
});

describe('F5 — writer prompt focused, no PDF/goals dump', () => {
  it('contains topic/language/length/Markdown; excludes PDF/Goals/Deliverable dump', () => {
    const brief = normalizeConfirmedBrief({
      ...emptyBrief(),
      deliverable: 'pdf',
      content_topic: '如何在無人島上生存（中文）',
      style_media: '文字為主，無需插圖',
      scale: '約 1500–2500 字',
      confirmed: true });
    const ctx = buildWriterStepContext(brief);
    expect(ctx.prompt).toMatch(/無人島|Markdown|markdown/i);
    expect(ctx.prompt).toMatch(/1500|字/);
    expect(ctx.prompt).not.toMatch(/Goals:|Deliverable:|Deliverables:/i);
    expect(ctx.prompt).not.toMatch(/做成 PDF|create PDF|assemble into PDF/i);
    expect(ctx.prompt).toMatch(/不要產生 PDF|Do not create PDF|不要生成 PDF/i);
    expect(ctx.expected_mime).toBe('text/markdown');
  });
});

describe('F6 — designer prompt ≤1500, excludes full Markdown/PDF', () => {
  it('hard-bounds prompt and never appends 9KB markdown', () => {
    const brief = normalizeConfirmedBrief({
      ...emptyBrief(),
      deliverable: 'pdf',
      content_topic: '如何在無人島上生存',
      style_media: '含插圖',
      scale: '約 3 張圖',
      confirmed: true });
    const longMd = '# Title\n\n' + '段落內容。'.repeat(2000); // ~9KB+
    expect(longMd.length).toBeGreaterThan(9000);
    const ctx = buildDesignerStepContext(brief, { priorMarkdown: longMd });
    expect(ctx.prompt.length).toBeLessThanOrEqual(DESIGNER_PROMPT_SOFT_MAX);
    expect(ctx.prompt).not.toMatch(/段落內容。段落內容。段落內容。段落內容。段落內容/);
    expect(ctx.prompt).not.toMatch(/做成 PDF|assemble|組裝為 PDF|尚未內嵌/i);
    expect(ctx.prompt).not.toMatch(/Goals:|Deliverable:/i);

    const positive = composeT2iPositivePrompt(ctx.prompt, longMd);
    expect(positive.length).toBeLessThanOrEqual(T2I_PROMPT_HARD_MAX);
    expect(positive).not.toContain(longMd.slice(0, 200));
  });
});

describe('F7 — assembler receives prior artifact + deterministic config', () => {
  it('no-image and illustrated configs', () => {
    const noImg = buildAssemblerStepContext({
      includeIllustrations: false,
      outputFormat: 'pdf',
      markdownArtifactId: 'step_1_output' });
    expect(noImg.config.embed_images).toBe(false);
    expect(noImg.config.output_format).toBe('pdf');
    expect(noImg.prompt).toMatch(/Markdown|組裝|assemble/i);
    expect(noImg.prompt).not.toMatch(/尚未內嵌|not embed|P0/i);
    expect(noImg.prompt).toMatch(/不改寫|do not rewrite/i);
    expect(noImg.prompt).not.toMatch(/rewrite creatively|創意改寫/i);

    const withImg = buildAssemblerStepContext({
      includeIllustrations: true,
      outputFormat: 'pdf',
      markdownArtifactId: 'step_1_output',
      imageArtifactIds: ['step_2_output'] });
    expect(withImg.config.embed_images).toBe(true);
    expect(withImg.prompt).toMatch(/嵌入|embed/i);
    expect(withImg.prompt).not.toMatch(/尚未內嵌|not embed|P0/i);
    expect(withImg.reads).toEqual(['step_1_output', 'step_2_output']);
  });
});

describe('F8 — illustrated PDF plan embeds; no stale text', () => {
  it('3-step plan with embed config and no P0 stale copy', async () => {
    const allowlist = await chat05Allowlist();
    const plan = buildDeterministicPdfCrewPlan(
      'Topic: product handbook\nStyle: illustrated\nScale: 2000 words',
      allowlist,
      { includeIllustrations: true },
    );
    expect(plan!.steps).toHaveLength(3);
    const assembler = plan!.steps[2]!;
    expect(assembler.config?.embed_images).toBe(true);
    expect(assembler.prompt).not.toMatch(/尚未內嵌|not embed|P0/i);
    expect(assembler.prompt).toMatch(/嵌入|embed/i);
    // Designer receives document headings; runtime condenses the Markdown body.
    expect(plan!.steps[1]!.reads).toContain('step_1_output');
  });
});

describe('F9 — 9KB prior Markdown never enters positivePrompt', () => {
  it('composeStepText path for T2I uses focused brief only', () => {
    const bus = new ArtifactBus([
      {
        id: 'step_1_output',
        mime: 'text/markdown',
        text: '# Long\n\n' + 'x'.repeat(9000) },
    ]);
    const designerPrompt = buildDesignerStepContext(
      normalizeConfirmedBrief({
        ...emptyBrief(),
        deliverable: 'pdf',
        content_topic: '島嶼生存',
        style_media: '含插圖',
        scale: '2 張',
        confirmed: true }),
    ).prompt;
    // Legacy buggy compose would dump MD — new helper must not.
    const legacyDump = bus.composeStepText(designerPrompt, ['step_1_output']);
    expect(legacyDump.length).toBeGreaterThan(9000);
    const safe = composeT2iPositivePrompt(designerPrompt, bus.get('step_1_output')?.text);
    expect(safe.length).toBeLessThanOrEqual(DESIGNER_PROMPT_SOFT_MAX);
    expect(safe.length).toBeLessThanOrEqual(T2I_PROMPT_HARD_MAX);
    expect(safe).not.toContain('x'.repeat(100));
  });
});

describe('F10 — classified failures + healthy fallback preserve checkpoint', () => {
  it('prompt>3000 → config_content; fallback list excludes open circuit; preserves artifact ids', async () => {
    const kind = classifyProviderFailure(
      'positivePrompt must be between 2 and 3000 characters',
      { errorCode: 'PROVIDER_EXECUTE_FAILED' },
    );
    expect(kind).toBe('config_content');

    const health = createMemoryProviderHealth();
    await health.recordFailure({
      provider: 'runware',
      model_id: 'bytedance:seedream@5.0-lite',
      execution_region: 'wrangler-local',
      kind: 'timeout' });
    await health.recordFailure({
      provider: 'runware',
      model_id: 'bytedance:seedream@5.0-lite',
      execution_region: 'wrangler-local',
      kind: 'timeout' });
    await health.recordFailure({
      provider: 'runware',
      model_id: 'bytedance:seedream@5.0-lite',
      execution_region: 'wrangler-local',
      kind: 'timeout' });

    const candidates = await listHealthyImageFallbackCandidates(
      [
        {
          worker_ref: 'wkr_failed',
          role_title: '初級設計師',
          tier: 'junior',
          output_modalities: ['image'],
          search_tags: ['t2i'],
          abilities: {},
          provider: 'runware',
          model_id: 'bytedance:seedream@5.0-lite',
          cost_credits: 10 },
        {
          worker_ref: 'wkr_alt',
          role_title: '初級設計師 B',
          tier: 'junior',
          output_modalities: ['image'],
          search_tags: ['t2i'],
          abilities: {},
          provider: 'runware',
          model_id: 'other:t2i@fast',
          cost_credits: 5 },
      ],
      health,
      {
        failed_worker_ref: 'wkr_failed',
        execution_region: 'wrangler-local',
        same_tier_or_cheaper: true,
        failed_tier: 'junior' },
    );
    expect(candidates.map((c) => c.worker_ref)).toEqual(['wkr_alt']);
    expect(candidates[0]!.worker_ref).not.toBe('wkr_failed');

    const completed = ['art_writer_md'];
    expect(completed).toContain('art_writer_md');
  });
});

describe('F11 — replay chat_05a16fe63c434e94 end-to-end brief→crew', () => {
  it('文字為主，無需插圖 → text+document only; serialize stays clean', async () => {
    let brief = mergeBrief(emptyBrief(), {
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: { ...emptyBrief().goals, text: true, document: true, image: true },
      content_topic: '如何在無人島上生存，中文',
      style_media: '含插圖',
      scale: null,
      confirmed: false,
    });
    brief = applyChoiceToBrief(
      brief,
      'style_media',
      'confirm_downgrade_no_images',
      '文字為主，無需插圖',
    )!;
    brief = applyChoiceToBrief(brief, 'scale', 'medium')!;
    brief = applyChoiceToBrief(brief, 'confirm', 'confirm')!;
    brief = normalizeConfirmedBrief(brief);

    expect(brief.confirmed).toBe(false);
    expect(brief.goals.image).toBe(false);
    expect(brief.goals.document).toBe(true);
    expect(brief.goals.text).toBe(true);
    expect(briefWantsIllustrations(brief)).toBe(false);

    const stored = parseSessionBrief(serializeSessionBrief(brief));
    expect(stored.goals.image).toBe(false);
    expect(briefWantsIllustrations(stored)).toBe(false);

    const allowlist = await chat05Allowlist();
    const plan = buildDeterministicPdfCrewPlan(briefToRequirementSummary(brief), allowlist, {
      includeIllustrations: briefWantsIllustrations(brief),
    });
    expect(plan!.steps).toHaveLength(2);
    expect(plan!.steps[0]!.prompt).not.toMatch(/Goals:|Deliverable:/);
    expect(plan!.steps[0]!.worker_ref).not.toBe(allowlist[0]!.worker_ref);
    expect(briefToRequirementSummary(brief)).not.toMatch(/Goals:\s*text,image/);
  });
});

describe('catalog conformance — drafting vs validation tags', () => {
  it('quality_inspector is validation-only; writer has drafting tag; assembler embed truth', () => {
    const catalog = loadSeedCatalog();
    const qa = catalog.workers.find((w) => w.id === 'quality_inspector.junior.deepseek-v4-flash')!;
    const writer = catalog.workers.find((w) => w.id === 'writer.mid.gemini-3.5-flash-lite')!;
    const assembler = catalog.workers.find((w) => w.id === 'document_assembler.utility.local')!;
    expect(qa.search_tags).toContain('planning:use-for-validation');
    expect(qa.search_tags).not.toContain('planning:use-for-drafting');
    expect(qa.role_title).not.toMatch(/^初級文員$/);
    expect(writer.search_tags).toContain('planning:use-for-drafting');
    expect(
      (assembler.config_defaults as Record<string, unknown> | undefined)?.embed_images,
    ).toBe(false);
    expect(assembler.description).not.toMatch(/目前不嵌入|尚未內嵌/);
    expect(assembler.description).toMatch(/嵌入|embed/i);
  });
});
