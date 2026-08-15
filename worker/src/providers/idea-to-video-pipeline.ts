/**
 * Live Idea-to-Video Concept pipeline:
 * text brief + shot plan → Seedream style frame → Seedance I2V 5s.
 * Not pure T2V. Default silent (no video_processor BGM).
 * Text steps prefer Quote bindings (workers-ai) when provided; media stays Runware.
 */

import { createOpenRouterTextProvider } from './text/openrouter';
import { createRunwareTextProvider } from './text/runware';
import {
  completeCatalogText,
  hasCatalogTextBindings,
  resolvePipelineTextBindings,
} from './text/catalog-text';
import type { PipelineTextProviderOptions } from './text/pipeline-text-options';
import { withOfficialTextGuardrails } from './text/official-text-rules';
import {
  bytesToDataUrl,
  createRunwareClient,
  resolveSeedreamImageSize,
  uuidFromSeed,
} from './runware';
import type { IdeaToVideoIntermediate, ProviderUsage } from './registry';
import type { TextInferenceCompletion, TextInferenceProvider } from './text/types';

/** Legacy fallback when bindings not provided. */
const RUNWARE_TEXT_MODEL = 'deepseek:v4@flash';
const OPENROUTER_RESEARCHER = 'deepseek/deepseek-v4-flash-0731';
const OPENROUTER_WRITER = 'google/gemini-3.5-flash-lite';
const IMAGE_MODEL = 'bytedance:seedream@5.0-lite';
const I2V_MODEL = 'bytedance:seedance@2.0-fast';
const VIDEO_DURATION_SEC = 5;
const VIDEO_RESOLUTION = '480p';

const TEXT_USD_PER_M_INPUT = 0.076;
const TEXT_USD_PER_M_OUTPUT = 0.153;
const IMAGE_JUNIOR_USD_CEILING = 0.03;
const VIDEO_MID_USD_PER_SEC = 0.06;

export interface IdeaToVideoPipelineInput extends PipelineTextProviderOptions {
  text?: string;
  taskId?: string;
  userId?: string;
  maxProviderUsd?: number;
  spentProviderUsd?: number;
}

export interface IdeaToVideoPipelineResult {
  artifact_key: string;
  artifact_bytes: Uint8Array;
  usage: ProviderUsage;
  actual_credits: number;
  brief_chars: number;
  intermediates: IdeaToVideoIntermediate[];
  provider_cost_usd: number;
  openrouter_cost_usd_est: number;
  runware_cost_usd: number;
  prompt_summary: string;
  silent: true;
}

function estimateTextUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * TEXT_USD_PER_M_INPUT +
    (outputTokens / 1_000_000) * TEXT_USD_PER_M_OUTPUT
  );
}

function stripFences(text: string): string {
  return text.replace(/^```(?:markdown|md)?\s*/i, '').replace(/\s*```$/i, '').trim();
}

function resolveTextProvider(input: IdeaToVideoPipelineInput): {
  provider: TextInferenceProvider;
  modelFor: (role: 'researcher' | 'writer') => string;
  label: string;
} {
  if (input.runwareApiKey) {
    return {
      provider: createRunwareTextProvider({
        apiKey: input.runwareApiKey,
        fetchImpl: input.fetchImpl,
      }),
      modelFor: () => RUNWARE_TEXT_MODEL,
      label: 'runware',
    };
  }
  if (input.openRouterApiKey) {
    return {
      provider: createOpenRouterTextProvider({
        apiKey: input.openRouterApiKey,
        fetchImpl: input.fetchImpl,
      }),
      modelFor: (role) => (role === 'researcher' ? OPENROUTER_RESEARCHER : OPENROUTER_WRITER),
      label: 'openrouter',
    };
  }
  throw new Error('TEXT_PROVIDER_KEY_MISSING');
}

async function completeIdeaText(
  input: IdeaToVideoPipelineInput,
  role: 'researcher' | 'writer',
  opts: {
    systemPrompt: string;
    userContent: string;
    maxOutputTokens: number;
    temperature: number;
  },
): Promise<{ written: TextInferenceCompletion; provider: string }> {
  const bindings = resolvePipelineTextBindings(
    role === 'researcher'
      ? (input.researcherBindings ?? input.textBindings)
      : (input.writerBindings ?? input.textBindings),
    input.workersAi,
  );

  if (hasCatalogTextBindings(bindings)) {
    const written = await completeCatalogText({
      bindings: bindings!,
      systemPrompt: opts.systemPrompt,
      messages: [{ role: 'user', content: opts.userContent }],
      maxOutputTokens: opts.maxOutputTokens,
      temperature: opts.temperature,
      openRouterApiKey: input.openRouterApiKey,
      runwareApiKey: input.runwareApiKey,
      workersAi: input.workersAi,
      workersAiInferenceMode: input.workersAiInferenceMode,
      fetchImpl: input.fetchImpl,
      referer: input.referer,
    });
    return { written, provider: written.provider };
  }

  const text = resolveTextProvider(input);
  const written = await text.provider.complete({
    model: text.modelFor(role),
    systemPrompt: opts.systemPrompt,
    messages: [{ role: 'user', content: opts.userContent }],
    maxOutputTokens: opts.maxOutputTokens,
    temperature: opts.temperature,
  });
  return { written, provider: text.label };
}

export async function runIdeaToVideoLivePipeline(
  input: IdeaToVideoPipelineInput,
): Promise<IdeaToVideoPipelineResult> {
  const idea =
    (input.text ?? '').trim() ||
    'A tiny origami paper crane unfolds on a wooden desk at golden hour.';
  const taskId = input.taskId ?? crypto.randomUUID();
  const userId = input.userId ?? 'sample-user';
  const spent =
    input.spentProviderUsd ?? (Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0);
  const maxUsd =
    input.maxProviderUsd ?? (Number(process.env.BTAI_SAMPLE_MAX_USD) || 4.5);

  if (!input.runwareApiKey) throw new Error('RUNWARE_API_KEY_MISSING');

  const textCeiling = estimateTextUsd(1500, 2000) * 2;
  const mediaCeiling = IMAGE_JUNIOR_USD_CEILING + VIDEO_MID_USD_PER_SEC * VIDEO_DURATION_SEC;
  if (spent + textCeiling + mediaCeiling > maxUsd) {
    throw new Error(
      `PROVIDER_BUDGET_EXCEEDED:idea_ceiling=${(textCeiling + mediaCeiling).toFixed(4)}`,
    );
  }

  const rw = createRunwareClient({
    apiKey: input.runwareApiKey,
    fetchImpl: input.fetchImpl,
  });

  let openrouterEst = 0;
  let runwareCost = 0;
  let workersAiCost = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let textProviderLabel = 'local';

  const addTextCost = (res: TextInferenceCompletion, provider: string) => {
    inputTokens += res.inputTokens ?? 400;
    outputTokens += res.outputTokens ?? 500;
    const c = res.costUsd ?? estimateTextUsd(res.inputTokens ?? 400, res.outputTokens ?? 500);
    textProviderLabel = provider;
    if (provider === 'runware') runwareCost += c;
    else if (provider === 'workers-ai') workersAiCost += c;
    else openrouterEst += c;
  };

  const briefOut = await completeIdeaText(input, 'researcher', {
    systemPrompt: withOfficialTextGuardrails(
      'You write short creative briefs for a 5-second concept clip. Markdown only. No model names. Match the idea language (zh-TW stays Traditional).',
    ),
    userContent: `Create a creative brief (Markdown) for a single-shot ~5s concept video from this idea. Include: idea restatement, mood/style keywords, what must appear in the style frame, and what motion the I2V should show. No multi-shot, no narration, no logos.\n\nIdea:\n${idea}`,
    maxOutputTokens: 900,
    temperature: 0.5,
  });
  const brief = stripFences(briefOut.written.text);
  addTextCost(briefOut.written, briefOut.provider);

  const shotOut = await completeIdeaText(input, 'writer', {
    systemPrompt: withOfficialTextGuardrails(
      'You write a single-shot plan for I2V. Markdown only. Include camera, subject, motion, continuity (first frame = style frame). No model names. Match the brief language.',
    ),
    userContent: `From this creative brief, write a single-shot plan and a concise motion prompt for image-to-video (5s, 480p). Also include one style-frame T2I prompt (no readable text in image).\n\nBrief:\n${brief}`,
    maxOutputTokens: 900,
    temperature: 0.4,
  });
  const shotPlan = stripFences(shotOut.written.text);
  addTextCost(shotOut.written, shotOut.provider);

  if (spent + openrouterEst + runwareCost + workersAiCost + mediaCeiling > maxUsd) {
    throw new Error(
      `PROVIDER_BUDGET_EXCEEDED:after_text=${(openrouterEst + runwareCost + workersAiCost).toFixed(4)}`,
    );
  }

  const stylePromptMatch =
    shotPlan.match(
      /style[- ]frame(?:\s+t2i)?\s*prompt\s*:?\s*\n+([\s\S]+?)(?=\n#{1,3}\s|\n[-*]|\nmotion|$)/i,
    ) ||
    shotPlan.match(/t2i\s*prompt\s*:?\s*\n+([\s\S]+?)(?=\n#{1,3}\s|\n[-*]|\nmotion|$)/i);
  const motionMatch =
    shotPlan.match(/motion\s*prompt\s*:?\s*\n+([\s\S]+?)(?=\n#{1,3}\s|$)/i) ||
    shotPlan.match(/motion\s*:?\s*\n+([\s\S]+?)(?=\n#{1,3}\s|$)/i);

  const stylePrompt = (
    stylePromptMatch?.[1]?.trim() ||
    `Cinematic still: ${idea}. Soft golden-hour light, shallow depth of field, no people faces, no logos, no readable text.`
  ).slice(0, 2800);

  const motionPrompt = (
    motionMatch?.[1]?.trim() ||
    `${idea}. Gentle continuous camera motion, natural micro-movement, cinematic lighting, single full-frame shot, no cuts, no text overlay.`
  ).slice(0, 2800);

  const styleUUID = await uuidFromSeed(`${taskId}:style-frame`);
  const imageSize = resolveSeedreamImageSize({
    prompt: stylePrompt,
    defaultSize: '1280x720',
  });
  const style = await rw.submitAndPollT2I({
    model: IMAGE_MODEL,
    prompt: `${stylePrompt} Avoid: readable text, watermark, logo, split screen, storyboard, NSFW, deformed.`,
    taskUUID: styleUUID,
    imageSize,
  });
  runwareCost += style.cost ?? IMAGE_JUNIOR_USD_CEILING;

  if (
    spent + openrouterEst + runwareCost + VIDEO_MID_USD_PER_SEC * VIDEO_DURATION_SEC >
    maxUsd
  ) {
    throw new Error(`PROVIDER_BUDGET_EXCEEDED:before_i2v=${runwareCost.toFixed(4)}`);
  }

  const styleDataUrl = bytesToDataUrl(style.bytes, 'image/png');
  const i2vUUID = await uuidFromSeed(`${taskId}:concept-i2v`);
  const video = await rw.submitAndPollI2V({
    model: I2V_MODEL,
    prompt: `${motionPrompt}\n\nSingle full-frame clip only. Preserve composition and subject from the first frame. Avoid text overlay, watermark, split screen, abrupt cuts.`,
    imageDataUrl: styleDataUrl,
    endImageDataUrl: styleDataUrl,
    taskUUID: i2vUUID,
    duration: VIDEO_DURATION_SEC,
    resolution: VIDEO_RESOLUTION,
  });
  runwareCost += video.cost ?? VIDEO_MID_USD_PER_SEC * VIDEO_DURATION_SEC;

  const encoder = new TextEncoder();
  const briefBytes = encoder.encode(brief);
  const shotBytes = encoder.encode(shotPlan);
  const prefix = `users/${userId}/artifacts/${taskId}`;
  const intermediates: IdeaToVideoIntermediate[] = [
    {
      step_order: 1,
      artifact_type: 'markdown',
      artifact_key: `${prefix}/creative-brief.md`,
      artifact_bytes: briefBytes,
      write_id: 'creative-brief.md',
    },
    {
      step_order: 2,
      artifact_type: 'markdown',
      artifact_key: `${prefix}/shot-plan.md`,
      artifact_bytes: shotBytes,
      write_id: 'shot-plan.md',
    },
    {
      step_order: 3,
      artifact_type: 'image_png',
      artifact_key: `${prefix}/style-frame.png`,
      artifact_bytes: style.bytes,
      write_id: 'style-frame.png',
    },
    {
      step_order: 4,
      artifact_type: 'video_mp4',
      artifact_key: `${prefix}/concept.mp4`,
      artifact_bytes: video.bytes,
      write_id: 'concept.mp4',
    },
  ];

  const providerCost = openrouterEst + runwareCost + workersAiCost;
  const actualCredits = Math.round(
    Math.max(500, Math.ceil((inputTokens + outputTokens) / 8)) + 4000 + 50_000,
  );

  return {
    artifact_key: `${prefix}/concept.mp4`,
    artifact_bytes: video.bytes,
    usage: {
      provider:
        textProviderLabel === 'runware'
          ? 'runware'
          : textProviderLabel === 'workers-ai'
            ? 'workers-ai+runware'
            : 'openrouter+runware',
      model_route: 'video.mid',
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      image_count: 1,
      duration_seconds: video.duration_seconds,
      provider_cost_usd: providerCost,
    },
    actual_credits: actualCredits,
    brief_chars: idea.length,
    intermediates,
    provider_cost_usd: providerCost,
    openrouter_cost_usd_est: openrouterEst,
    runware_cost_usd: runwareCost,
    prompt_summary: idea.slice(0, 180),
    silent: true,
  };
}
