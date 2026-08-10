import { describe, expect, it } from 'vitest';
import type { PlannerResult } from '../../lib/api';
import { hasCrewPlanInMessages, shouldShowBuildCrewCta } from './buildCrewCtaVisibility';

const readyCta: PlannerResult = {
  kind: 'no_match',
  summary: 'PDF about launch',
  build_crew_cta: true,
};

const crewPlan: PlannerResult = {
  kind: 'crew_plan',
  crew_id: 'crew_1',
  title: 'Draft',
  summary: 'Ready',
  steps: [{ worker_ref: 'wkr_1', role_label: 'Writer' }],
  build_crew_cta: false,
};

describe('buildCrewCtaVisibility', () => {
  it('shows CTA only when server emits build_crew_cta on latest AI turn', () => {
    const messages = [{ sender: 'ai', id: 'a1', plannerResult: readyCta }];
    expect(
      shouldShowBuildCrewCta({
        result: readyCta,
        messages,
        messageId: 'a1',
        building: false,
        isLatestAiMessage: true,
      }),
    ).toBe(true);
    expect(
      shouldShowBuildCrewCta({
        result: readyCta,
        messages,
        messageId: 'a1',
        building: false,
        isLatestAiMessage: false,
      }),
    ).toBe(false);
  });

  it('hides CTA when crew_plan exists or building', () => {
    const withPlan = [
      { sender: 'ai', id: 'a1', plannerResult: readyCta },
      { sender: 'ai', id: 'a2', plannerResult: crewPlan },
    ];
    expect(hasCrewPlanInMessages(withPlan)).toBe(true);
    expect(
      shouldShowBuildCrewCta({
        result: readyCta,
        messages: withPlan,
        messageId: 'a1',
        building: false,
        isLatestAiMessage: true,
      }),
    ).toBe(false);
    expect(
      shouldShowBuildCrewCta({
        result: readyCta,
        messages: [{ sender: 'ai', id: 'a1', plannerResult: readyCta }],
        messageId: 'a1',
        building: true,
        isLatestAiMessage: true,
      }),
    ).toBe(false);
  });

  it('does not show CTA without server build_crew_cta flag', () => {
    const grill: PlannerResult = {
      kind: 'need_clarification',
      questions: ['Style?'],
      build_crew_cta: false,
    };
    expect(
      shouldShowBuildCrewCta({
        result: grill,
        messages: [{ sender: 'ai', plannerResult: grill }],
        messageId: 'a1',
        building: false,
        isLatestAiMessage: true,
      }),
    ).toBe(false);
  });

  it('hides CTA when planner unavailable emits need_clarification', () => {
    const unavailable: PlannerResult = {
      kind: 'need_clarification',
      question: '助理規劃暫時無法使用，目前無法起草 Crew，請稍後再試。',
      questions: ['助理規劃暫時無法使用，目前無法起草 Crew，請稍後再試。'],
      build_crew_cta: false,
    };
    expect(
      shouldShowBuildCrewCta({
        result: unavailable,
        messages: [{ sender: 'ai', id: 'a1', plannerResult: unavailable }],
        messageId: 'a1',
        building: false,
        isLatestAiMessage: true,
      }),
    ).toBe(false);
  });
});
