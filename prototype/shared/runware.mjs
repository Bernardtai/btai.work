/** PROTOTYPE — Runware client (api.runware.ai). SiliconFlow successor for Seedream + Seedance. */

import { randomUUID } from 'node:crypto';

const DEFAULT_BASE = 'https://api.runware.ai/v1';

/** Face-identity priority: full Seedance 2.0 → 1.5 Pro → Kling → fast fallback. */
const SEEDANCE_CANDIDATES = [
  process.env.RUNWARE_MODEL_I2V,
  process.env.RUNWARE_MODEL_SEEDANCE,
  'bytedance:seedance@2.0',
  'bytedance:seedance@1.5-pro',
  'klingai:kling-video@3-standard',
  'klingai:kling-video@3.0-turbo',
  'bytedance:seedance@2.0-fast',
].filter(Boolean);

/** Models confirmed in Runware docs to support inputs.frameImages (first/last). */
export const RUNWARE_I2V_FRAME_MODELS = [
  'bytedance:seedance@2.0',
  'bytedance:seedance@2.0-fast',
  'bytedance:seedance@1.5-pro',
  'klingai:kling-video@3-standard',
  'klingai:kling-video@3.0-turbo',
  'klingai:kling-video@o3-pro',
];

const SEEDREAM_CANDIDATES = [
  process.env.RUNWARE_MODEL_SEEDREAM,
  'bytedance:seedream@5.0-pro',
  'bytedance:seedream@5.0-lite',
].filter(Boolean);

export function getApiBase() {
  return process.env.RUNWARE_API_BASE || DEFAULT_BASE;
}

export function getApiKey() {
  const key = process.env.RUNWARE_API_KEY;
  if (!key) throw new Error('RUNWARE_API_KEY missing in .env');
  return key;
}

export function pickImageSize(width, height) {
  const ratio = width / height;
  if (ratio > 1.15) return '1280x720';
  if (ratio < 0.87) return '720x1280';
  return '960x960';
}

export function resolveI2VFallbackModel() {
  return process.env.RUNWARE_MODEL_I2V_FALLBACK || 'bytedance:seedance@2.0';
}

export function resolveSnowI2VModelCandidates() {
  return [...new Set([...SEEDANCE_CANDIDATES, resolveI2VFallbackModel()])];
}

async function runwareRequest(tasks) {
  const res = await fetch(getApiBase(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getApiKey()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(tasks),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Runware non-JSON (${res.status}): ${text.slice(0, 200)}`);
  }
  if (!res.ok) {
    const msg =
      json.errors?.[0]?.message ||
      json.data?.[0]?.error?.message ||
      json.message ||
      `Runware HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.code = json.errors?.[0]?.code || json.data?.[0]?.error?.code;
    err.body = json;
    throw err;
  }
  return json;
}

function parseSize(imageSize) {
  const [w, h] = imageSize.split('x').map(Number);
  return { width: w, height: h };
}

function findSuccessItem(json, taskUUID) {
  const items = json.data || [];
  const success = items.find(
    (item) => item.taskUUID === taskUUID && item.status === 'success',
  );
  if (success) return success;
  return items.find((item) => item.status === 'success' && (item.imageURL || item.videoURL));
}

function findError(json) {
  const errItem = json.errors?.[0] || json.data?.find((item) => item.status === 'error');
  if (!errItem) return null;
  const err = new Error(errItem.message || errItem.error?.message || 'Runware task failed');
  err.code = errItem.code || errItem.error?.code;
  err.body = errItem;
  return err;
}

/** Redact base64 / long URLs for manifest logging. */
export function redactRunwarePayload(task) {
  const redactImage = (value) => {
    if (typeof value !== 'string') return value;
    if (value.startsWith('data:')) {
      const mime = value.slice(5, value.indexOf(';')) || 'unknown';
      return `<data:${mime};base64,[${value.length} chars]>`;
    }
    if (value.length > 120) return `<url:${value.length} chars>`;
    return value;
  };

  const clone = structuredClone(task);
  if (clone.inputs?.frameImages) {
    clone.inputs.frameImages = clone.inputs.frameImages.map((item) => {
      if (typeof item === 'string') return redactImage(item);
      return {
        ...item,
        image: redactImage(item.image),
        inputImage: item.inputImage ? redactImage(item.inputImage) : undefined,
      };
    });
  }
  if (clone.inputs?.referenceImages) {
    clone.inputs.referenceImages = clone.inputs.referenceImages.map(redactImage);
  }
  return clone;
}

export async function pollAsyncTask(taskUUID, { intervalMs = 10_000, maxAttempts = 90, onTick }) {
  for (let i = 0; i < maxAttempts; i++) {
    const json = await runwareRequest([
      { taskType: 'getResponse', taskUUID },
    ]);
    const processing = json.data?.find(
      (item) => item.taskUUID === taskUUID && item.status === 'processing',
    );
    const success = findSuccessItem(json, taskUUID);
    const terminalErr = findError(json);

    onTick?.(i, {
      status: success ? 'Succeed' : processing ? 'Processing' : terminalErr ? 'Failed' : 'Processing',
      progress: processing?.progress,
    });

    if (terminalErr && !success) throw terminalErr;
    if (success) return success;

    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Runware poll timeout for ${taskUUID}`);
}

/** SiliconFlow-compatible poll wrapper. */
export async function pollVideo(requestId, options = {}) {
  const result = await pollAsyncTask(requestId, options);
  const videoUrl = result.videoURL;
  if (!videoUrl) throw new Error('No videoURL in Runware success response');
  return {
    status: 'Succeed',
    results: { videos: [{ url: videoUrl }] },
    cost: result.cost,
    videoUUID: result.videoUUID,
  };
}

/**
 * Runware I2V — inputs.frameImages with explicit first/last frames.
 * When endImageDataUrl is provided, both START and END crops are pinned.
 */
export async function submitI2V({
  imageDataUrl,
  prompt,
  imageSize,
  model,
  endImageDataUrl,
  referenceImageDataUrls,
  negativePrompt,
  duration = 5,
  resolution,
}) {
  const taskUUID = randomUUID();
  const modelId = model || SEEDANCE_CANDIDATES[0];
  const isFast = /fast/i.test(modelId);
  const isKling = /kling/i.test(modelId);

  const frameImages = endImageDataUrl
    ? [
        { image: imageDataUrl, frame: 'first' },
        { image: endImageDataUrl, frame: 'last' },
      ]
    : [{ image: imageDataUrl, frame: 'first' }];

  const inputs = { frameImages };
  // Seedance 2.0 rejects frameImages + referenceImages together — never mix them.
  if (referenceImageDataUrls?.length && !isKling && !endImageDataUrl) {
    inputs.referenceImages = referenceImageDataUrls;
  }

  const task = {
    taskType: 'videoInference',
    taskUUID,
    model: modelId,
    positivePrompt: prompt,
    duration,
    deliveryMethod: 'async',
    inputs,
    settings: { audio: false },
    includeCost: true,
  };

  if (negativePrompt) task.negativePrompt = negativePrompt;

  if (isFast) {
    task.resolution = resolution || '480p';
  } else if (isKling) {
    // Kling inherits dimensions from frameImages when provided.
  } else if (resolution || imageSize) {
    task.resolution = resolution || '720p';
  } else {
    const { width, height } = parseSize(imageSize || '1280x720');
    task.width = width;
    task.height = height;
  }

  // cameraFixed only supported on some Seedance variants (not 2.0-fast).
  if (/seedance@1\.5/i.test(modelId)) {
    task.providerSettings = { bytedance: { cameraFixed: true } };
  }

  const json = await runwareRequest([task]);
  const err = findError(json);
  if (err) throw err;

  return {
    requestId: taskUUID,
    taskUUID,
    model: modelId,
    apiPayload: redactRunwarePayload(task),
    frameImages: endImageDataUrl
      ? { first: 'source', last: 'end-scene' }
      : { first: 'source' },
    referenceImages: Boolean(inputs.referenceImages),
  };
}

export async function submitI2VWithModelFallback(params, { onModelAttempt, candidates } = {}) {
  const list = candidates || resolveSnowI2VModelCandidates();
  let lastErr;
  for (const model of list) {
    try {
      onModelAttempt?.(model);
      const submit = await submitI2V({ ...params, model });
      return { ...submit, modelUsed: model };
    } catch (err) {
      lastErr = err;
      if (/not found|does not exist|invalid model/i.test(err.message || '')) continue;
      throw err;
    }
  }
  throw lastErr || new Error('No Runware I2V model available');
}

/**
 * Seedream 5.0 Pro storyboard — single reference image via inputs.referenceImages.
 */
/**
 * Seedream 5.0 Pro — single end-scene image (not dual-panel storyboard).
 */
export async function generateEndScene({
  prompt,
  imageDataUrl,
  referenceImageDataUrls,
  imageSize = '1024x1024',
  negativePrompt,
  model,
  onModelAttempt,
}) {
  const { width, height } = parseSize(imageSize);
  const candidates = model ? [model, ...SEEDREAM_CANDIDATES] : SEEDREAM_CANDIDATES;
  let lastErr;
  const probed = [];

  for (const candidate of [...new Set(candidates)]) {
    const isSeedream = /seedream/i.test(candidate);
    onModelAttempt?.(candidate);
    const taskUUID = randomUUID();
    try {
      const imageTask = {
        taskType: 'imageInference',
        taskUUID,
        model: candidate,
        positivePrompt: prompt,
        width,
        height,
        inputs: {
          referenceImages: referenceImageDataUrls?.length
            ? referenceImageDataUrls
            : [imageDataUrl],
        },
        deliveryMethod: 'async',
        includeCost: true,
      };
      if (negativePrompt) imageTask.negativePrompt = negativePrompt;

      const json = await runwareRequest([imageTask]);
      const err = findError(json);
      if (err) throw err;
      let success = findSuccessItem(json, taskUUID);
      if (!success?.imageURL) {
        success = await pollAsyncTask(taskUUID, {
          intervalMs: 5000,
          maxAttempts: 120,
          onTick: (i, s) => onModelAttempt?.(`${candidate} poll ${i}: ${s.status}`),
        });
      }
      const url = success?.imageURL;
      if (!url) throw new Error('No imageURL in Runware end-scene response');
      return { url, modelUsed: candidate, probed, seedreamUsed: isSeedream, cost: success.cost };
    } catch (err) {
      lastErr = err;
      probed.push({ model: candidate, status: 'failed', error: err.message, code: err.code });
      if (/not found|does not exist|invalid model/i.test(err.message || '')) continue;
      throw err;
    }
  }
  throw lastErr || new Error('No Runware Seedream end-scene model available');
}

export async function generateStoryboardSeedream({
  prompt,
  imageDataUrl,
  referenceImageDataUrls,
  imageSize = '1664x928',
  negativePrompt,
  onModelAttempt,
}) {
  const { width, height } = parseSize(imageSize);
  let lastErr;
  const probed = [];

  for (const model of [...new Set(SEEDREAM_CANDIDATES)]) {
    const isSeedream = /seedream/i.test(model);
    onModelAttempt?.(model);
    const taskUUID = randomUUID();
    try {
      const imageTask = {
        taskType: 'imageInference',
        taskUUID,
        model,
        positivePrompt: prompt,
        width,
        height,
        inputs: {
          referenceImages: referenceImageDataUrls?.length
            ? referenceImageDataUrls
            : [imageDataUrl, imageDataUrl],
        },
        deliveryMethod: 'async',
        includeCost: true,
      };
      if (negativePrompt) imageTask.negativePrompt = negativePrompt;

      const json = await runwareRequest([imageTask]);
      const err = findError(json);
      if (err) throw err;
      let success = findSuccessItem(json, taskUUID);
      if (!success?.imageURL) {
        success = await pollAsyncTask(taskUUID, {
          intervalMs: 5000,
          maxAttempts: 120,
          onTick: (i, s) => onModelAttempt?.(`${model} poll ${i}: ${s.status}`),
        });
      }
      const url = success?.imageURL;
      if (!url) throw new Error('No imageURL in Runware storyboard response');
      return { url, modelUsed: model, probed, seedreamUsed: isSeedream, cost: success.cost };
    } catch (err) {
      lastErr = err;
      probed.push({ model, status: 'failed', error: err.message, code: err.code });
      if (/not found|does not exist|invalid model/i.test(err.message || '')) continue;
      throw err;
    }
  }
  throw lastErr || new Error('No Runware Seedream/image model available');
}

export async function downloadToFile(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed ${res.status}: ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const { writeFileSync } = await import('node:fs');
  writeFileSync(destPath, buf);
  return destPath;
}
