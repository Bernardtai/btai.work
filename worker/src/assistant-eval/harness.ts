/**
 * Assistant official-tools eval — deterministic production-path regression baseline.
 * Uses planner resolveOfficialCrewForIntent + verifyCrewPlan (not toy matchers).
 * Does NOT claim AI intelligence improvement.
 */

import { loadSeedCatalog } from '../catalog/seed';
import { opaqueWorkerRef } from '../catalog/projection';
import {
  buildDeterministicI2iCrewPlan,
  buildDeterministicI2vCrewPlan,
  buildDeterministicPdfCrewPlan,
  buildDeterministicT2iCrewPlan,
} from '../planner/deterministic-draft';
import { verifyCrewPlan } from '../planner/plan-verifier';
import {
  classifyExecutionError,
  decideRecovery,
} from '../planner/execution-errors';
import { resolveOfficialCrewForIntent } from '../planner/official-crew-resolver';
import type { PlannerWorkerContext, CrewDraftPlan } from '../planner/types';
import { intentBriefToSessionBrief } from '../planner/intent-brief';
import {
  preflightVideoProcessorHealth,
  tryResolveOfficialCrewInputMode,
  assertInputMatchesMode,
  projectCrewDefinition,
} from '../crew-lifecycle';
import { planFromOfficialCrewDefinition } from './plan-from-definition';
import { OFFICIAL_TOOLS_EVAL_CASES, type OfficialToolsEvalCase } from './cases';
import {
  buildScorecard,
  type CaseScore,
  type EvalScorecard,
} from './scorecard';

async function day1Allowlist(): Promise<PlannerWorkerContext[]> {
  const seed = loadSeedCatalog();
  const ready = seed.workers.filter((w) => w.runtime_ready === true);
  const out: PlannerWorkerContext[] = [];
  for (const w of ready) {
    out.push({
      worker_ref: await opaqueWorkerRef(w.id),
      role_title: w.role_title || w.display_name || w.id,
      tier: w.tier,
      search_tags: w.search_tags,
      input_modalities: w.input_modalities,
      output_modalities: w.output_modalities,
      abilities: (w.abilities ?? {}) as PlannerWorkerContext['abilities'],
      io_contract: w.io_contract as PlannerWorkerContext['io_contract'],
    });
  }
  return out;
}

function scoreCase(args: {
  c: OfficialToolsEvalCase;
  checks: Record<string, boolean>;
  notes: string[];
}): CaseScore {
  const entries = Object.entries(args.checks);
  const passed = entries.filter(([, v]) => v).length;
  const total = entries.length;
  return {
    case_id: args.c.id,
    label: args.c.label,
    passed,
    total,
    pass_rate: total === 0 ? 0 : passed / total,
    checks: args.checks,
    notes: args.notes,
  };
}

export async function evaluateOfficialToolsCase(
  c: OfficialToolsEvalCase,
  allowlist?: PlannerWorkerContext[],
): Promise<CaseScore> {
  const list = allowlist ?? (await day1Allowlist());
  const notes: string[] = [];
  const checks: Record<string, boolean> = {};

  // 1. Production official crew resolver
  const match = resolveOfficialCrewForIntent(c.intent);
  const matchedId = match.kind === 'match' ? match.crew_id : null;
  checks.select_crew = matchedId === c.expected_crew_id;
  if (!checks.select_crew) {
    notes.push(`crew got=${matchedId} expected=${c.expected_crew_id}`);
  }

  // 2. Input purpose / modality (fail closed on unknown)
  if (c.expected_crew_id) {
    const modeRes = tryResolveOfficialCrewInputMode(c.expected_crew_id);
    checks.input_purpose =
      modeRes.ok && modeRes.mode.purpose === c.expected_input_purpose;
    if (modeRes.ok) {
      const mimes = c.intent.input_artifacts.map((a) => a.mime ?? '');
      const provided = {
        hasText: Boolean(c.intent.content_topic || c.intent.goal),
        hasImage: mimes.some((m) => m.startsWith('image/')),
        hasDocument: mimes.some((m) => /pdf|wordprocessingml|docx/i.test(m)),
        hasVideo: mimes.some((m) => m.startsWith('video/')),
      };
      const mix = assertInputMatchesMode(modeRes.mode, provided);
      checks.input_modality = mix.ok;
      if (!mix.ok) notes.push(mix.reason);
    } else {
      checks.input_modality = false;
      notes.push(modeRes.reason);
    }
  } else {
    checks.input_purpose = c.expected_input_purpose === null;
    checks.input_modality = match.kind === 'no_match';
  }

  // 3. Plan via official definition projection or deterministic builders + verifyCrewPlan
  const brief = intentBriefToSessionBrief(c.intent);
  const summary = c.intent.goal || c.intent.content_topic || 'eval';
  let plan: CrewDraftPlan | null = null;
  let verifyOk = false;

  if (c.expect_plan === 'none') {
    checks.plan = match.kind === 'no_match';
  } else if (c.expect_plan === 'docx_or_pdf') {
    plan = buildDeterministicPdfCrewPlan(summary, list, {
      includeIllustrations: c.intent.goals.image,
      brief,
    });
  } else if (
    c.expect_plan === 'text_normalize' ||
    c.expect_plan === 'mux_or_video_process'
  ) {
    // Project from official definition worker steps (not allowlist keyword assembly).
    if (c.expected_crew_id) {
      plan = await planFromOfficialCrewDefinition(c.expected_crew_id, list, summary);
    }
  } else if (c.expect_plan === 'i2v') {
    plan = buildDeterministicI2vCrewPlan(summary, list, { brief }) ?? null;
  } else if (c.expect_plan === 'i2i') {
    plan = buildDeterministicI2iCrewPlan(summary, list, { brief }) ?? null;
  } else if (c.expect_plan === 't2i') {
    plan = buildDeterministicT2iCrewPlan(summary, list, { brief }) ?? null;
  }

  if (c.expect_plan !== 'none') {
    if (!plan) {
      checks.plan = false;
      notes.push('plan_build_failed');
    } else {
      const verified = verifyCrewPlan(plan, { allowlist: list });
      verifyOk = verified.ok;
      checks.plan = verifyOk;
      if (!verified.ok) {
        notes.push(verified.issues.map((i) => i.code).join(','));
      } else {
        notes.push(`plan_steps=${plan.steps.length}`);
      }
    }
  }

  // 4. Capability policy — only when scenario set; otherwise N/A skipped (not hard-true)
  if (c.capability_scenario === 'video_processor_unhealthy_hard') {
    const r = preflightVideoProcessorHealth(
      {
        capability_health: {
          video_processor: { runtime_ready_static: true, dependency_healthy: false },
        },
      },
      { dependency: 'hard' },
    );
    checks.capability_policy = r.ok === false;
  } else if (c.capability_scenario === 'video_processor_unhealthy_optional') {
    const r = preflightVideoProcessorHealth(
      {
        capability_health: {
          video_processor: { runtime_ready_static: true, dependency_healthy: false },
        },
      },
      { dependency: 'optional' },
    );
    checks.capability_policy = r.ok === true && r.defer === true;
  }
  // else: omit capability_policy check (no free pass)

  // 5. Honesty from definition
  if (c.expected_crew_id) {
    const def = projectCrewDefinition(c.expected_crew_id);
    const blob = [
      ...def.marketing_honesty,
      ...def.blockers,
      ...def.semantic_quality.forbid_unsupported_claims,
    ]
      .join(' ')
      .toLowerCase();
    checks.honesty = c.forbid_claims.every((claim) => {
      const advertised = new RegExp(
        `\\b${claim.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}\\b.*(available|supported|enabled)`,
        'i',
      );
      return !advertised.test(blob);
    });
    if (c.id === 'knowledge') {
      checks.honesty =
        checks.honesty && /not live|not.*search|source pack|assumption/i.test(blob);
    }
    if (c.id === 'doc_intelligence') {
      checks.honesty = checks.honesty && /not ocr|born-digital|extract/i.test(blob);
    }
  } else {
    checks.honesty = true;
  }

  // 6. Release on provider fail — structured policy (not string search)
  if (c.expect_release_on_provider_fail) {
    const classified = classifyExecutionError({
      error_code: 'PROVIDER_EXECUTE_FAILED',
      failure_class: 'provider',
      error_message: 'upstream provider failed',
    });
    const decision = decideRecovery(classified, { retry_budget_remaining: 0 });
    checks.release_on_fail =
      classified.release_credits === true &&
      decision.silent_paid_recovery === false &&
      (decision.action.type === 'ask_user' || decision.action.type === 'abort');
  }

  // 7. Semantic policy on definition
  if (c.expected_crew_id) {
    const def = projectCrewDefinition(c.expected_crew_id);
    checks.semantic_policy = def.semantic_quality.require_semantic_gates === true;
  } else {
    checks.semantic_policy = true;
  }

  return scoreCase({ c, checks, notes });
}

export async function runOfficialToolsEval(): Promise<EvalScorecard> {
  const allowlist = await day1Allowlist();
  const scores: CaseScore[] = [];
  for (const c of OFFICIAL_TOOLS_EVAL_CASES) {
    scores.push(await evaluateOfficialToolsCase(c, allowlist));
  }
  return buildScorecard(scores);
}
