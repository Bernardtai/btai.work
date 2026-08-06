import { describe, expect, it } from 'vitest';
import {
  computeIntentUnknowns,
  emptyIntentBrief,
  intentBriefToSessionBrief,
  isIntentReadyToConfirm,
  nextGrillField,
  parseIntentBrief,
  sessionBriefToIntentBrief,
} from './intent-brief';
import { emptyBrief } from './session-brief';

describe('IntentBrief', () => {
  it('parses typed brief without inventing modalities', () => {
    const brief = parseIntentBrief({
      goal: 'Launch brief as PDF',
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: { text: true, image: true, document: true },
      content_topic: 'Aurora OS',
      style_media: 'editorial',
      scale: '2 pages',
      confidence: 0.9,
    });
    expect(brief.goals.document).toBe(true);
    expect(brief.goals.image).toBe(true);
    expect(brief.goals.video).toBe(false);
    expect(brief.confirmation.ready).toBe(true);
    expect(isIntentReadyToConfirm(brief)).toBe(true);
  });

  it('lists unknowns when incomplete', () => {
    const brief = emptyIntentBrief();
    expect(computeIntentUnknowns(brief)).toEqual(
      expect.arrayContaining(['deliverable', 'content_topic', 'style_media', 'scale']),
    );
    expect(nextGrillField(brief)).toBe('deliverable');
  });

  it('round-trips SessionBrief ↔ IntentBrief', () => {
    const session = {
      ...emptyBrief(),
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
      content_topic: 'Incident report',
      style_media: 'plain',
      scale: '900 words',
      confirmed: false,
    };
    const intent = sessionBriefToIntentBrief(session);
    expect(intent.deliverable).toBe('pdf');
    const back = intentBriefToSessionBrief(intent);
    expect(back.deliverable).toBe('pdf');
    expect(back.goals.document).toBe(true);
    expect(back.content_topic).toBe('Incident report');
  });

  it('clamps confidence and does not keyword-scan goal text', () => {
    const brief = parseIntentBrief({
      goal: 'pdf video wallpaper 推廣計劃 サメ',
      deliverable: 'image',
      deliverables: ['image'],
      goals: { image: true },
      content_topic: 'poster',
      style_media: 'bold',
      scale: '1',
      confidence: 2.5,
    });
    // goals come from structured field only — free-text tokens must not flip document/video
    expect(brief.goals.document).toBe(false);
    expect(brief.goals.video).toBe(false);
    expect(brief.confidence).toBe(1);
  });
});
