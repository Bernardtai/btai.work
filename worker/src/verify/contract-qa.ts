/**
 * L1 contract QA (Pillar 4, R2) — deterministic, platform-cost, non-blocking
 * check that compares a delivered artifact against the user-confirmed task
 * contract (must_include / must_avoid / deliverables / acceptance).
 *
 * Design constraints (from final-plan Pillar 4 + ADR):
 *  - NO LLM call here (anything costing credits must appear in the Quote).
 *  - Fails OPEN: missing contract or un-extractable artifact → `unverified`,
 *    never a hard task failure and never touches wallet/credits.
 *  - Pure function → unit-testable independent of the execution path.
 */

import type { TaskContractLite } from '../planner/task-contract/contract';

export type DeliveryArtifactInput = {
  id: string;
  mime: string;
  /** Best-effort plain text (docx/md/pdf text layer or transcript). */
  text?: string | null;
};

export type ContractQaFinding = {
  kind: 'mime_mismatch' | 'must_include_missing' | 'must_avoid_present' | 'unverified';
  deliverable_id?: string;
  contract_mime?: string;
  artifact_mime?: string;
  fact?: string;
};

export type ContractQaResult = {
  passed: boolean;
  /** true when we lacked enough evidence to conclude (missing contract / no text). */
  unverified: boolean;
  findings: ContractQaFinding[];
};

function normalizeMime(mime?: string): string {
  // application/pdf; charset=... → application/pdf
  return (mime ?? '').split(';')[0]!.trim().toLowerCase();
}

/** Lowercased, whitespace-collapsed haystack for substring matching. */
function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Verify a delivered artifact against the confirmed task contract.
 * `artifact` may be a single primary output or a list; text is best-effort.
 */
export function verifyDeliveryAgainstContract(
  contract: TaskContractLite | null | undefined,
  artifacts: DeliveryArtifactInput[],
): ContractQaResult {
  const findings: ContractQaFinding[] = [];
  if (!contract) {
    return { passed: false, unverified: true, findings: [] };
  }
  if (!artifacts || artifacts.length === 0) {
    return { passed: false, unverified: true, findings: [] };
  }

  const primary = artifacts[0]!;
  const primaryMime = normalizeMime(primary.mime);
  const combinedText = artifacts
    .map((a) => a.text ?? '')
    .join('\n');
  const hay = norm(combinedText);

  // 1) Deliverable MIME check (structural, L0 overlap).
  const requiredDeliverables = contract.deliverables ?? [];
  const byId = new Map(requiredDeliverables.map((d) => [d.id, d]));
  for (const d of requiredDeliverables) {
    if (!d.required) continue;
    const expectedMime = normalizeMime(d.mime);
    if (!expectedMime) continue;
    const mimeOk = artifacts.some((a) => normalizeMime(a.mime) === expectedMime);
    if (!mimeOk) {
      findings.push({
        kind: 'mime_mismatch',
        deliverable_id: d.id,
        contract_mime: d.mime,
        artifact_mime: primaryMime || 'none',
      });
    }
  }

  // 2) must_include substring check (needs extractable text).
  const mustInclude = (contract.must_include ?? []).map((f) => f.value);
  const hasText = combinedText.trim().length > 0;
  if (hasText) {
    for (const fact of mustInclude) {
      const needle = norm(fact);
      if (needle && !hay.includes(needle)) {
        findings.push({ kind: 'must_include_missing', fact });
      }
    }
  }

  // 3) must_avoid substring check.
  const mustAvoid = (contract.must_avoid ?? []).map((f) => f.value);
  if (hasText) {
    for (const fact of mustAvoid) {
      const needle = norm(fact);
      if (needle && hay.includes(needle)) {
        findings.push({ kind: 'must_avoid_present', fact });
      }
    }
  }

  const unverified =
    !hasText &&
    // No text to check the content-level facts against → cannot conclude.
    (mustInclude.length > 0 || mustAvoid.length > 0);
  const passed = findings.length === 0;

  return { passed, unverified, findings };
}

/** Convenience: single primary artifact. */
export function verifySingleDelivery(
  contract: TaskContractLite | null | undefined,
  artifact: DeliveryArtifactInput,
): ContractQaResult {
  return verifyDeliveryAgainstContract(contract, [artifact]);
}
