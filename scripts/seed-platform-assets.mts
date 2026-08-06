#!/usr/bin/env npx tsx
/**
 * Seed platform assets into R2 (ASSETS bucket).
 *
 * Object key used by skill.video.process `audio_asset_ref` (snow sample + any
 * Crew that points at this key — not a snow-only mux helper):
 *   platform/snow/music.mp3  ← design/snow/music.mp3
 *
 * Usage:
 *   npm run assets:seed:local
 *   npm run assets:seed:remote   # production bucket (needs CF auth)
 */
import { spawnSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bucket = 'btai-work-v2-assets';
const file = join(root, 'design/snow/music.mp3');
/** Canonical R2 key — see PLATFORM_ASSET_SNOW_BGM / catalog audio_mux.audio_asset_ref */
const key = 'platform/snow/music.mp3';

const remote = process.argv.includes('--remote');
const mode = remote ? 'remote' : 'local';

try {
  accessSync(file, constants.R_OK);
} catch {
  console.error(`Missing source file: ${file}`);
  process.exit(1);
}

const args = [
  'wrangler',
  'r2',
  'object',
  'put',
  `${bucket}/${key}`,
  `--file=${file}`,
  '--config=wrangler.jsonc',
  ...(remote ? ['--remote', '--env=production'] : ['--local']),
];

console.log(`[assets:seed] ${mode} → ${bucket}/${key}`);
const result = spawnSync('npx', args, { cwd: root, stdio: 'inherit', encoding: 'utf8' });
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
console.log(
  JSON.stringify(
    {
      ok: true,
      mode,
      bucket,
      key,
      source: 'design/snow/music.mp3',
      used_by: ['skill.video.process audio_asset_ref', 'snow sample audio_mux'],
    },
    null,
    2,
  ),
);
