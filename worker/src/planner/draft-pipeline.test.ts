/**
 * P0-3: all planner adapters must run the same draft finalize pipeline.
 */
import { describe, expect, it } from 'vitest';
import {
  finalizeCrewDraftPlan,
  parseStrictCrewDraftPlan,
} from './draft-pipeline';
import { parseIntentBrief } from './intent-brief';
import type { PlannerWorkerContext } from './types';

const writer: PlannerWorkerContext = {
  worker_ref: 'wkr_writer',
  role_title: 'Writer',
  abilities: {},
  output_modalities: ['text'],
  io_contract: { output_mimes: ['text/markdown'] },
};
const designer: PlannerWorkerContext = {
  worker_ref: 'wkr_designer',
  role_title: 'Designer',
  abilities: {},
  output_modalities: ['image'],
  io_contract: { output_mimes: ['image/png'] },
};

const brief = parseIntentBrief({
  goal: 'PDF',
  deliverable: 'pdf',
  deliverables: ['pdf'],
  goals: { text: true, document: true },
  content_topic: 'x',
  style_media: 'plain',
  scale: '1',
  confirmation: { ready: true, confirmed: true },
});

describe('draft-pipeline finalize', () => {
  it('rejects drafts missing reads/writes (no invention)', () => {
    const parsed = parseStrictCrewDraftPlan({
      kind: 'crew_plan',
      title: 'Bad',
      description: '',
      steps: [{ worker_ref: 'wkr_writer', prompt: 'Write something' }],
    });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.some((i) => i.code === 'SCHEMA_INVALID' || i.code === 'MISSING_READS_WRITES')).toBe(
      true,
    );
  });

  it('rejects provider leak and unknown worker', () => {
    const result = finalizeCrewDraftPlan(
      {
        kind: 'crew_plan',
        title: 'Leak',
        description: '',
        steps: [
          {
            worker_ref: 'wkr_writer',
            prompt: 'Use openrouter deepseek model',
            reads: ['user_input'],
            writes: ['step_1_output'],
          },
        ],
      },
      { allowlist: [writer], brief },
    );
    expect(result.ok).toBe(false);
  });

  it('enriches WorkerInstruction then verifies handoff', () => {
    const result = finalizeCrewDraftPlan(
      {
        kind: 'crew_plan',
        title: 'Doc',
        description: 'd',
        steps: [
          {
            worker_ref: 'wkr_writer',
            role_label: 'Writer',
            prompt: 'Draft markdown',
            reads: ['user_input'],
            writes: ['step_1_output'],
            expected_output: 'text/markdown',
          },
        ],
      },
      { allowlist: [writer, designer], brief },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.steps[0]!.prompt).toContain('ACCEPTANCE:');
    expect(result.plan.steps[0]!.prompt).toContain('<USER_DATA>');
  });

  it('finalize twice is idempotent (no nested USER_DATA / STEP)', () => {
    const raw = {
      kind: 'crew_plan' as const,
      title: 'Doc',
      description: 'd',
      steps: [
        {
          worker_ref: 'wkr_writer',
          role_label: 'Writer',
          prompt: 'Draft markdown',
          reads: ['user_input'],
          writes: ['step_1_output'],
        },
      ],
    };
    const first = finalizeCrewDraftPlan(raw, { allowlist: [writer, designer], brief });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = finalizeCrewDraftPlan(
      { kind: 'crew_plan', ...first.plan },
      { allowlist: [writer, designer], brief },
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.plan.steps[0]!.prompt).toBe(first.plan.steps[0]!.prompt);
    expect(second.plan.steps[0]!.prompt!.match(/<USER_DATA>/g)?.length).toBe(1);
  });
});
