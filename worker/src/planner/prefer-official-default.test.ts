import { describe, expect, it } from 'vitest';
import {
  isNeverAutoPickTextWorker,
  pickPreferredOfficialDefault,
  pickQualityInspector,
  pickTextAuthor,
  preferOfficialDefaultRank,
} from './deterministic-draft';
import type { PlannerWorkerContext } from './types';

function ctx(
  partial: Partial<PlannerWorkerContext> & { worker_ref: string; role_title: string },
): PlannerWorkerContext {
  return {
    abilities: {},
    search_tags: ['planning:use-for-drafting', 'writing'],
    ...partial,
  };
}

describe('preferOfficialDefault', () => {
  it('ranks glm-4.7-flash + asia_safe + workers-ai p1 first', () => {
    const glm = ctx({
      worker_ref: 'wkr_glm',
      role_title: '中級文員',
      logical_model_id: 'glm-4.7-flash',
      asia_safe: true,
      workers_ai_priority_1: true,
      estimated_credits: 0.06,
      catalog_index: 10,
    });
    const deepseek = ctx({
      worker_ref: 'wkr_ds',
      role_title: '中級文員',
      logical_model_id: 'deepseek-v4-flash',
      asia_safe: true,
      workers_ai_priority_1: false,
      estimated_credits: 0.1,
      catalog_index: 1,
    });
    const gemini = ctx({
      worker_ref: 'wkr_gem',
      role_title: '中級文員',
      logical_model_id: 'gemini-3.5-flash-lite',
      asia_safe: false,
      workers_ai_priority_1: false,
      estimated_credits: 0.3,
      catalog_index: 0,
    });
    expect(pickPreferredOfficialDefault([gemini, deepseek, glm])?.worker_ref).toBe('wkr_glm');
    expect(preferOfficialDefaultRank(glm)[0]).toBe(0);
    expect(isNeverAutoPickTextWorker(gemini)).toBe(true);
  });

  it('pickTextAuthor skips gemini when glm is available', () => {
    const allowlist = [
      ctx({
        worker_ref: 'wkr_gem',
        role_title: '中級文員',
        logical_model_id: 'gemini-3.5-flash-lite',
        asia_safe: false,
        catalog_index: 0,
      }),
      ctx({
        worker_ref: 'wkr_glm',
        role_title: '中級文員',
        logical_model_id: 'glm-4.7-flash',
        asia_safe: true,
        workers_ai_priority_1: true,
        catalog_index: 5,
      }),
    ];
    expect(pickTextAuthor(allowlist)?.worker_ref).toBe('wkr_glm');
  });

  it('pickQualityInspector prefers glm QI', () => {
    const allowlist = [
      ctx({
        worker_ref: 'wkr_qi_ds',
        role_title: '質檢',
        search_tags: ['planning:use-for-validation', 'qa'],
        logical_model_id: 'deepseek-v4-flash',
        asia_safe: true,
        catalog_index: 0,
      }),
      ctx({
        worker_ref: 'wkr_qi_glm',
        role_title: '質檢',
        search_tags: ['planning:use-for-validation', 'qa'],
        logical_model_id: 'glm-4.7-flash',
        asia_safe: true,
        workers_ai_priority_1: true,
        catalog_index: 2,
      }),
    ];
    expect(pickQualityInspector(allowlist)?.worker_ref).toBe('wkr_qi_glm');
  });
});
