/**
 * Live Brand Visual Draft pipeline:
 * writer (direction Markdown) → Seedream T2I key visual → local size pack.
 * Honesty: draft/concept only; no trademark-clearance claims; no provider leak.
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
import { fitPngBytes, isPng } from '../skills/handlers/png-fit';
import { mockPngBytes } from './mock-ai';
import type { ProviderUsage } from './registry';
import type { TextInferenceCompletion } from './text/types';
import {
  BRAND_VISUAL_SIZE_PACK,
  BRAND_VISUAL_SIZE_COUNT,
} from '../catalog/brand-visual-contract';

/** Legacy fallback when bindings not provided. */
const RUNWARE_WRITER_MODEL = 'deepseek:v4@flash';
const OPENROUTER_WRITER_MODEL = 'google/gemini-3.5-flash-lite';
const IMAGE_MODEL = 'bytedance:seedream@5.0-lite';

const TEXT_USD_PER_M_INPUT = 0.076;
const TEXT_USD_PER_M_OUTPUT = 0.153;

export interface BrandVisualPipelineInput extends PipelineTextProviderOptions {
  text?: string;
  taskId?: string;
  maxProviderUsd?: number;
  spentProviderUsd?: number;
}

export interface BrandVisualImageArtifact {
  write_id: string;
  artifact_key: string;
  bytes: Uint8Array;
  mime: 'image/png';
  width: number;
  height: number;
}

export interface BrandVisualPipelineResult {
  direction_markdown: string;
  direction_key: string;
  key_visual: BrandVisualImageArtifact;
  sizes: BrandVisualImageArtifact[];
  usage: ProviderUsage;
  provider_cost_usd: number;
  prompt_summary: string;
  size_count: number;
}

function estimateTextUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * TEXT_USD_PER_M_INPUT +
    (outputTokens / 1_000_000) * TEXT_USD_PER_M_OUTPUT
  );
}

function buildWriterPrompt(brief: string): string {
  return `You write a Brand Visual DRAFT direction pack in Markdown for a fictional brand.

Rules:
- Output Markdown only (no code fences, no AI meta, no model/provider names).
- Start with an honesty line: this is a visual DRAFT / CONCEPT only — not trademark clearance, not legal brand approval, not a finished VI system.
- Structure:
  # Brand Visual Draft — <name>
  ## Honesty notice
  (one short paragraph reinforcing draft/concept only)
  ## Mood / style direction
  (3–5 concrete visual sentences)
  ## Palette guidance
  - Hex: #xxxxxx — role (primary / accent / neutral)
  (3–5 colors)
  ## Type guidance
  (display + body feel in plain language; no licensed font brand claims)
  ## Key visual brief
  One concrete illustration direction for the designer (no readable logos/text glyphs).
  ## Size applications
  Note square / story / banner crops are drafts for exploration only.
- Language matches the brief (Traditional Chinese stays zh-TW; default English if mixed/unknown).
- Do not invent real trademark / celebrity endorsements or fake usage metrics.

Brief:
${brief}`;
}

async function completeWriter(
  input: BrandVisualPipelineInput,
  brief: string,
): Promise<{ written: TextInferenceCompletion; provider: string }> {
  const systemPrompt = withOfficialTextGuardrails(
    'Write brand visual DRAFT direction packs. Always label draft/concept. No trademark clearance claims. No model names.',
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
      temperature: 0.45,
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
        temperature: 0.45,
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
        temperature: 0.45,
      }),
      provider: 'openrouter',
    };
  }
  throw new Error('BRAND_VISUAL_WRITER_KEY_MISSING');
}

function extractKeyVisualBrief(markdown: string): string {
  const m = /##\s*Key visual brief\s*\n+([\s\S]*?)(?=\n##\s|$)/i.exec(markdown);
  const body = m?.[1]?.trim().replace(/\n+/g, ' ');
  if (body && body.length > 20) return body.slice(0, 600);
  return 'Clean flat brand key visual, limited palette, soft geometric forms, no readable text, no logos, draft concept mood board energy';
}

export async function runBrandVisualPipeline(
  input: BrandVisualPipelineInput,
): Promise<BrandVisualPipelineResult> {
  if (!input.runwareApiKey) throw new Error('RUNWARE_API_KEY_MISSING');
  const brief =
    input.text?.trim() ||
    'Fictional brand: Harbor Loom — small-batch woven goods. Mood: coastal calm, linen texture, soft indigo.';
  const maxUsd = input.maxProviderUsd ?? 0.12;
  const spentBase =
    input.spentProviderUsd ?? (Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0);
  if (spentBase + maxUsd >= 4.5) {
    throw new Error('BRAND_VISUAL_BUDGET_STOP');
  }

  const { written, provider: textProvider } = await completeWriter(input, brief);
  const direction = written.text?.trim();
  if (!direction || direction.length < 120) throw new Error('BRAND_VISUAL_DIRECTION_EMPTY');
  if (!/draft|concept/i.test(direction)) {
    throw new Error('BRAND_VISUAL_MISSING_DRAFT_LABEL');
  }
  if (
    /\b(has|with|provides|includes|grants|completed)\b.{0,40}\b(trademark clearance|legal approval|registered trademark)\b/i.test(
      direction,
    ) ||
    /\bfull (VI|identity) system\b/i.test(direction)
  ) {
    throw new Error('BRAND_VISUAL_FORBIDDEN_LEGAL_CLAIM');
  }

  const inputTokens = written.inputTokens ?? Math.ceil(brief.length / 4);
  const outputTokens = written.outputTokens ?? Math.ceil(direction.length / 4);
  let costUsd = written.costUsd ?? estimateTextUsd(inputTokens, outputTokens);

  const taskId = input.taskId ?? crypto.randomUUID();
  const directionKey = `users/sample/artifacts/${taskId}/brand-direction.md`;
  const kvBrief = extractKeyVisualBrief(direction);
  const rw = createRunwareClient({
    apiKey: input.runwareApiKey,
    fetchImpl: input.fetchImpl,
  });

  const imageSize = resolveSeedreamImageSize({
    prompt: kvBrief,
    defaultSize: '1024x1024',
  });
  const uuid = await uuidFromSeed(`${taskId}:brand-visual:0`);
  const img = await rw.submitAndPollT2I({
    model: IMAGE_MODEL,
    prompt: `${kvBrief}. Brand visual DRAFT key art, flat limited palette, soft shapes, no readable text glyphs, no watermark, no logo lockup, no celebrity likeness. Avoid photorealistic, watermark, logo, readable text, faces, NSFW.`,
    taskUUID: uuid,
    imageSize,
    outputFormat: 'PNG',
  });
  costUsd += img.cost ?? 0.024;
  if (costUsd > maxUsd) {
    throw new Error(`BRAND_VISUAL_HARD_CAP:${costUsd}`);
  }
  if (spentBase + costUsd >= 4.5) {
    throw new Error('BRAND_VISUAL_BUDGET_STOP_AFTER_T2I');
  }
  if (!isPng(img.bytes)) throw new Error('BRAND_VISUAL_MIME_NOT_PNG');

  const keyVisual: BrandVisualImageArtifact = {
    write_id: 'key-visual.png',
    artifact_key: `users/sample/artifacts/${taskId}/key-visual.png`,
    bytes: img.bytes,
    mime: 'image/png',
    width: 1024,
    height: 1024,
  };

  const sizes: BrandVisualImageArtifact[] = [];
  for (const spec of BRAND_VISUAL_SIZE_PACK) {
    const fitted = await fitPngBytes(img.bytes, {
      targetWidth: spec.width,
      targetHeight: spec.height,
      fitMode: spec.fit_mode,
    });
    sizes.push({
      write_id: spec.write_id,
      artifact_key: `users/sample/artifacts/${taskId}/${spec.write_id}`,
      bytes: fitted.bytes,
      mime: 'image/png',
      width: fitted.width,
      height: fitted.height,
    });
  }

  return {
    direction_markdown: direction,
    direction_key: directionKey,
    key_visual: keyVisual,
    sizes,
    usage: {
      provider: textProvider,
      model_route: 'brand-visual-draft',
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      image_count: 1,
      job_count: BRAND_VISUAL_SIZE_COUNT,
      provider_cost_usd: costUsd,
    },
    provider_cost_usd: costUsd,
    prompt_summary: brief.slice(0, 160),
    size_count: sizes.length,
  };
}

export function mockBrandVisualPipeline(brief: string): BrandVisualPipelineResult {
  const direction = [
    '# Brand Visual Draft — Harbor Loom',
    '',
    '## Honesty notice',
    'This pack is a visual DRAFT / CONCEPT only. It does not finish a brand system, register marks, or approve legal branding.',
    '',
    '## Mood / style direction',
    'Coastal calm with linen texture, soft indigo washes, and quiet geometric weaving motifs.',
    '',
    '## Palette guidance',
    '- Hex: #2F4A6E — primary indigo',
    '- Hex: #E8DFD0 — linen neutral',
    '- Hex: #A3B7A0 — soft sage accent',
    '',
    '## Type guidance',
    'Display: airy geometric sans. Body: readable humanist sans. Avoid licensed font brand claims.',
    '',
    '## Key visual brief',
    `Flat illustration for fictional brand brief: ${brief.slice(0, 120)}. Soft woven shapes, limited palette, no logos.`,
    '',
    '## Size applications',
    'Square, story, and banner crops are exploration drafts only.',
  ].join('\n');

  const base = mockPngBytes();
  const keyVisual: BrandVisualImageArtifact = {
    write_id: 'key-visual.png',
    artifact_key: 'artifacts/mock-brand-key-visual.png',
    bytes: base,
    mime: 'image/png',
    width: 32,
    height: 32,
  };
  const sizes = BRAND_VISUAL_SIZE_PACK.map((spec) => ({
    write_id: spec.write_id,
    artifact_key: `artifacts/mock-${spec.write_id}`,
    bytes: base,
    mime: 'image/png' as const,
    width: spec.width,
    height: spec.height,
  }));

  return {
    direction_markdown: direction,
    direction_key: 'artifacts/mock-brand-direction.md',
    key_visual: keyVisual,
    sizes,
    usage: {
      provider: 'mock',
      model_route: 'brand-visual-draft',
      input_tokens: Math.ceil(brief.length / 4),
      output_tokens: Math.ceil(direction.length / 4),
      image_count: 1,
      job_count: BRAND_VISUAL_SIZE_COUNT,
      provider_cost_usd: 0,
    },
    provider_cost_usd: 0,
    prompt_summary: brief.slice(0, 160),
    size_count: sizes.length,
  };
}

/** Async mock that actually fits PNGs to target sizes (for mock E2E pixel checks). */
export async function mockBrandVisualPipelineAsync(
  brief: string,
): Promise<BrandVisualPipelineResult> {
  const base = mockBrandVisualPipeline(brief);
  // Expand mock PNG to a larger canvas so fitPngBytes has room; reuse key visual bytes.
  const source = base.key_visual.bytes;
  const sizes: BrandVisualImageArtifact[] = [];
  for (const spec of BRAND_VISUAL_SIZE_PACK) {
    try {
      const fitted = await fitPngBytes(source, {
        targetWidth: Math.min(spec.width, 64),
        targetHeight: Math.min(spec.height, 64),
        fitMode: spec.fit_mode,
      });
      sizes.push({
        write_id: spec.write_id,
        artifact_key: `artifacts/mock-${spec.write_id}`,
        bytes: fitted.bytes,
        mime: 'image/png',
        width: fitted.width,
        height: fitted.height,
      });
    } catch {
      sizes.push({
        write_id: spec.write_id,
        artifact_key: `artifacts/mock-${spec.write_id}`,
        bytes: source,
        mime: 'image/png',
        width: spec.width,
        height: spec.height,
      });
    }
  }
  return { ...base, sizes, size_count: sizes.length };
}
