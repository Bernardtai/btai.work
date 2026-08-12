import { describe, expect, it } from 'vitest';
import type { RequirementFact, TaskContractLite } from '../planner/task-contract/contract';
import { verifyDeliveryAgainstContract } from './contract-qa';

function fact(value: string): RequirementFact<string> {
  return {
    value,
    source: 'user',
    source_ref: null,
    confidence: 1,
    authority: 'control',
    status: 'confirmed',
  };
}

function contract(overrides: Partial<TaskContractLite> = {}): TaskContractLite {
  return {
    version: 1,
    task_class: 'document_proposal',
    objective: fact('Produce an investor proposal'),
    inputs: [],
    deliverables: [
      { id: 'doc', mime: 'application/pdf', purpose: 'report', required: true },
    ],
    must_include: [fact('revenue forecast')],
    must_avoid: [fact('confidential')],
    preferences: {
      quality_tier: fact_for_tier('balanced'),
      optimize_for: fact_for_optimize('balanced'),
    },
    acceptance: [fact('exported PDF')],
    locale: 'en',
    confirmed: true,
    ...overrides,
  };
}

// Small overload helpers to satisfy the discriminated fact generics.
function fact_for_tier(name: string): RequirementFact<'economy' | 'balanced' | 'premium'> {
  return { value: name as 'balanced', source: 'user', source_ref: null, confidence: 1, authority: 'control', status: 'confirmed' };
}
function fact_for_optimize(name: string): RequirementFact<'lowest_cost' | 'balanced' | 'highest_quality' | 'fast'> {
  return { value: name as 'balanced', source: 'user', source_ref: null, confidence: 1, authority: 'control', status: 'confirmed' };
}

describe('L1 contract QA (verify/contract-qa)', () => {
  it('does not hard-fail when there is no contract (unverified)', () => {
    const r = verifyDeliveryAgainstContract(null, [
      { id: 'a1', mime: 'application/pdf', text: 'x' },
    ]);
    expect(r.unverified).toBe(true);
  });

  it('flags a deliverable MIME mismatch', () => {
    const r = verifyDeliveryAgainstContract(contract(), [
      { id: 'a1', mime: 'text/html', text: 'revenue forecast' },
    ]);
    expect(r.findings.some((f) => f.kind === 'mime_mismatch')).toBe(true);
  });

  it('flags a missing must_include term when text is extractable', () => {
    const r = verifyDeliveryAgainstContract(
      contract(),
      [{ id: 'a1', mime: 'application/pdf', text: 'A proposal without the forecast.' }],
    );
    expect(r.findings.some((f) => f.kind === 'must_include_missing')).toBe(true);
  });

  it('flags a must_avoid term that leaked into the output', () => {
    const r = verifyDeliveryAgainstContract(contract(), [
      { id: 'a1', mime: 'application/pdf', text: 'revenue forecast is confidential' },
    ]);
    expect(r.findings.some((f) => f.kind === 'must_avoid_present')).toBe(true);
  });

  it('passes when MIME + must_include + must_avoid all align', () => {
    const r = verifyDeliveryAgainstContract(contract(), [
      { id: 'a1', mime: 'application/pdf', text: 'revenue forecast for investors' },
    ]);
    expect(r.passed).toBe(true);
    expect(r.unverified).toBe(false);
    expect(r.findings).toHaveLength(0);
  });

  it('stays unverified (not a pass) when the artifact has no extractable text', () => {
    const r = verifyDeliveryAgainstContract(
      contract(),
      [{ id: 'a1', mime: 'application/pdf', text: '' }],
    );
    expect(r.unverified).toBe(true);
  });
});
