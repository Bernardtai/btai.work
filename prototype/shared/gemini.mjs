/** PROTOTYPE — Google Gemini vision chat (generateContent API). */

import { readFileSync } from 'node:fs';
import { extname } from 'node:path';

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const MODEL_CANDIDATES = [
  process.env.GEMINI_MODEL_VISION,
  'gemini-2.5-flash',
  'gemini-2.0-flash',
].filter(Boolean);

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function directApiKey() {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    null
  );
}

export function getApiKey() {
  const key = directApiKey();
  if (!key) {
    throw new Error(
      'Missing Gemini API key. Set GEMINI_API_KEY or GOOGLE_API_KEY in .env',
    );
  }
  return key;
}

function openRouterApiKey() {
  return process.env.OPENROUTER_API_KEY || null;
}

const OPENROUTER_VISION_MODELS = [
  process.env.OPENROUTER_MODEL_VISION,
  'moonshotai/kimi-k2.6',
  'meta-llama/llama-4-maverick',
  process.env.OPENROUTER_MODEL_VOICE,
  'google/gemini-2.5-flash',
].filter(Boolean);

function openRouterVisionModels() {
  return [...new Set(OPENROUTER_VISION_MODELS)];
}

export function resolveVisionModel() {
  return MODEL_CANDIDATES[0];
}

function mimeForPath(imagePath) {
  return MIME_BY_EXT[extname(imagePath).toLowerCase()] || 'image/jpeg';
}

function imagePart(imagePath) {
  const data = readFileSync(imagePath).toString('base64');
  return {
    inlineData: {
      mimeType: mimeForPath(imagePath),
      data,
    },
  };
}

async function generateWithOpenRouter(model, prompt, imagePath) {
  const key = openRouterApiKey();
  if (!key) throw new Error('OPENROUTER_API_KEY missing for Gemini vision fallback');

  const mime = mimeForPath(imagePath);
  const dataUrl = `data:${mime};base64,${readFileSync(imagePath).toString('base64')}`;
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        },
      ],
    }),
  });
  const json = await res.json();
  if (!res.ok) {
    const msg =
      json.error?.message || json.message || `OpenRouter HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.body = json;
    throw err;
  }
  const text = json.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenRouter returned empty text response');
  return { text, modelUsed: model, raw: json, via: 'openrouter' };
}

async function generateWithModel(model, contents) {
  const url = `${DEFAULT_BASE}/models/${model}:generateContent?key=${getApiKey()}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents }),
  });
  const json = await res.json();
  if (!res.ok) {
    const msg =
      json.error?.message ||
      json.message ||
      `Gemini HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.body = json;
    throw err;
  }
  const text = json.candidates?.[0]?.content?.parts
    ?.map((p) => p.text)
    .filter(Boolean)
    .join('\n');
  if (!text) throw new Error('Gemini returned empty text response');
  return { text, modelUsed: model, raw: json };
}

/**
 * Vision chat: prompt + local image path.
 * Tries gemini-2.5-flash first, falls back to gemini-2.0-flash.
 */
export async function visionChat({ prompt, imagePath, model, onModelAttempt }) {
  const contents = [
    {
      role: 'user',
      parts: [{ text: prompt }, imagePart(imagePath)],
    },
  ];

  const models = model ? [model] : MODEL_CANDIDATES;
  let lastErr;
  const probed = [];

  if (directApiKey()) {
    for (const candidate of [...new Set(models)]) {
      onModelAttempt?.(candidate);
      try {
        const result = await generateWithModel(candidate, contents);
        return { ...result, probed, fallbackFrom: probed.at(-1)?.requested };
      } catch (err) {
        lastErr = err;
        probed.push({
          model: candidate,
          status: 'failed',
          error: err.message,
          code: err.status,
        });
        const retryable =
          err.status === 404 ||
          /not found|does not exist|is not supported/i.test(err.message || '');
        if (retryable && models.indexOf(candidate) < models.length - 1) continue;
        if (retryable) continue;
        throw err;
      }
    }
  }

  for (const orModel of openRouterVisionModels()) {
    onModelAttempt?.(`${orModel} (openrouter)`);
    try {
      const result = await generateWithOpenRouter(orModel, prompt, imagePath);
      return { ...result, probed, fallbackFrom: 'openrouter' };
    } catch (err) {
      lastErr = err;
      probed.push({
        model: orModel,
        status: 'failed',
        error: err.message,
        code: err.status,
        via: 'openrouter',
      });
      const retryable =
        err.status === 403 ||
        err.status === 404 ||
        err.status === 400 ||
        /not available|not a valid model|no endpoints/i.test(err.message || '');
      if (retryable) continue;
      throw err;
    }
  }

  throw (
    lastErr ||
    new Error(
      'No Gemini vision model available. Set GEMINI_API_KEY/GOOGLE_API_KEY or OPENROUTER_API_KEY in .env',
    )
  );
}

/** Parse Gemini transition director response into two text fields. */
export function parseTransitionResponse(text) {
  const normalized = text.replace(/\r\n/g, '\n').trim();

  const endPatterns = [
    /(?:\(2\)|#{1,3}\s*2[\).:]?)\s*(?:a\s+)?(?:prompt\s+for\s+)?end\s+scene[^\n]*\n+([\s\S]+?)(?=\n#{1,3}\s|\n\(\d\)|$)/i,
    /end[- ]scene\s+prompt\s*:?\s*\n+([\s\S]+?)(?=\n#{1,3}|\n\(\d\)|$)/i,
    /(?:\(2\)|2[\).:])\s*([\s\S]+)$/i,
  ];
  const conceptPatterns = [
    /(?:\(1\)|#{1,3}\s*1[\).:]?)\s*(?:the\s+)?transition\s+concept[^\n]*\n+([\s\S]+?)(?=\n(?:\(2\)|#{1,3}\s*2|\*\*2|End[- ]scene))/i,
    /transition\s+concept\s*:?\s*\n+([\s\S]+?)(?=\n(?:\(2\)|end[- ]scene|#{1,3}\s*2))/i,
    /^([\s\S]+?)(?=\n(?:\(2\)|end[- ]scene|#{1,3}\s*2))/i,
  ];

  let transitionConcept = null;
  let endScenePrompt = null;

  for (const pattern of endPatterns) {
    const m = normalized.match(pattern);
    if (m?.[1]?.trim()) {
      endScenePrompt = m[1].trim();
      break;
    }
  }

  for (const pattern of conceptPatterns) {
    const m = normalized.match(pattern);
    if (m?.[1]?.trim()) {
      transitionConcept = m[1].trim();
      break;
    }
  }

  if (!transitionConcept || !endScenePrompt) {
    const blocks = normalized
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);
    if (!transitionConcept && blocks[0]) transitionConcept = blocks[0];
    if (!endScenePrompt && blocks[1]) endScenePrompt = blocks[1];
  }

  if (!transitionConcept || !endScenePrompt) {
    throw new Error(
      'Could not parse Gemini response into transition concept + end scene prompt',
    );
  }

  return { transitionConcept, endScenePrompt, rawText: normalized };
}
