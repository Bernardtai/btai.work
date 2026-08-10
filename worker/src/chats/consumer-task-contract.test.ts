import { describe, expect, it } from 'vitest';
import {
  createDocumentProposalContract,
  fact,
  issueConfirmationReceipt,
  type ConfirmationReceipt,
} from '../planner/task-contract';
import { projectConsumerTaskContract } from './consumer-task-contract';

function contractFixture() {
  const contract = createDocumentProposalContract({
    objective: 'Create an editable launch proposal',
    locale: 'en',
    mustInclude: ['Timeline'],
    mustAvoid: ['Unverified claims'],
    acceptance: ['Editable headings'],
  });
  return {
    ...contract,
    objective: fact('Create an editable launch proposal', 'user', {
      authority: 'control',
      status: 'confirmed',
    }),
    inputs: [
      {
        artifact_ref: 'asset_secret_ref',
        mime: 'application/pdf',
        role: 'reference_document',
        understanding_status: 'partial' as const,
        limitations: ['Scanned pages may be incomplete'],
        coverage: 'Launch notes',
        parser: { id: 'internal-parser', version: '9' },
        understood_for: ['excerpt_evidence'],
        evidence_untrusted: true as const,
      },
    ],
    confirmed: true,
  };
}

describe('projectConsumerTaskContract', () => {
  it('marks missing Receipt unconfirmed and strips internal provenance', async () => {
    const projection = await projectConsumerTaskContract(contractFixture(), null);
    expect(projection?.confirmation_status).toBe('unconfirmed');
    expect(projection?.objective.confirmation).toBe('user_confirmed');
    expect(projection?.inputs[0]).toEqual({
      mime: 'application/pdf',
      role: 'reference_document',
      understanding_status: 'partial',
      limitations: ['Scanned pages may be incomplete'],
      coverage: 'Launch notes',
    });
    expect(projection?.preferences.quality_tier).toBe('balanced');
    expect(projection?.assumptions).not.toContain('balanced');
    expect(projection?.unconfirmed_facts).not.toContain('balanced');
    expect(projection?.unconfirmed_facts).not.toContain('preferences.quality_tier');
    expect(JSON.stringify(projection)).not.toMatch(
      /authority|source_ref|contract_hash|artifact_ref|parser|provider|model/i,
    );
  });

  it('marks invalid or stale Receipt unconfirmed', async () => {
    const contract = contractFixture();
    const invalid = {
      version: 1,
      scope: 'requirement',
      contract_version: 1,
      contract_hash: 'stale',
      confirmed_at: new Date().toISOString(),
      covered_fact_keys: ['objective'],
    } satisfies ConfirmationReceipt;
    const projection = await projectConsumerTaskContract(contract, invalid);
    expect(projection?.confirmation_status).toBe('unconfirmed');
  });

  it('shows confirmed only after server validation of a valid Receipt', async () => {
    const contract = contractFixture();
    const receipt = await issueConfirmationReceipt({
      contract,
      scope: 'crew',
    });
    const wrongScope = await projectConsumerTaskContract(contract, receipt);
    expect(wrongScope?.confirmation_status).toBe('unconfirmed');

    const requirementReceipt = {
      ...receipt,
      scope: 'requirement' as const,
    };
    const valid = await projectConsumerTaskContract(contract, requirementReceipt);
    expect(valid?.confirmation_status).toBe('confirmed');
  });

  it('returns null for malformed stored data', async () => {
    expect(await projectConsumerTaskContract({ version: 99 }, null)).toBeNull();
  });
});
