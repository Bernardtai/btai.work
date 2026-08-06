/**
 * Planner / provider env gates — fail-closed outside development|test.
 * MOCK_AI_PROVIDERS and SCRIPTED_PLANNER are independent seams.
 */

import { isMockAiProvidersEnabled, type MockAiEnv } from '../providers/mock-ai';

export type ScriptedPlannerEnv = {
  ENVIRONMENT?: string;
  SCRIPTED_PLANNER?: string;
};

const MOCK_OK_ENV = new Set(['development', 'test']);

function flagOn(raw: string | undefined): boolean {
  const v = raw?.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

/**
 * Scripted IntentBrief fixtures — E2E / explicit test only.
 * Independent of MOCK_AI_PROVIDERS so daily development can mock providers
 * while still using the live LLM planner.
 */
export function isScriptedPlannerEnabled(env: ScriptedPlannerEnv): boolean {
  const environment = (env.ENVIRONMENT ?? '').trim().toLowerCase();
  if (!MOCK_OK_ENV.has(environment)) return false;
  return flagOn(env.SCRIPTED_PLANNER);
}

export type PlannerProviderMode = {
  mock_ai_providers: boolean;
  scripted_planner: boolean;
};

export function resolvePlannerProviderMode(
  env: MockAiEnv & ScriptedPlannerEnv,
): PlannerProviderMode {
  return {
    mock_ai_providers: isMockAiProvidersEnabled(env),
    scripted_planner: isScriptedPlannerEnabled(env),
  };
}
