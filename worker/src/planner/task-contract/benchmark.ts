/**
 * Deterministic tri-locale document_proposal fixture benchmark.
 * Offline / no network. Latency fields are local deterministic proxies — not production live.
 */

import { compileSemanticSkeleton } from '../modality-compiler';
import { buildDeterministicPdfCrewPlanResult } from '../deterministic-draft';
import type { PlannerWorkerContext } from '../types';
import {
  createDocumentProposalContract,
  hashTaskContract,
  serializeTaskContract,
  type TaskContractLite,
} from './contract';
import {
  DOCUMENT_PROPOSAL_BUDGET,
  estimateCompactPromptBytes,
  observePlannerBudget,
  type PlannerBudgetResult,
} from './budget';
import {
  runPairedDocumentProposalEval,
  type DocumentProposalRoute,
} from './paired-eval';

export type DocumentProposalFixture = {
  id: string;
  locale: 'en' | 'zh-TW' | 'zh-CN';
  user_text: string;
  expect_clear: boolean;
  expect_blocking_miss?: boolean;
  /** When false/undefined, illustrated routes are not eligible for this fixture. */
  include_illustrations?: boolean;
};

export const DOCUMENT_PROPOSAL_FIXTURES: DocumentProposalFixture[] = [
  {
    id: 'doc_proposal_en_clear',
    locale: 'en',
    user_text:
      'Write an editable business proposal DOCX about btai.work studio for creators. About 1200 words. Text only, no illustrations.',
    expect_clear: true,
    include_illustrations: false,
  },
  {
    id: 'doc_proposal_zhtw_clear',
    locale: 'zh-TW',
    user_text:
      '請產出可編輯商業提案 DOCX，主題是 btai.work 創作工作室介紹，約 1200 字，純文字無需插圖。',
    expect_clear: true,
    include_illustrations: false,
  },
  {
    id: 'doc_proposal_zhcn_clear',
    locale: 'zh-CN',
    user_text:
      '请产出可编辑商业提案 DOCX，主题是 btai.work 创作工作室介绍，约 1200 字，纯文字无需插图。',
    expect_clear: true,
    include_illustrations: false,
  },
];

export type FixtureBenchmarkRow = {
  fixture_id: string;
  locale: string;
  topology: string | null;
  worker_refs: string[];
  capability_ok: boolean;
  blocking_miss: boolean;
  unnecessary_grill: boolean;
  crew_planning_llm_calls: number;
  prompt_bytes: number;
  /** Local deterministic wall-clock proxy — not production planner latency. */
  planner_latency_proxy_ms: number;
  latency_is_local_proxy: true;
  contract_hash: string;
  budget: PlannerBudgetResult;
};

function briefFromFixture(f: DocumentProposalFixture) {
  return {
    version: 2 as const,
    deliverable: 'docx',
    deliverables: ['docx'],
    goals: {
      research: false,
      text: true,
      image: Boolean(f.include_illustrations),
      video: false,
      document: true,
      transform: false,
    },
    content_topic: f.user_text.slice(0, 200),
    style_media: f.include_illustrations ? 'illustrated' : 'text-first',
    scale: '1200',
    constraints: { format: 'docx', word_count: '1200' },
    confirmed: true,
    research_kind: null,
    source_refused: false,
  };
}

export async function runDocumentProposalFixtureBenchmark(
  allowlist: PlannerWorkerContext[],
): Promise<{
  rows: FixtureBenchmarkRow[];
  paired: ReturnType<typeof runPairedDocumentProposalEval>;
}> {
  const rows: FixtureBenchmarkRow[] = [];
  const routeCandidates: DocumentProposalRoute[] = [];

  for (const fixture of DOCUMENT_PROPOSAL_FIXTURES) {
    const t0 = Date.now();
    const brief = briefFromFixture(fixture);
    const contract: TaskContractLite = createDocumentProposalContract({
      objective: fixture.user_text,
      locale: fixture.locale,
      confirmed: true,
    });
    const contractJson = serializeTaskContract(contract);
    const contract_hash = await hashTaskContract(contract);

    const skeleton = compileSemanticSkeleton(brief, allowlist);
    let topology: string | null = null;
    let worker_refs: string[] = [];
    let capability_ok = false;
    let blocking_miss = false;
    let unnecessary_grill = false;

    if (skeleton.kind === 'skeleton') {
      capability_ok = true;
      worker_refs = skeleton.plan.steps
        .map((s) => s.worker_ref)
        .filter((r): r is string => Boolean(r));
      topology = skeleton.plan.steps.map((s) => s.role_label ?? s.worker_ref).join('→');
      unnecessary_grill = false;
    } else if (skeleton.kind === 'capability_gap') {
      capability_ok = false;
      blocking_miss = true;
    } else {
      capability_ok = false;
      unnecessary_grill = fixture.expect_clear;
      blocking_miss = true;
    }

    const textOnly = buildDeterministicPdfCrewPlanResult(fixture.user_text, allowlist, {
      includeIllustrations: false,
      brief,
      outputFormat: 'docx',
    });
    if (textOnly.ok) {
      routeCandidates.push({
        route_id: `${fixture.id}:text_only`,
        worker_refs: textOnly.plan.steps
          .map((s) => s.worker_ref)
          .filter((r): r is string => Boolean(r)),
        topology: textOnly.plan.steps.map((s) => s.expected_output ?? 'step').join('→'),
        estimated_credits: textOnly.plan.steps.length * 40,
        estimated_prompt_bytes: estimateCompactPromptBytes({
          contractJson,
          attachmentExcerptChars: 0,
        }),
        estimated_latency_ms_proxy: 800 * textOnly.plan.steps.length,
        base_eligible: true,
        includes_illustrations: false,
        // Offline fixture: no resolver/health evidence — leave gates unset (provenance unset).
        eligibility_evidence_provenance: 'unset',
      });
    }

    const illustrated = buildDeterministicPdfCrewPlanResult(fixture.user_text, allowlist, {
      includeIllustrations: true,
      brief: { ...brief, goals: { ...brief.goals, image: true } },
      outputFormat: 'docx',
    });
    if (illustrated.ok) {
      routeCandidates.push({
        route_id: `${fixture.id}:illustrated`,
        worker_refs: illustrated.plan.steps
          .map((s) => s.worker_ref)
          .filter((r): r is string => Boolean(r)),
        topology: illustrated.plan.steps.map((s) => s.expected_output ?? 'step').join('→'),
        estimated_credits: illustrated.plan.steps.length * 55,
        estimated_prompt_bytes: estimateCompactPromptBytes({
          contractJson,
          attachmentExcerptChars: 0,
        }),
        estimated_latency_ms_proxy: 900 * illustrated.plan.steps.length,
        // Text-only fixtures must not treat illustrated as eligible.
        base_eligible: Boolean(fixture.include_illustrations),
        includes_illustrations: true,
        eligibility_evidence_provenance: 'unset',
      });
    }

    const prompt_bytes = estimateCompactPromptBytes({
      contractJson,
      attachmentExcerptChars: 0,
    });
    const planner_latency_proxy_ms = Date.now() - t0;
    const budget = observePlannerBudget({
      task_class: DOCUMENT_PROPOSAL_BUDGET.task_class,
      path: 'clear_deterministic',
      crew_planning_llm_calls: 0,
      prompt_bytes,
      time_to_confirm_ms: planner_latency_proxy_ms,
      planner_latency_ms: planner_latency_proxy_ms,
      latency_is_local_proxy: true,
    });

    rows.push({
      fixture_id: fixture.id,
      locale: fixture.locale,
      topology,
      worker_refs,
      capability_ok,
      blocking_miss,
      unnecessary_grill,
      crew_planning_llm_calls: 0,
      prompt_bytes,
      planner_latency_proxy_ms,
      latency_is_local_proxy: true,
      contract_hash,
      budget,
    });
  }

  const first = DOCUMENT_PROPOSAL_FIXTURES[0]!;
  const firstRoutes = routeCandidates.filter((r) => r.route_id.startsWith(first.id));
  // Text-only fixture → illustrated filtered out.
  // Do not invent geo/runtime/health evidence. Without require_* gates, compare on base/text_only only.
  // If require_* were enabled with unset evidence → ELIGIBILITY_EVIDENCE_MISSING (honest fail).
  const paired = runPairedDocumentProposalEval({
    fixture_id: first.id,
    routes: firstRoutes,
    requirement: { text_only: !first.include_illustrations },
    // No rubricScores → must be EVIDENCE_MISSING if ≥2 eligible, or INSUFFICIENT if <2
  });

  return { rows, paired };
}
