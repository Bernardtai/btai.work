/**
 * Live Social Post Pack pipeline:
 * writer (captions Markdown) → Seedream T2I × N (capped) → image_set artifacts.
 * Outcome-first; no model/provider strings in user-facing captions.
 */

import { createOpenRouterTextProvider } from './text/openrouter';
import { createRunwareTextProvider } from './text/runware';
import {
  completeCatalogText,
  hasCatalogTextBindings,
  resolvePipelineTextBindings,
} from './text/catalog-text';
import type { PipelineTextProviderOptions } from './text/pipeline-text-options';
import { withOfficialTextGuardrails, OFFICIAL_TEXT_MAX_OUTPUT_TOKENS } from './text/official-text-rules';
import {
  createRunwareClient,
  resolveSeedreamImageSize,
  uuidFromSeed,
} from './runware';
import type { ProviderUsage } from './registry';
import type { TextInferenceCompletion } from './text/types';

/** Legacy fallback when bindings not provided. */
const RUNWARE_WRITER_MODEL = 'deepseek:v4@flash';
const OPENROUTER_WRITER_MODEL = 'google/gemini-3.5-flash-lite';
const IMAGE_MODEL = 'bytedance:seedream@5.0-lite';
/** Live sample / default pack size — must match Quote image cap. */
export const SOCIAL_POST_IMAGE_COUNT = 3;

const TEXT_USD_PER_M_INPUT = 0.076;
const TEXT_USD_PER_M_OUTPUT = 0.153;

export interface SocialPostPipelineInput extends PipelineTextProviderOptions {
  text?: string;
  taskId?: string;
  maxProviderUsd?: number;
  spentProviderUsd?: number;
  /** Override image count for tests (≤ SOCIAL_POST_IMAGE_COUNT). */
  image_count?: number;
}

export interface SocialPostImageArtifact {
  write_id: string;
  artifact_key: string;
  bytes: Uint8Array;
  mime: 'image/png';
}

export interface SocialPostPipelineResult {
  captions_markdown: string;
  captions_key: string;
  images: SocialPostImageArtifact[];
  usage: ProviderUsage;
  provider_cost_usd: number;
  prompt_summary: string;
  image_count: number;
}

function estimateTextUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * TEXT_USD_PER_M_INPUT +
    (outputTokens / 1_000_000) * TEXT_USD_PER_M_OUTPUT
  );
}

function buildWriterPrompt(brief: string): string {
  return `You write a social media post pack in Markdown for a fictional brand.

Rules:
- Output Markdown only (no code fences, no AI meta commentary, no model/provider names).
- Structure:
  # Pack title
  ## Post 1
  - Hook line
  - Body (2–4 short sentences)
  - Hashtags (3–6)
  - Image direction: one concrete visual sentence for the illustrator
  ## Post 2
  (same fields)
  ## Post 3
  (same fields)
- Keep tone friendly and on-brand. Language matches the brief (Traditional Chinese stays zh-TW; default English if mixed/unknown).
- Do not claim live metrics, ratings, or popularity. Do not invent real celebrity/trademark endorsements.

Brief:
${brief}`;
}

async function completeWriter(input: SocialPostPipelineInput, brief: string): Promise<{
  written: TextInferenceCompletion;
  provider: string;
}> {
  const systemPrompt = withOfficialTextGuardrails(
    'Write social post packs in Markdown. No model names. No fake engagement metrics.',
  );
  const messages = [{ role: 'user' as const, content: buildWriterPrompt(brief) }];
  const bindings = resolvePipelineTextBindings(
    input.textBindings ?? input.writerBindings,
    input.workersAi,
  );

  if (hasCatalogTextBindings(bindings)) {
    const written = await completeCatalogText({
      bindings: bindings!,
      systemPrompt,
      messages,
      maxOutputTokens: OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
      temperature: 0.5,
      openRouterApiKey: input.openRouterApiKey,
      runwareApiKey: input.runwareApiKey,
      workersAi: input.workersAi,
      workersAiInferenceMode: input.workersAiInferenceMode,
      fetchImpl: input.fetchImpl,
      referer: input.referer,
    });
    return { written, provider: written.provider };
  }

  if (input.runwareApiKey) {
    const rw = createRunwareTextProvider({
      apiKey: input.runwareApiKey,
      fetchImpl: input.fetchImpl,
    });
    return {
      written: await rw.complete({
        model: RUNWARE_WRITER_MODEL,
        systemPrompt,
        messages,
        maxOutputTokens: OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
        temperature: 0.5,
      }),
      provider: 'runware',
    };
  }
  if (input.openRouterApiKey) {
    const or = createOpenRouterTextProvider({
      apiKey: input.openRouterApiKey,
      fetchImpl: input.fetchImpl,
    });
    return {
      written: await or.complete({
        model: OPENROUTER_WRITER_MODEL,
        systemPrompt,
        messages,
        maxOutputTokens: OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
        temperature: 0.5,
      }),
      provider: 'openrouter',
    };
  }
  throw new Error('SOCIAL_POST_WRITER_KEY_MISSING');
}

function extractImageDirections(markdown: string, count: number): string[] {
  const dirs: string[] = [];
  const re = /Image direction:\s*(.+)$/gim;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markdown)) && dirs.length < count) {
    const line = m[1]!.trim();
    if (line) dirs.push(line);
  }
  while (dirs.length < count) {
    dirs.push(
      `Clean flat illustration for social post ${dirs.length + 1}, limited palette, no text glyphs, no logos`,
    );
  }
  return dirs.slice(0, count);
}

export async function runSocialPostPipeline(
  input: SocialPostPipelineInput,
): Promise<SocialPostPipelineResult> {
  if (!input.runwareApiKey) throw new Error('RUNWARE_API_KEY_MISSING');
  const brief =
    input.text?.trim() ||
    'Fictional brand: Cedar & Steam cafe. Autumn latte launch for Instagram.';
  const imageCount = Math.min(
    SOCIAL_POST_IMAGE_COUNT,
    Math.max(1, input.image_count ?? SOCIAL_POST_IMAGE_COUNT),
  );
  const maxUsd = input.maxProviderUsd ?? 0.25;
  const spentBase =
    input.spentProviderUsd ?? (Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0);
  if (spentBase + maxUsd >= 4.5) {
    throw new Error('SOCIAL_POST_BUDGET_STOP');
  }

  const { written, provider: textProvider } = await completeWriter(input, brief);
  const captions = written.text?.trim();
  if (!captions || captions.length < 80) throw new Error('SOCIAL_POST_CAPTIONS_EMPTY');
  const inputTokens = written.inputTokens ?? Math.ceil(brief.length / 4);
  const outputTokens = written.outputTokens ?? Math.ceil(captions.length / 4);
  let costUsd = written.costUsd ?? estimateTextUsd(inputTokens, outputTokens);

  const taskId = input.taskId ?? crypto.randomUUID();
  const captionsKey = `users/sample/artifacts/${taskId}/captions.md`;
  const directions = extractImageDirections(captions, imageCount);
  const rw = createRunwareClient({
    apiKey: input.runwareApiKey,
    fetchImpl: input.fetchImpl,
  });
  const images: SocialPostImageArtifact[] = [];

  for (let i = 0; i < imageCount; i += 1) {
    if (spentBase + costUsd + 0.08 >= 4.5) {
      throw new Error('SOCIAL_POST_BUDGET_STOP_MID_IMAGES');
    }
    const writeId = `post-${i + 1}.png`;
    const uuid = await uuidFromSeed(`${taskId}:social-post:${i}`);
    const imageSize = resolveSeedreamImageSize({
      prompt: directions[i]!,
      defaultSize: '1024x1024',
    });
    const img = await rw.submitAndPollT2I({
      model: IMAGE_MODEL,
      prompt: `${directions[i]!}. Square social post illustration, flat limited palette, no readable text, no watermark, no celebrity likeness. Avoid photorealistic, watermark, logo, readable text, faces, NSFW.`,
      taskUUID: uuid,
      imageSize,
      outputFormat: 'PNG',
    });
    costUsd += img.cost ?? 0.03;
    if (costUsd > maxUsd) {
      throw new Error(`SOCIAL_POST_HARD_CAP:${costUsd}`);
    }
    images.push({
      write_id: writeId,
      artifact_key: `users/sample/artifacts/${taskId}/${writeId}`,
      bytes: img.bytes,
      mime: 'image/png',
    });
  }

  return {
    captions_markdown: captions,
    captions_key: captionsKey,
    images,
    usage: {
      provider: textProvider,
      model_route: 'social-post-pack',
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      image_count: images.length,
      provider_cost_usd: costUsd,
    },
    provider_cost_usd: costUsd,
    prompt_summary: brief.slice(0, 160),
    image_count: images.length,
  };
}

/** Deterministic mock pack for MOCK_AI_PROVIDERS / unit tests (no paid API). */
export function mockSocialPostPipeline(brief: string): SocialPostPipelineResult {
  const captions = `# Cedar Steam Autumn Pack

## Post 1
- Hook line: Steam rises — autumn arrives
- Body: Our fictional cedar-roast latte is back for the season. Soft spice, no hype metrics.
- Hashtags: #CedarSteam #AutumnLatte #FictionalCafe
- Image direction: Flat illustration of a ceramic mug with steam curls and cedar leaf, soft terracotta palette

## Post 2
- Hook line: Slow mornings, warm cups
- Body: Pair the latte with a quiet window seat. Totally made-up cafe, totally cozy.
- Hashtags: #SlowMorning #LatteArt #CozyCorner
- Image direction: Geometric cafe window with rain dots and warm lamp glow, limited palette

## Post 3
- Hook line: Three sips to golden hour
- Body: Invite a friend for a fictional tasting flight. No ratings, just ritual.
- Hashtags: #GoldenHour #CafeRitual #Friends
- Image direction: Three small cups in a row on wood, soft evening light shapes, no logos
`;
  const pngHeader = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
  const pad = new Uint8Array(2400);
  pad.set(pngHeader, 0);
  const images: SocialPostImageArtifact[] = [1, 2, 3].map((n) => ({
    write_id: `post-${n}.png`,
    artifact_key: `artifacts/mock-social-post-${n}.png`,
    bytes: pad,
    mime: 'image/png' as const,
  }));
  return {
    captions_markdown: captions,
    captions_key: 'artifacts/mock-social-captions.md',
    images,
    usage: {
      provider: 'mock',
      model_route: 'social-post-pack',
      input_tokens: Math.ceil(brief.length / 4),
      output_tokens: Math.ceil(captions.length / 4),
      image_count: 3,
      provider_cost_usd: 0,
    },
    provider_cost_usd: 0,
    prompt_summary: brief.slice(0, 160),
    image_count: 3,
  };
}
