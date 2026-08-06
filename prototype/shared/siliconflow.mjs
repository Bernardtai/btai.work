/** PROTOTYPE — SiliconFlow client (CN endpoint; this API key rejects api.siliconflow.com). */

const DEFAULT_BASE = 'https://api.siliconflow.cn/v1';

export function getApiBase() {
  return process.env.SILICONFLOW_API_BASE || DEFAULT_BASE;
}

export function getApiKey() {
  const key = process.env.SILICONFLOW_API_KEY;
  if (!key) throw new Error('SILICONFLOW_API_KEY missing in .env');
  return key;
}

async function sfFetch(path, body) {
  const res = await fetch(`${getApiBase()}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getApiKey()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`SiliconFlow ${path} non-JSON (${res.status}): ${text.slice(0, 200)}`);
  }
  if (!res.ok) {
    const err = new Error(json.message || `SiliconFlow ${path} HTTP ${res.status}`);
    err.status = res.status;
    err.code = json.code;
    err.body = json;
    throw err;
  }
  return json;
}

export function pickImageSize(width, height) {
  const ratio = width / height;
  if (ratio > 1.15) return '1280x720';
  if (ratio < 0.87) return '720x1280';
  return '960x960';
}

/** Seedance 2.0 IDs to probe first (480p fast variants per product spec). SF CN may not host them yet. */
const SEEDANCE_CANDIDATES = [
  'Seedance/seedance-2.0-fast-480p',
  'Seedance/seedance-2.0-480p',
  'Seedance/seedance-2.0-fast',
  'Seedance/seedance-2.0',
  'ByteDance/Seedance-2.0',
  'bytedance/seedance-2.0',
  'Seedance/Seedance-2.0-Fast',
];

/** Snow crew: try Seedance 2.0 (480 fast) first, then Wan2.2 I2V fallback. */
export function resolveSnowI2VModelCandidates() {
  const envModel =
    process.env.SILICONFLOW_MODEL_I2V || process.env.SILICONFLOW_MODEL_SEEDANCE;
  const ordered = [
    ...(envModel ? [envModel] : []),
    ...SEEDANCE_CANDIDATES,
    resolveI2VFallbackModel(),
    process.env.SILICONFLOW_MODEL_TEXT_TO_VIDEO,
  ].filter(Boolean);
  return [...new Set(ordered)];
}

export function resolveI2VModel() {
  return (
    process.env.SILICONFLOW_MODEL_I2V ||
    process.env.SILICONFLOW_MODEL_TEXT_TO_VIDEO ||
    process.env.SILICONFLOW_MODEL_SEEDANCE ||
    'Seedance/seedance-2.0'
  );
}

export function resolveI2VFallbackModel() {
  return (
    process.env.SILICONFLOW_MODEL_TEXT_TO_VIDEO_FAILBACK ||
    'Wan-AI/Wan2.2-I2V-A14B'
  );
}

/**
 * SiliconFlow /video/submit I2V schema (2026-07): single `image` only.
 * No documented image2 / end_image / last_frame — probe with probeI2VEndImageSupport().
 */
export async function submitI2V({
  imageDataUrl,
  prompt,
  imageSize,
  seed,
  model,
  image2DataUrl,
  endImageDataUrl,
}) {
  const body = {
    model: model || resolveI2VModel(),
    prompt,
    image_size: imageSize,
    image: imageDataUrl,
  };
  if (seed != null) body.seed = seed;
  // Undocumented keys — only sent when caller explicitly opts in (probe / future API).
  if (image2DataUrl) body.image2 = image2DataUrl;
  if (endImageDataUrl) body.end_image = endImageDataUrl;
  return sfFetch('/video/submit', body);
}

/** One-shot probe: does /video/submit accept image2 or end_image? Returns { image2, end_image }. */
export async function probeI2VEndImageSupport({ imageDataUrl, imageSize, model } = {}) {
  const m = model || resolveI2VFallbackModel();
  const tinyPrompt = 'test probe';
  const results = { image2: false, end_image: false, errors: {} };
  for (const [key, value] of [
    ['image2', { image2DataUrl: imageDataUrl }],
    ['end_image', { endImageDataUrl: imageDataUrl }],
  ]) {
    try {
      await submitI2V({
        imageDataUrl,
        prompt: tinyPrompt,
        imageSize: imageSize || '960x960',
        model: m,
        ...value,
      });
      results[key] = true;
    } catch (err) {
      results.errors[key] = err.message || String(err);
    }
  }
  return results;
}

/** Try Seedance 2.0 (or env model), then Wan2.2 fallback. */
export async function submitI2VWithModelFallback(
  params,
  { onModelAttempt, candidates: customCandidates } = {},
) {
  const candidates =
    customCandidates ||
    [...new Set([resolveI2VModel(), ...SEEDANCE_CANDIDATES, resolveI2VFallbackModel()])];
  let lastErr;
  for (const model of candidates) {
    try {
      onModelAttempt?.(model);
      const submit = await submitI2V({ ...params, model });
      return { ...submit, modelUsed: model };
    } catch (err) {
      lastErr = err;
      if (err.code === 20012 || /does not exist/i.test(err.message || '')) continue;
      throw err;
    }
  }
  throw lastErr;
}

export async function pollVideo(requestId, { intervalMs = 10_000, maxAttempts = 90, onTick }) {
  for (let i = 0; i < maxAttempts; i++) {
    const status = await sfFetch('/video/status', { requestId });
    onTick?.(i, status);
    if (status.status === 'Succeed') return status;
    if (status.status === 'Failed') {
      const err = new Error(status.reason || 'I2V job failed');
      err.statusBody = status;
      throw err;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`I2V poll timeout for ${requestId}`);
}

export async function visionAnalyze({ imageDataUrl, prompt, model, maxTokens = 1200 }) {
  const visionModel =
    model ||
    process.env.SILICONFLOW_MODEL_VISION ||
    'Qwen/Qwen3-VL-8B-Instruct';
  const content = await chatCompletion({
    model: visionModel,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: imageDataUrl } },
          { type: 'text', text: prompt },
        ],
      },
    ],
    maxTokens,
    temperature: 0.2,
  });
  return { raw: content, model: visionModel };
}

export async function chatCompletion({
  model,
  messages,
  maxTokens = 4096,
  temperature = 0.7,
  returnMeta = false,
}) {
  const res = await fetch(`${getApiBase()}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getApiKey()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature }),
  });
  const json = await res.json();
  if (!res.ok) {
    const err = new Error(json.error?.message || json.message || `chat HTTP ${res.status}`);
    err.body = json;
    throw err;
  }
  const content = json.choices[0].message.content;
  if (returnMeta) {
    return {
      content,
      usage: json.usage ?? null,
      model: json.model || model,
    };
  }
  return content;
}

export async function generateImage({ prompt, imageSize = '1024x1024' }) {
  const model = process.env.SILICONFLOW_MODEL_TEXT_TO_IMAGE || 'Qwen/Qwen-Image';
  const json = await sfFetch('/images/generations', {
    model,
    prompt,
    image_size: imageSize,
    num_inference_steps: 20,
    cfg: 4,
  });
  const url = json.images?.[0]?.url || json.data?.[0]?.url;
  if (!url) throw new Error('No image URL in response');
  return url;
}

/** Seedream 5.0 Pro model IDs to probe on SiliconFlow (may not be hosted yet). */
const SEEDREAM_CANDIDATES = [
  process.env.SILICONFLOW_MODEL_SEEDREAM,
  'Seedream/Seedream-5.0-Pro',
  'Seedream/seedream-5.0-pro',
  'ByteDance/Seedream-5.0-Pro',
  'ByteDance-Seed/Seedream-5.0-Pro',
  'doubao-seedream-5-0-pro',
].filter(Boolean);

const SEEDREAM_IMAGE_FALLBACK =
  process.env.SILICONFLOW_MODEL_TEXT_TO_IMAGE || 'Qwen/Qwen-Image';

/**
 * Single-reference storyboard generation: Seedream 5.0 Pro first, then Qwen/Qwen-Image I2I.
 * Does NOT use image2 / dual-image edit flow.
 */
export async function generateStoryboardSeedream({
  prompt,
  imageDataUrl,
  imageSize = '1664x928',
  numInferenceSteps = 28,
  cfg = 4,
  onModelAttempt,
}) {
  const candidates = [...new Set([...SEEDREAM_CANDIDATES, SEEDREAM_IMAGE_FALLBACK])];
  let lastErr;
  let probed = [];

  for (const model of candidates) {
    const isSeedream = /seedream/i.test(model);
    onModelAttempt?.(model);
    try {
      const body = {
        model,
        prompt,
        image: imageDataUrl,
        image_size: imageSize,
        num_inference_steps: numInferenceSteps,
      };
      if (!/qwen-image-edit/i.test(model)) body.cfg = cfg;
      const json = await sfFetch('/images/generations', body);
      const url = json.images?.[0]?.url || json.data?.[0]?.url;
      if (!url) throw new Error('No image URL in storyboard response');
      return { url, modelUsed: model, probed, seedreamUsed: isSeedream };
    } catch (err) {
      lastErr = err;
      probed.push({ model, status: 'failed', error: err.message, code: err.code });
      if (err.code === 20012 || /does not exist/i.test(err.message || '')) continue;
      throw err;
    }
  }
  throw lastErr || new Error('No Seedream/image model available');
}

/** Image edit / blend — used for start↔end transition frame (Qwen Image Edit). */
export async function editBlendImage({ prompt, imageDataUrl, image2DataUrl }) {
  const model =
    process.env.SILICONFLOW_MODEL_IMAGE_TO_IMAGE || 'Qwen/Qwen-Image-Edit-2509';
  const json = await sfFetch('/images/generations', {
    model,
    prompt,
    image: imageDataUrl,
    image2: image2DataUrl,
    num_inference_steps: 20,
    cfg: 4,
  });
  const url = json.images?.[0]?.url || json.data?.[0]?.url;
  if (!url) throw new Error('No edited image URL in response');
  return url;
}

export async function submitI2VWithRetry(
  params,
  { maxAttempts = 3, onAttempt, useModelFallback = false, modelCandidates } = {},
) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      onAttempt?.(attempt);
      const submit = useModelFallback
        ? await submitI2VWithModelFallback(params, {
            candidates: modelCandidates,
            onModelAttempt: (m) => onAttempt?.(attempt, m),
          })
        : await submitI2V(params);
      const done = await pollVideo(submit.requestId, params.pollOptions);
      const videoUrl = done.results?.videos?.[0]?.url;
      if (!videoUrl) throw new Error('No video URL in Succeed response');
      const apiParams = {
        image: true,
        image2: Boolean(params.image2DataUrl),
        end_image: Boolean(params.endImageDataUrl),
        image_size: params.imageSize,
        prompt_chars: params.prompt?.length ?? 0,
      };
      return {
        videoUrl,
        requestId: submit.requestId,
        modelUsed: submit.modelUsed || params.model || resolveI2VModel(),
        apiParams,
      };
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) await new Promise((r) => setTimeout(r, 5000));
    }
  }
  throw lastErr;
}

/** Qwen-Image-Edit-2509: image + optional image2 for start/end blending */
export async function editImage({
  prompt,
  image,
  image2,
  imageSize,
  numInferenceSteps = 20,
  cfg = 4,
}) {
  const model =
    process.env.SILICONFLOW_MODEL_IMAGE_TO_IMAGE || 'Qwen/Qwen-Image-Edit-2509';
  const body = { model, prompt, image, num_inference_steps: numInferenceSteps, cfg };
  if (image2) body.image2 = image2;
  if (imageSize) body.image_size = imageSize;
  const json = await sfFetch('/images/generations', body);
  const url = json.images?.[0]?.url || json.data?.[0]?.url;
  if (!url) throw new Error('No image URL in edit response');
  return url;
}

export async function downloadToFile(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed ${res.status}: ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const { writeFileSync } = await import('node:fs');
  writeFileSync(destPath, buf);
  return destPath;
}
