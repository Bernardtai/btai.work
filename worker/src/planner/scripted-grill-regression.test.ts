/**
 * RED→GREEN regression: natural-language image-edit intent must NOT get
 * template "What should we deliver? / PDF" grill under live-planner selection.
 *
 * chat_133edd594d2f4939: MOCK_AI_PROVIDERS alone selected scripted planner;
 * unmatched userText fell through to empty brief → scripted deliverable grill.
 */
import { describe, expect, it } from 'vitest';
import { createScriptedPlanner } from './scripted-planner';
import { MOCK_E2E_INTENT_FIXTURES } from './mock-e2e-fixtures';
import { isScriptedPlannerEnabled } from './planner-env';
import { parseIntentBrief } from './intent-brief';

const IMAGE_EDIT_PROMPT =
  'can you help me to enhance this image into a epic scene image which it is raining and she looks happy ? please enhance this image for me';

describe('scripted grill regression (chat_133edd)', () => {
  it('unmatched natural-language image edit hits template deliverable grill (bug mode)', async () => {
    // Documents the failure mode when scripted adapter is wrongly selected.
    const planner = createScriptedPlanner({ fixtures: MOCK_E2E_INTENT_FIXTURES });
    const turn = await planner.runTurn({ userText: IMAGE_EDIT_PROMPT, history: [] });
    expect(turn.kind).toBe('need_clarification');
    if (turn.kind !== 'need_clarification') return;
    expect(turn.question).toBe('What should we deliver?');
    expect(turn.recommendation).toBe('PDF document');
    expect(turn.brief?.goals?.transform).toBeFalsy();
    expect(turn.brief?.input_artifacts?.length ?? 0).toBe(0);
  });

  it('E2E I2I fixture yields image+transform without template PDF grill', async () => {
    const planner = createScriptedPlanner({ fixtures: MOCK_E2E_INTENT_FIXTURES });
    const turn = await planner.runTurn({
      userText: '把這張照片轉成水彩風格，輸出 PNG',
      history: [],
    });
    expect(turn.kind).toBe('need_clarification');
    if (turn.kind !== 'need_clarification') return;
    expect(turn.question).not.toBe('What should we deliver?');
    expect(turn.brief?.deliverable).toBe('image');
    expect(turn.brief?.goals?.image).toBe(true);
    expect(turn.brief?.goals?.transform).toBe(true);
    // SessionBrief projection may omit typed input_artifacts; fixture IntentBrief has them.
    expect(turn.recommendation).not.toBe('PDF document');
  });

  it('live-planner adapter contract: MOCK alone must not enable scripted', () => {
    expect(
      isScriptedPlannerEnabled({
        ENVIRONMENT: 'development',
        SCRIPTED_PLANNER: undefined,
      }),
    ).toBe(false);
  });

  it('ready image-edit IntentBrief needs no deliverable grill (0–1 unknowns max)', () => {
    const brief = parseIntentBrief({
      goal: 'Enhance uploaded photo into epic rainy happy scene',
      deliverable: 'image',
      deliverables: ['image'],
      goals: {
        research: false,
        text: false,
        image: true,
        video: false,
        document: false,
        transform: true,
      },
      content_topic: 'epic rainy happy scene from uploaded photo',
      style_media: 'cinematic enhancement',
      scale: '1 PNG',
      constraints: { format: 'png' },
      quality_bar: 'Preserve subject; rain atmosphere; happy expression',
      confirmation: { ready: true, confirmed: false },
      confidence: 0.9,
      unknowns: [],
      input_artifacts: [{ kind: 'asset', role: 'source_image', mime: 'image/jpeg' }],
    });
    // Sufficient brief: grill should not invent PDF deliverable questions.
    expect(brief.goals.transform).toBe(true);
    expect(brief.deliverable).toBe('image');
    expect(brief.input_artifacts).toHaveLength(1);
    expect(brief.unknowns).not.toContain('deliverable');
  });
});
