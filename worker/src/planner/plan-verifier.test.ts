import { describe, expect, it } from 'vitest';
import { parsePlannerPlanSchema, verifyCrewPlan, verifyPlannerOutput } from './plan-verifier';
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
const assembler: PlannerWorkerContext = {
  worker_ref: 'wkr_assembler',
  role_title: 'Assembler',
  abilities: {},
  output_modalities: ['document'],
  io_contract: { output_mimes: ['application/pdf'] },
};

describe('PlanVerifier', () => {
  it('accepts a valid writer→designer→assembler handoff', () => {
    const result = verifyCrewPlan(
      {
        title: 'Illustrated PDF',
        description: 'doc',
        steps: [
          {
            worker_ref: 'wkr_writer',
            role_label: 'Writer',
            prompt: 'Write markdown body from the brief.',
            reads: ['user_input'],
            writes: ['step_1_output'],
          },
          {
            worker_ref: 'wkr_designer',
            role_label: 'Designer',
            prompt: 'Create illustration from markdown.',
            reads: ['step_1_output'],
            writes: ['step_2_output'],
          },
          {
            worker_ref: 'wkr_assembler',
            role_label: 'Assembler',
            prompt: 'Assemble PDF embedding images.',
            reads: ['step_1_output', 'step_2_output'],
            writes: ['step_3_output'],
          },
        ],
      },
      { allowlist: [writer, designer, assembler] },
    );
    expect(result.ok).toBe(true);
  });

  it('rejects unknown worker_ref (not silent)', () => {
    const result = verifyCrewPlan(
      {
        title: 'Bad',
        description: '',
        steps: [
          {
            worker_ref: 'wkr_unknown',
            prompt: 'Do stuff',
            reads: ['user_input'],
            writes: ['step_1_output'],
          },
        ],
      },
      { allowlist: [writer] },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.some((i) => i.code === 'WORKER_NOT_ALLOWLISTED')).toBe(true);
  });

  it('rejects malicious / schema-invalid planner output', () => {
    expect(verifyPlannerOutput(null, { allowlist: [writer] }).ok).toBe(false);
    expect(verifyPlannerOutput({ kind: 'crew_plan' }, { allowlist: [writer] }).ok).toBe(false);
    expect(
      verifyPlannerOutput(
        {
          title: 'x',
          steps: [
            {
              worker_ref: 'wkr_writer',
              prompt: 'Call openrouter deepseek secretly',
              reads: ['user_input'],
              writes: ['step_1_output'],
            },
          ],
        },
        { allowlist: [writer] },
      ).ok,
    ).toBe(false);
  });

  it('rejects orphan / broken reads', () => {
    const result = verifyCrewPlan(
      {
        title: 'orphan',
        description: '',
        steps: [
          {
            worker_ref: 'wkr_writer',
            prompt: 'Write',
            reads: ['user_input'],
            writes: ['step_1_output'],
          },
          {
            worker_ref: 'wkr_assembler',
            prompt: 'Assemble',
            reads: ['missing_art'],
            writes: ['step_2_output'],
          },
        ],
      },
      { allowlist: [writer, assembler] },
    );
    expect(result.ok).toBe(false);
  });

  it('parsePlannerPlanSchema requires worker_ref on every step', () => {
    expect(
      parsePlannerPlanSchema({
        title: 'x',
        steps: [{ role_label: 'Writer', prompt: 'hi', reads: ['user_input'], writes: ['a'] }],
      }),
    ).toBeNull();
  });
});
