/**
 * Regression: chat_052a1765ad4f43aa Grill UI 400.
 * Recommended option `text-only` on style_media was offered by grill template
 * but applyChoiceToBrief returned null → VALIDATION_ERROR 400.
 */
import { describe, expect, it } from 'vitest';
import {
  applyChoiceToBrief,
  emptyBrief,
  isIllustrationFlagOnly,
  missingBriefFields,
  VISUAL_STYLE_IDS,
  type SessionBrief,
} from './session-brief';
import {
  allowlistedChoiceIds,
  buildMissingFieldGrill,
  normalizeClarificationGrill,
  validateGrillChoice,
} from './grill-clarify';

function pdfBriefNoStyle(overrides: Partial<SessionBrief> = {}): SessionBrief {
  return {
    ...emptyBrief(),
    deliverable: 'pdf',
    deliverables: ['pdf'],
    goals: { ...emptyBrief().goals, text: true, document: true, image: false },
    content_topic: 'Math for Grade 3 – basic test with all-rounded math questions',
    style_media: null,
    scale: null,
    constraints: { format: 'pdf' },
    confirmed: false,
    ...overrides,
  };
}

describe('Grill choice contract (chat_052a1765 style_media 400)', () => {
  it('RED→GREEN: recommended text-only applies on PDF without image goal', () => {
    const brief = pdfBriefNoStyle();
    const grill = buildMissingFieldGrill(brief, 'please help me create a math question in pdf');
    expect(grill.brief_field).toBe('style_media');
    expect(grill.options?.some((o) => o.id === 'text-only')).toBe(true);
    expect(grill.recommended_choice_id).toBe('text-only');
    expect(grill.options?.map((o) => o.id)).toContain(grill.recommended_choice_id);

    const applied = applyChoiceToBrief(brief, 'style_media', 'text-only', 'Text-first, no illustrations');
    expect(applied).not.toBeNull();
    expect(applied!.style_media).toBeTruthy();
    expect(applied!.goals.image).toBe(false);
  });

  it('PDF style_media options are mutually exclusive media strategy (no wallpaper)', () => {
    const grill = buildMissingFieldGrill(pdfBriefNoStyle(), 'math pdf');
    const ids = (grill.options ?? []).map((o) => o.id);
    expect(ids).toEqual(expect.arrayContaining(['text-only', 'illustrated']));
    expect(ids).not.toContain('wallpaper');
    expect(ids.length).toBeLessThanOrEqual(4);
    // Natural user-facing question — not internal category title
    expect(grill.question ?? '').not.toMatch(/Style\s*\/\s*media/i);
    expect(grill.question ?? '').not.toMatch(/brief_field/i);
  });

  it('drops glm layout-flavor style_media ids on a document brief', () => {
    const session = pdfBriefNoStyle();
    const normalized = normalizeClarificationGrill(
      {
        kind: 'need_clarification',
        questions: ['What visual presentation?'],
        question: 'What visual presentation?',
        recommendation: 'Professional report',
        recommended_choice_id: 'professional_report',
        options: [
          { id: 'professional_report', label: '專業報告風' },
          { id: 'consulting_deck', label: '顧問簡報風' },
          { id: 'illustrated', label: '需要插圖（圖可另下）' },
        ],
        brief_field: 'style_media',
        build_crew_cta: false,
        brief: session,
      },
      session,
    );
    expect(normalized).not.toBeNull();
    const ids = (normalized!.options ?? []).map((o) => o.id);
    expect(ids).toEqual(expect.arrayContaining(['text-only', 'illustrated']));
    expect(ids).not.toContain('professional_report');
    expect(ids).not.toContain('consulting_deck');
    expect(normalized!.question ?? '').toMatch(/插圖|illustration/i);
    expect(normalized!.question ?? '').not.toMatch(/视觉风格|清晰写实/);
  });

  it('illustrated PDF then asks visual style with applyable options', () => {
    const brief = pdfBriefNoStyle({
      style_media: '含插圖',
      goals: { ...emptyBrief().goals, text: true, document: true, image: true },
    });
    const grill = buildMissingFieldGrill(brief, '幫我做研究並做成 PDF');
    expect(grill.brief_field).toBe('style_media');
    const ids = (grill.options ?? []).map((o) => o.id);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(ids).toEqual(expect.arrayContaining(['clean', 'cinematic', 'illustration']));
    const applied = applyChoiceToBrief(brief, 'style_media', 'illustration', '插畫風');
    expect(applied).not.toBeNull();
    expect(applied!.goals.image).toBe(true);
    expect(applied!.style_media).toMatch(/插畫|illustration/i);
    expect(
      validateGrillChoice({
        pendingField: 'style_media',
        pendingOptions: grill.options ?? [],
        choiceId: 'illustration',
        brief,
      }).ok,
    ).toBe(true);
  });

  it('text-only still blocked when sticky image goal (require explicit downgrade)', () => {
    const brief = pdfBriefNoStyle({
      style_media: '含插圖',
      goals: { ...emptyBrief().goals, text: true, document: true, image: true },
    });
    expect(applyChoiceToBrief(brief, 'style_media', 'text-only')).toBeNull();
    const downgraded = applyChoiceToBrief(brief, 'style_media', 'confirm_downgrade_no_images');
    expect(downgraded).not.toBeNull();
    expect(downgraded!.goals.image).toBe(false);
  });

  it('I2I / image-edit brief does not ask PDF illustration style_media', () => {
    const i2i: SessionBrief = {
      ...emptyBrief(),
      deliverable: 'image',
      deliverables: ['image'],
      goals: { ...emptyBrief().goals, image: true, transform: true },
      content_topic: 'winter snow style transform',
      style_media: null,
      scale: null,
      confirmed: false,
      research_kind: null,
      source_refused: false,
    };
    expect(missingBriefFields(i2i)).not.toContain('style_media');
    const grill = buildMissingFieldGrill(i2i, 'transform this photo');
    expect(grill.brief_field).not.toBe('style_media');
    const q = `${grill.question ?? ''} ${(grill.options ?? []).map((o) => o.label).join(' ')}`;
    expect(q).not.toMatch(/illustration|插圖|插图/i);
  });

  it('normalizeClarificationGrill drops duplicate/missing ids and requires recommendation in options', () => {
    const bad = normalizeClarificationGrill({
      kind: 'need_clarification',
      questions: ['Need media strategy?'],
      question: 'Need media strategy?',
      recommendation: 'Text-only is fine',
      recommended_choice_id: 'text-only',
      options: [
        { id: 'text-only', label: 'Text-first' },
        { id: 'text-only', label: 'Dup' },
        { id: 'wallpaper', label: 'Wallpaper' },
        { id: '', label: 'Empty id' },
      ],
      brief_field: 'style_media',
      build_crew_cta: false,
      brief: pdfBriefNoStyle(),
    });
    expect(bad).not.toBeNull();
    const ids = (bad!.options ?? []).map((o) => o.id);
    expect(ids.filter((id) => id === 'text-only')).toHaveLength(1);
    expect(ids).not.toContain('wallpaper');
    expect(bad!.recommended_choice_id).toBe('text-only');
  });

  it('drops invented research_kind ids and locks to market/academic allowlist', () => {
    const brief = pdfBriefNoStyle({
      content_topic: '台北電動車公共充電站布局與使用體驗',
      goals: { ...emptyBrief().goals, text: true, document: true, research: true },
    });
    const normalized = normalizeClarificationGrill(
      {
        kind: 'need_clarification',
        questions: ['您希望研究以哪種方式進行？'],
        question: '您希望研究以哪種方式進行？',
        recommended_choice_id: 'literature_review',
        options: [
          { id: 'literature_review', label: '文獻整理' },
          { id: 'original_analysis', label: '原創分析' },
          { id: 'case_study', label: '案例研究' },
          { id: 'survey', label: '問卷調查' },
        ],
        brief_field: 'research_kind',
        build_crew_cta: false,
        brief,
      },
      brief,
    );
    expect(normalized).not.toBeNull();
    const ids = (normalized!.options ?? []).map((o) => o.id);
    expect(ids).toEqual(expect.arrayContaining(['market', 'academic']));
    expect(ids).not.toContain('literature_review');
    expect(ids).not.toContain('original_analysis');
    expect(normalized!.question ?? '').toMatch(/哪一種研究|What kind of research/i);
  });

  it('zh-TW visual-style question stays Traditional (not 简体)', () => {
    const brief = pdfBriefNoStyle({
      content_topic: '台北電動車公共充電站布局與使用體驗',
      style_media: '含插圖',
      goals: { ...emptyBrief().goals, text: true, document: true, image: true },
    });
    const grill = buildMissingFieldGrill(brief, '幫我做研究並做成 PDF');
    expect(grill.brief_field).toBe('style_media');
    expect(grill.question ?? '').toBe('希望什麼視覺風格？');
    expect(grill.question ?? '').not.toMatch(/希望什么视觉风格/);
    const labels = (grill.options ?? []).map((o) => o.label).join(' ');
    expect(labels).toMatch(/清晰寫實/);
    expect(labels).toMatch(/電影感/);
    expect(labels).toMatch(/插畫風/);
    expect(labels).not.toMatch(/清晰写实|电影感|插画风/);

    const leaked = normalizeClarificationGrill(
      {
        kind: 'need_clarification',
        questions: ['希望什么视觉风格？'],
        question: '希望什么视觉风格？',
        recommended_choice_id: 'clean',
        options: [
          { id: 'clean', label: '清晰写实' },
          { id: 'cinematic', label: '电影感' },
          { id: 'illustration', label: '插画风' },
        ],
        brief_field: 'style_media',
        build_crew_cta: false,
        brief,
      },
      brief,
    );
    expect(leaked).not.toBeNull();
    expect(leaked!.question).toBe('希望什麼視覺風格？');
    expect(leaked!.options?.map((o) => o.label).join(' ')).toMatch(/清晰寫實|電影感|插畫風/);
    expect(leaked!.options?.map((o) => o.label).join(' ')).not.toMatch(/清晰写实|电影感|插画风/);
  });

  it('validateGrillChoice: invalid → invalid; stale field → stale; allowlisted text-only → ok', () => {
    const brief = pdfBriefNoStyle();
    const grill = buildMissingFieldGrill(brief, 'math pdf');
    expect(
      validateGrillChoice({
        pendingField: 'style_media',
        pendingOptions: grill.options ?? [],
        choiceId: 'text-only',
        brief,
      }).ok,
    ).toBe(true);

    expect(
      validateGrillChoice({
        pendingField: 'style_media',
        pendingOptions: grill.options ?? [],
        choiceId: 'not-a-real-option',
        brief,
      }).code,
    ).toBe('INVALID_CHOICE');

    expect(
      validateGrillChoice({
        pendingField: null,
        pendingOptions: [],
        choiceId: 'text-only',
        brief,
      }).code,
    ).toBe('STALE_CLARIFICATION');
  });
  it('research PDF + 文獻整理 + first user message stays zh-TW for content_topic', () => {
    const brief = {
      ...emptyBrief(),
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: { ...emptyBrief().goals, text: true, document: true, research: true },
      research_kind: 'market',
      content_topic: null,
      style_media: null,
      scale: null,
      confirmed: false,
    };
    const fromHistory = buildMissingFieldGrill(brief, '文獻整理', undefined, {
      localeTexts: ['幫我做研究並做成 PDF'],
    });
    expect(fromHistory.brief_field).toBe('content_topic');
    expect(fromHistory.question).toBe('主題／內容是什麼？');
    expect(fromHistory.question).not.toMatch(/主题／内容是什么/);
  });

  it('research PDF + 文獻整理 + zh-TW localeFallback stays Traditional', () => {
    const brief = {
      ...emptyBrief(),
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: { ...emptyBrief().goals, text: true, document: true, research: true },
      research_kind: 'market',
      content_topic: null,
      style_media: null,
      scale: null,
      confirmed: false,
    };
    const fromFallback = buildMissingFieldGrill(brief, '文獻整理', undefined, {
      localeFallback: 'zh-TW',
    });
    expect(fromFallback.brief_field).toBe('content_topic');
    expect(fromFallback.question).toBe('主題／內容是什麼？');
    expect(fromFallback.question).not.toMatch(/主题／内容是什么/);
  });

});

describe('Illustrated PDF two-phase style_media Grill', () => {
  function illustratedPdfBrief(overrides: Partial<SessionBrief> = {}): SessionBrief {
    return {
      ...emptyBrief(),
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: { ...emptyBrief().goals, text: true, document: true, image: true },
      content_topic: '台北電動車公共充電站布局與使用體驗 2024–2026',
      style_media: '含插圖',
      scale: null,
      constraints: { format: 'pdf' },
      confirmed: false,
      ...overrides,
    };
  }

  it('isIllustrationFlagOnly identifies illustration-flag-only style_media', () => {
    expect(isIllustrationFlagOnly('含插圖')).toBe(true);
    expect(isIllustrationFlagOnly('illustrated')).toBe(true);
    expect(isIllustrationFlagOnly('with illustrations')).toBe(true);
    expect(isIllustrationFlagOnly('with-illustrations')).toBe(true);
    expect(isIllustrationFlagOnly('需要插圖')).toBe(true);

    // Not illustration-flag-only: has visual style
    expect(isIllustrationFlagOnly('清晰寫實')).toBe(false);
    expect(isIllustrationFlagOnly('電影感')).toBe(false);
    expect(isIllustrationFlagOnly('插畫風')).toBe(false);
    expect(isIllustrationFlagOnly('cinematic editorial')).toBe(false);
    expect(isIllustrationFlagOnly('')).toBe(false);
    expect(isIllustrationFlagOnly(null)).toBe(false);
  });

  it('compose_document with illustrated: phase 1 asks illustration yes/no, phase 2 asks visual style', () => {
    // Phase 1: PDF brief with no style_media → asks illustration yes/no
    const phase1Brief = pdfBriefNoStyle();
    const grill1 = buildMissingFieldGrill(phase1Brief, 'PDF 研究報告');
    expect(grill1.brief_field).toBe('style_media');
    expect(grill1.options?.map((o) => o.id)).toContain('text-only');
    expect(grill1.options?.map((o) => o.id)).toContain('illustrated');
    expect(grill1.options?.map((o) => o.id)).not.toContain('clean');

    // User picks illustrated → sets illustration flag
    const afterIllustrated = applyChoiceToBrief(phase1Brief, 'style_media', 'illustrated', 'Need illustrations');
    expect(afterIllustrated).not.toBeNull();
    expect(afterIllustrated!.goals.image).toBe(true);
    expect(afterIllustrated!.style_media).toBe('含插圖');
    expect(isIllustrationFlagOnly(afterIllustrated!.style_media)).toBe(true);

    // Phase 2: brief with illustration flag → still missing style_media (needs visual style)
    expect(missingBriefFields(afterIllustrated!)).toContain('style_media');
    const grill2 = buildMissingFieldGrill(afterIllustrated!, '視覺風格');
    expect(grill2.brief_field).toBe('style_media');
    expect(grill2.options?.map((o) => o.id)).toContain('clean');
    expect(grill2.options?.map((o) => o.id)).toContain('cinematic');
    expect(grill2.options?.map((o) => o.id)).toContain('illustration');
    expect(grill2.options?.map((o) => o.id)).not.toContain('text-only');
    expect(grill2.options?.map((o) => o.id)).not.toContain('illustrated');
  });

  it('picking visual style (clean/cinematic/illustration) sets style and keeps goals.image', () => {
    const brief = illustratedPdfBrief();

    const afterClean = applyChoiceToBrief(brief, 'style_media', 'clean', '清晰寫實');
    expect(afterClean).not.toBeNull();
    expect(afterClean!.goals.image).toBe(true);
    expect(afterClean!.style_media).toBe('清晰寫實');
    expect(isIllustrationFlagOnly(afterClean!.style_media)).toBe(false);
    expect(missingBriefFields(afterClean!)).not.toContain('style_media');

    const afterCinematic = applyChoiceToBrief(brief, 'style_media', 'cinematic', '電影感');
    expect(afterCinematic).not.toBeNull();
    expect(afterCinematic!.goals.image).toBe(true);
    expect(afterCinematic!.style_media).toBe('電影感');

    const afterIllustration = applyChoiceToBrief(brief, 'style_media', 'illustration', '插畫風');
    expect(afterIllustration).not.toBeNull();
    expect(afterIllustration!.goals.image).toBe(true);
    expect(afterIllustration!.style_media).toBe('插畫風');
  });

  it('allowlistedChoiceIds returns visual style ids after illustration flag is set', () => {
    const brief = illustratedPdfBrief();
    const allowed = allowlistedChoiceIds('style_media', brief);

    // Phase 2: visual style ids should be allowed
    expect(allowed.has('clean')).toBe(true);
    expect(allowed.has('cinematic')).toBe(true);
    expect(allowed.has('illustration')).toBe(true);
    // Phase 1 ids should NOT be allowed in phase 2
    expect(allowed.has('text-only')).toBe(false);
    expect(allowed.has('illustrated')).toBe(false);
  });

  it('GLM professional/policy/magazine options are filtered out on document style_media', () => {
    const glmResult = {
      kind: 'need_clarification' as const,
      questions: ['What style?'],
      question: 'What style do you want?',
      recommendation: 'Professional is good for reports',
      recommended_choice_id: 'professional',
      options: [
        { id: 'professional', label: 'Professional report style' },
        { id: 'policy', label: 'Policy document style' },
        { id: 'magazine', label: 'Magazine layout style' },
      ],
      brief_field: 'style_media' as const,
      build_crew_cta: false as const,
      brief: pdfBriefNoStyle(),
    };

    const normalized = normalizeClarificationGrill(glmResult);
    expect(normalized).not.toBeNull();
    expect(normalized!.options?.every((o) => !['professional', 'policy', 'magazine'].includes(o.id))).toBe(
      true,
    );
    expect(normalized!.options?.length).toBeGreaterThan(0);
  });

  it('normalizeClarificationGrill preserves valid options but filters GLM-invented ones', () => {
    const glmResult = {
      kind: 'need_clarification' as const,
      questions: ['Illustrations?'],
      question: 'Does this need illustrations?',
      recommendation: 'Text-only is fine',
      recommended_choice_id: 'text-only',
      options: [
        { id: 'text-only', label: 'Text-first, no illustrations' },
        { id: 'illustrated', label: 'Need illustrations' },
        { id: 'professional', label: 'Professional style (GLM invented)' },
      ],
      brief_field: 'style_media' as const,
      build_crew_cta: false as const,
      brief: pdfBriefNoStyle(),
    };

    const normalized = normalizeClarificationGrill(glmResult);
    expect(normalized).not.toBeNull();
    const ids = normalized!.options!.map((o) => o.id);
    expect(ids).toContain('text-only');
    expect(ids).toContain('illustrated');
    expect(ids).not.toContain('professional');
  });

  it('after visual style is picked, next missing field is scale (not style_media again)', () => {
    const brief = illustratedPdfBrief({ style_media: '清晰寫實' });
    const missing = missingBriefFields(brief);
    expect(missing).not.toContain('style_media');
    expect(missing).toContain('scale');

    const grill = buildMissingFieldGrill(brief, '規模');
    expect(grill.brief_field).toBe('scale');
  });

  it('VISUAL_STYLE_IDS contains the correct ids', () => {
    expect(VISUAL_STYLE_IDS.has('clean')).toBe(true);
    expect(VISUAL_STYLE_IDS.has('cinematic')).toBe(true);
    expect(VISUAL_STYLE_IDS.has('illustration')).toBe(true);
    expect(VISUAL_STYLE_IDS.size).toBe(3);
  });
});

describe('research_kind Grill slot', () => {
  function researchPdfBrief(overrides: Partial<SessionBrief> = {}): SessionBrief {
    return {
      ...emptyBrief(),
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: { ...emptyBrief().goals, research: true, text: true, document: true, image: false },
      content_topic: '台北電動車公共充電站布局',
      style_media: null,
      scale: null,
      research_kind: null,
      constraints: { format: 'pdf' },
      confirmed: false,
      ...overrides,
    };
  }

  it('research + pdf brief → first missing includes research_kind', () => {
    const brief = researchPdfBrief();
    const missing = missingBriefFields(brief);
    expect(missing).toContain('research_kind');
  });

  it('research_kind comes after content_topic but before style_media/scale', () => {
    const brief = researchPdfBrief();
    const missing = missingBriefFields(brief);
    // Order: deliverable (filled), content_topic (filled), research_kind, style_media, scale
    expect(missing[0]).toBe('research_kind');
  });

  it('after research_kind + topic + illustrated + visual + scale, brief is ready', () => {
    const brief = researchPdfBrief({
      research_kind: '深入調查',
      style_media: '清晰寫實',
      scale: '中（約 1500–2500 字／3–5 張圖）',
      goals: { ...emptyBrief().goals, research: true, text: true, document: true, image: true },
    });
    const missing = missingBriefFields(brief);
    expect(missing).toHaveLength(0);
  });

  it('buildMissingFieldGrill asks research_kind for research brief', () => {
    const brief = researchPdfBrief();
    const grill = buildMissingFieldGrill(brief, '幫我做研究並做成 PDF');
    expect(grill.brief_field).toBe('research_kind');
    expect(grill.options?.some((o) => o.id === 'market')).toBe(true);
  });

  it('research_kind Grill copy is zh-TW when user text is traditional Chinese', () => {
    const brief = researchPdfBrief();
    const grill = buildMissingFieldGrill(brief, '幫我做研究並做成 PDF');
    expect(grill.options?.find((o) => o.id === 'market')?.label).toContain('市場');
    expect(grill.question ?? grill.questions[0]).toMatch(/研究/);
  });

  it('applyChoiceToBrief handles research_kind choices', () => {
    const brief = researchPdfBrief();
    const applied = applyChoiceToBrief(brief, 'research_kind', 'thorough', '深入調查（含數據與案例）');
    expect(applied).not.toBeNull();
    expect(applied!.research_kind).toBe('深入調查（含數據與案例）');
  });
});

describe('GLM scale options replaced by server copy', () => {
  it('normalizeClarificationGrill filters GLM 精简版（5-10页）for scale', () => {
    const brief = pdfBriefNoStyle({ style_media: 'text-only' });
    const glmResult = {
      kind: 'need_clarification' as const,
      questions: ['Scale?'],
      question: '这份PDF报告希望多大规模？',
      recommendation: '精简版是常见选择',
      recommended_choice_id: 'compact',
      options: [
        { id: 'compact', label: '精简版（5-10页）' },
        { id: 'detailed', label: '详细版（20-30页）' },
      ],
      brief_field: 'scale' as const,
      build_crew_cta: false as const,
      brief,
    };

    const normalized = normalizeClarificationGrill(glmResult);
    expect(normalized).not.toBeNull();
    expect(normalized!.options?.some((o) => o.id === 'medium')).toBe(true);
    expect(normalized!.options?.every((o) => !['compact', 'detailed'].includes(o.id))).toBe(true);
  });
});
