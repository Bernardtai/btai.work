import { describe, expect, it } from 'vitest';
import {
  assertNoModelLeakage,
  buildLocalRecoveryOffer,
  buildReplanRemainingRequestBody,
  formatSwapOptionLabel,
  inferRecoveryReason,
  mapReplanApiError,
  myCrewStepsToPlannerSteps,
  parseSwapChoiceId,
  swapChoiceId,
} from './recoveryOffer';

describe('recoveryOffer helpers', () => {
  it('infers wrong_aspect from FULFILLMENT_UNMET', () => {
    expect(
      inferRecoveryReason({
        error_code: 'FULFILLMENT_UNMET',
        error_message: 'expected 9:16',
      }),
    ).toBe('wrong_aspect');
  });

  it('infers size_reject from pixel band errors without model tokens', () => {
    expect(
      inferRecoveryReason({
        error_code: 'PROVIDER_EXECUTE_FAILED',
        error_message: 'total pixels below required band',
      }),
    ).toBe('size_reject');
  });

  it('builds yes/no pills and does not auto-append', () => {
    const offer = buildLocalRecoveryOffer({
      error_code: 'FULFILLMENT_UNMET',
      error_message: 'aspect mismatch',
      locale: 'zh-TW',
    });
    expect(offer.reason).toBe('wrong_aspect');
    expect(offer.options).toHaveLength(2);
    expect(offer.options[0]?.id).toBe('recovery_yes');
    expect(offer.options[1]?.id).toBe('recovery_no');
    expect(offer.summary).toContain('圖片');
    expect(offer.swap_candidates).toEqual([]);
  });

  it('exposes retry/replan/edit when failure envelope is present', () => {
    const offer = buildLocalRecoveryOffer({
      error_code: 'PROVIDER_EXECUTE_FAILED',
      error_message: 'upstream down',
      locale: 'zh-TW',
      failure_envelope: {
        recovery_choices: ['retry_same', 'replan_remaining', 'edit_requirement'],
        completed_artifact_ids: ['art_prior'],
      },
    });
    expect(offer.preserved_artifact_ids).toEqual(['art_prior']);
    expect(offer.options.map((o) => o.id)).toEqual([
      'recovery_yes',
      'recovery_replan',
      'recovery_edit',
      'recovery_no',
    ]);
    expect(offer.no_swap_available).toBe(true);
    expect(offer.summary).toMatch(/沒有可改換/);
  });

  it('offers role-forward swap pills and posts opaque replacement_worker_ref', () => {
    const altRef = 'wkr_abcdef0123456789abcdef01';
    const offer = buildLocalRecoveryOffer({
      error_code: 'PROVIDER_CONFIG_MISSING',
      error_message: '影像供應商暫時無法使用',
      locale: 'zh-TW',
      task_id: 'task_failed_1',
      failure_envelope: {
        failed_worker_ref: 'wkr_111111111111111111111111',
        candidate_worker_refs: ['wkr_111111111111111111111111', altRef],
        candidate_options: [
          {
            worker_ref: 'wkr_111111111111111111111111',
            role_label: '初級設計師',
            cost_credits: 12,
            cost_unknown: false,
            is_failed: true,
          },
          {
            worker_ref: altRef,
            role_label: '影像延伸員',
            cost_credits: 8.5,
            cost_unknown: false,
          },
        ],
        recovery_choices: ['retry_same', 'replan_remaining', 'edit_requirement'],
        completed_artifact_ids: ['md_ckpt'],
      },
    });

    const swapOpt = offer.options.find((o) => o.id.startsWith('recovery_swap:'));
    expect(swapOpt).toBeTruthy();
    expect(swapOpt?.label).toContain('影像延伸員');
    expect(swapOpt?.label).toContain('約 8.5 Credits');
    expect(swapOpt?.label).toContain('需新報價');
    expect(parseSwapChoiceId(swapOpt!.id)).toBe(altRef);

    const body = buildReplanRemainingRequestBody({
      approval: true,
      replacement_worker_ref: parseSwapChoiceId(swapOpt!.id),
    });
    expect(body).toEqual({
      approval: true,
      replacement_worker_ref: altRef,
    });
    expect(assertNoModelLeakage(offer)).toEqual([]);
    expect(assertNoModelLeakage(body)).toEqual([]);
    expect(JSON.stringify(offer)).not.toMatch(/runware|seedream|deepseek|openrouter/i);
  });

  it('labels unknown cost without claiming cheaper', () => {
    const label = formatSwapOptionLabel(
      {
        worker_ref: 'wkr_aaa',
        role_label: '中級設計師',
        cost_credits: null,
        cost_unknown: true,
      },
      'zh-TW',
    );
    expect(label).toContain('成本未知');
    expect(label).not.toMatch(/便宜|cheaper/i);
  });

  it('maps 409 replan errors to clear copy', () => {
    expect(mapReplanApiError({ code: 'REPLAN_CANDIDATE_INVALID' })).toMatch(/失效/);
    expect(mapReplanApiError({ code: 'REPLAN_NO_CANDIDATE' })).toMatch(/沒有可改換/);
    expect(mapReplanApiError({ code: 'REPLAN_HANDOFF_INVALID' })).toMatch(/檢查點/);
    expect(mapReplanApiError({ code: 'REPLAN_CANDIDATE_UNHEALTHY' })).toMatch(/暫時不可用/);
    expect(mapReplanApiError({ code: 'REPLAN_APPROVAL_REQUIRED' })).toMatch(/新報價/);
  });

  it('swapChoiceId round-trips opaque refs only', () => {
    const ref = 'wkr_deadbeefdeadbeefdeadbeef';
    expect(parseSwapChoiceId(swapChoiceId(ref))).toBe(ref);
    expect(parseSwapChoiceId('recovery_replan')).toBeNull();
  });

  it('maps my-crew steps into planner step shape for sequence refresh', () => {
    const steps = myCrewStepsToPlannerSteps([
      { worker_ref: 'ref-a', role_label: '平面設計師', prompt: 'draw' },
      {
        worker_ref: 'ref-b',
        role_label: '圖片轉檔員',
        prompt: 'fit',
        reads: ['step_1_output'],
        writes: ['step_2_output'],
      },
    ]);
    expect(steps).toHaveLength(2);
    expect(steps[1]?.role_label).toBe('圖片轉檔員');
    expect(steps[1]?.reads).toEqual(['step_1_output']);
  });
});
