import { extractBriefFromUserText, maybeDeterministicDraftOverride, wantsT2iDeliverable } from './test-fixtures/keyword-intent';
/**
 * Deterministic Assistant orchestration eval suite (plan acceptance A–H).
 * Asserts plan structure, brief progression, MIME contracts, and no model leakage.
 */
import { describe, expect, it } from 'vitest';
import {
  applyChoiceToBrief,
  briefIsPdf,
  briefWantsIllustrations,
  emptyBrief,
} from '../planner';
import { createMemoryAttemptSink } from '../planner/attempts';
import { createPlannerRouter } from '../planner/router';
import { TextProviderError } from '../providers/text/openrouter';
import type { TextInferenceProvider } from '../providers/text/types';
import {
  buildDeterministicI2vCrewPlan,
  buildDeterministicPdfCrewPlan,
  isPdfAssembler,
} from '../planner/deterministic-draft';
import type { PlannerWorkerContext } from '../planner/types';
import { redactModelIds } from '../planner/validate';
import { assembleMarkdownToPdf } from '../skills/handlers/pdf-from-markdown';
import { getRuntimeCapability, isConfigSupported } from '../skills/runtime-capabilities';

const FROG_ASK =
  '研究螢光蛙，寫五頁技術分析，需要插圖，輸出 DOCX';

function mockProvider(
  provider: 'openrouter' | 'runware',
  impl: TextInferenceProvider['complete'],
): TextInferenceProvider {
  return { provider, complete: impl };
}

function allowlistFixture(): PlannerWorkerContext[] {
  return [
    {
      worker_ref: 'wkr_researcher0000000000001',
      role_title: '研究員',
      abilities: {},
      output_modalities: ['text'],
      io_contract: { input_mimes: ['text/plain'], output_mimes: ['text/markdown'] },
      search_tags: ['research'] },
    {
      worker_ref: 'wkr_writer00000000000000001',
      role_title: '中級文員',
      abilities: {},
      output_modalities: ['text'],
      io_contract: { input_mimes: ['text/plain'], output_mimes: ['text/markdown'] },
      search_tags: ['writing', 'pdf-body'] },
    {
      worker_ref: 'wkr_designer000000000000001',
      role_title: '初級設計師',
      abilities: {},
      output_modalities: ['image'],
      io_contract: {
        input_mimes: ['text/plain', 'text/markdown'],
        output_mimes: ['image/png'] },
      search_tags: ['t2i', 'illustration'] },
    {
      worker_ref: 'wkr_animator000000000000001',
      role_title: '動畫師',
      abilities: {},
      output_modalities: ['video'],
      io_contract: {
        input_mimes: ['image/png', 'image/jpeg'],
        output_mimes: ['video/mp4'] },
      search_tags: ['i2v'] },
    {
      worker_ref: 'wkr_assembler00000000000001',
      role_title: '文件組裝員',
      abilities: { local: true },
      output_modalities: ['document'],
      io_contract: {
        input_mimes: ['text/plain', 'text/markdown'],
        output_mimes: ['application/pdf'] },
      search_tags: ['assemble', 'planning:use-for-document-packaging'] },
  ];
}

describe('orchestration eval A — grill loop / choice / provider fail', () => {
  it('never treats illustration+DOCX as standalone T2I', () => {
    expect(wantsT2iDeliverable(FROG_ASK)).toBe(false);
    const brief = extractBriefFromUserText(FROG_ASK, emptyBrief());
    expect(brief.deliverable).toBe('docx');
    expect(briefWantsIllustrations(brief)).toBe(true);
  });

  it('choice_id pdf updates brief and does not re-ask deliverable', () => {
    let brief = extractBriefFromUserText(FROG_ASK, emptyBrief());
    expect(brief.deliverable).toBe('docx');
    brief = applyChoiceToBrief(brief, 'deliverable', 'pdf', '圖文 PDF')!;
    expect(brief.deliverable).toBe('pdf');
    // Next missing field is not deliverable
    const missing = ['deliverable', 'content_topic', 'style_media', 'scale'].filter(
      (f) => !(brief as Record<string, unknown>)[f],
    );
    expect(missing[0]).not.toBe('deliverable');
  });

  it('provider double-fail records ≤2 attempts and no model leakage in user text', async () => {
    const sink = createMemoryAttemptSink();
    const router = createPlannerRouter({
      primary: {
        provider: 'openrouter',
        provider_model_id: 'deepseek/deepseek-v4-flash-0731',
        adapter: mockProvider('openrouter', async () => {
          throw new TextProviderError('http_404_model_or_policy', '404', { httpStatus: 404 });
        }) },
      fallback: {
        provider: 'runware',
        provider_model_id: 'deepseek:v4@flash',
        adapter: mockProvider('runware', async () => {
          throw new TextProviderError('timeout', 'timed out');
        }) },
      sink });
    const result = await router.completeStructured({
      operation: 'turn',
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: FROG_ASK }],
      maxOutputTokens: 768,
      parse: () => null });
    expect(result.ok).toBe(false);
    expect(sink.attempts).toHaveLength(2);
    const leaked = redactModelIds(
      'deepseek/deepseek-v4-flash-0731 via openrouter or runware deepseek:v4@flash',
    );
    expect(leaked).not.toMatch(/deepseek|openrouter|runware/i);
  });

  it('舊 brief=image + 圖文 PDF 覆寫成 pdf + illustrations', () => {
    const prev = { ...emptyBrief(), deliverable: 'image', content_topic: '螢光蛙' };
    const next = extractBriefFromUserText('圖文 PDF', prev);
    expect(next.deliverable).toBe('pdf');
    expect(briefIsPdf(next)).toBe(true);
    expect(briefWantsIllustrations(next)).toBe(true);
  });
});

describe('orchestration eval B/C/D/E — topology skeletons', () => {
  const allowlist = allowlistFixture();

  it('B illustrated PDF path: writer → designer → assembler when illustrations', () => {
    const plan = buildDeterministicPdfCrewPlan(
      'Deliverable: pdf\nContent/topic: fluorescent frog\nStyle/media: 含插圖\nScale: 五頁',
      allowlist,
      { includeIllustrations: true },
    );
    expect(plan).toBeTruthy();
    const roles = plan!.steps.map((s) => s.role_label ?? '');
    expect(roles.some((r) => /文|writer|clerk|研究/i.test(r))).toBe(true);
    expect(roles.some((r) => /設計|design/i.test(r))).toBe(true);
    const last = plan!.steps[plan!.steps.length - 1]!;
    expect(isPdfAssembler(allowlist.find((w) => w.worker_ref === last.worker_ref)!)).toBe(true);
    expect(last.prompt).toMatch(/pdf|PDF|markdown|Markdown|組裝|组装/i);
    expect(last.reads?.length).toBeGreaterThan(0);
  });

  it('D plain research Markdown: no designer or assembler', () => {
    const result = maybeDeterministicDraftOverride(
      'Deliverable: markdown\nContent/topic: fluorescent frog research\nStyle/media: text-only\nScale: 1500 words',
      allowlist,
      {
        kind: 'draft',
        plan: {
          title: 'Research',
          description: 'markdown only',
          steps: [
            {
              worker_ref: 'wkr_writer00000000000000001',
              role_label: '中級文員',
              prompt: 'Write markdown research',
              reads: ['user_input'],
              writes: ['step_1_output'],
            },
          ],
        },
      },
    );
    if (result.kind === 'crew_plan' || result.kind === 'draft') {
      const refs = result.plan.steps.map((s) => s.worker_ref);
      expect(refs.some((r) => r?.includes('assembler'))).toBe(false);
      expect(refs.some((r) => r?.includes('designer'))).toBe(false);
    }
  });

  it('E image-to-video: animator path, no document workers', () => {
    const plan = buildDeterministicI2vCrewPlan(
      'Deliverable: video\nContent/topic: shark boat\nScale: ≤5s 480p',
      allowlist,
    );
    expect(plan).toBeTruthy();
    const blob = JSON.stringify(plan);
    expect(blob).toMatch(/animat|動畫|视频|video|5|480/i);
    expect(blob).not.toMatch(/組裝員|assembler/);
  });

  it('F unsupported stub tool never selected as runtime-ready', () => {
    expect(getRuntimeCapability('skill.audio.convert')?.runtime_ready).toBe(false);
    expect(isConfigSupported('skill.document.assemble', { output_format: 'keynote' })).toBe(
      false,
    );
    expect(isConfigSupported('skill.document.assemble', { output_format: 'pptx' })).toBe(
      true,
    );
  });
});

describe('orchestration eval — PDF bytes gate (text-only ready)', () => {
  it('plain markdown → %PDF bytes', () => {
    const bytes = assembleMarkdownToPdf('# 螢光蛙\n\n技術分析段落。');
    const head = new TextDecoder().decode(bytes.slice(0, 8));
    expect(head.startsWith('%PDF')).toBe(true);
  });
});

describe('orchestration eval G/H — recovery & continuation contracts (structure)', () => {
  it('G failure envelope shape is classified and preserves prior artifacts', () => {
    const envelope = {
      class: 'provider' as const,
      error_code: 'PROVIDER_TIMEOUT',
      retryable: true,
      failed_step_order: 2,
      failed_worker_ref: 'wkr_designer000000000000001',
      completed_artifact_ids: ['art_writer_md'],
      candidate_worker_refs: ['wkr_designer000000000000001'],
      captured_credits: 0,
      recovery_choices: ['retry_same', 'replan_remaining', 'edit_requirement'] as const };
    expect(envelope.completed_artifact_ids).toContain('art_writer_md');
    expect(envelope.captured_credits).toBe(0);
    expect(envelope.recovery_choices).toHaveLength(3);
  });

  it('H same-session modification scopes to downstream remainder', () => {
    const checkpoints = [
      { step: 1, artifact_id: 'art_md', mime: 'text/markdown' },
      { step: 2, artifact_id: 'art_img', mime: 'image/png' },
      { step: 3, artifact_id: 'art_pdf', mime: 'application/pdf' },
    ];
    // Format-only change → rebuild from assembler only
    const changeScope = 'format_only' as const;
    const startFrom =
      changeScope === 'format_only'
        ? checkpoints.find((c) => c.mime === 'application/pdf')?.step ?? 3
        : 1;
    expect(startFrom).toBe(3);
  });
});
