#!/usr/bin/env npx tsx
/**
 * Orchestration repair — authenticated local smoke (dedicated test account).
 *
 * Default: in-process production-route harness (app + D1 test DB + mocked providers).
 * Optional: --live-http hits wrangler :8787 after seeding a session into local D1.
 *
 * Never prints session tokens or API keys.
 *
 *   npx tsx scripts/orchestration-smoke.mts
 *   npx tsx scripts/orchestration-smoke.mts --live-http
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../worker/src/app.ts';
import { createMyCrew } from '../worker/src/crews/service.ts';
import { opaqueWorkerRef } from '../worker/src/catalog/projection.ts';
import {
  createMockProviderRegistry,
  resetProviderRegistry,
  setProviderRegistry,
} from '../worker/src/providers/registry.ts';
import { processTaskQueueMessage } from '../worker/src/queue/consumer.ts';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../worker/src/queue/inline.ts';
import { createQuote } from '../worker/src/quotes/service.ts';
import {
  createTaskFromQuote,
  getTask,
  replanRemainingFromFailedTask,
} from '../worker/src/tasks/service.ts';
import {
  createTestDatabase,
  createTestEnv,
  seedAuthSession,
} from '../worker/src/test/sqlite-db.ts';
import { encodePngRgba } from '../worker/src/skills/handlers/png-fit.ts';
import { classifyChangeScope, earliestRebuildStep } from '../worker/src/chats/run-context.ts';
import {
  applyChoiceToBrief,
  emptyBrief,
  extractBriefFromUserText,
  serializeSessionBrief,
} from '../worker/src/planner/session-brief.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const liveHttp = args.has('--live-http');
const SMOKE_USER = 'smoke-orchestration-user';
const SMOKE_EMAIL = 'smoke-orchestration@local.test';

type StepResult = { name: string; ok: boolean; detail: string };

function loadDevVar(name: string): string | undefined {
  if (process.env[name]?.trim()) return process.env[name]!.trim();
  for (const file of ['.dev.vars', '.env'] as const) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq < 0) continue;
      if (t.slice(0, eq).trim() !== name) continue;
      let v = t.slice(eq + 1).trim();
      if (
        (v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'"))
      ) {
        v = v.slice(1, -1);
      }
      if (v) return v;
    }
  }
  return undefined;
}

async function waitTerminal(
  env: Parameters<typeof getTask>[0] extends infer _D
    ? Awaited<ReturnType<typeof createTestEnv>>
    : never,
  userId: string,
  taskId: string,
  maxMs = 30_000,
) {
  const started = Date.now();
  while (Date.now() - started < maxMs) {
    const t = await getTask(env.DB, userId, taskId);
    if (t && (t.status === 'succeeded' || t.status === 'failed' || t.status === 'cancelled')) {
      return t;
    }
    await getInlineTaskQueue().drain();
    await new Promise((r) => setTimeout(r, 50));
  }
  return getTask(env.DB, userId, taskId);
}

async function runHarness(): Promise<StepResult[]> {
  const results: StepResult[] = [];
  resetProviderRegistry();
  setProviderRegistry(createMockProviderRegistry());
  resetInlineTaskQueue();
  const db = await createTestDatabase(true);
  // Ensure dedicated smoke user exists (in addition to test-user-1).
  const now = new Date().toISOString();
  try {
    await db
      .prepare(
        `INSERT INTO users (id, email, display_name, role, status, created_at, updated_at)
         VALUES (?, ?, 'Orchestration Smoke', 'user', 'active', ?, ?)`,
      )
      .bind(SMOKE_USER, SMOKE_EMAIL, now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO studio_profiles (user_id, locale, timezone, revision, created_at, updated_at)
         VALUES (?, 'zh-TW', 'Asia/Taipei', 1, ?, ?)`,
      )
      .bind(SMOKE_USER, now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
         VALUES (?, 500000, 0, 1, ?)`,
      )
      .bind(SMOKE_USER, now)
      .run();
  } catch {
    // may already exist when re-run against shared fixture — ignore
  }

  const env = createTestEnv(db, {
    RUNWARE_API_KEY: 'test-runware-key',
    OPENROUTER_API_KEY: undefined,
    AUTH_SESSION_SECRET: loadDevVar('AUTH_SESSION_SECRET') || 'test-auth-session-secret',
  });
  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, env);
  });
  const auth = await seedAuthSession(db, env, SMOKE_USER);
  const cookie = auth.cookie;

  // 1) BriefV2 multi-goal + choice_id
  let brief = extractBriefFromUserText(
    '請做螢光蛙研究報告，含插圖，輸出圖文 PDF',
    emptyBrief(),
  );
  brief = applyChoiceToBrief(brief, 'deliverable', 'illustrated-pdf', '圖文 PDF')!;
  brief = applyChoiceToBrief(brief, 'scale', 'medium', '中')!;
  brief = { ...brief, confirmed: true };
  results.push({
    name: 'brief_v2_multi_goal',
    ok: Boolean(brief.goals.document && brief.goals.image && brief.goals.text),
    detail: `goals=${JSON.stringify(brief.goals)} deliverable=${brief.deliverable}`,
  });

  // 2) Chat API path (deterministic Grill — no provider keys)
  const createRes = await app.request(
    '/v1/chats',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ message: '螢光蛙研究，含插圖，圖文 PDF' }),
    },
    env,
  );
  const createBody = (await createRes.json()) as {
    data?: { id: string; brief?: { version?: number } };
  };
  results.push({
    name: 'chat_create',
    ok: createRes.status === 201 && Boolean(createBody.data?.id),
    detail: `status=${createRes.status} session=${createBody.data?.id ?? 'none'}`,
  });
  const sessionId = createBody.data?.id;
  if (!sessionId) return results;

  const choiceRes = await app.request(
    `/v1/chats/${sessionId}/messages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        content: '約五頁，技術分析，含插圖',
      }),
    },
    env,
  );
  let choiceOk = choiceRes.status === 201;
  let choiceDetail = `status=${choiceRes.status}`;
  if (choiceOk) {
    const detail = await app.request(`/v1/chats/${sessionId}`, { headers: { Cookie: cookie } }, env);
    const detailBody = (await detail.json()) as {
      data?: { brief?: { version?: number; goals?: Record<string, boolean> }; messages?: Array<{ planner_result?: { brief_field?: string } }> };
    };
    const lastAssistant = [...(detailBody.data?.messages ?? [])]
      .reverse()
      .find((m) => m.planner_result);
    const field = lastAssistant?.planner_result?.brief_field ?? 'deliverable';
    const choice2 = await app.request(
      `/v1/chats/${sessionId}/messages`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          content: field === 'confirm' ? '確認' : '圖文 PDF',
          choice_id: field === 'confirm' ? 'confirm' : field === 'scale' ? 'medium' : 'illustrated-pdf',
          choice_label: field === 'confirm' ? '確認' : '圖文 PDF',
        }),
      },
      env,
    );
    choiceOk = choice2.status === 201;
    choiceDetail = `status=${choice2.status} field=${field} brief_v=${detailBody.data?.brief?.version}`;
  }
  results.push({
    name: 'chat_choice_id',
    ok: choiceOk,
    detail: choiceDetail,
  });

  // Persist confirmed brief + confirm message
  await app.request(
    `/v1/chats/${sessionId}/messages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        content: '確認，開始製作',
        choice_id: 'confirm',
        choice_label: '確認',
      }),
    },
    env,
  );

  // 3) Illustrated PDF task via mocked designer (deterministic, no paid spend)
  const png = await encodePngRgba({
    width: 72,
    height: 128,
    rgba: Uint8Array.from({ length: 72 * 128 * 4 }, (_, i) => (i % 4 === 3 ? 255 : 30)),
  });
  const priorFetch = globalThis.fetch;
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('api.runware.ai')) {
      const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
      const task = body[0] ?? {};
      return new Response(
        JSON.stringify({
          data: [{ taskUUID: task.taskUUID, imageURL: 'https://cdn.example/smoke.png', cost: 0.01 }],
        }),
        { status: 200 },
      );
    }
    if (url.includes('cdn.example/smoke.png')) return new Response(png, { status: 200 });
    return priorFetch(input, init);
  };
  globalThis.fetch = fetchImpl as typeof fetch;

  const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
  const designerRef = await opaqueWorkerRef('graphic_designer.junior.seedream-5.0-lite');
  const assemblerRef = await opaqueWorkerRef('document_assembler.utility.local');
  const crew = await createMyCrew(db, SMOKE_USER, {
    title: 'Smoke Illustrated PDF',
    steps: [
      {
        id: 's1',
        step_order: 1,
        worker_ref: writerRef,
        prompt: 'Write',
        reads: ['user_input'],
        writes: ['step_1_output'],
      },
      {
        id: 's2',
        step_order: 2,
        worker_ref: designerRef,
        prompt: 'Illustrate',
        reads: ['step_1_output'],
        writes: ['step_2_output'],
      },
      {
        id: 's3',
        step_order: 3,
        worker_ref: assemblerRef,
        prompt: 'Assemble',
        reads: ['step_1_output', 'step_2_output'],
        writes: ['step_3_output'],
      },
    ],
  });

  // Fail first (no key) then replan
  const failEnv = createTestEnv(db, {
    RUNWARE_API_KEY: '',
    AUTH_SESSION_SECRET: env.AUTH_SESSION_SECRET,
  });
  (failEnv as { ASSETS: typeof env.ASSETS }).ASSETS = env.ASSETS;
  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, failEnv);
  });
  const qFail = await createQuote(
    db,
    SMOKE_USER,
    'crew',
    crew.id,
    { text: 'Illustrated PDF frogs' },
    'test',
  );
  const failedCreated = await createTaskFromQuote(failEnv, SMOKE_USER, qFail.id, {
    text: 'Illustrated PDF frogs',
  });
  await getInlineTaskQueue().drain();
  const failed = await waitTerminal(failEnv, SMOKE_USER, failedCreated.id);
  results.push({
    name: 'task_fail_with_checkpoint',
    ok: failed?.status === 'failed' && (failed.checkpoints?.length ?? 0) >= 1,
    detail: `status=${failed?.status} checkpoints=${failed?.checkpoints?.length} envelope=${failed?.failure_envelope?.error_code}`,
  });

  // Replan remaining with mocked provider
  getInlineTaskQueue().setHandler(async (message) => {
    await processTaskQueueMessage(message, env);
  });
  const resumed = await replanRemainingFromFailedTask(env, SMOKE_USER, failedCreated.id, {
    approval: true,
    text: 'Illustrated PDF frogs',
  });
  await getInlineTaskQueue().drain();
  const settled = await waitTerminal(env, SMOKE_USER, resumed.task.id);
  const artId = settled?.output_artifact_ids[0];
  let pdfOk = false;
  let pdfDetail = 'no artifact';
  if (artId) {
    const ver = await db
      .prepare(
        `SELECT object_key, mime_type FROM artifact_versions WHERE artifact_id = ? LIMIT 1`,
      )
      .bind(artId)
      .first<{ object_key: string; mime_type: string }>();
    const obj = ver ? await env.ASSETS.get(ver.object_key) : null;
    const bytes = obj ? new Uint8Array(await obj.arrayBuffer()) : null;
    const text = bytes ? new TextDecoder().decode(bytes) : '';
    pdfOk =
      settled?.status === 'succeeded' &&
      Boolean(ver?.mime_type.includes('pdf')) &&
      text.startsWith('%PDF') &&
      (text.includes('/FlateDecode') || text.includes('/DCTDecode'));
    pdfDetail = `status=${settled?.status} mime=${ver?.mime_type} head=${text.slice(0, 8)} embed=${
      text.includes('/FlateDecode') ? 'Flate' : text.includes('/DCTDecode') ? 'DCT' : 'none'
    } preserved=${resumed.preserved_artifact_ids.length}`;
  }
  results.push({ name: 'replan_remaining_pdf', ok: pdfOk, detail: pdfDetail });

  // RunContext format_only scope
  const scope = classifyChangeScope('改成 docx 格式');
  const rebuild = earliestRebuildStep(scope, [
    { step_order: 1, worker_ref: 'w', artifact_id: 'a1', mime: 'text/markdown' },
    { step_order: 2, worker_ref: 'd', artifact_id: 'a2', mime: 'image/png' },
    { step_order: 3, worker_ref: 'a', artifact_id: 'a3', mime: 'application/pdf' },
  ]);
  results.push({
    name: 'run_context_format_only',
    ok: scope === 'format_only' && rebuild === 3,
    detail: `scope=${scope} rebuild_from=${rebuild}`,
  });

  // Persist brief JSON shape
  const stored = serializeSessionBrief(brief);
  results.push({
    name: 'brief_serialize_v2',
    ok: stored.includes('"version":2') && stored.includes('"document":true'),
    detail: `bytes=${stored.length}`,
  });

  // HTTP reject without approval
  const rej = await app.request(
    `/v1/tasks/${failedCreated.id}/actions/replan-remaining`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        'Idempotency-Key': randomUUID(),
      },
      body: JSON.stringify({ approval: false }),
    },
    env,
  );
  results.push({
    name: 'http_reject_no_approval',
    ok: rej.status === 409,
    detail: `status=${rej.status}`,
  });

  globalThis.fetch = priorFetch;
  db.close();
  return results;
}

async function seedLiveHttpSession(): Promise<{
  cookie: string;
  blocker?: string;
}> {
  // Health first — never open D1 while worker is down.
  let healthy = false;
  for (let i = 0; i < 10; i += 1) {
    try {
      const health = await fetch('http://127.0.0.1:8787/v1/health');
      if (health.ok) {
        healthy = true;
        break;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!healthy) {
    return { cookie: '', blocker: 'worker :8787 /v1/health not ready' };
  }

  const secret = loadDevVar('AUTH_SESSION_SECRET');
  if (!secret) {
    return { cookie: '', blocker: 'AUTH_SESSION_SECRET missing in .dev.vars' };
  }
  void secret;

  const dbPath = join(
    root,
    '.wrangler/state/v3/d1/miniflare-D1DatabaseObject/c204843922c7d8b0460aacd7d5eef263a2ad6de9bd92c76a90ee80ed8b6b331b.sqlite',
  );
  if (!existsSync(dbPath)) {
    return { cookie: '', blocker: `local D1 sqlite not found at ${dbPath}` };
  }

  const { generateSessionToken, hashSessionToken } = await import(
    '../worker/src/auth/crypto.ts'
  );
  const token = generateSessionToken();
  const tokenHash = await hashSessionToken(token);
  const sessionId = randomUUID();
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

  // Prefer wrangler CLI so we don't lock the live sqlite file from Node.
  const { execFileSync } = await import('node:child_process');
  const sql = [
    `INSERT OR IGNORE INTO users (id, email, display_name, role, status, created_at, updated_at) VALUES ('${SMOKE_USER}', '${SMOKE_EMAIL}', 'Orchestration Smoke', 'user', 'active', '${now}', '${now}');`,
    `INSERT OR IGNORE INTO studio_profiles (user_id, locale, timezone, revision, created_at, updated_at) VALUES ('${SMOKE_USER}', 'zh-TW', 'Asia/Taipei', 1, '${now}', '${now}');`,
    `INSERT OR IGNORE INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at) VALUES ('${SMOKE_USER}', 500000, 0, 1, '${now}');`,
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES ('${sessionId}', '${SMOKE_USER}', '${tokenHash}', '${expires}', '${now}', '${now}');`,
  ].join('\n');

  try {
    execFileSync(
      'npx',
      [
        'wrangler',
        'd1',
        'execute',
        'btai-work-v2',
        '--local',
        '--config',
        'wrangler.jsonc',
        '--command',
        sql,
      ],
      { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { cookie: '', blocker: `wrangler d1 execute failed: ${msg.slice(0, 200)}` };
  }

  return { cookie: `btai_session=${token}` };
}

async function runLiveHttp(cookie: string): Promise<StepResult[]> {
  const results: StepResult[] = [];
  const base = 'http://127.0.0.1:8787/v1';
  const me = await fetch(`${base}/auth/session`, { headers: { Cookie: cookie } });
  results.push({
    name: 'live_auth_session',
    ok: me.status === 200,
    detail: `status=${me.status}`,
  });
  if (me.status !== 200) {
    const body = await me.text();
    results.push({
      name: 'live_auth_body',
      ok: false,
      detail: body.slice(0, 160),
    });
    return results;
  }

  const create = await fetch(`${base}/chats`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookie,
      'Idempotency-Key': randomUUID(),
    },
    body: JSON.stringify({ message: '螢光蛙研究，含插圖，圖文 PDF' }),
  });
  const createJson = (await create.json()) as { data?: { id: string } };
  results.push({
    name: 'live_chat_create',
    ok: create.status === 201,
    detail: `status=${create.status} id=${createJson.data?.id ?? ''}`,
  });

  // Route exists: replan without approval on fake id → 404 or 409, not 404 route miss / 401
  const replanProbe = await fetch(`${base}/tasks/${randomUUID()}/actions/replan-remaining`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookie,
      'Idempotency-Key': randomUUID(),
    },
    body: JSON.stringify({ approval: true }),
  });
  const replanJson = (await replanProbe.json()) as { code?: string };
  results.push({
    name: 'live_replan_route',
    ok: replanProbe.status === 404 || replanProbe.status === 409,
    detail: `status=${replanProbe.status} code=${replanJson.code ?? ''}`,
  });
  return results;
}

async function main() {
  console.log('[orchestration-smoke] harness starting…');
  const harness = await runHarness();
  for (const r of harness) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name} — ${r.detail}`);
  }
  const harnessOk = harness.every((r) => r.ok);
  console.log(`[orchestration-smoke] harness ${harnessOk ? 'OK' : 'FAILED'} (${harness.filter((r) => r.ok).length}/${harness.length})`);

  if (liveHttp) {
    console.log('[orchestration-smoke] live-http seeding session…');
    const seeded = await seedLiveHttpSession();
    if (seeded.blocker) {
      console.log(`BLOCKER live-http: ${seeded.blocker}`);
      process.exitCode = harnessOk ? 0 : 1;
      return;
    }
    const live = await runLiveHttp(seeded.cookie);
    for (const r of live) {
      console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name} — ${r.detail}`);
    }
  }

  process.exitCode = harnessOk ? 0 : 1;
}

main().catch((err) => {
  console.error('[orchestration-smoke] fatal', err);
  process.exitCode = 1;
});
