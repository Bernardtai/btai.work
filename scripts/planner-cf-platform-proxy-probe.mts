#!/usr/bin/env npx tsx
/**
 * Live probe via wrangler getPlatformProxy (uses local ai binding / OAuth).
 * Usage: env -u CLOUDFLARE_API_TOKEN npx tsx scripts/planner-cf-platform-proxy-probe.mts
 */
import { getPlatformProxy } from 'wrangler';
import {
  createAssistantPlanner,
  PLANNER_PRIMARY_MODEL,
  PLANNER_WORKER_ID,
} from '../worker/src/planner/index.ts';
import { createMemoryAttemptSink } from '../worker/src/planner/attempts.ts';
import {
  pickTextAuthor,
  pickQualityInspector,
} from '../worker/src/planner/deterministic-draft.ts';
import type { PlannerWorkerContext } from '../worker/src/planner/types.ts';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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
      description: w.id,
    }));
}

const allowlist = catalogTextAllowlist();
const author = pickTextAuthor(allowlist);
const qi = pickQualityInspector(allowlist);
const draftOk =
  author?.logical_model_id === 'glm-4.7-flash' &&
  qi?.logical_model_id === 'glm-4.7-flash';

const proxy = await getPlatformProxy({ configPath: './wrangler.jsonc' });
const ai = (proxy.env as { AI?: { run: Function } }).AI;
if (!ai) {
  console.log(
    JSON.stringify({
      ok: false,
      error: 'env.AI missing from platform proxy',
      draft_ok: draftOk,
      planner_worker_id: PLANNER_WORKER_ID,
    }),
  );
  await proxy.dispose();
  process.exit(1);
}

const sink = createMemoryAttemptSink();
const planner = createAssistantPlanner({
  workersAi: ai as never,
  attemptSink: sink,
});

try {
  const result = await planner.runTurn({
    userText: '幫我寫一份一頁產品說明 PDF',
    history: [],
    publicCrewIndex: [],
  });
  const attempt1 = sink.attempts.find((a) => a.attempt_no === 1);
  const leak = /@cf\/|openrouter|deepseek\//i.test(JSON.stringify(result));
  const cfFirstPass =
    attempt1?.provider === 'workers-ai' &&
    attempt1.provider_model_id === PLANNER_PRIMARY_MODEL &&
    attempt1.outcome === 'success' &&
    !leak &&
    draftOk;
  console.log(
    JSON.stringify(
      {
        ok: true,
        planner_worker_id: PLANNER_WORKER_ID,
        result_kind: result.kind,
        draft_pick: {
          author: author?.description,
          author_logical: author?.logical_model_id,
          qi: qi?.description,
          qi_logical: qi?.logical_model_id,
        },
        attempt1_provider: attempt1?.provider,
        attempt1_model: attempt1?.provider_model_id,
        attempt1_outcome: attempt1?.outcome,
        model_leak: leak,
        production_ready_create_crew: cfFirstPass,
        attempts: sink.attempts.map((a) => ({
          n: a.attempt_no,
          provider: a.provider,
          model: a.provider_model_id,
          outcome: a.outcome,
          ms: a.latency_ms,
        })),
      },
      null,
      2,
    ),
  );
  await proxy.dispose();
  process.exit(cfFirstPass ? 0 : 2);
} catch (e) {
  console.log(
    JSON.stringify(
      {
        ok: false,
        error: e instanceof Error ? e.message : String(e),
        draft_ok: draftOk,
        attempts: sink.attempts.map((a) => ({
          n: a.attempt_no,
          provider: a.provider,
          outcome: a.outcome,
          err: a.error_message?.slice(0, 120),
        })),
      },
      null,
      2,
    ),
  );
  await proxy.dispose();
  process.exit(3);
}
