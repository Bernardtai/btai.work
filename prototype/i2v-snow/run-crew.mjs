#!/usr/bin/env node
/**
 * Snow Scene Crew entry point — delegates to run-v4.mjs (2 API calls) or run-v5.mjs (3 API calls).
 *
 * Usage:
 *   node prototype/i2v-snow/run-crew.mjs
 *   node prototype/i2v-snow/run-crew.mjs --workflow=v5 --provider=runware --image=IMG20260626160103.jpg
 *   node prototype/i2v-snow/run-crew.mjs --image=IMG_20260717_192037.jpg
 *   node prototype/i2v-snow/run-crew.mjs --dry-run
 *   node prototype/i2v-snow/run-crew.mjs --debug
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const workflow = args.find((a) => a.startsWith('--workflow='))?.split('=')[1] || 'v4';
const runScript = resolve(__dirname, workflow === 'v5' ? 'run-v5.mjs' : 'run-v4.mjs');

const child = spawn(process.execPath, [runScript, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
});

child.on('exit', (code) => process.exit(code ?? 1));
