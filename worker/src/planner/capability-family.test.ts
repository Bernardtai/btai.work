import { describe, expect, it } from 'vitest';
import {
  inferCapabilityFamily,
  isReadyToBuild,
  missingBriefSlots,
  type BriefAssetState,
} from './capability-family';
import { applyChoiceToBrief, emptyBrief, mergeBrief, type SessionBrief } from './session-brief';
import { buildMissingFieldGrill } from './grill-clarify';

const noAssets: BriefAssetState = {
  ready_image: false,
  ready_video: false,
  ready_document: false,
};

function brief(partial: Partial<SessionBrief>): SessionBrief {
  return mergeBrief(emptyBrief(), partial);
}

describe('capability family inference', () => {
  it('maps document / text / still / transform / motion / av / extract', () => {
    expect(
      inferCapabilityFamily(brief({ goals: { ...emptyBrief().goals, document: true, text: true } })),
    ).toBe('compose_document');
    expect(
      inferCapabilityFamily(brief({ goals: { ...emptyBrief().goals, text: true, research: true } })),
    ).toBe('compose_text');
    expect(
      inferCapabilityFamily(brief({ goals: { ...emptyBrief().goals, image: true } })),
    ).toBe('generate_still');
    expect(
      inferCapabilityFamily(
        brief({ goals: { ...emptyBrief().goals, image: true, transform: true } }),
      ),
    ).toBe('transform_still');
    expect(
      inferCapabilityFamily(brief({ goals: { ...emptyBrief().goals, video: true } })),
    ).toBe('generate_motion');
    expect(
      inferCapabilityFamily(
        brief({ goals: { ...emptyBrief().goals, video: true, transform: true } }),
      ),
    ).toBe('transform_av');
    expect(
      inferCapabilityFamily(
        brief({ goals: { ...emptyBrief().goals, transform: true, document: true } }),
        { ...noAssets, ready_document: true },
      ),
    ).toBe('extract_ingest');
  });

  it('does not invent an 8th family for research — it is a conditional slot', () => {
    const research = brief({
      goals: { ...emptyBrief().goals, research: true, text: true },
    });
    expect(inferCapabilityFamily(research)).toBe('compose_text');
    expect(missingBriefSlots(research)[0]).toBe('research_kind');
  });

  it('text+image without document asks deliverable (no free_draft family)', () => {
    const mixed = brief({
      goals: { ...emptyBrief().goals, text: true, image: true },
    });
    expect(inferCapabilityFamily(mixed)).toBeNull();
    expect(missingBriefSlots(mixed)[0]).toBe('deliverable');
  });
});

describe('attachment-first + research + ready_to_build', () => {
  it('enhance with no image asks source_asset first', () => {
    const enhance = brief({
      deliverable: 'image',
      goals: { ...emptyBrief().goals, image: true, transform: true },
      content_topic: 'make it sharper',
    });
    expect(inferCapabilityFamily(enhance)).toBe('transform_still');
    expect(missingBriefSlots(enhance, noAssets)[0]).toBe('source_asset');
    const grill = buildMissingFieldGrill(enhance, 'enhance this image', noAssets);
    expect(grill.brief_field).toBe('source_asset');
    expect(grill.question ?? '').toMatch(/上傳|upload|原圖|original/i);
    expect(grill.options?.map((o) => o.id)).toContain('upload_source');
    expect(grill.options?.map((o) => o.id)).toContain('refuse_source');
  });

  it('research kind is required before compose_text is complete', () => {
    const research = brief({
      goals: { ...emptyBrief().goals, research: true, text: true },
      content_topic: 'EV charging in Taipei',
    });
    expect(missingBriefSlots(research)[0]).toBe('research_kind');
    const grill = buildMissingFieldGrill(research, 'give me a research');
    expect(grill.brief_field).toBe('research_kind');
    expect(grill.question ?? '').toMatch(/研究|research/i);
    expect(grill.question ?? '').toMatch(/沒有即時|no live/i);
    const applied = applyChoiceToBrief(research, 'research_kind', 'market');
    expect(applied?.research_kind).toBe('market');
    expect(missingBriefSlots(applied!).includes('research_kind')).toBe(false);
  });

  it('ready_to_build is false without confirm', () => {
    const complete = brief({
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: { ...emptyBrief().goals, document: true, text: true },
      content_topic: 'Q3 plan',
      style_media: '文字為主，無需插圖',
      scale: '中（約 1500–2500 字）',
      confirmed: false,
    });
    expect(missingBriefSlots(complete)).toEqual([]);
    expect(
      isReadyToBuild(complete, noAssets, {
        kind: 'skeleton',
        plan: {
          title: 't',
          description: 'd',
          steps: [{ expected_output: 'pdf' }],
        },
      }),
    ).toBe(false);
  });

  it('ready_to_build is false on capability_gap and free_draft', () => {
    const complete = brief({
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: { ...emptyBrief().goals, document: true, text: true },
      content_topic: 'Q3 plan',
      style_media: '文字為主，無需插圖',
      scale: '中（約 1500–2500 字）',
      confirmed: true,
    });
    expect(
      isReadyToBuild(complete, noAssets, {
        kind: 'capability_gap',
        message: 'no designer',
      }),
    ).toBe(false);
    expect(isReadyToBuild(complete, noAssets, { kind: 'free_draft' })).toBe(false);
    expect(
      isReadyToBuild(complete, noAssets, {
        kind: 'skeleton',
        plan: {
          title: 't',
          description: 'd',
          steps: [{ expected_output: 'pdf' }],
        },
      }),
    ).toBe(true);
  });

  it('refusing a required image is a gap, not silent T2I', () => {
    const enhance = brief({
      deliverable: 'image',
      goals: { ...emptyBrief().goals, image: true, transform: true },
      content_topic: 'enhance',
    });
    const refused = applyChoiceToBrief(enhance, 'source_asset', 'refuse_source');
    expect(refused?.source_refused).toBe(true);
    expect(refused?.goals.transform).toBe(true);
    expect(refused?.goals.image).toBe(true);
    expect(missingBriefSlots(refused!)[0]).toBe('source_asset');
    expect(isReadyToBuild({ ...refused!, confirmed: true }, noAssets, { kind: 'free_draft' })).toBe(
      false,
    );
  });
});

describe('one question per turn copy (3 families)', () => {
  it('compose_document asks illustration then scale, never both', () => {
    const doc = brief({
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: { ...emptyBrief().goals, document: true, text: true },
      content_topic: 'math worksheet',
    });
    const first = buildMissingFieldGrill(doc, '做一份 PDF');
    expect(first.brief_field).toBe('style_media');
    expect(first.questions).toHaveLength(1);
    const afterStyle = applyChoiceToBrief(doc, 'style_media', 'text-only')!;
    const second = buildMissingFieldGrill(afterStyle, '做一份 PDF');
    expect(second.brief_field).toBe('scale');
    expect(second.questions).toHaveLength(1);
    expect(second.brief_field).not.toBe(first.brief_field);
  });

  it('compose_text research asks research_kind only', () => {
    const research = brief({
      goals: { ...emptyBrief().goals, research: true, text: true },
    });
    const grill = buildMissingFieldGrill(research, '給我一份研究');
    expect(grill.brief_field).toBe('research_kind');
    expect(grill.questions).toHaveLength(1);
    expect(grill.options?.length).toBeGreaterThanOrEqual(2);
  });

  it('generate_still asks topic then count/size', () => {
    const still = brief({
      deliverable: 'image',
      goals: { ...emptyBrief().goals, image: true },
    });
    const first = buildMissingFieldGrill(still, 'generate a wallpaper');
    expect(first.brief_field).toBe('content_topic');
    expect(first.questions).toHaveLength(1);
    const withTopic = mergeBrief(still, { content_topic: 'neon Taipei night' });
    const second = buildMissingFieldGrill(withTopic, 'generate a wallpaper');
    expect(second.brief_field).toBe('scale');
    expect(second.question ?? '').toMatch(/張|size|images/i);
  });
});
