import { extractBriefFromUserText } from './test-fixtures/keyword-intent';
/**
 * Regression: 圖文並茂 / illustrated PDF intent must not silently become text-only.
 * Case: 做一份食谱, 点样煮糖醋排骨. 要图文并茂, 最后生成 PDF文件.
 */
import { describe, expect, it } from 'vitest';
import { opaqueWorkerRef } from '../catalog/projection';
import { loadSeedCatalog } from '../catalog/seed';
import {
  applyBriefDefaults,
  briefIsI2v,
  briefWantsIllustrations,
  buildDeterministicPdfCrewPlan,
  buildDeterministicPdfCrewPlanResult,
  emptyBrief,
  explicitlyDeclinesIllustrations,
  explicitlyWantsIllustrations,
  formatBriefConfirmationRecommendation,
  isBriefReadyToConfirm,
  mergeBrief,
  missingBriefFields,
  normalizeConfirmedBrief,
} from './index';
import type { PlannerWorkerContext } from './types';

const RECIPE_CN =
  '做一份食谱, 点样煮糖醋排骨. 要图文并茂, 最后生成 PDF文件.';
const RECIPE_TW =
  '做一份食譜，怎樣煮糖醋排骨。要圖文並茂，最後生成 PDF 文件。';

async function pdfAllowlist(withDesigner: boolean): Promise<PlannerWorkerContext[]> {
  const catalog = loadSeedCatalog();
  const ids = withDesigner
    ? [
        'writer.mid.gemini-3.5-flash-lite',
        'graphic_designer.junior.seedream-5.0-lite',
        'document_assembler.utility.local',
      ]
    : ['writer.mid.gemini-3.5-flash-lite', 'document_assembler.utility.local'];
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

describe('illustrated intent — 圖文並茂 / 图文并茂 extraction', () => {
  it.each([
    ['zh-CN exact case', RECIPE_CN],
    ['zh-TW natural', RECIPE_TW],
    ['embedded 图文并茂', '请写一份旅游攻略，图文并茂，导出 PDF'],
    ['embedded 圖文並茂', '請寫一份旅遊攻略，圖文並茂，匯出 PDF'],
  ])('%s → goals.image=true and illustrated style', (_label, text) => {
    expect(explicitlyWantsIllustrations(text)).toBe(true);
    const brief = extractBriefFromUserText(text, emptyBrief());
    expect(brief.deliverable).toMatch(/pdf/i);
    expect(brief.goals.image).toBe(true);
    expect(brief.style_media).toBeTruthy();
    expect(brief.style_media).toMatch(/插圖|插图|圖文|图文/i);
    expect(briefWantsIllustrations(brief)).toBe(true);
  });

  it('negation-first: 無需插圖 / 纯文字 still wins', () => {
    expect(explicitlyDeclinesIllustrations('PDF，文字為主無需插圖')).toBe(true);
    expect(explicitlyWantsIllustrations('PDF，文字為主無需插圖')).toBe(false);
    const brief = extractBriefFromUserText(
      '做一份食譜 PDF，純文字即可，無需插圖',
      emptyBrief(),
      );
    expect(brief.goals.image).toBe(false);
    expect(briefWantsIllustrations(brief)).toBe(false);
    expect(brief.style_media).toMatch(/無需插圖|无需插图|純文字|纯文字/i);
  });
});

describe('illustrated intent — confirm gate and summary defaults', () => {
  it('recipe case is not ready to confirm while visual style and scale are missing', () => {
    const brief = extractBriefFromUserText(RECIPE_CN, emptyBrief());
    expect(brief.deliverable).toBeTruthy();
    expect(brief.content_topic).toBeTruthy();
    expect(brief.style_media).toBeTruthy();
    expect(brief.scale).toBeNull();
    expect(isBriefReadyToConfirm(brief)).toBe(false);
    // Two-phase style_media: '含插圖' is illustration-flag-only, needs visual style
    // Phase 2 asks for visual style (clean/cinematic/illustration) before scale.
    expect(missingBriefFields(brief)[0]).toBe('style_media');
  });

  it('confirmation recommendation must not claim 無需插圖 for explicit illustrated ask', () => {
    const brief = extractBriefFromUserText(RECIPE_CN, emptyBrief());
    // Even if defaults are applied early (legacy bug path), style must stay illustrated.
    const filled = applyBriefDefaults(brief);
    expect(filled.style_media).not.toMatch(/無需插圖|无需插图/i);
    expect(briefWantsIllustrations(filled)).toBe(true);

    for (const locale of ['zh-CN', 'zh-TW', 'en'] as const) {
      const rec = formatBriefConfirmationRecommendation(brief, locale);
      expect(rec).not.toMatch(/無需插圖|无需插图|no illustrations|Text-first/i);
      expect(rec).toMatch(/插圖|插图|illustrat|圖文|图文/i);
    }
  });

  it('localizes generated illustration and scale values without mixed-script copy', () => {
    const cn = {
      ...extractBriefFromUserText(RECIPE_CN, emptyBrief()),
      scale: '中（約 1500–2500 字／3–5 張圖）' };
    const cnRec = formatBriefConfirmationRecommendation(cn, 'zh-CN');
    expect(cnRec).toContain('风格=含插图');
    expect(cnRec).toContain('规模=中（约 1500–2500 字／3–5 张图）');
    expect(cnRec).not.toMatch(/風格|規模|插圖|張圖|約/);

    const en = {
      ...extractBriefFromUserText('Create an illustrated PDF recipe for sweet and sour ribs', emptyBrief()),
      scale: '中（約 1500–2500 字／3–5 張圖）' };
    const enRec = formatBriefConfirmationRecommendation(en, 'en');
    expect(enRec).toContain('style=with illustrations');
    expect(enRec).toContain('scale=Medium (~1500–2500 words / 3–5 images)');
    expect(enRec).not.toMatch(/含插圖|約|字|張圖/);
  });

  it('after scale choice, confirm summary keeps illustrations and includes scale', () => {
    let brief = extractBriefFromUserText(RECIPE_TW, emptyBrief());
    brief = {
      ...brief,
      style_media: '清晰寫實',
      scale: '中（約 1500–2500 字／3–5 張圖）' };
    expect(isBriefReadyToConfirm(brief)).toBe(true);
    const rec = formatBriefConfirmationRecommendation(brief, 'zh-TW');
    expect(rec).toMatch(/含插圖|插圖|圖文/i);
    expect(rec).not.toMatch(/無需插圖/);
    expect(rec).toMatch(/1500|字|張/);
  });

  it('I2V is ready without asking for an optional scale', () => {
    const brief = extractBriefFromUserText(
      'Create a short video from my photo with falling snow',
      emptyBrief(),
      );
    expect(briefIsI2v(brief)).toBe(true);
    expect(brief.scale).toBeNull();
    const withImage = { ready_image: true, ready_video: false, ready_document: false };
    expect(missingBriefFields(brief, withImage)).not.toContain('scale');
    expect(isBriefReadyToConfirm(brief, withImage)).toBe(true);
  });
});

describe('illustrated intent — merge precedence guard', () => {
  it('structured semantic image=false patch is authoritative without language regex', () => {
    const base = extractBriefFromUserText(RECIPE_CN, emptyBrief());
    expect(briefWantsIllustrations(base)).toBe(true);
    const merged = mergeBrief(base, {
      style_media: '画像なしのプレーンなレイアウト',
      goals: { ...base.goals, image: false } });
    expect(briefWantsIllustrations(merged)).toBe(false);
    expect(merged.goals.image).toBe(false);
    expect(merged.style_media).toContain('画像なし');
  });

  it('explicit decline patch is still allowed to clear illustrations', () => {
    const base = extractBriefFromUserText(RECIPE_CN, emptyBrief());
    const merged = mergeBrief(base, {
      style_media: '文字為主，無需插圖',
      goals: { ...base.goals, image: false } });
    expect(briefWantsIllustrations(merged)).toBe(false);
    expect(merged.goals.image).toBe(false);
  });

  it.each([
    'remove the images and keep it text-first',
    '刪除插圖，改成文字為主',
    '删除插图，改成文字为主',
  ])('later explicit removal overrides illustrated intent: %s', (style) => {
    const base = extractBriefFromUserText(RECIPE_CN, emptyBrief());
    const merged = mergeBrief(base, {
      style_media: style,
      goals: { ...base.goals, image: false } });
    expect(briefWantsIllustrations(merged)).toBe(false);
    expect(merged.goals.image).toBe(false);
  });

  it('later explicit output switch clears stale PDF/image modalities', () => {
    const base = extractBriefFromUserText(RECIPE_CN, emptyBrief());
    const switched = extractBriefFromUserText('改成短视频', base);
    expect(switched.deliverable).toBe('video');
    expect(switched.deliverables).toEqual(['video']);
    expect(switched.goals.document).toBe(false);
    expect(switched.goals.image).toBe(false);
    expect(switched.goals.video).toBe(true);
    expect(briefIsI2v(switched)).toBe(true);
  });
});

describe('illustrated intent — PDF topology after confirm', () => {
  it('healthy designer → writer → designer → assembler', async () => {
    const allowlist = await pdfAllowlist(true);
    let brief = extractBriefFromUserText(RECIPE_CN, emptyBrief());
    brief = normalizeConfirmedBrief({
      ...brief,
      scale: '中（約 1500–2500 字／3–5 張圖）',
      confirmed: true });
    expect(briefWantsIllustrations(brief)).toBe(true);
    const plan = buildDeterministicPdfCrewPlan('Topic: 糖醋排骨食谱\nStyle: 含插圖\nOutput: pdf', allowlist, {
      includeIllustrations: true });
    expect(plan).toBeTruthy();
    expect(plan!.steps).toHaveLength(3);
    expect(plan!.steps[0]!.expected_output).not.toBe('pdf');
    expect(plan!.steps[1]!.expected_output).toBe('image');
    expect(plan!.steps[2]!.expected_output).toBe('pdf');
  });

  it('no designer → capability_gap, never silent text-only PDF', async () => {
    const allowlist = await pdfAllowlist(false);
    const result = buildDeterministicPdfCrewPlanResult(
      'Topic: 糖醋排骨\nStyle: 含插圖\nOutput: pdf',
      allowlist,
      { includeIllustrations: true },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.kind).toBe('capability_gap');
    expect(result.message).toMatch(/插圖|影像|設計師|设计/);
    const degraded = buildDeterministicPdfCrewPlan(
      'Topic: 糖醋排骨\nStyle: 含插圖\nOutput: pdf',
      allowlist,
      { includeIllustrations: true },
    );
    expect(degraded).toBeNull();
  });
});
