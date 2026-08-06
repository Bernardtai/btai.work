#!/usr/bin/env node
/**
 * Cheapest generative video smoke test: Seedance 2.0 Mini @ 5s / 480p via Runware.
 * Uses RUNWARE_API_KEY from .env (never prints the key).
 *
 * Usage: node docs/research/scripts/test-cheapest-video.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const require = createRequire(import.meta.url);

// Load .env without printing values
function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) continue;
    if (process.env[m[1]]) continue;
    let v = m[2].trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    process.env[m[1]] = v;
  }
}
loadEnvFile(resolve(root, '.env'));
loadEnvFile(resolve(root, 'worker/.dev.vars'));

const {
  submitI2V,
  pollVideo,
  downloadToFile,
} = await import(resolve(root, 'prototype/shared/runware.mjs'));

const MODEL = 'bytedance:seedance@2.0-mini';
const DURATION = 5;
const CREDITS_PER_SEC = 6666.67; // video.junior.per_second
const OUT_DIR = resolve(root, '.scratch/video-smoke');
const IMAGE = resolve(root, 'design/snow/IMG1.jpg');

mkdirSync(OUT_DIR, { recursive: true });

if (!process.env.RUNWARE_API_KEY) {
  console.error('FAIL: RUNWARE_API_KEY missing');
  process.exit(1);
}
if (!existsSync(IMAGE)) {
  console.error('FAIL: missing test image', IMAGE);
  process.exit(1);
}

// Resize via sips for smaller upload
const { execSync } = await import('node:child_process');
const resized = resolve(OUT_DIR, 'input-480.jpg');
execSync(`sips -Z 854 "${IMAGE}" --out "${resized}"`, { stdio: 'pipe' });
const b64 = readFileSync(resized).toString('base64');
const dataUrl = `data:image/jpeg;base64,${b64}`;

const prompt =
  'Gentle camera drift, soft natural motion, keep composition, cinematic, 5 seconds, no text overlay.';

console.log(
  JSON.stringify(
    {
      worker: 'video_generator.junior.seedance-2.0-mini',
      model: MODEL,
      duration_seconds: DURATION,
      resolution: '480p',
      catalog_credits_estimate: Math.round(CREDITS_PER_SEC * DURATION),
      note: 'Cheapest generative video in catalog (Seedance Mini $0.04/s provisional)',
    },
    null,
    2,
  ),
);

const started = Date.now();
const submit = await submitI2V({
  imageDataUrl: dataUrl,
  prompt,
  model: MODEL,
  duration: DURATION,
  resolution: '480p',
});
console.log('submitted', { taskUUID: submit.taskUUID, model: submit.model });

const result = await pollVideo(submit.taskUUID, {
  intervalMs: 8000,
  maxAttempts: 60,
  onTick: (i, s) => console.log(`poll ${i}: ${s.status}`),
});

const outPath = resolve(OUT_DIR, `seedance-mini-5s-${Date.now()}.mp4`);
await downloadToFile(result.results.videos[0].url, outPath);

const manifest = {
  ok: true,
  worker_id: 'video_generator.junior.seedance-2.0-mini',
  model: MODEL,
  duration_seconds: DURATION,
  resolution: '480p',
  catalog_credits_for_5s: Math.round(CREDITS_PER_SEC * DURATION),
  provider_cost_usd: result.cost ?? null,
  output_path: outPath,
  elapsed_ms: Date.now() - started,
  videoUUID: result.videoUUID ?? null,
};
writeFileSync(resolve(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest, null, 2));
