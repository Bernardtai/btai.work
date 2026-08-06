import { describe, expect, it } from 'vitest';
import {
  parseCrewDraftResult,
  resolveDraftPlan,
  scoreWorkerMatch,
} from './draft';
import type { PlannerWorkerContext } from './types';

const ANIMATOR: PlannerWorkerContext = {
  worker_ref: 'wkr_aaaaaaaaaaaaaaaaaaaaaaaa',
  role_title: '動畫師',
  tier: 'mid',
  specialties: ['image-to-video'],
  search_tags: ['snow', 'i2v'],
  abilities: { modality: 'i2v', duration_s: 5 },
  input_modalities: ['image'],
  output_modalities: ['video'],
};

const WRITER: PlannerWorkerContext = {
  worker_ref: 'wkr_bbbbbbbbbbbbbbbbbbbbbbbb',
  role_title: '作家',
  tier: 'mid',
  specialties: ['longform'],
  search_tags: ['pdf', 'writing'],
  abilities: { modality: 'text' },
  input_modalities: ['text'],
  output_modalities: ['text'],
};

describe('parseCrewDraftResult', () => {
  it('parses draft with worker_ref', () => {
    const result = parseCrewDraftResult({
      kind: 'draft',
      title: 'My video',
      description: 'photo to clip',
      steps: [
        {
          worker_ref: ANIMATOR.worker_ref,
          role_label: '動畫師',
          prompt: 'Add snow motion',
        },
      ],
    });
    expect(result?.kind).toBe('draft');
    if (result?.kind === 'draft') {
      expect(result.plan.steps[0]?.worker_ref).toBe(ANIMATOR.worker_ref);
    }
  });

  it('redacts model ids from prompts', () => {
    const result = parseCrewDraftResult({
      title: 'Draft',
      description: 'x',
      steps: [
        {
          role_title: '作家',
          prompt: 'Write like deepseek/deepseek-v4-flash-0731',
        },
      ],
    });
    expect(result?.kind).toBe('draft');
    if (result?.kind === 'draft') {
      expect(result.plan.steps[0]?.prompt).not.toMatch(/deepseek/i);
    }
  });

  it('parses capability_gap', () => {
    const result = parseCrewDraftResult({
      kind: 'capability_gap',
      message: 'No role for drone lidar fusion',
      questions: ['Try video instead?'],
    });
    expect(result).toEqual({
      kind: 'capability_gap',
      message: 'No role for drone lidar fusion',
      questions: ['Try video instead?'],
    });
  });
  it('parses grill clarification with question/options/recommendation', () => {
    const result = parseCrewDraftResult({
      kind: 'need_clarification',
      question: 'What output do you need?',
      recommendation: 'Text report',
      options: [
        { id: 'text', label: 'Text' },
        { id: 'video', label: 'Video' },
      ],
    });
    expect(result?.kind).toBe('need_clarification');
    if (result?.kind === 'need_clarification') {
      expect(result.question).toBe('What output do you need?');
      expect(result.recommendation).toBe('Text report');
      expect(result.options).toHaveLength(2);
      expect(result.questions[0]).toBe('What output do you need?');
    }
  });

  it('parses crew_plan with reads/writes', () => {
    const result = parseCrewDraftResult({
      kind: 'crew_plan',
      title: 'Brief',
      summary: 'research then write',
      steps: [
        {
          worker_ref: WRITER.worker_ref,
          prompt: 'Write',
          reads: ['user_input'],
          writes: ['draft'],
        },
      ],
    });
    expect(result?.kind).toBe('crew_plan');
    if (result?.kind === 'crew_plan') {
      expect(result.plan.steps[0]?.reads).toEqual(['user_input']);
      expect(result.plan.steps[0]?.writes).toEqual(['draft']);
    }
  });
});

describe('resolveDraftPlan (W-role+abilities)', () => {
  it('accepts allowlisted worker_ref', () => {
    const outcome = resolveDraftPlan(
      {
        title: 'Video',
        description: 'd',
        steps: [{ worker_ref: ANIMATOR.worker_ref, prompt: 'go' }],
      },
      [ANIMATOR, WRITER],
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.steps[0]?.worker_ref).toBe(ANIMATOR.worker_ref);
      expect(outcome.steps[0]?.role_label).toBe('動畫師');
      expect(outcome.steps[0]?.reads).toEqual(['user_input']);
      expect(outcome.steps[0]?.writes?.length).toBeGreaterThan(0);
    }
  });

  it('rejects broken sequential handoff', () => {
    const outcome = resolveDraftPlan(
      {
        title: 'Broken',
        description: 'd',
        steps: [
          {
            worker_ref: WRITER.worker_ref,
            prompt: 'a',
            reads: ['user_input'],
            writes: ['a'],
          },
          {
            worker_ref: WRITER.worker_ref,
            prompt: 'b',
            reads: ['missing'],
            writes: ['b'],
          },
        ],
      },
      [WRITER],
    );
    expect(outcome.ok).toBe(false);
  });

  it('rejects orphan intermediate writes (QA unused by final step)', () => {
    const outcome = resolveDraftPlan(
      {
        title: 'Orphan QA',
        description: 'd',
        steps: [
          {
            worker_ref: WRITER.worker_ref,
            prompt: 'draft',
            reads: ['user_input'],
            writes: ['draft_md'],
          },
          {
            worker_ref: WRITER.worker_ref,
            prompt: 'qa',
            reads: ['draft_md'],
            writes: ['qa_report'],
          },
          {
            worker_ref: WRITER.worker_ref,
            prompt: 'final',
            reads: ['draft_md'],
            writes: ['final_out'],
          },
        ],
      },
      [WRITER],
    );
    expect(outcome.ok).toBe(false);
  });

  it('rejects unknown worker_ref (never invent)', () => {
    const outcome = resolveDraftPlan(
      {
        title: 'Fake',
        description: 'd',
        steps: [{ worker_ref: 'wkr_ffffffffffffffffffffffff', role_label: 'Hacker' }],
      },
      [ANIMATOR, WRITER],
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.result.kind).toBe('capability_gap');
    }
  });

  it('resolves role_title when ref omitted', () => {
    const outcome = resolveDraftPlan(
      {
        title: 'Doc',
        description: 'd',
        steps: [{ role_title: '作家', required_abilities: ['text', 'pdf'] }],
      },
      [ANIMATOR, WRITER],
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.steps[0]?.worker_ref).toBe(WRITER.worker_ref);
    }
  });

  it('scores animator higher for i2v hints', () => {
    expect(
      scoreWorkerMatch(ANIMATOR, {
        role_title: '動畫師',
        required_abilities: ['i2v', 'video'],
      }),
    ).toBeGreaterThan(
      scoreWorkerMatch(WRITER, {
        role_title: '動畫師',
        required_abilities: ['i2v', 'video'],
      }),
    );
  });
});
