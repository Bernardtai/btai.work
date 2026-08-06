#!/usr/bin/env npx tsx
/**
 * Live Research smoke — Junior + Senior (Lane B + OpenRouter).
 *
 * Usage:
 *   npm run research:smoke
 *   npm run research:smoke -- --junior-only
 *   npm run research:smoke -- --senior-model=deepseek/deepseek-v4-pro
 *
 * Loads OPENROUTER_API_KEY from `.env` or `.dev.vars` (never commit secrets).
 * Writes reports under `.scratch/research-smoke/`.
 *
 * Note: `google/gemini-*` may 403 by region on OpenRouter. Senior then retries
 * with OPENROUTER_MODEL_RESEARCH (default deepseek-v4-pro) for smoke only.
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSeedCatalog } from '../worker/src/catalog/seed.ts';
import { executeCatalogWorker } from '../worker/src/execute/index.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.scratch/research-smoke');

const JUNIOR_ID = 'researcher.junior.deepseek-v4-flash';
const SENIOR_ID = 'researcher.senior.gemini-3.1-pro-preview';

function loadEnvKey(name: string): string | undefined {
  for (const file of ['.dev.vars', '.env']) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq < 0) continue;
      const key = trimmed.slice(0, eq).trim();
      if (key !== name) continue;
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (val) return val;
    }
  }
  return process.env[name];
}

async function runOne(
  workerId: string,
  apiKey: string,
  prompt: string,
  modelOverride?: string,
) {
  const catalog = loadSeedCatalog();
  if (modelOverride) {
    const worker = catalog.workers.find((w) => w.id === workerId);
    if (worker?.bindings?.[0]) {
      worker.bindings = [
        {
          ...worker.bindings[0],
          provider: 'openrouter',
          provider_model_id: modelOverride,
          priority: 1,
        },
        ...(worker.bindings.slice(1) ?? []),
      ];
    }
  }
  const memory = new Map<string, Uint8Array>();
  const assets = {
    async put(key: string, value: ArrayBuffer | Uint8Array) {
      memory.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
    },
    async get(key: string) {
      const v = memory.get(key);
      return v ? { body: v } : null;
    },
  };

  const started = Date.now();
  const result = await executeCatalogWorker({
    catalog,
    workerId,
    input: { text: prompt },
    assets: assets as unknown as R2Bucket,
    openRouterApiKey: apiKey,
    artifactPrefix: 'artifacts',
  });
  const elapsedMs = Date.now() - started;

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const short = workerId.includes('junior') ? 'junior' : 'senior';
  const base = join(outDir, `${short}-${stamp}`);

  if (!result.ok) {
    writeFileSync(
      `${base}.error.json`,
      JSON.stringify({ workerId, elapsedMs, modelOverride, result }, null, 2),
    );
    console.error('FAIL', workerId, result.error_code, result.error_message);
    return { ok: false as const, error: result, path: `${base}.error.json` };
  }

  writeFileSync(`${base}.md`, result.artifact_text ?? '');
  writeFileSync(
    `${base}.meta.json`,
    JSON.stringify(
      {
        worker_id: result.worker_id,
        lane: result.lane,
        artifact_key: result.artifact_key,
        usage: result.usage,
        elapsed_ms: elapsedMs,
        prompt,
        model_override: modelOverride ?? null,
      },
      null,
      2,
    ),
  );
  console.log('OK', short, {
    credits: result.usage.credits,
    tokens: `${result.usage.input_tokens ?? 0}+${result.usage.output_tokens ?? 0}`,
    ms: elapsedMs,
    out: `${base}.md`,
    model_override: modelOverride ?? undefined,
  });
  return { ok: true as const, path: `${base}.md` };
}

async function main() {
  const apiKey = loadEnvKey('OPENROUTER_API_KEY');
  if (!apiKey) {
    console.error('OPENROUTER_API_KEY missing in .env / .dev.vars');
    process.exit(2);
  }

  mkdirSync(outDir, { recursive: true });
  const juniorOnly = process.argv.includes('--junior-only');
  const modelFlag = process.argv.find((a) => a.startsWith('--senior-model='));
  const seniorFallback =
    modelFlag?.slice('--senior-model='.length) ||
    loadEnvKey('OPENROUTER_MODEL_RESEARCH') ||
    'deepseek/deepseek-v4-pro';

  const prompt =
    '用繁體中文寫一份極短研究 brief（約 150 字）：Cloudflare Workers 作為 AI 平台 execute 膠水層的三個優點與一個限制。用標題與條列。';

  const jr = await runOne(JUNIOR_ID, apiKey, prompt);
  if (!jr.ok) process.exit(1);
  if (juniorOnly) return;

  let sr = await runOne(SENIOR_ID, apiKey, prompt);
  if (
    !sr.ok &&
    (String(sr.error.error_message).includes('403') ||
      String(sr.error.error_message).includes('not available in your region'))
  ) {
    console.warn(
      `Senior catalog model region-blocked; smoke retry with ${seniorFallback} (credits still use senior rate cards)`,
    );
    sr = await runOne(SENIOR_ID, apiKey, prompt, seniorFallback);
  }

  if (!sr.ok) process.exit(1);
  console.log('Research smoke complete →', outDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
