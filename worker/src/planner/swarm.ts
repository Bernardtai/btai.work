/**
 * Bounded planning swarm — disabled by default until single-planner SLO met.
 * Hard caps: call/token/cost/rate. Never unbounded loops.
 */

export type SwarmBudget = {
  enabled: boolean;
  maxOrchestratorAttempts: 2;
  maxSpecialists: number;
  maxCallsPerSpecialist: 1;
  maxTotalProviderCalls: number;
  turnMaxTokens: number;
  draftMaxTokens: number;
  specialistMaxTokens: number;
  maxTotalOutputTokens: number;
  maxEstimatedCostUsd: number;
  perUserDailyCalls: number;
  perUserPerMinuteCalls: number;
};

export const DEFAULT_SWARM_BUDGET: SwarmBudget = {
  enabled: false,
  maxOrchestratorAttempts: 2,
  maxSpecialists: 2,
  maxCallsPerSpecialist: 1,
  maxTotalProviderCalls: 4,
  turnMaxTokens: 768,
  draftMaxTokens: 1536,
  specialistMaxTokens: 768,
  maxTotalOutputTokens: 3072,
  maxEstimatedCostUsd: 0.01,
  perUserDailyCalls: 60,
  perUserPerMinuteCalls: 10,
};

export type SwarmGateInput = {
  budget?: Partial<SwarmBudget>;
  goalsCount: number;
  lockedStepCount: number;
  /** Env / feature flag — must be true to enable. */
  serverFlagEnabled?: boolean;
};

export type SwarmGateResult = {
  useSpecialists: boolean;
  budget: SwarmBudget;
  reason: string;
};

export function resolveSwarmGate(input: SwarmGateInput): SwarmGateResult {
  const budget: SwarmBudget = { ...DEFAULT_SWARM_BUDGET, ...input.budget };
  if (!input.serverFlagEnabled || !budget.enabled) {
    return {
      useSpecialists: false,
      budget: { ...budget, enabled: false },
      reason: 'swarm_disabled_by_default',
    };
  }
  if (input.goalsCount < 2 || input.lockedStepCount <= 3) {
    return {
      useSpecialists: false,
      budget,
      reason: 'below_complexity_threshold',
    };
  }
  return {
    useSpecialists: true,
    budget,
    reason: 'complex_multi_goal',
  };
}

export type SwarmCallTracker = {
  calls: number;
  outputTokens: number;
  estimatedCostUsd: number;
};

export function createSwarmCallTracker(): SwarmCallTracker {
  return { calls: 0, outputTokens: 0, estimatedCostUsd: 0 };
}

export function canSpendSwarmCall(
  tracker: SwarmCallTracker,
  budget: SwarmBudget,
  nextOutputTokens: number,
  nextCostUsd: number,
): { ok: true } | { ok: false; reason: string } {
  if (tracker.calls + 1 > budget.maxTotalProviderCalls) {
    return { ok: false, reason: 'call_cap' };
  }
  if (tracker.outputTokens + nextOutputTokens > budget.maxTotalOutputTokens) {
    return { ok: false, reason: 'token_cap' };
  }
  if (tracker.estimatedCostUsd + nextCostUsd > budget.maxEstimatedCostUsd) {
    return { ok: false, reason: 'cost_cap' };
  }
  return { ok: true };
}

export function recordSwarmCall(
  tracker: SwarmCallTracker,
  outputTokens: number,
  costUsd: number,
): void {
  tracker.calls += 1;
  tracker.outputTokens += outputTokens;
  tracker.estimatedCostUsd += costUsd;
}
