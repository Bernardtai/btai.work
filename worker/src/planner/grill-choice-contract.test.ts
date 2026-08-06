/**
 * Regression: chat_052a1765ad4f43aa Grill UI 400.
 * Recommended option `text-only` on style_media was offered by grill template
 * but applyChoiceToBrief returned null → VALIDATION_ERROR 400.
 */
import { describe, expect, it } from 'vitest';
import {
  applyChoiceToBrief,
  emptyBrief,
  missingBriefFields,
  type SessionBrief,
} from './session-brief';
import {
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
});
