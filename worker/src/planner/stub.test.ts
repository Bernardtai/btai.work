import { describe, expect, it } from 'vitest';
import { createPlannerStub, formatPlannerReply } from './stub';

describe('planner stub', () => {
  const planner = createPlannerStub();

  it('asks for clarification with options on short prompts', async () => {
    const result = await planner.runTurn({ userText: 'hi', history: [] });
    expect(result.kind).toBe('need_clarification');
    if (result.kind === 'need_clarification') {
      expect(result.build_crew_cta).toBe(false);
      expect(result.questions.length).toBeGreaterThan(0);
      expect(result.options?.length).toBeGreaterThan(0);
      expect(result.question).toBeTruthy();
    }
  });

  it('grills (need_clarification) for clear snow prompts — no auto-ready without brief', async () => {
    const result = await planner.runTurn({
      userText: 'I want a snow scene short from a photo',
      history: [],
    });
    expect(result.kind).toBe('need_clarification');
    const text = formatPlannerReply(result);
    expect(text).not.toMatch(/Structured PDF|Snow Scene Short/i);
    expect(text).not.toMatch(/deepseek|gemini|openrouter/i);
  });

  it('asks confirm when brief is complete', async () => {
    const result = await planner.runTurn({
      userText: 'Create a drone flight log montage with narration',
      history: [],
      sessionBrief: {
        version: 2,
        deliverable: 'video',
        deliverables: ['video'],
        goals: {
          research: false,
          text: false,
          image: false,
          video: true,
          document: false,
          transform: false,
        },
        content_topic: 'drone flight log montage',
        style_media: 'atmospheric',
        scale: '≤5s 480p',
        constraints: {},
        confirmed: false,
        research_kind: null,
        source_refused: false,
      },
    });
    expect(result.kind).toBe('need_clarification');
    if (result.kind === 'need_clarification') {
      expect(result.build_crew_cta).toBe(false);
      expect(result.brief?.confirmed).toBe(false);
    }
  });

  it('formats clarification without listing option pills in text', () => {
    const text = formatPlannerReply({
      kind: 'need_clarification',
      question: 'How long should the final clip be?',
      recommendation: '8 seconds balances impact and cost.',
      options: [
        { id: '5s', label: '5 seconds' },
        { id: '8s', label: '8 seconds' },
      ],
      questions: ['How long should the final clip be?'],
      build_crew_cta: false,
    });
    expect(text).toContain('How long should the final clip be?');
    expect(text).toContain('8 seconds balances');
    expect(text).not.toContain('5 seconds');
  });
});
