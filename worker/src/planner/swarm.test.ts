import { describe, expect, it } from 'vitest';
import {
  canSpendSwarmCall,
  createSwarmCallTracker,
  DEFAULT_SWARM_BUDGET,
  recordSwarmCall,
  resolveSwarmGate,
} from './swarm';

describe('bounded swarm gate', () => {
  it('disabled by default even for complex recipes', () => {
    const gate = resolveSwarmGate({
      goalsCount: 3,
      lockedStepCount: 5,
      serverFlagEnabled: false,
    });
    expect(gate.useSpecialists).toBe(false);
    expect(gate.reason).toBe('swarm_disabled_by_default');
  });

  it('requires flag + complexity thresholds', () => {
    expect(
      resolveSwarmGate({
        goalsCount: 3,
        lockedStepCount: 5,
        serverFlagEnabled: true,
        budget: { enabled: true },
      }).useSpecialists,
    ).toBe(true);

    expect(
      resolveSwarmGate({
        goalsCount: 1,
        lockedStepCount: 5,
        serverFlagEnabled: true,
        budget: { enabled: true },
      }).useSpecialists,
    ).toBe(false);

    expect(
      resolveSwarmGate({
        goalsCount: 3,
        lockedStepCount: 3,
        serverFlagEnabled: true,
        budget: { enabled: true },
      }).useSpecialists,
    ).toBe(false);
  });

  it('enforces call/token/cost hard caps', () => {
    const budget = { ...DEFAULT_SWARM_BUDGET, enabled: true, maxTotalProviderCalls: 4 };
    const tracker = createSwarmCallTracker();
    for (let i = 0; i < 4; i += 1) {
      expect(canSpendSwarmCall(tracker, budget, 100, 0.001).ok).toBe(true);
      recordSwarmCall(tracker, 100, 0.001);
    }
    expect(canSpendSwarmCall(tracker, budget, 100, 0.001)).toEqual({
      ok: false,
      reason: 'call_cap',
    });

    const costly = createSwarmCallTracker();
    recordSwarmCall(costly, 0, 0.009);
    expect(canSpendSwarmCall(costly, budget, 10, 0.002)).toEqual({
      ok: false,
      reason: 'cost_cap',
    });

    const tokens = createSwarmCallTracker();
    recordSwarmCall(tokens, 3000, 0);
    expect(canSpendSwarmCall(tokens, budget, 100, 0)).toEqual({
      ok: false,
      reason: 'token_cap',
    });
  });
});
