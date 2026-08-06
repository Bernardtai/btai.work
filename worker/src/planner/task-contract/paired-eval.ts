/**
 * Offline paired route evaluation for document_proposal fixtures.
 * Requires ≥2 truly eligible deterministic routes — never fabricate comparisons or quality.
 * No production exploration / paid provider calls.
 *
 * When geo/runtime/dependency requirements are enabled, evidence must be === true.
 * undefined/null/unknown → typed ELIGIBILITY_EVIDENCE_MISSING (distinct from true ineligible).
 */

export const PAIRED_EVAL_VERSION = 'paired-eval-doc-proposal-v1' as const;

export type DocumentProposalRequirement = {
  /** When true, illustrated topologies are not eligible. */
  text_only?: boolean;
  /** Optional geo/runtime/health filters applied to routes. */
  require_geo_eligible?: boolean;
  require_runtime_ready?: boolean;
  require_dependency_healthy?: boolean;
};

export type EligibilityEvidenceProvenance =
  | 'unset'
  | 'fixture_declared'
  | 'resolver'
  | 'health_probe';

export type DocumentProposalRoute = {
  route_id: string;
  worker_refs: string[];
  topology: string;
  estimated_credits: number;
  estimated_prompt_bytes: number;
  /** Deterministic local latency proxy (ms) — not production measurement. */
  estimated_latency_ms_proxy: number;
  /** Caller-declared eligibility before requirement filters. */
  base_eligible: boolean;
  includes_illustrations?: boolean;
  geo_eligible?: boolean | null;
  runtime_ready?: boolean | null;
  dependency_healthy?: boolean | null;
  /**
   * How geo/runtime/dependency booleans were obtained.
   * Offline fixtures must not pretend resolver/health without declaring provenance.
   */
  eligibility_evidence_provenance?: EligibilityEvidenceProvenance;
};

export type QualityRubricScores = {
  acceptance_coverage: number;
  structure: number;
  honesty: number;
};

export type PairedEvalAssignment = {
  fixture_id: string;
  evaluator_version: typeof PAIRED_EVAL_VERSION;
  route_a: string;
  route_b: string;
  assigned_at: string;
};

export type RouteEligibilityStatus = 'eligible' | 'ineligible' | 'evidence_missing';

export type RouteEligibilityResult = {
  status: RouteEligibilityStatus;
  reasons: string[];
};

export type PairedEvalResult =
  | {
      ok: true;
      assignment: PairedEvalAssignment;
      rubric: Record<string, QualityRubricScores>;
      cost: Record<
        string,
        { credits: number; prompt_bytes: number; latency_ms_proxy: number }
      >;
      winner: string | 'tie';
      reason_codes: string[];
    }
  | {
      ok: false;
      code:
        | 'INSUFFICIENT_ELIGIBLE_ROUTES'
        | 'EVIDENCE_MISSING'
        | 'ELIGIBILITY_EVIDENCE_MISSING';
      eligible_count?: number;
      message: string;
      reason_codes?: string[];
    };

function gateEvidence(
  required: boolean | undefined,
  value: boolean | null | undefined,
): 'pass' | 'ineligible' | 'evidence_missing' {
  if (!required) return 'pass';
  if (value === true) return 'pass';
  if (value === false) return 'ineligible';
  // undefined / null / anything else when required → evidence missing (fail closed)
  return 'evidence_missing';
}

/** Evaluate one route against requirement gates (strict === true when required). */
export function evaluateDocumentProposalRouteEligibility(
  route: DocumentProposalRoute,
  requirement: DocumentProposalRequirement = {},
): RouteEligibilityResult {
  const reasons: string[] = [];
  if (!route.base_eligible) {
    return { status: 'ineligible', reasons: ['base_ineligible'] };
  }
  if (requirement.text_only && route.includes_illustrations) {
    return { status: 'ineligible', reasons: ['text_only_excludes_illustrated'] };
  }

  const gates: Array<{
    required?: boolean;
    value: boolean | null | undefined;
    name: string;
  }> = [
    {
      required: requirement.require_geo_eligible,
      value: route.geo_eligible,
      name: 'geo_eligible',
    },
    {
      required: requirement.require_runtime_ready,
      value: route.runtime_ready,
      name: 'runtime_ready',
    },
    {
      required: requirement.require_dependency_healthy,
      value: route.dependency_healthy,
      name: 'dependency_healthy',
    },
  ];

  let evidenceMissing = false;
  let ineligible = false;
  for (const g of gates) {
    const r = gateEvidence(g.required, g.value);
    if (r === 'evidence_missing') {
      evidenceMissing = true;
      reasons.push(`${g.name}_evidence_missing`);
    } else if (r === 'ineligible') {
      ineligible = true;
      reasons.push(`${g.name}_false`);
    }
  }

  if (evidenceMissing) return { status: 'evidence_missing', reasons };
  if (ineligible) return { status: 'ineligible', reasons };
  return { status: 'eligible', reasons };
}

export function filterEligibleDocumentProposalRoutes(
  routes: DocumentProposalRoute[],
  requirement: DocumentProposalRequirement = {},
): DocumentProposalRoute[] {
  return routes.filter(
    (r) => evaluateDocumentProposalRouteEligibility(r, requirement).status === 'eligible',
  );
}

export function runPairedDocumentProposalEval(opts: {
  fixture_id: string;
  routes: DocumentProposalRoute[];
  requirement?: DocumentProposalRequirement;
  /**
   * Required for both eligible routes when declaring a quality winner.
   * Missing → typed EVIDENCE_MISSING (never invent scores).
   */
  rubricScores?: Record<string, QualityRubricScores>;
  assigned_at?: string;
}): PairedEvalResult {
  const requirement = opts.requirement ?? {};
  const evaluations = opts.routes.map((r) => ({
    route: r,
    eval: evaluateDocumentProposalRouteEligibility(r, requirement),
  }));

  const eligible = evaluations
    .filter((e) => e.eval.status === 'eligible')
    .map((e) => e.route);
  const evidenceMissing = evaluations.filter((e) => e.eval.status === 'evidence_missing');

  if (eligible.length < 2) {
    // Prefer ELIGIBILITY_EVIDENCE_MISSING when unknown gates blocked comparison.
    if (evidenceMissing.length > 0) {
      return {
        ok: false,
        code: 'ELIGIBILITY_EVIDENCE_MISSING',
        eligible_count: eligible.length,
        message:
          'Required geo/runtime/dependency eligibility evidence is undefined/null/unknown — refusing fail-open comparison.',
        reason_codes: [
          'eligibility_evidence_required_true',
          ...evidenceMissing.flatMap((e) => e.eval.reasons),
        ],
      };
    }
    return {
      ok: false,
      code: 'INSUFFICIENT_ELIGIBLE_ROUTES',
      eligible_count: eligible.length,
      message: `Need ≥2 eligible deterministic routes; found ${eligible.length}. Do not fabricate comparisons.`,
      reason_codes: ['no_fabricated_routes'],
    };
  }

  const [a, b] = eligible
    .slice()
    .sort((x, y) => x.route_id.localeCompare(y.route_id));
  const assignment: PairedEvalAssignment = {
    fixture_id: opts.fixture_id,
    evaluator_version: PAIRED_EVAL_VERSION,
    route_a: a!.route_id,
    route_b: b!.route_id,
    assigned_at: opts.assigned_at ?? new Date().toISOString(),
  };

  const scoreA = opts.rubricScores?.[a!.route_id];
  const scoreB = opts.rubricScores?.[b!.route_id];
  if (!scoreA || !scoreB) {
    return {
      ok: false,
      code: 'EVIDENCE_MISSING',
      eligible_count: eligible.length,
      message:
        'Rubric evidence missing for one or both routes — refusing to invent quality scores or declare a winner.',
      reason_codes: ['no_default_rubric', 'no_fabricated_winner'],
    };
  }

  const rubric: Record<string, QualityRubricScores> = {
    [a!.route_id]: scoreA,
    [b!.route_id]: scoreB,
  };

  const cost = {
    [a!.route_id]: {
      credits: a!.estimated_credits,
      prompt_bytes: a!.estimated_prompt_bytes,
      latency_ms_proxy: a!.estimated_latency_ms_proxy,
    },
    [b!.route_id]: {
      credits: b!.estimated_credits,
      prompt_bytes: b!.estimated_prompt_bytes,
      latency_ms_proxy: b!.estimated_latency_ms_proxy,
    },
  };

  const score = (id: string) => {
    const r = rubric[id]!;
    return 0.5 * r.acceptance_coverage + 0.3 * r.structure + 0.2 * r.honesty;
  };
  const sa = score(a!.route_id);
  const sb = score(b!.route_id);
  let winner: string | 'tie' = 'tie';
  const reason_codes: string[] = [
    'offline_paired',
    'no_paid_provider',
    'rubric_evidence_provided',
  ];
  if (Math.abs(sa - sb) < 0.02) {
    winner =
      a!.estimated_credits <= b!.estimated_credits ? a!.route_id : b!.route_id;
    reason_codes.push('quality_tie_then_lower_credits');
  } else {
    winner = sa > sb ? a!.route_id : b!.route_id;
    reason_codes.push('higher_rubric_score');
  }

  return { ok: true, assignment, rubric, cost, winner, reason_codes };
}
