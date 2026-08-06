/**
 * Flag matrix: MOCK_AI_PROVIDERS ≠ SCRIPTED_PLANNER; staging/production fail-closed.
 * Regression for chat_133edd594d2f4939 — daily MOCK must not force scripted Grill.
 */
import { describe, expect, it } from 'vitest';
import { isMockAiProvidersEnabled } from '../providers/mock-ai';
import { isScriptedPlannerEnabled, resolvePlannerProviderMode } from './planner-env';

describe('planner/provider flag matrix', () => {
  it('development live: neither flag → live planner + live providers', () => {
    const mode = resolvePlannerProviderMode({ ENVIRONMENT: 'development' });
    expect(mode).toEqual({ mock_ai_providers: false, scripted_planner: false });
  });

  it('development provider-mock but live planner (MOCK alone)', () => {
    const env = { ENVIRONMENT: 'development', MOCK_AI_PROVIDERS: '1' };
    expect(isMockAiProvidersEnabled(env)).toBe(true);
    expect(isScriptedPlannerEnabled(env)).toBe(false);
    expect(resolvePlannerProviderMode(env)).toEqual({
      mock_ai_providers: true,
      scripted_planner: false,
    });
  });

  it('test scripted+mock: both flags required for E2E fixture path', () => {
    const env = {
      ENVIRONMENT: 'test',
      MOCK_AI_PROVIDERS: '1',
      SCRIPTED_PLANNER: '1',
    };
    expect(resolvePlannerProviderMode(env)).toEqual({
      mock_ai_providers: true,
      scripted_planner: true,
    });
  });

  it('SCRIPTED alone enables scripted planner without provider mock', () => {
    const env = { ENVIRONMENT: 'development', SCRIPTED_PLANNER: 'true' };
    expect(isScriptedPlannerEnabled(env)).toBe(true);
    expect(isMockAiProvidersEnabled(env)).toBe(false);
  });

  it('staging/production forbid scripted even with flags', () => {
    for (const environment of ['staging', 'preview', 'production', 'unknown', '']) {
      expect(
        isScriptedPlannerEnabled({
          ENVIRONMENT: environment,
          SCRIPTED_PLANNER: '1',
        }),
        `scripted:${environment}`,
      ).toBe(false);
      expect(
        isMockAiProvidersEnabled({
          ENVIRONMENT: environment,
          MOCK_AI_PROVIDERS: '1',
        }),
        `mock:${environment}`,
      ).toBe(false);
    }
  });

  it('MOCK_AI_PROVIDERS must not imply SCRIPTED_PLANNER', () => {
    // chat_133edd root cause: single flag drove both seams
    expect(
      isScriptedPlannerEnabled({
        ENVIRONMENT: 'development',
        SCRIPTED_PLANNER: undefined,
        // @ts-expect-error — prove MOCK is ignored by scripted gate
        MOCK_AI_PROVIDERS: '1',
      }),
    ).toBe(false);
  });
});
