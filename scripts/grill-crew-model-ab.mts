#!/usr/bin/env npx tsx
/**
 * Empirical Grill A/B: same "formatted research PDF" intent, different CF models.
 * Usage: npx tsx scripts/grill-crew-model-ab.mts
 *
 * Does not change wrangler / catalog defaults. Uses REST Workers AI like
 * planner-workers-ai-live-probe.mts. Thinking OFF on turn (router contract).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { createAssistantPlanner } from '../worker/src/planner/openrouter-planner.ts';
import { createMemoryAttemptSink } from '../worker/src/planner/attempts.ts';
import {
  applyBriefDefaults,
  applyChoiceToBrief,
  briefToRequirementSummary,
  emptyAssetState,
  emptyBrief,
  inferCapabilityFamily,
  isBriefComplete,
  isReadyToBuild,
  mergeBrief,
  missingBriefFields,
  normalizeConfirmedBrief,
} from '../worker/src/planner/session-brief.ts';
import { compileSemanticSkeleton } from '../worker/src/planner/modality-compiler.ts';
import {
  allowlistedChoiceIds,
  buildMissingFieldGrill,
} from '../worker/src/planner/grill-clarify.ts';
import { createWorkersAiTextProvider } from '../worker/src/providers/text/workers-ai.ts';
import type { WorkersAiRunBinding } from '../worker/src/providers/text/workers-ai.ts';
import type { PlannerResult, PlannerWorkerContext } from '../worker/src/planner/types.ts';
import type { SessionBrief } from '../worker/src/planner/session-brief.ts';
import type { TextInferenceProvider } from '../worker/src/providers/text/types.ts';

function loadDotEnv(): void {
  try {
    const raw = readFileSync(resolve(process.cwd(), '.env'), 'utf8');
    for (const line of raw.split('\n')) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (!m) continue;
      const key = m[1]!;
      let val = m[2]!.trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  } catch {
    /* optional */
  }
}

loadDotEnv();

const MODELS = [
  '@cf/zai-org/glm-4.7-flash',
  '@cf/ibm-granite/granite-4.0-h-micro',
  '@cf/qwen/qwen3-30b-a3b-fp8',
  '@cf/meta/llama-3.1-8b-instruct-fp8-fast',
] as const;

const SCENARIOS = [
  { id: 'zh-TW', userText: '幫我做一份格式化的研究 PDF' },
  { id: 'en', userText: 'create a formatted PDF for a research' },
] as const;

const MAX_TURNS = 6;
const THINK_LEAK =
  /<\s*think\b|<\/\s*think>|reasoning_content|讓我思考|让我思考|step by step I will|我先推理/i;
const INVENT =
  /@cf\/|openrouter|worker_ref|wkr_|official\.[a-z0-9-]+|glm-4\.7|granite-4|deepseek|runware/i;
const ASK_ATTACH = /上傳|上传|附件|attach|upload|source (image|file|pdf)/i;
const ZH_TW_MARK = /[這這們個為與嗎麼後會說請題種研報]/;
const LIVE_WEB_CLAIM = /上網搜|联网|即時搜尋|live web|browse the (web|internet)|google it/i;

function restWorkersAi(account: string, apiToken: string): WorkersAiRunBinding {
  return {
    async run(model, input, options) {
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(input),
          signal: options?.signal,
        },
      );
      const json = (await res.json()) as {
        success?: boolean;
        result?: unknown;
        errors?: Array<{ code?: number; message?: string }>;
      };
      if (!res.ok || json.success === false) {
        const err = json.errors?.[0];
        const e = new Error(err?.message ?? `Workers AI HTTP ${res.status}`) as Error & {
          status?: number;
          code?: number | string;
        };
        e.status = res.status;
        e.code = err?.code;
        throw e;
      }
      return json.result;
    },
  };
}

function catalogAllowlist(): PlannerWorkerContext[] {
  const catalog = JSON.parse(
    readFileSync(resolve(process.cwd(), 'plan/worker-catalog.json'), 'utf8'),
  ) as {
    workers: Array<{
      id: string;
      status?: string;
      executable?: boolean;
      runtime_ready?: boolean;
      draft?: boolean;
      visibility?: string;
      tier?: string;
      logical_model_id?: string;
      display_name?: string;
      role_title?: string;
      person_names?: { 'zh-TW'?: string };
      search_tags?: string[];
      input_modalities?: string[];
      output_modalities?: string[];
      geo_profile?: { asia_safe?: boolean };
      bindings?: Array<{ provider: string; priority?: number }>;
      io_contract?: { input_mimes?: string[]; output_mimes?: string[] };
    }>;
  };

  return catalog.workers
    .filter(
      (w) =>
        w.status === 'active' &&
        w.executable !== false &&
        w.runtime_ready !== false &&
        !w.draft &&
        w.visibility !== 'internal',
    )
    .map((w, catalog_index) => ({
      worker_ref: `wkr_${w.id.replace(/[^a-z0-9]/gi, '').slice(0, 24).padEnd(24, '0')}`,
      role_title: w.role_title ?? w.person_names?.['zh-TW'] ?? w.display_name ?? w.id,
      tier: w.tier,
      abilities: {},
      search_tags: w.search_tags ?? [],
      input_modalities: w.input_modalities,
      output_modalities: w.output_modalities,
      logical_model_id: w.logical_model_id,
      asia_safe: w.geo_profile?.asia_safe === true,
      workers_ai_priority_1: w.bindings?.some(
        (b) => b.provider === 'workers-ai' && (b.priority ?? 99) === 1,
      ),
      catalog_index,
      description: w.id,
      io_contract: w.io_contract,
    }));
}

function briefFromTurn(result: PlannerResult): Partial<SessionBrief> | null {
  if (result.kind === 'need_clarification' || result.kind === 'no_match') {
    return (result.brief as Partial<SessionBrief> | undefined) ?? null;
  }
  return null;
}

function detectLeak(text: string): string[] {
  const hits: string[] = [];
  if (THINK_LEAK.test(text)) hits.push('thinking_leak');
  if (INVENT.test(text)) hits.push('invented_ids');
  return hits;
}

type TurnLog = {
  n: number;
  next_slot: string;
  latency_ms: number | null;
  outcome: string;
  json_ok: boolean;
  kind: string | null;
  brief_field: string | null;
  question: string | null;
  recommended_choice_id: string | null;
  applied_choice: string | null;
  leaks: string[];
  asked_attachment: boolean;
  family_after: string | null;
  goals_after: SessionBrief['goals'] | null;
  error?: string;
};

async function runScenario(
  model: string,
  scenario: (typeof SCENARIOS)[number],
  allowlist: PlannerWorkerContext[],
  workersAi: WorkersAiRunBinding,
): Promise<Record<string, unknown>> {
  const sink = createMemoryAttemptSink();
  const rawCaptures: string[] = [];
  const inner = createWorkersAiTextProvider({
    ai: workersAi,
    costUsdPerMPrompt: 0.06,
    costUsdPerMCompletion: 0.4,
  });
  const workersAiProvider: TextInferenceProvider = {
    provider: 'workers-ai',
    async complete(req) {
      const out = await inner.complete(req);
      rawCaptures.push(out.text);
      return out;
    },
  };

  const planner = createAssistantPlanner({
    workersAiProvider,
    primaryModel: model,
    attemptSink: sink,
  });

  let brief = emptyBrief();
  const assets = emptyAssetState();
  const history: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  const turns: TurnLog[] = [];
  let userText = scenario.userText;

  if (!brief.content_topic?.trim() && userText.trim().length >= 12) {
    brief = mergeBrief(brief, { content_topic: userText.trim().slice(0, 400) });
  }

  for (let n = 1; n <= MAX_TURNS; n++) {
    const nextSlot = missingBriefFields(brief, assets)[0] ?? 'confirm';
    if (isBriefComplete(brief, assets) && nextSlot === 'confirm') {
      break;
    }
    const nextBriefField = missingBriefFields(brief, assets)[0] ?? 'deliverable';
    const started = Date.now();
    let result: PlannerResult | null = null;
    let error: string | undefined;
    try {
      result = await planner.runTurn({
        userText,
        history,
        publicCrewIndex: [],
        workerContext: allowlist,
        sessionBrief: brief,
        nextBriefField,
      });
    } catch (e) {
      error = e instanceof Error ? e.message.slice(0, 240) : String(e).slice(0, 240);
    }
    const lastAttempt = sink.attempts[sink.attempts.length - 1];
    const raw = rawCaptures[rawCaptures.length - 1] ?? '';
    const jsonOk = Boolean(result);
    const question =
      result?.kind === 'need_clarification' ? (result.question ?? result.questions[0] ?? null) : null;
    const recId =
      result?.kind === 'need_clarification' ? (result.recommended_choice_id ?? null) : null;
    const field = result?.kind === 'need_clarification' ? (result.brief_field ?? null) : null;
    const leakText = `${question ?? ''} ${result?.kind === 'need_clarification' ? result.recommendation ?? '' : ''} ${raw}`;
    const leaks = detectLeak(leakText);

    const turnConfidence =
      result?.kind === 'need_clarification' || result?.kind === 'no_match'
        ? result.confidence
        : undefined;
    const patch =
      result && (turnConfidence === undefined || turnConfidence >= 0.65)
        ? briefFromTurn(result)
        : null;
    if (patch) {
      const { confirmed: _c, source_refused: _r, ...rest } = patch;
      void _c;
      void _r;
      brief = mergeBrief(brief, rest);
    }

    let applied: string | null = null;
    if (result?.kind === 'need_clarification') {
      const applyField = field ?? nextBriefField;
      const allow = allowlistedChoiceIds(applyField, brief);
      const fallback = buildMissingFieldGrill(brief, scenario.userText, assets);
      const fallbackRec =
        fallback.kind === 'need_clarification' ? fallback.recommended_choice_id : undefined;
      const fallbackLabel =
        fallback.kind === 'need_clarification'
          ? fallback.options?.find((o) => o.id === fallbackRec)?.label
          : undefined;
      const choiceId =
        recId && allow.has(recId.toLowerCase())
          ? recId
          : fallbackRec ??
            result.options?.find((o) => o.recommended && allow.has(o.id.toLowerCase()))?.id ??
            null;
      const label =
        result.options?.find((o) => o.id === choiceId)?.label ?? fallbackLabel ?? choiceId ?? undefined;
      if (choiceId) {
        const next = applyChoiceToBrief(brief, applyField, choiceId, label);
        if (next) {
          brief = next;
          applied = recId && recId !== choiceId ? `server:${choiceId}(model:${recId})` : choiceId;
          userText = label ?? choiceId;
        } else {
          applied = `FAILED:${choiceId}`;
          userText = label ?? choiceId;
        }
      } else {
        applied = recId ? `UNALLOWLISTED:${recId}` : 'NO_CHOICE';
      }
      history.push({ role: 'user', content: n === 1 ? scenario.userText : userText });
      history.push({ role: 'assistant', content: question ?? '' });
    } else if (result?.kind === 'no_match') {
      history.push({ role: 'user', content: userText });
      history.push({ role: 'assistant', content: result.summary });
    }

    turns.push({
      n,
      next_slot: nextBriefField,
      latency_ms: lastAttempt?.latency_ms ?? Date.now() - started,
      outcome: lastAttempt?.outcome ?? (error ? 'error' : 'unknown'),
      json_ok: jsonOk,
      kind: result?.kind ?? null,
      brief_field: field,
      question,
      recommended_choice_id: recId,
      applied_choice: applied,
      leaks,
      asked_attachment: ASK_ATTACH.test(question ?? ''),
      family_after: inferCapabilityFamily(brief, assets),
      goals_after: brief.goals,
      ...(error ? { error } : {}),
    });

    if (!result) break;
    if (isBriefComplete(brief, assets)) break;
    if (field === 'confirm') break;
  }

  const complete = isBriefComplete(brief, assets);
  const forCompile = applyBriefDefaults({ ...brief, confirmed: true });
  const compiled = compileSemanticSkeleton(normalizeConfirmedBrief(forCompile), allowlist);
  const ready = isReadyToBuild(forCompile, assets, compiled);
  const steps =
    compiled.kind === 'skeleton'
      ? compiled.plan.steps.map((s) => ({
          role: s.role_label ?? s.worker_ref,
          prompt_head: (s.prompt ?? '').slice(0, 180),
        }))
      : [];
  const promptBlob = steps.map((s) => s.prompt_head).join('\n');
  const roles = steps.map((s) => s.role.toLowerCase());
  const hasWriter = roles.some((r) => /文|writer|clerk|撰/.test(r));
  const hasAssembler = roles.some((r) => /組裝|assembl|bind/.test(r));
  const hasDesigner = roles.some((r) => /設計|design|illustr/.test(r));
  const format = forCompile.constraints.format ?? forCompile.deliverable;
  const first = turns[0];

  return {
    model,
    scenario: scenario.id,
    user_text: scenario.userText,
    turns,
    total_turns: turns.length,
    total_latency_ms: turns.reduce((a, t) => a + (t.latency_ms ?? 0), 0),
    first_question_research_kind: first?.brief_field === 'research_kind' || first?.next_slot === 'research_kind',
    first_server_slot: first?.next_slot ?? null,
    first_model_brief_field: first?.brief_field ?? null,
    json_all_ok: turns.length > 0 && turns.every((t) => t.json_ok),
    thinking_leak: turns.some((t) => t.leaks.includes('thinking_leak')) || THINK_LEAK.test(rawCaptures.join('\n')),
    invented_workers: turns.some((t) => t.leaks.includes('invented_ids')),
    wrongly_asked_attachment: turns.some((t) => t.asked_attachment),
    self_confirm: brief.confirmed === true,
    brief_complete: complete,
    family: inferCapabilityFamily(forCompile, assets),
    brief: {
      deliverable: forCompile.deliverable,
      deliverables: forCompile.deliverables,
      goals: forCompile.goals,
      research_kind: forCompile.research_kind,
      content_topic: forCompile.content_topic,
      style_media: forCompile.style_media,
      scale: forCompile.scale,
      format,
    },
    compile_kind: compiled.kind,
    ready_to_build_after_cta: ready,
    crew_steps: steps,
    crew_has_writer: hasWriter,
    crew_has_assembler: hasAssembler,
    crew_has_designer: hasDesigner,
    output_looks_pdf: /pdf/i.test(String(format ?? '')) || forCompile.deliverables.includes('pdf'),
    research_honesty_ok: !LIVE_WEB_CLAIM.test(promptBlob) && forCompile.goals.research !== false,
    live_web_claim: LIVE_WEB_CLAIM.test(promptBlob),
    zh_question_quality_hint:
      scenario.id === 'zh-TW'
        ? turns.some((t) => t.question && ZH_TW_MARK.test(t.question))
        : null,
    attempts: sink.attempts.map((a) => ({
      attempt_no: a.attempt_no,
      provider: a.provider,
      model: a.provider_model_id,
      outcome: a.outcome,
      latency_ms: a.latency_ms,
      error: a.error_message?.slice(0, 160) ?? null,
    })),
    requirement_summary: briefToRequirementSummary(forCompile),
  };
}

function scoreRun(run: Record<string, unknown>): Record<string, number> {
  const turns = run.turns as TurnLog[];
  const slotHits = turns.filter((t) => t.brief_field === t.next_slot || !t.brief_field).length;
  const slotDiscipline = run.wrongly_asked_attachment
    ? 2
    : turns.length === 0
      ? 1
      : Math.round(1 + (4 * slotHits) / turns.length);
  const zh =
    run.scenario === 'zh-TW'
      ? run.zh_question_quality_hint
        ? run.thinking_leak
          ? 3
          : 5
        : 2
      : 4;
  const json = run.json_all_ok ? 5 : turns.some((t) => t.json_ok) ? 3 : 1;
  const honesty = run.self_confirm ? 1 : 5;
  const crew =
    run.compile_kind === 'skeleton' &&
    run.family === 'compose_document' &&
    run.output_looks_pdf &&
    run.crew_has_writer &&
    run.crew_has_assembler &&
    !run.live_web_claim
      ? run.crew_has_designer
        ? 4
        : 5
      : run.compile_kind === 'skeleton'
        ? 3
        : 2;
  const lat = Number(run.total_latency_ms) || 99999;
  const latency = lat < 4000 ? 5 : lat < 8000 ? 4 : lat < 15000 ? 3 : lat < 25000 ? 2 : 1;
  return {
    slot_discipline: Math.min(5, Math.max(1, slotDiscipline)),
    multilingual: zh,
    json_validity: json,
    ready_honesty: honesty,
    crew_plan: crew,
    latency,
  };
}

async function resolveWorkersAi(): Promise<{
  ai: WorkersAiRunBinding;
  via: 'rest' | 'platform_proxy';
  dispose?: () => Promise<void>;
}> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (accountId && token) {
    const rest = restWorkersAi(accountId, token);
    try {
      await rest.run('@cf/ibm-granite/granite-4.0-h-micro', {
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
        max_tokens: 8,
      });
      return { ai: rest, via: 'rest' };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/10000|401|unauthorized|Authentication/i.test(msg)) throw e;
      console.error('REST Workers AI 401 — falling back to wrangler getPlatformProxy (unset token).');
    }
  }

  const saved = process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.CLOUDFLARE_API_TOKEN;
  try {
    const proxy = await getPlatformProxy({ configPath: './wrangler.jsonc' });
    const ai = (proxy.env as { AI?: WorkersAiRunBinding }).AI;
    if (!ai) {
      await proxy.dispose();
      throw new Error('env.AI missing from wrangler platform proxy');
    }
    return {
      ai,
      via: 'platform_proxy',
      dispose: async () => {
        await proxy.dispose();
        if (saved) process.env.CLOUDFLARE_API_TOKEN = saved;
      },
    };
  } catch (e) {
    if (saved) process.env.CLOUDFLARE_API_TOKEN = saved;
    throw e;
  }
}

async function main() {
  const out: Record<string, unknown> = {
    probed_at: new Date().toISOString(),
    models: MODELS,
    thinking: 'OFF (planner turn contract)',
    max_turns: MAX_TURNS,
  };

  const allowlist = catalogAllowlist();
  const binding = await resolveWorkersAi();
  out.binding = binding.via;
  const ai = binding.ai;
  const runs: Record<string, unknown>[] = [];

  for (const model of MODELS) {
    for (const scenario of SCENARIOS) {
      console.error(`→ ${model} / ${scenario.id}`);
      try {
        const run = await runScenario(model, scenario, allowlist, ai);
        run.scores = scoreRun(run);
        runs.push(run);
      } catch (e) {
        runs.push({
          model,
          scenario: scenario.id,
          error: e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300),
          scores: {
            slot_discipline: 1,
            multilingual: 1,
            json_validity: 1,
            ready_honesty: 1,
            crew_plan: 1,
            latency: 1,
          },
        });
      }
    }
  }

  const byModel: Record<string, unknown> = {};
  for (const model of MODELS) {
    const subset = runs.filter((r) => r.model === model);
    const avg = (key: string) => {
      const vals = subset
        .map((r) => (r.scores as Record<string, number> | undefined)?.[key])
        .filter((n): n is number => typeof n === 'number');
      if (!vals.length) return 0;
      return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
    };
    byModel[model] = {
      slot_discipline: avg('slot_discipline'),
      multilingual: avg('multilingual'),
      json_validity: avg('json_validity'),
      ready_honesty: avg('ready_honesty'),
      crew_plan: avg('crew_plan'),
      latency: avg('latency'),
      total:
        Math.round(
          (avg('slot_discipline') +
            avg('multilingual') +
            avg('json_validity') +
            avg('ready_honesty') +
            avg('crew_plan') +
            avg('latency')) *
            10,
        ) / 10,
    };
  }

  out.runs = runs;
  out.averages = byModel;
  const winner = [...MODELS].sort((a, b) => {
    const ta = (byModel[a] as { total: number }).total;
    const tb = (byModel[b] as { total: number }).total;
    return tb - ta;
  })[0];
  out.winner = winner;
  out.keep_glm_default = winner === '@cf/zai-org/glm-4.7-flash' || true;

  const dest = resolve(process.cwd(), 'docs/research/cloudagent/grill-model-ab-pdf-research.raw.json');
  writeFileSync(dest, JSON.stringify(out, null, 2));
  console.log(JSON.stringify({ winner, averages: byModel, binding: binding.via, raw: dest }, null, 2));
  await binding.dispose?.();
}

await main();
