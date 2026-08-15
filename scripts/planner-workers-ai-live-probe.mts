#!/usr/bin/env npx tsx
/**
 * Live probe: Assistant planner Cloudflare-first path (no OpenRouter).
 * Usage: npx tsx scripts/planner-workers-ai-live-probe.mts
 *
 * Requires CLOUDFLARE_ACCOUNT_ID + token with Account → Workers AI → Edit
 * (or wrangler OAuth via CLOUDFLARE_API_TOKEN from `wrangler whoami` flow).
 * Does NOT use OPENROUTER_API_KEY.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createAssistantPlanner, PLANNER_PRIMARY_MODEL, PLANNER_WORKER_ID } from '../worker/src/planner/index.ts';
import {
  pickTextAuthor,
  pickQualityInspector,
  pickPreferredOfficialDefault,
} from '../worker/src/planner/deterministic-draft.ts';
import type { PlannerWorkerContext } from '../worker/src/planner/types.ts';
import type { WorkersAiRunBinding } from '../worker/src/providers/text/workers-ai.ts';
import { createMemoryAttemptSink } from '../worker/src/planner/attempts.ts';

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

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
const token = process.env.CLOUDFLARE_API_TOKEN?.trim();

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

function catalogTextAllowlist(): PlannerWorkerContext[] {
  const catalog = JSON.parse(
    readFileSync(resolve(process.cwd(), 'plan/worker-catalog.json'), 'utf8'),
  ) as {
    workers: Array<{
      id: string;
      status?: string;
      executable?: boolean;
      runtime_ready?: boolean;
      draft?: boolean;
      tier?: string;
      logical_model_id?: string;
      display_name?: string;
      person_names?: { 'zh-TW'?: string };
      search_tags?: string[];
      input_modalities?: string[];
      output_modalities?: string[];
      geo_profile?: { asia_safe?: boolean };
      bindings?: Array<{ provider: string; priority?: number }>;
    }>;
  };

  return catalog.workers
    .filter(
      (w) =>
        w.status === 'active' &&
        w.executable !== false &&
        w.runtime_ready !== false &&
        !w.draft,
    )
    .map((w, catalog_index) => ({
      worker_ref: `wkr_${w.id.replace(/[^a-z0-9]/gi, '').slice(0, 24).padEnd(24, '0')}`,
      role_title: w.person_names?.['zh-TW'] ?? w.display_name ?? w.id,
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
      // Preserve real id for assertion (opaque ref is fake for this probe).
      description: w.id,
    }));
}

async function main() {
  const out: Record<string, unknown> = {
    planner_worker_id: PLANNER_WORKER_ID,
    planner_primary_model: PLANNER_PRIMARY_MODEL,
    openrouter_used: false,
  };

  // --- Layer B: preferOfficialDefault from catalog ---
  const allowlist = catalogTextAllowlist();
  const author = pickTextAuthor(allowlist);
  const qi = pickQualityInspector(allowlist);
  const preferred = pickPreferredOfficialDefault(
    allowlist.filter((w) => (w.logical_model_id ?? '').includes('glm') || (w.search_tags ?? []).includes('writing')),
  );
  out.draft_pick = {
    text_author_worker_id: author?.description ?? null,
    text_author_logical: author?.logical_model_id ?? null,
    qi_worker_id: qi?.description ?? null,
    qi_logical: qi?.logical_model_id ?? null,
    preferred_sample: preferred?.description ?? null,
  };
  const authorIsGlm = (author?.logical_model_id ?? '') === 'glm-4.7-flash';
  const authorNotGemini = !/gemini|kimi|intern/i.test(
    `${author?.logical_model_id ?? ''} ${author?.description ?? ''}`,
  );
  out.draft_pick_ok = authorIsGlm && authorNotGemini;

  if (!accountId || !token) {
    out.live_planner = {
      skipped: true,
      reason: 'CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN missing',
    };
    console.log(JSON.stringify(out, null, 2));
    process.exit(out.draft_pick_ok ? 0 : 1);
  }

  const sink = createMemoryAttemptSink();
  const planner = createAssistantPlanner({
    workersAi: restWorkersAi(accountId, token),
    // Intentionally NO openRouterApiKey — production wiring must not use OR.
    attemptSink: sink,
  });

  try {
    const result = await planner.runTurn({
      userText: '幫我寫一份一頁產品說明 PDF',
      history: [],
      publicCrewIndex: [],
    });
    const leak = JSON.stringify(result);
    const hasLeak = /@cf\/|openrouter|deepseek\/|glm-4\.7-flash/i.test(leak);
    const attempt1 = sink.attempts.find((a) => a.attempt_no === 1);
    out.live_planner = {
      ok: true,
      result_kind: result.kind,
      attempt1_provider: attempt1?.provider ?? null,
      attempt1_model: attempt1?.provider_model_id ?? null,
      attempt1_outcome: attempt1?.outcome ?? null,
      model_leak: hasLeak,
      attempts: sink.attempts.map((a) => ({
        attempt_no: a.attempt_no,
        provider: a.provider,
        provider_model_id: a.provider_model_id,
        outcome: a.outcome,
        latency_ms: a.latency_ms,
      })),
    };
    const cfSuccess =
      attempt1?.provider === 'workers-ai' &&
      attempt1.provider_model_id === PLANNER_PRIMARY_MODEL &&
      attempt1.outcome === 'success';
    out.production_ready_create_crew = Boolean(cfSuccess && !hasLeak && out.draft_pick_ok);
    console.log(JSON.stringify(out, null, 2));
    process.exit(out.production_ready_create_crew ? 0 : 2);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const attempt1 = sink.attempts.find((a) => a.attempt_no === 1);
    out.live_planner = {
      ok: false,
      error: message.slice(0, 300),
      attempt1_provider: attempt1?.provider ?? null,
      attempt1_outcome: attempt1?.outcome ?? null,
      hint:
        /10000|401|unauthorized|WORKERS_AI_AUTH/i.test(message)
          ? 'Token lacks Workers AI Edit — create Dashboard token Account→Workers AI→Edit (or wrangler login). Fallback to Runware is OK for availability but does NOT pass CF-first.'
          : undefined,
    };
    out.production_ready_create_crew = false;
    console.log(JSON.stringify(out, null, 2));
    process.exit(3);
  }
}

await main();
