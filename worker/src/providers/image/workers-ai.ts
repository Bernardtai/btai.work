/**
 * Cloudflare Workers AI still adapter (`env.AI.run` → flux-1-schnell).
 * Hosted, non-Partner T2I (HK probe USABLE). Output is JPEG; we re-encode PNG.
 */

import type { WorkersAiRunBinding } from '../text/workers-ai';
import { isJpeg, readJpegDimensions } from '../../skills/handlers/jpeg-decode';
import { isUsableStillImage, stillBytesToPng, stillRejectReason } from './still-quality';

export const WORKERS_AI_STILL_MODEL = '@cf/black-forest-labs/flux-1-schnell';
/** CF schema maxLength 2048; catalog designer prompts are already soft-capped. */
export const WORKERS_AI_STILL_PROMPT_MAX = 2048;
/** Model default — quality over the 1-step probe. Still far cheaper/faster than Seedream. */
export const WORKERS_AI_STILL_STEPS = 4;
export const WORKERS_AI_STILL_TIMEOUT_MS = 20_000;

export type WorkersAiStillResult = {
  png: Uint8Array;
  /** Present when skipPngEncode kept the FLUX JPEG. */
  jpeg?: Uint8Array;
  width: number;
  height: number;
  model: string;
  steps: number;
};

function extractBase64Image(raw: unknown): string {
  if (!raw || typeof raw !== 'object') {
    if (typeof raw === 'string' && raw.length > 32) return raw;
    return '';
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.image === 'string') return o.image;
  const result = o.result;
  if (result && typeof result === 'object' && typeof (result as { image?: unknown }).image === 'string') {
    return (result as { image: string }).image;
  }
  return '';
}

function decodeBase64(b64: string): Uint8Array {
  const trimmed = b64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '').replace(/\s+/g, '');
  const bin = atob(trimmed);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export async function runWorkersAiStill(opts: {
  ai: WorkersAiRunBinding;
  prompt: string;
  steps?: number;
  signal?: AbortSignal;
  /** Sheet path: keep FLUX JPEG — skip 1024² PNG re-encode (workerd CompressionStream blow-up). */
  skipPngEncode?: boolean;
}): Promise<WorkersAiStillResult> {
  const prompt = opts.prompt.trim().slice(0, WORKERS_AI_STILL_PROMPT_MAX);
  if (!prompt) throw new Error('WORKERS_AI_STILL_PROMPT_EMPTY');
  const steps = Math.min(8, Math.max(1, opts.steps ?? WORKERS_AI_STILL_STEPS));

  const run = Promise.resolve(
    opts.ai.run(WORKERS_AI_STILL_MODEL, { prompt, steps }),
  );
  const timed = new Promise<unknown>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`WORKERS_AI_STILL_TIMEOUT:${WORKERS_AI_STILL_TIMEOUT_MS}`));
    }, WORKERS_AI_STILL_TIMEOUT_MS);
    run.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });

  const raw = await timed;
  const b64 = extractBase64Image(raw);
  if (!b64) {
    throw new Error('WORKERS_AI_STILL_EMPTY:no_image_field');
  }
  const bytes = decodeBase64(b64);
  if (!isUsableStillImage(bytes)) {
    throw new Error(`WORKERS_AI_STILL_UNUSABLE:${stillRejectReason(bytes)}`);
  }
  if (opts.skipPngEncode && isJpeg(bytes)) {
    const dims = readJpegDimensions(bytes);
    if (!dims) throw new Error(`WORKERS_AI_STILL_UNUSABLE:${stillRejectReason(bytes)}`);
    return {
      png: bytes,
      jpeg: bytes,
      width: dims.width,
      height: dims.height,
      model: WORKERS_AI_STILL_MODEL,
      steps,
    };
  }
  try {
    const png = await stillBytesToPng(bytes);
    return { ...png, model: WORKERS_AI_STILL_MODEL, steps };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`WORKERS_AI_STILL_UNUSABLE:${stillRejectReason(bytes)}:${message}`);
  }
}
