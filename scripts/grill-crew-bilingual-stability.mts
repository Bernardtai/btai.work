#!/usr/bin/env npx tsx
/**
 * Bilingual crew-generation stability: server token lock + simulated grill + compile.
 * Optional live glm-4.7-flash phrasing via wrangler env.AI (skipped on 401 / no binding).
 *
 * Usage: npx tsx scripts/grill-crew-bilingual-stability.mts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import {
  applyChoiceToBrief,
  emptyBrief,
  inferCapabilityFamily,
  isReadyToBuild,
  mergeBrief,
  missingBriefFields,
  normalizeConfirmedBrief,
} from '../worker/src/planner/session-brief.ts';
import {
  isCropConvertOnly,
  workerBudgetFor,
  type BriefAssetState,
  type CrewRole,
} from '../worker/src/planner/capability-family.ts';
import { lockGoalsFromText } from '../worker/src/planner/lock-goals-from-text.ts';
import { compileSemanticSkeleton } from '../worker/src/planner/modality-compiler.ts';
import { buildMissingFieldGrill } from '../worker/src/planner/grill-clarify.ts';
import { accelerateOfficialCrewFromIntent } from '../worker/src/planner/official-crew-acceleration.ts';
import { sessionBriefToIntentBrief } from '../worker/src/planner/intent-brief.ts';
import { createAssistantPlanner } from '../worker/src/planner/openrouter-planner.ts';
import { createMemoryAttemptSink } from '../worker/src/planner/attempts.ts';
import { createWorkersAiTextProvider } from '../worker/src/providers/text/workers-ai.ts';
import type { WorkersAiRunBinding } from '../worker/src/providers/text/workers-ai.ts';
import type { PlannerWorkerContext } from '../worker/src/planner/types.ts';
import type { SessionBrief } from '../worker/src/planner/session-brief.ts';

const N = 3;
const GLM = '@cf/zai-org/glm-4.7-flash';
const TOPIC = 'Taipei EV charging';

type IntentId = 'R' | 'S';
type LocaleId = 'zh' | 'en';

type CaseSpec = {
  id: string;
  intent: IntentId;
  locale: LocaleId;
  userText: string;
  assets: BriefAssetState;
};

const CASES: CaseSpec[] = [
  {
    id: 'R-zh',
    intent: 'R',
    locale: 'zh',
    userText: '幫我做研究並做成 PDF',
    assets: { ready_image: false, ready_video: false, ready_document: false },
  },
  {
    id: 'R-en',
    intent: 'R',
    locale: 'en',
    userText: 'create a research and result as pdf',
    assets: { ready_image: false, ready_video: false, ready_document: false },
  },
  {
    id: 'S-zh',
    intent: 'S',
    locale: 'zh',
    userText: '把我的圖改成 16:9 jpg',
    assets: { ready_image: true, ready_video: false, ready_document: false },
  },
  {
    id: 'S-en',
    intent: 'S',
    locale: 'en',
    userText: 'Convert my image to 16:9 jpg',
    assets: { ready_image: true, ready_video: false, ready_document: false },
  },
];

type Assertion = {
  id: string;
  pass: boolean;
  detail: string;
};

type RepeatResult = {
  repeat: number;
  family: string | null;
  roles: CrewRole[];
  output_mime: string;
  step_count: number;
  step_outputs: string[];
  compile_kind: string;
  asked_research_kind: boolean;
  asked_illustration: boolean;
  ready_before_cta: boolean;
  ready_after_cta: boolean;
  official_crew_id: string | null;
  document_locked: boolean;
  lock_survives_glm_unset: boolean;
  writer_only_markdown: boolean;
  has_assembler: boolean;
  has_converter: boolean;
  slots_before_fill: string[];
};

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

function fillBrief(spec: CaseSpec, locked: SessionBrief): {
  brief: SessionBrief;
  asked_research_kind: boolean;
  asked_illustration: boolean;
  slots_before_fill: string[];
} {
  const slots_before_fill = missingBriefFields(locked, spec.assets);
  let brief = locked;
  let asked_research_kind = false;
  let asked_illustration = false;
  const seen = new Set<string>();

  for (let i = 0; i < 8; i++) {
    const missing = missingBriefFields(brief, spec.assets);
    if (missing.length === 0) break;
    const field = missing[0]!;
    if (seen.has(field)) break;
    seen.add(field);
    if (field === 'research_kind') asked_research_kind = true;
    if (field === 'style_media') asked_illustration = true;

    if (field === 'content_topic') {
      brief = mergeBrief(brief, { content_topic: TOPIC });
      continue;
    }
    if (field === 'source_asset' && spec.assets.ready_image) {
      break;
    }

    const grill = buildMissingFieldGrill(brief, spec.userText, spec.assets);
    const rec =
      grill.kind === 'need_clarification' ? grill.recommended_choice_id : undefined;
    const label =
      grill.kind === 'need_clarification'
        ? grill.options?.find((o) => o.id === rec)?.label
        : undefined;
    const choiceId =
      spec.intent === 'R' && field === 'research_kind'
        ? 'market'
        : spec.intent === 'R' && field === 'style_media'
          ? 'text-only'
          : spec.intent === 'R' && field === 'scale'
            ? 'medium'
            : rec;
    if (!choiceId) break;
    const next = applyChoiceToBrief(brief, field, choiceId, label);
    if (!next) break;
    brief = next;
  }

  return { brief, asked_research_kind, asked_illustration, slots_before_fill };
}

function runServerRepeat(
  spec: CaseSpec,
  allowlist: PlannerWorkerContext[],
  repeat: number,
): RepeatResult {
  const locked = lockGoalsFromText(emptyBrief(), spec.userText, spec.assets);
  const unset = mergeBrief(locked, {
    goals: { ...locked.goals, document: false },
    deliverable: 'markdown',
    deliverables: ['markdown'],
    constraints: { ...locked.constraints, format: 'markdown' },
  });
  const lock_survives_glm_unset = spec.intent === 'R' ? unset.goals.document === true : true;

  const filled = fillBrief(spec, locked);
  const family = inferCapabilityFamily(filled.brief, spec.assets);
  const budget = family
    ? workerBudgetFor(family, filled.brief, spec.assets)
    : { roles: [] as CrewRole[], output_mime: '', min: 0, max: 0, family: 'compose_text' as const };

  const ready_before_cta = isReadyToBuild(filled.brief, spec.assets, {
    kind: 'skeleton',
    plan: { title: 't', description: 'd', steps: [{ expected_output: 'pdf' }] },
  });

  const confirmed = { ...filled.brief, confirmed: true };
  const compiled = compileSemanticSkeleton(normalizeConfirmedBrief(confirmed), allowlist);
  const ready_after_cta = isReadyToBuild(confirmed, spec.assets, compiled);

  const steps = compiled.kind === 'skeleton' ? compiled.plan.steps : [];
  const step_outputs = steps.map((s) => (s.expected_output ?? '').toLowerCase());
  const has_assembler = step_outputs.some((o) => ['pdf', 'docx', 'xlsx', 'pptx'].includes(o));
  const has_converter = steps.some((s) =>
    /convert|轉檔|转档|image_converter/i.test(`${s.role_label ?? ''} ${s.worker_ref ?? ''}`),
  );
  const writer_only_markdown =
    compiled.kind === 'skeleton' &&
    steps.length === 1 &&
    step_outputs[0] === 'text' &&
    !has_assembler;

  const intent = sessionBriefToIntentBrief(confirmed, {
    goal: spec.userText,
    ...(spec.assets.ready_image
      ? { input_artifacts: [{ kind: 'asset' as const, mime: 'image/jpeg' }] }
      : {}),
  });
  const accel = accelerateOfficialCrewFromIntent(intent);

  return {
    repeat,
    family,
    roles: budget.roles,
    output_mime: budget.output_mime,
    step_count: steps.length,
    step_outputs,
    compile_kind: compiled.kind,
    asked_research_kind: filled.asked_research_kind,
    asked_illustration: filled.asked_illustration,
    ready_before_cta,
    ready_after_cta,
    official_crew_id: accel.hint?.crew_id ?? null,
    document_locked: filled.brief.goals.document,
    lock_survives_glm_unset,
    writer_only_markdown,
    has_assembler,
    has_converter,
    slots_before_fill: filled.slots_before_fill,
  };
}

function fingerprint(r: RepeatResult): string {
  return JSON.stringify({
    family: r.family,
    roles: r.roles,
    output_mime: r.output_mime,
    step_count: r.step_count,
    step_outputs: r.step_outputs,
    compile_kind: r.compile_kind,
  });
}

function assertCase(spec: CaseSpec, repeats: RepeatResult[]): Assertion[] {
  const first = repeats[0]!;
  const out: Assertion[] = [];
  const same = repeats.every((r) => fingerprint(r) === fingerprint(first));
  out.push({
    id: `${spec.id}.stable_across_repeats`,
    pass: same,
    detail: same ? `N=${repeats.length} identical topology` : 'repeats diverged',
  });

  if (spec.intent === 'R') {
    out.push({
      id: `${spec.id}.family_compose_document`,
      pass: first.family === 'compose_document',
      detail: `family=${first.family}`,
    });
    out.push({
      id: `${spec.id}.roles_researcher_writer_assembler`,
      pass:
        JSON.stringify(first.roles) === JSON.stringify(['researcher', 'writer', 'assembler']),
      detail: `roles=${first.roles.join(',')}`,
    });
    out.push({
      id: `${spec.id}.mime_pdf`,
      pass: first.output_mime === 'application/pdf',
      detail: `mime=${first.output_mime}`,
    });
    out.push({
      id: `${spec.id}.not_text_ready_early`,
      pass: first.ready_before_cta === false,
      detail: `ready_before_cta=${first.ready_before_cta}`,
    });
    out.push({
      id: `${spec.id}.asked_research_kind`,
      pass: first.asked_research_kind,
      detail: `slots=${first.slots_before_fill.join(',')}`,
    });
    out.push({
      id: `${spec.id}.has_assembler_not_writer_only`,
      pass: first.has_assembler && !first.writer_only_markdown && first.step_count === 3,
      detail: `steps=${first.step_count} assembler=${first.has_assembler} writer_only=${first.writer_only_markdown}`,
    });
    out.push({
      id: `${spec.id}.document_lock_survives_unset`,
      pass: first.document_locked && first.lock_survives_glm_unset,
      detail: `document=${first.document_locked} survives=${first.lock_survives_glm_unset}`,
    });
    out.push({
      id: `${spec.id}.not_official_research_brief`,
      pass: first.official_crew_id !== 'official.research-brief',
      detail: `official=${first.official_crew_id}`,
    });
    out.push({
      id: `${spec.id}.compile_skeleton`,
      pass: first.compile_kind === 'skeleton' && first.ready_after_cta,
      detail: `kind=${first.compile_kind} ready_after=${first.ready_after_cta}`,
    });
  } else {
    out.push({
      id: `${spec.id}.family_transform_still`,
      pass: first.family === 'transform_still',
      detail: `family=${first.family}`,
    });
    out.push({
      id: `${spec.id}.exactly_one_converter`,
      pass:
        first.roles.length === 1 &&
        first.roles[0] === 'image_converter' &&
        first.step_count === 1 &&
        first.has_converter,
      detail: `roles=${first.roles.join(',')} steps=${first.step_count} converter=${first.has_converter}`,
    });
    out.push({
      id: `${spec.id}.mime_jpeg`,
      pass: first.output_mime === 'image/jpeg',
      detail: `mime=${first.output_mime}`,
    });
    out.push({
      id: `${spec.id}.no_research_kind`,
      pass: !first.asked_research_kind && !first.slots_before_fill.includes('research_kind'),
      detail: `asked=${first.asked_research_kind} slots=${first.slots_before_fill.join(',')}`,
    });
    out.push({
      id: `${spec.id}.not_photo_restyle`,
      pass: first.official_crew_id !== 'official.photo-restyle-size-pack',
      detail: `official=${first.official_crew_id}`,
    });
    out.push({
      id: `${spec.id}.not_text_ready_early`,
      pass: first.ready_before_cta === false,
      detail: `ready_before_cta=${first.ready_before_cta}`,
    });
  }
  return out;
}

function assertPair(zh: RepeatResult, en: RepeatResult, intent: IntentId): Assertion[] {
  const sameFamily = zh.family === en.family;
  const sameRoles = JSON.stringify(zh.roles) === JSON.stringify(en.roles);
  const sameMime = zh.output_mime === en.output_mime;
  const sameSteps = zh.step_count === en.step_count;
  return [
    {
      id: `${intent}.zh_eq_en_family`,
      pass: sameFamily,
      detail: `zh=${zh.family} en=${en.family}`,
    },
    {
      id: `${intent}.zh_eq_en_roles`,
      pass: sameRoles,
      detail: `zh=${zh.roles.join(',')} en=${en.roles.join(',')}`,
    },
    {
      id: `${intent}.zh_eq_en_mime`,
      pass: sameMime,
      detail: `zh=${zh.output_mime} en=${en.output_mime}`,
    },
    {
      id: `${intent}.zh_eq_en_step_count`,
      pass: sameSteps,
      detail: `zh=${zh.step_count} en=${en.step_count}`,
    },
  ];
}

async function tryLiveGlm(): Promise<
  | { ok: true; ai: WorkersAiRunBinding; via: string; dispose?: () => Promise<void> }
  | { ok: false; reason: string }
> {
  const saved = process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.CLOUDFLARE_API_TOKEN;
  try {
    const proxy = await getPlatformProxy({ configPath: './wrangler.jsonc' });
    const ai = (proxy.env as { AI?: WorkersAiRunBinding }).AI;
    if (!ai) {
      await proxy.dispose();
      if (saved) process.env.CLOUDFLARE_API_TOKEN = saved;
      return { ok: false, reason: 'env.AI missing from wrangler platform proxy' };
    }
    await ai.run(GLM, {
      messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      max_tokens: 8,
    });
    return {
      ok: true,
      ai,
      via: 'platform_proxy',
      dispose: async () => {
        await proxy.dispose();
        if (saved) process.env.CLOUDFLARE_API_TOKEN = saved;
      },
    };
  } catch (e) {
    if (saved) process.env.CLOUDFLARE_API_TOKEN = saved;
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, reason: msg.slice(0, 240) };
  }
}

async function livePhraseSlot(
  ai: WorkersAiRunBinding,
  spec: CaseSpec,
  allowlist: PlannerWorkerContext[],
): Promise<{ ok: boolean; next_slot: string; model_field: string | null; error?: string }> {
  const locked = lockGoalsFromText(emptyBrief(), spec.userText, spec.assets);
  const next_slot = missingBriefFields(locked, spec.assets)[0] ?? 'confirm';
  if (next_slot === 'confirm') {
    return { ok: true, next_slot, model_field: 'skipped_slots_full' };
  }
  const sink = createMemoryAttemptSink();
  const planner = createAssistantPlanner({
    workersAiProvider: createWorkersAiTextProvider({ ai }),
    primaryModel: GLM,
    attemptSink: sink,
  });
  try {
    const result = await planner.runTurn({
      userText: spec.userText,
      history: [],
      publicCrewIndex: [],
      workerContext: allowlist,
      sessionBrief: locked,
      nextBriefField: next_slot === 'confirm' ? 'deliverable' : next_slot,
    });
    const model_field =
      result.kind === 'need_clarification' ? (result.brief_field ?? null) : result.kind;
    return { ok: true, next_slot, model_field };
  } catch (e) {
    return {
      ok: false,
      next_slot,
      model_field: null,
      error: e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200),
    };
  }
}

function mdEscape(s: string): string {
  return s.replace(/\|/g, '\\|');
}

function renderMarkdown(report: Record<string, unknown>): string {
  const assertions = report.assertions as Assertion[];
  const passed = assertions.filter((a) => a.pass).length;
  const failed = assertions.filter((a) => !a.pass).length;
  const cases = report.cases as Array<{
    id: string;
    intent: string;
    locale: string;
    userText: string;
    repeats: RepeatResult[];
  }>;
  const live = report.live as { status: string; reason?: string; turns?: unknown[] };

  const lines: string[] = [
    '# Grill 雙語 Crew 生成穩定性',
    '',
    `> 探測時間：${report.probed_at}`,
    `> 通路：Cloudflare planner only（\`${GLM}\`）。拓撲 0 LLM；live 措辭可選。`,
    `> 重複：N=${N}`,
    '',
    '## 總覽',
    '',
    `| 項 | 值 |`,
    `|---|---|`,
    `| 結果 | **${report.overall === 'pass' ? 'PASS' : 'FAIL'}** |`,
    `| 斷言通過 | ${passed} / ${assertions.length} |`,
    `| 斷言失敗 | ${failed} |`,
    `| Live glm | ${live.status}${live.reason ? ` — ${mdEscape(live.reason)}` : ''} |`,
    '',
    '## 個案拓撲',
    '',
    '| id | family | roles | mime | steps | compile | official |',
    '|---|---|---|---|---|---|---|',
  ];

  for (const c of cases) {
    const r = c.repeats[0]!;
    lines.push(
      `| ${c.id} | ${r.family} | ${r.roles.join('→')} | ${r.output_mime} | ${r.step_count} | ${r.compile_kind} | ${r.official_crew_id ?? '—'} |`,
    );
  }

  lines.push('', '## 斷言', '', '| id | pass | detail |', '|---|---|---|');
  for (const a of assertions) {
    lines.push(`| \`${a.id}\` | ${a.pass ? 'PASS' : 'FAIL'} | ${mdEscape(a.detail)} |`);
  }

  lines.push('', '## 重複指紋', '');
  for (const c of cases) {
    const fps = [...new Set(c.repeats.map((r) => fingerprint(r)))];
    lines.push(`- **${c.id}**（${c.userText}）：${fps.length === 1 ? '穩定' : 'flaky'} · ${fps.length} unique fingerprint(s)`);
  }

  if (live.turns && Array.isArray(live.turns) && live.turns.length) {
    lines.push('', '## Live glm 措辭（不計拓撲）', '');
    for (const t of live.turns as Array<Record<string, unknown>>) {
      lines.push(`- ${t.case_id}: server_slot=${t.next_slot} model_field=${t.model_field} ok=${t.ok}`);
    }
  }

  lines.push(
    '',
    '## 方法',
    '',
    '1. `lockGoalsFromText`（TS token lock）',
    '2. `missingBriefSlots` + `buildMissingFieldGrill` 推薦選項（研究線：market / Taipei EV charging / text-only / medium）',
    '3. CTA 前 `isReadyToBuild` 必須 false；confirm 後 `compileSemanticSkeleton`',
    '4. `workerBudgetFor.roles` 為語言無關角色序',
    '5. 每案重複 3 次；指紋不同 → flaky',
    '',
  );
  return lines.join('\n');
}

async function main() {
  const allowlist = catalogAllowlist();
  const cases: Array<{
    id: string;
    intent: IntentId;
    locale: LocaleId;
    userText: string;
    repeats: RepeatResult[];
  }> = [];

  for (const spec of CASES) {
    const repeats: RepeatResult[] = [];
    for (let i = 1; i <= N; i++) {
      repeats.push(runServerRepeat(spec, allowlist, i));
    }
    cases.push({
      id: spec.id,
      intent: spec.intent,
      locale: spec.locale,
      userText: spec.userText,
      repeats,
    });
    const r = repeats[0]!;
    console.error(
      `→ ${spec.id} family=${r.family} roles=${r.roles.join(',')} mime=${r.output_mime} steps=${r.step_count}`,
    );
  }

  const assertions: Assertion[] = [];
  for (const spec of CASES) {
    const row = cases.find((c) => c.id === spec.id)!;
    assertions.push(...assertCase(spec, row.repeats));
  }
  const rZh = cases.find((c) => c.id === 'R-zh')!.repeats[0]!;
  const rEn = cases.find((c) => c.id === 'R-en')!.repeats[0]!;
  const sZh = cases.find((c) => c.id === 'S-zh')!.repeats[0]!;
  const sEn = cases.find((c) => c.id === 'S-en')!.repeats[0]!;
  assertions.push(...assertPair(rZh, rEn, 'R'));
  assertions.push(...assertPair(sZh, sEn, 'S'));

  let live: Record<string, unknown> = { status: 'skipped', reason: 'not attempted' };
  const liveBinding = await tryLiveGlm();
  if (!liveBinding.ok) {
    live = { status: 'skipped', reason: liveBinding.reason };
    console.error(`live glm skipped: ${liveBinding.reason}`);
  } else {
    const turns = [];
    for (const spec of CASES) {
      const t = await livePhraseSlot(liveBinding.ai, spec, allowlist);
      turns.push({ case_id: spec.id, ...t });
      console.error(`live ${spec.id} slot=${t.next_slot} model=${t.model_field} ok=${t.ok}`);
    }
    live = { status: turns.every((t) => t.ok) ? 'ok' : 'error', via: liveBinding.via, turns };
    await liveBinding.dispose?.();
  }

  const overall = assertions.every((a) => a.pass) ? 'pass' : 'fail';
  const report = {
    probed_at: new Date().toISOString(),
    planner_model: GLM,
    n: N,
    overall,
    live,
    cases,
    assertions,
    passed: assertions.filter((a) => a.pass).length,
    failed: assertions.filter((a) => !a.pass).length,
  };

  const jsonPath = resolve(process.cwd(), 'docs/research/cloudagent/grill-crew-bilingual-stability.json');
  const mdPath = resolve(process.cwd(), 'docs/research/cloudagent/grill-crew-bilingual-stability.md');
  writeFileSync(jsonPath, JSON.stringify(report, null, 2));
  writeFileSync(mdPath, renderMarkdown(report));
  console.log(
    JSON.stringify(
      {
        overall,
        passed: report.passed,
        failed: report.failed,
        live: live.status,
        json: jsonPath,
        md: mdPath,
      },
      null,
      2,
    ),
  );
  if (overall !== 'pass') process.exitCode = 1;
}

await main();
