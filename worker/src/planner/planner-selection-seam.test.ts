/**
 * Structural gate: chat planner selection must use SCRIPTED_PLANNER, not MOCK_AI_PROVIDERS.
 * Fails while routes.ts still couples both seams (chat_133edd root cause).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('chats/routes planner selection seam', () => {
  const src = readFileSync(new URL('../chats/routes.ts', import.meta.url), 'utf8');

  it('selects scripted planner via isScriptedPlannerEnabled (not MOCK_AI_PROVIDERS)', () => {
    expect(src).toMatch(/isScriptedPlannerEnabled/);
    expect(src).toMatch(/createScriptedPlanner/);
    // Must not gate scripted planner on provider mock alone.
    const plannerBlock = src.slice(
      src.indexOf('function plannerForEnv'),
      src.indexOf('function plannerForEnv') + 600,
    );
    expect(plannerBlock).toMatch(/isScriptedPlannerEnabled\s*\(\s*env\s*\)/);
    expect(plannerBlock).not.toMatch(/isMockAiProvidersEnabled\s*\(\s*env\s*\)/);
  });
});
