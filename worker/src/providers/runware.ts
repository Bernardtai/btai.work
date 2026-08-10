/**
 * Runware HTTP adapter (Workers `fetch` only — no Node fs/child_process).
 * Ported from prototype/shared/runware.mjs for Snow P-full.
 */

import { emitProviderEvent } from '../telemetry/provider-events';

export const RUNWARE_API_BASE = 'https://api.runware.ai/v1';

/**
 * Poll budgets aligned with `prototype/shared/runware.mjs` + live v5 logs.
 * Seedream under load regularly needs 2–3+ min; prototype allows ~10 min.
 * Seedance I2V: prototype uses 10s × 90 (~15 min); smoke mini completed ~101s.
 */
export const RUNWARE_IMAGE_POLL = { intervalMs: 5_000, maxAttempts: 120 } as const; // ~10 min
export const RUNWARE_VIDEO_POLL = { intervalMs: 10_000, maxAttempts: 90 } as const; // ~15 min

export class RunwareError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly body?: unknown;

  constructor(message: string, opts: { status?: number; code?: string; body?: unknown } = {}) {
    super(message);
    this.name = 'RunwareError';
    this.status = opts.status;
    this.code = opts.code;
    this.body = opts.body;
  }
}

export interface RunwareClientOptions {
  apiKey: string;
  apiBase?: string;
  fetchImpl?: typeof fetch;
}

export type RunwareTextInferenceInput = {
  model: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
  jsonSchema?: Record<string, unknown>;
  taskUUID: string;
  signal?: AbortSignal;
  deliveryMethod?: 'sync' | 'async';
};

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' ? (value as JsonRecord) : null;
}

export async function uuidFromSeed(seed: string): Promise<string> {
  const data = new TextEncoder().encode(seed);
  const hash = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(hash).slice(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function parseSize(imageSize: string): { width: number; height: number } {
  const [w, h] = imageSize.split('x').map(Number);
  return { width: w || 1024, height: h || 1024 };
}

/** Seedream 5.x via Runware: total pixels must stay in this band. */
export const SEEDREAM_PIXEL_MIN = 3_686_400;
export const SEEDREAM_PIXEL_MAX = 10_404_496;

/** Safe defaults that already satisfy Seedream min pixels. */
const SEEDREAM_ASPECT_PRESETS: Record<string, { width: number; height: number }> = {
  '1:1': { width: 2048, height: 2048 },
  '16:9': { width: 2560, height: 1440 },
  '9:16': { width: 1440, height: 2560 },
  '4:3': { width: 2304, height: 1728 },
  '3:4': { width: 1728, height: 2304 },
};

export function isSeedreamModelId(modelId: string | null | undefined): boolean {
  return /seedream/i.test(modelId ?? '');
}

export function isRiverflowModelId(modelId: string | null | undefined): boolean {
  return /riverflow/i.test(modelId ?? '');
}

/** Infer aspect from brief (9:16 wallpaper, 16:9 landscape, …). */
export function detectImageAspectHint(text: string): keyof typeof SEEDREAM_ASPECT_PRESETS | null {
  const t = text.toLowerCase();
  if (/9\s*[:：\/]\s*16/.test(t)) return '9:16';
  if (/16\s*[:：\/]\s*9/.test(t)) return '16:9';
  if (/3\s*[:：\/]\s*4/.test(t)) return '3:4';
  if (/4\s*[:：\/]\s*3/.test(t)) return '4:3';
  if (/1\s*[:：\/]\s*1|正方形|square/.test(t)) return '1:1';
  // Phone wallpaper / 竖版 without explicit ratio → portrait.
  if (/壁紙|壁纸|wallpaper|手機壁紙|手机壁纸|竖版|豎版|portrait/.test(t)) return '9:16';
  return null;
}

function roundEven(n: number): number {
  const r = Math.round(n);
  return r % 2 === 0 ? r : r + 1;
}

/**
 * Clamp WxH into Seedream's pixel band while preserving aspect ratio.
 * Catalog used to ship `1024x1024` which Runware rejects immediately.
 */
export function clampSeedreamImageSize(imageSize: string): string {
  let { width, height } = parseSize(imageSize);
  if (width <= 0 || height <= 0) {
    width = 2048;
    height = 2048;
  }
  let pixels = width * height;
  if (pixels < SEEDREAM_PIXEL_MIN) {
    const scale = Math.sqrt(SEEDREAM_PIXEL_MIN / pixels);
    width = roundEven(width * scale);
    height = roundEven(height * scale);
    while (width * height < SEEDREAM_PIXEL_MIN) {
      width += 2;
      height += 2;
    }
  }
  pixels = width * height;
  if (pixels > SEEDREAM_PIXEL_MAX) {
    const scale = Math.sqrt(SEEDREAM_PIXEL_MAX / pixels);
    width = Math.max(2, roundEven(width * scale));
    height = Math.max(2, roundEven(height * scale));
    while (width * height > SEEDREAM_PIXEL_MAX && width > 2 && height > 2) {
      width -= 2;
      height -= 2;
    }
  }
  return `${width}x${height}`;
}

/**
 * Canonical Seedream size prepare: normalize (when allowed) then assert band.
 * Evidence keeps original + normalized. Missing size → FAIL (no silent default).
 */
export type SeedreamSizePrepareResult =
  | {
      ok: true;
      original: string;
      normalized: string;
      width: number;
      height: number;
      pixels: number;
      evidence: {
        original: string;
        normalized: string;
        pixels: number;
        normalized_from: 'passthrough' | 'clamp';
      };
    }
  | { ok: false; detail: string; original?: string };

export function normalizeAndAssertSeedreamSize(
  imageSize: string | undefined | null,
  opts?: { allowNormalize?: boolean },
): SeedreamSizePrepareResult {
  if (imageSize == null || String(imageSize).trim() === '') {
    return {
      ok: false,
      detail: `size required — missing concrete imageSize; band [${SEEDREAM_PIXEL_MIN}, ${SEEDREAM_PIXEL_MAX}]`,
    };
  }
  const original = String(imageSize).trim();
  const allowNormalize = opts?.allowNormalize !== false;
  let { width, height } = parseSize(original);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { ok: false, detail: `invalid imageSize ${original}`, original };
  }
  let normalized = `${width}x${height}`;
  let normalized_from: 'passthrough' | 'clamp' = 'passthrough';
  const rawPixels = width * height;
  if (rawPixels < SEEDREAM_PIXEL_MIN || rawPixels > SEEDREAM_PIXEL_MAX) {
    if (!allowNormalize) {
      return {
        ok: false,
        detail: `pixels=${rawPixels} outside Seedream band (normalize disabled)`,
        original,
      };
    }
    normalized = clampSeedreamImageSize(original);
    normalized_from = 'clamp';
    ({ width, height } = parseSize(normalized));
  }
  const pixels = width * height;
  if (pixels < SEEDREAM_PIXEL_MIN || pixels > SEEDREAM_PIXEL_MAX) {
    return {
      ok: false,
      detail: `normalized pixels=${pixels} still outside band [${SEEDREAM_PIXEL_MIN}, ${SEEDREAM_PIXEL_MAX}]`,
      original,
    };
  }
  return {
    ok: true,
    original,
    normalized,
    width,
    height,
    pixels,
    evidence: { original, normalized, pixels, normalized_from },
  };
}

/**
 * Resolve T2I WxH for Seedream: prefer aspect from prompt, else catalog default,
 * then clamp into the provider pixel band.
 */
export function resolveSeedreamImageSize(opts: {
  prompt: string;
  defaultSize?: string;
}): string {
  const aspect = detectImageAspectHint(opts.prompt);
  if (aspect) {
    const preset = SEEDREAM_ASPECT_PRESETS[aspect]!;
    return clampSeedreamImageSize(`${preset.width}x${preset.height}`);
  }
  return clampSeedreamImageSize(opts.defaultSize ?? '2048x2048');
}

/**
 * Runware docs often omit `status` on completed payloads (text/image/video URL present).
 * Async getResponse uses status=processing|success|error — accept both shapes.
 */
export function isRunwareCompletedResult(row: JsonRecord): boolean {
  const status = typeof row.status === 'string' ? row.status.toLowerCase() : '';
  if (
    status === 'processing' ||
    status === 'pending' ||
    status === 'error' ||
    status === 'failed'
  ) {
    return false;
  }
  if (status === 'success' || status === 'succeed' || status === 'completed') {
    return true;
  }
  // No status (or unknown): treat modality output / finishReason as completion.
  return Boolean(
    row.imageURL || row.videoURL || row.text || row.audioURL || row.finishReason,
  );
}

function findSuccessItem(json: JsonRecord, taskUUID: string): JsonRecord | null {
  const items = Array.isArray(json.data) ? (json.data as unknown[]) : [];
  const byUuid = items.find((item) => {
    const row = asRecord(item);
    return row?.taskUUID === taskUUID && isRunwareCompletedResult(row);
  });
  if (byUuid) return asRecord(byUuid);

  const anySuccess = items.find((item) => {
    const row = asRecord(item);
    return (
      row != null &&
      isRunwareCompletedResult(row) &&
      (row.imageURL || row.videoURL || row.text || row.audioURL)
    );
  });
  return anySuccess ? asRecord(anySuccess) : null;
}

function findError(json: JsonRecord): RunwareError | null {
  const errList = Array.isArray(json.errors) ? json.errors : [];
  const dataErr = Array.isArray(json.data)
    ? (json.data as unknown[]).find((item) => asRecord(item)?.status === 'error')
    : null;
  const errItem = asRecord(errList[0]) ?? asRecord(dataErr);
  if (!errItem) return null;
  const nested = asRecord(errItem.error);
  return new RunwareError(
    String(errItem.message ?? nested?.message ?? 'Runware task failed'),
    {
      code: typeof errItem.code === 'string' ? errItem.code : String(nested?.code ?? ''),
      body: errItem,
    },
  );
}

export function createRunwareClient(opts: RunwareClientOptions) {
  const apiBase = opts.apiBase ?? RUNWARE_API_BASE;
  const fetchImpl = opts.fetchImpl ?? fetch;

  async function runwareRequest(
    tasks: unknown[],
    requestOpts: { signal?: AbortSignal } = {},
  ): Promise<JsonRecord> {
    const res = await fetchImpl(apiBase, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(tasks),
      ...(requestOpts.signal ? { signal: requestOpts.signal } : {}),
    });
    const text = await res.text();
    let json: JsonRecord;
    try {
      json = JSON.parse(text) as JsonRecord;
    } catch {
      throw new RunwareError(`Runware non-JSON (${res.status}): ${text.slice(0, 200)}`, {
        status: res.status,
      });
    }
    if (!res.ok) {
      const code =
        (Array.isArray(json.errors) && typeof asRecord(json.errors[0])?.code === 'string'
          ? asRecord(json.errors[0])!.code as string
          : '') ||
        (Array.isArray(json.data) && asRecord(asRecord(json.data[0])?.error)
          ? String(asRecord(asRecord(json.data[0])!.error)!.code ?? '')
          : '') ||
        '';
      // Emit telemetry for rate-limit and server errors
      if (res.status === 429) {
        emitProviderEvent({ kind: 'HTTP_429', provider: 'runware', signal: 'rate_limit', status: res.status, code });
      } else if (res.status >= 500) {
        emitProviderEvent({ kind: 'HTTP_5XX', provider: 'runware', signal: 'server_error', status: res.status, code });
      }
      const msg =
        (Array.isArray(json.errors) && asRecord(json.errors[0])?.message) ||
        (Array.isArray(json.data) && asRecord(asRecord(json.data[0])?.error)?.message) ||
        json.message ||
        `Runware HTTP ${res.status}`;
      throw new RunwareError(String(msg), {
        status: res.status,
        code,
        body: json,
      });
    }
    return json;
  }

  /**
   * Single status check (no sleep). Prefer this for Workflow/Queue durable ticks.
   * Network / HTTP failures throw RunwareError — callers map to degraded, not generation fail.
   */
  async function checkOnce(
    taskUUID: string,
    requestOpts: { signal?: AbortSignal } = {},
  ): Promise<{
    row: JsonRecord | null;
    success: JsonRecord | null;
    error: RunwareError | null;
    empty: boolean;
  }> {
    const json = await runwareRequest([{ taskType: 'getResponse', taskUUID }], requestOpts);
    const items = Array.isArray(json.data) ? (json.data as unknown[]) : [];
    const row =
      asRecord(items.find((item) => asRecord(item)?.taskUUID === taskUUID)) ??
      asRecord(items[0]) ??
      null;
    const success = findSuccessItem(json, taskUUID);
    const terminalErr = findError(json);
    return {
      row,
      success,
      error: terminalErr && !success ? terminalErr : null,
      empty: items.length === 0 && !terminalErr,
    };
  }

  /**
   * @deprecated In-process long poll — do not use on Queue/Worker wall for media.
   * Retained for short-path tests / legacy; durable path uses checkOnce + step.sleep.
   */
  async function pollAsyncTask(
    taskUUID: string,
    poll: { intervalMs: number; maxAttempts: number } = RUNWARE_IMAGE_POLL,
    opts: { stage?: string } = {},
  ): Promise<JsonRecord> {
    let lastRow: JsonRecord | null = null;
    for (let i = 0; i < poll.maxAttempts; i += 1) {
      const once = await checkOnce(taskUUID);
      lastRow = once.row;
      if (once.error) throw once.error;
      if (once.success) return once.success;
      if (i < poll.maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, poll.intervalMs));
      }
    }
    const budgetSec = Math.round((poll.intervalMs * poll.maxAttempts) / 1000);
    const stageLabel = opts.stage ? ` stage=${opts.stage}` : '';
    const lastStatus =
      (typeof lastRow?.status === 'string' && lastRow.status) ||
      (lastRow ? 'no_status' : 'empty');
    const progress =
      typeof lastRow?.progress === 'number' ? ` progress=${lastRow.progress}` : '';
    emitProviderEvent({ kind: 'POLL_TIMEOUT', provider: 'runware', signal: 'poll_exhausted', stage: opts.stage, attempts: poll.maxAttempts, budget_seconds: budgetSec });
    throw new RunwareError(
      `Runware poll timeout for ${taskUUID}${stageLabel} after ${poll.maxAttempts} attempts (~${budgetSec}s); last_status=${lastStatus}${progress}`,
      { code: 'POLL_TIMEOUT', body: lastRow ?? { taskUUID, attempts: poll.maxAttempts } },
    );
  }

  async function downloadBytes(url: string): Promise<Uint8Array> {
    const res = await fetchImpl(url);
    if (!res.ok) {
      throw new RunwareError(`Download failed ${res.status}`, { status: res.status });
    }
    return new Uint8Array(await res.arrayBuffer());
  }

  function parseTextUsage(success: JsonRecord | null): {
    input_tokens?: number;
    output_tokens?: number;
    cost?: number;
  } {
    const usage = asRecord(success?.usage);
    return {
      input_tokens:
        typeof usage?.inputTokens === 'number'
          ? usage.inputTokens
          : typeof usage?.promptTokens === 'number'
            ? usage.promptTokens
            : undefined,
      output_tokens:
        typeof usage?.outputTokens === 'number'
          ? usage.outputTokens
          : typeof usage?.completionTokens === 'number'
            ? usage.completionTokens
            : undefined,
      cost: typeof success?.cost === 'number' ? success.cost : undefined,
    };
  }

  /**
   * Pure-text textInference (Planner / Lane B).
   * Uses settings.systemPrompt; messages are user/assistant only.
   */
  async function textInference(input: RunwareTextInferenceInput): Promise<{
    text: string;
    model: string;
    taskUUID: string;
    input_tokens?: number;
    output_tokens?: number;
    cost?: number;
  }> {
    const task: JsonRecord = {
      taskType: 'textInference',
      taskUUID: input.taskUUID,
      model: input.model,
      messages: input.messages.map((m) => ({ role: m.role, content: m.content })),
      settings: {
        ...(input.systemPrompt ? { systemPrompt: input.systemPrompt } : {}),
        maxTokens: input.maxTokens ?? 768,
        temperature: input.temperature ?? 0.2,
      },
      deliveryMethod: input.deliveryMethod ?? 'sync',
      includeUsage: true,
      includeCost: true,
    };
    if (input.jsonSchema) {
      task.outputFormat = 'json';
      task.jsonSchema = {
        name: 'planner_response',
        schema: input.jsonSchema,
        strict: false,
      };
    }

    const json = await runwareRequest([task], { signal: input.signal });
    const err = findError(json);
    if (err) throw err;
    let success = findSuccessItem(json, input.taskUUID);
    if (!success?.text) {
      const row = asRecord(
        (Array.isArray(json.data) ? json.data : []).find(
          (item) => asRecord(item)?.taskUUID === input.taskUUID,
        ),
      );
      if (row?.text) {
        success = row;
      } else if ((input.deliveryMethod ?? 'sync') !== 'sync') {
        success = await pollAsyncTask(input.taskUUID, RUNWARE_IMAGE_POLL, {
          stage: 'text_inference',
        });
      }
    }
    const text = String(success?.text ?? '').trim();
    if (!text) throw new RunwareError('Empty textInference response', { body: success });
    return {
      text,
      model: input.model,
      taskUUID: input.taskUUID,
      ...parseTextUsage(success),
    };
  }

  /**
   * Vision / text+image via textInference.
   * Returns text + optional token usage when provider reports it.
   */
  async function textInferenceVision(input: {
    model: string;
    prompt: string;
    imageDataUrl: string;
    taskUUID: string;
    maxTokens?: number;
  }): Promise<{
    text: string;
    model: string;
    input_tokens?: number;
    output_tokens?: number;
    cost?: number;
  }> {
    const task = {
      taskType: 'textInference',
      taskUUID: input.taskUUID,
      model: input.model,
      messages: [{ role: 'user', content: input.prompt }],
      inputs: { images: [input.imageDataUrl] },
      settings: { maxTokens: input.maxTokens ?? 2048, temperature: 0.4 },
      includeCost: true,
    };
    const json = await runwareRequest([task]);
    const err = findError(json);
    if (err) throw err;
    let success = findSuccessItem(json, input.taskUUID);
    if (!success?.text) {
      // Sync completions may omit status; if text already on the UUID row, use it.
      const row = asRecord(
        (Array.isArray(json.data) ? json.data : []).find(
          (item) => asRecord(item)?.taskUUID === input.taskUUID,
        ),
      );
      if (row?.text) {
        success = row;
      } else {
        success = await pollAsyncTask(input.taskUUID, RUNWARE_IMAGE_POLL, {
          stage: 'vision_analyze',
        });
      }
    }
    const text = String(success?.text ?? '').trim();
    if (!text) throw new RunwareError('Empty textInference response', { body: success });

    return {
      text,
      model: input.model,
      ...parseTextUsage(success),
    };
  }

  async function pollImageInference(
    taskUUID: string,
    stage: string,
    firstJson: JsonRecord,
  ): Promise<JsonRecord> {
    let success = findSuccessItem(firstJson, taskUUID);
    if (!success?.imageURL) {
      const row = asRecord(
        (Array.isArray(firstJson.data) ? firstJson.data : []).find(
          (item) => asRecord(item)?.taskUUID === taskUUID,
        ),
      );
      if (row?.imageURL) {
        success = row;
      } else {
        success = await pollAsyncTask(taskUUID, RUNWARE_IMAGE_POLL, { stage });
      }
    }
    if (!success?.imageURL) {
      throw new RunwareError(`No imageURL in Runware ${stage} response`, { body: success });
    }
    return success;
  }

  /** Pure text→image (no reference). Used by graphic_designer My Crew T2I. */
  async function submitAndPollT2I(input: {
    model: string;
    prompt: string;
    taskUUID: string;
    imageSize?: string;
    negativePrompt?: string;
    outputFormat?: 'PNG' | 'JPEG';
  }): Promise<{
    url: string;
    bytes: Uint8Array;
    model: string;
    cost?: number;
    mime: string;
    size_evidence?: SeedreamSizePrepareResult & { ok: true };
  }> {
    let width: number;
    let height: number;
    let sizeEvidence: (SeedreamSizePrepareResult & { ok: true }) | undefined;
    if (isSeedreamModelId(input.model)) {
      const prep = normalizeAndAssertSeedreamSize(input.imageSize);
      if (!prep.ok) {
        throw new RunwareError('SEEDREAM_SIZE_REQUIRED', {
          code: 'SEEDREAM_SIZE_REQUIRED',
          body: { detail: prep.detail, original: prep.original },
        });
      }
      width = prep.width;
      height = prep.height;
      sizeEvidence = prep;
    } else {
      const rawSize = input.imageSize ?? '1024x1024';
      ({ width, height } = parseSize(rawSize));
    }
    const outputFormat = input.outputFormat ?? 'PNG';
    const imageTask: JsonRecord = {
      taskType: 'imageInference',
      taskUUID: input.taskUUID,
      model: input.model,
      positivePrompt: input.prompt,
      width,
      height,
      outputFormat,
      deliveryMethod: 'async',
      includeCost: true,
    };
    // Riverflow: force-omit negativePrompt (unsupportedParameter).
    if (isRiverflowModelId(input.model)) {
      if (input.negativePrompt) {
        throw new RunwareError('RIVERFLOW_NEGATIVE_PROMPT_UNSUPPORTED', {
          code: 'unsupportedParameter',
          body: { parameter: 'negativePrompt' },
        });
      }
    } else if (input.negativePrompt) {
      imageTask.negativePrompt = input.negativePrompt;
    }

    const json = await runwareRequest([imageTask]);
    const err = findError(json);
    if (err) throw err;
    const success = await pollImageInference(input.taskUUID, 't2i_image', json);
    const url = String(success.imageURL ?? '');
    const bytes = await downloadBytes(url);
    return {
      url,
      bytes,
      model: input.model,
      cost: typeof success.cost === 'number' ? success.cost : undefined,
      mime: outputFormat === 'JPEG' ? 'image/jpeg' : 'image/png',
      ...(sizeEvidence ? { size_evidence: sizeEvidence } : {}),
    };
  }

  /**
   * Submit I2I once (async delivery). Returns Runware taskUUID as provider job id.
   * Does NOT poll. Caller must persist id before leaving the Workflow step.
   */
  async function submitI2IOnce(input: {
    model: string;
    prompt: string;
    imageDataUrl: string;
    taskUUID: string;
    imageSize?: string;
    negativePrompt?: string;
    outputFormat?: 'PNG' | 'JPEG';
    signal?: AbortSignal;
  }): Promise<{
    providerJobId: string;
    immediateCompleted: boolean;
    artifactUrl?: string;
    cost?: number;
  }> {
    if (isRiverflowModelId(input.model) && input.negativePrompt) {
      throw new RunwareError('RIVERFLOW_NEGATIVE_PROMPT_UNSUPPORTED', {
        code: 'unsupportedParameter',
        body: { parameter: 'negativePrompt' },
      });
    }
    const { width, height } = parseSize(input.imageSize ?? '1024x1024');
    const outputFormat = input.outputFormat ?? 'PNG';
    const imageTask: JsonRecord = {
      taskType: 'imageInference',
      taskUUID: input.taskUUID,
      model: input.model,
      positivePrompt: input.prompt,
      width,
      height,
      inputs: { referenceImages: [input.imageDataUrl] },
      outputFormat,
      deliveryMethod: 'async',
      includeCost: true,
    };
    if (!isRiverflowModelId(input.model) && input.negativePrompt) {
      imageTask.negativePrompt = input.negativePrompt;
    }

    const json = await runwareRequest([imageTask], { signal: input.signal });
    const err = findError(json);
    if (err) throw err;
    const success = findSuccessItem(json, input.taskUUID);
    const artifactUrl = success ? String(success.imageURL ?? '') : undefined;
    return {
      providerJobId: input.taskUUID,
      immediateCompleted: Boolean(success?.imageURL),
      ...(artifactUrl ? { artifactUrl } : {}),
      cost: typeof success?.cost === 'number' ? success.cost : undefined,
    };
  }

  /**
   * Image→image (style / instruction edit) via imageInference + referenceImages.
   * Same contract as generateEndScene (confirmed Runware pattern in this repo).
   * Live Riverflow success is not assumed — callers must treat provider errors honestly.
   * @deprecated Prefer submitI2IOnce + durable checkOnce for long media.
   */
  async function submitAndPollI2I(input: {
    model: string;
    prompt: string;
    imageDataUrl: string;
    taskUUID: string;
    imageSize?: string;
    negativePrompt?: string;
    outputFormat?: 'PNG' | 'JPEG';
  }): Promise<{ url: string; bytes: Uint8Array; model: string; cost?: number; mime: string }> {
    const submitted = await submitI2IOnce(input);
    let success: JsonRecord | null = null;
    if (submitted.immediateCompleted && submitted.artifactUrl) {
      success = { imageURL: submitted.artifactUrl, cost: submitted.cost };
    } else {
      success = await pollAsyncTask(input.taskUUID, RUNWARE_IMAGE_POLL, { stage: 'i2i_image' });
    }
    const url = String(success?.imageURL ?? submitted.artifactUrl ?? '');
    if (!url) throw new RunwareError('No imageURL in Runware i2i response', { body: success });
    const bytes = await downloadBytes(url);
    return {
      url,
      bytes,
      model: input.model,
      cost: typeof success?.cost === 'number' ? success.cost : submitted.cost,
      mime: (input.outputFormat ?? 'PNG') === 'JPEG' ? 'image/jpeg' : 'image/png',
    };
  }

  async function generateEndScene(input: {
    model: string;
    prompt: string;
    imageDataUrl: string;
    taskUUID: string;
    imageSize?: string;
    negativePrompt?: string;
  }): Promise<{ url: string; bytes: Uint8Array; model: string; cost?: number }> {
    // Unified I2I submit guard (Riverflow negativePrompt reject/omit).
    const r = await submitAndPollI2I({
      model: input.model,
      prompt: input.prompt,
      imageDataUrl: input.imageDataUrl,
      taskUUID: input.taskUUID,
      imageSize: input.imageSize,
      negativePrompt: input.negativePrompt,
    });
    return { url: r.url, bytes: r.bytes, model: r.model, cost: r.cost };
  }

  /**
   * Outpaint / extend via imageInference + outpaint extents.
   * - `bfl:flux@outpainting`: prompt-less; dims derived from seed + extents (no width/height).
   * - Legacy expand / fill models: seedImage + explicit width/height (= seed + extents).
   * @see https://runware.ai/docs/models/bfl-flux-outpainting
   * @see https://runware.ai/docs/learn/image-outpainting
   */
  async function submitAndPollOutpaint(input: {
    model: string;
    prompt?: string;
    imageDataUrl: string;
    taskUUID: string;
    width?: number;
    height?: number;
    outpaint: { top: number; right: number; bottom: number; left: number; blur?: number };
    negativePrompt?: string;
    /** Prefer fast for recovery pipelines (FLUX Outpainting settings.mode). */
    mode?: 'high' | 'fast';
    autoCrop?: boolean;
  }): Promise<{ url: string; bytes: Uint8Array; model: string; cost?: number }> {
    const isFluxOutpaint = /flux@outpainting|bfl:flux@outpainting/i.test(input.model);
    const imageTask: JsonRecord = isFluxOutpaint
      ? {
          taskType: 'imageInference',
          taskUUID: input.taskUUID,
          model: input.model,
          inputs: { image: input.imageDataUrl },
          outpaint: {
            top: input.outpaint.top,
            right: input.outpaint.right,
            bottom: input.outpaint.bottom,
            left: input.outpaint.left,
          },
          settings: {
            autoCrop: input.autoCrop !== false,
            mode: input.mode ?? 'fast',
          },
          outputFormat: 'PNG',
          deliveryMethod: 'async',
          includeCost: true,
        }
      : {
          taskType: 'imageInference',
          taskUUID: input.taskUUID,
          model: input.model,
          positivePrompt: input.prompt || '__BLANK__',
          width: input.width,
          height: input.height,
          seedImage: input.imageDataUrl,
          outpaint: {
            top: input.outpaint.top,
            right: input.outpaint.right,
            bottom: input.outpaint.bottom,
            left: input.outpaint.left,
            ...(typeof input.outpaint.blur === 'number' ? { blur: input.outpaint.blur } : {}),
          },
          outputFormat: 'PNG',
          deliveryMethod: 'async',
          includeCost: true,
        };
    if (!isFluxOutpaint && input.negativePrompt) {
      imageTask.negativePrompt = input.negativePrompt;
    }

    const json = await runwareRequest([imageTask]);
    const err = findError(json);
    if (err) throw err;
    const success = await pollImageInference(input.taskUUID, 'outpaint_image', json);
    const url = String(success.imageURL ?? '');
    const bytes = await downloadBytes(url);
    return {
      url,
      bytes,
      model: input.model,
      cost: typeof success.cost === 'number' ? success.cost : undefined,
    };
  }

  async function submitAndPollI2V(input: {
    model: string;
    prompt: string;
    imageDataUrl: string;
    endImageDataUrl: string;
    taskUUID: string;
    negativePrompt?: string;
    duration?: number;
    resolution?: string;
  }): Promise<{
    videoURL: string;
    bytes: Uint8Array;
    model: string;
    cost?: number;
    duration_seconds: number;
  }> {
    const duration = input.duration ?? 5;
    const isFast = /fast/i.test(input.model);
    const task: JsonRecord = {
      taskType: 'videoInference',
      taskUUID: input.taskUUID,
      model: input.model,
      positivePrompt: input.prompt,
      duration,
      deliveryMethod: 'async',
      inputs: {
        frameImages: [
          { image: input.imageDataUrl, frame: 'first' },
          { image: input.endImageDataUrl, frame: 'last' },
        ],
      },
      settings: { audio: false },
      includeCost: true,
    };
    if (input.negativePrompt) task.negativePrompt = input.negativePrompt;
    if (isFast) {
      task.resolution = input.resolution ?? '480p';
    } else {
      task.resolution = input.resolution ?? '720p';
    }

    const json = await runwareRequest([task]);
    const err = findError(json);
    if (err) throw err;

    let success = findSuccessItem(json, input.taskUUID);
    if (!success?.videoURL) {
      const row = asRecord(
        (Array.isArray(json.data) ? json.data : []).find(
          (item) => asRecord(item)?.taskUUID === input.taskUUID,
        ),
      );
      if (row?.videoURL) {
        success = row;
      } else {
        success = await pollAsyncTask(input.taskUUID, RUNWARE_VIDEO_POLL, {
          stage: 'i2v_render',
        });
      }
    }
    const videoURL = String(success?.videoURL ?? '');
    if (!videoURL) throw new RunwareError('No videoURL in Runware I2V response', { body: success });
    const bytes = await downloadBytes(videoURL);
    return {
      videoURL,
      bytes,
      model: input.model,
      cost: typeof success?.cost === 'number' ? success.cost : undefined,
      duration_seconds: duration,
    };
  }

  return {
    runwareRequest,
    checkOnce,
    pollAsyncTask,
    downloadBytes,
    textInference,
    textInferenceVision,
    submitAndPollT2I,
    submitI2IOnce,
    submitAndPollI2I,
    submitAndPollOutpaint,
    generateEndScene,
    submitAndPollI2V,
  };
}

export type RunwareClient = ReturnType<typeof createRunwareClient>;

/** Map OpenRouter-style ids to Runware AIR when snapshot only froze OR binding. */
export function toRunwareModelId(providerModelId: string): string {
  if (providerModelId.includes(':') && !providerModelId.includes('/')) {
    return providerModelId;
  }
  const map: Record<string, string> = {
    'moonshotai/kimi-k2.6': 'moonshotai:kimi@k2.6',
  };
  return map[providerModelId] ?? providerModelId.replace('/', ':').replace(/kimi-k2\.6/, 'kimi@k2.6');
}

export function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  let binary = '';
  const chunk = 0x2000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode.apply(null, Array.from(slice) as number[]);
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}
