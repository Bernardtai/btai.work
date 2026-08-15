/**
 * Live Structured Illustrated PDF pipeline:
 * writer (Markdown) → Seedream T2I × N (capped) → local document_assembler PDF embed.
 * PDF-primary finalize — not Editable Proposal DOCX.
 */

import { createOpenRouterTextProvider } from './text/openrouter';
import { createRunwareTextProvider } from './text/runware';
import {
  completeCatalogText,
  hasCatalogTextBindings,
  resolvePipelineTextBindings,
} from './text/catalog-text';
import type { PipelineTextProviderOptions } from './text/pipeline-text-options';
import { withDocumentIrGuardrails, OFFICIAL_TEXT_MAX_OUTPUT_TOKENS } from './text/official-text-rules';
import {
  createRunwareClient,
  resolveSeedreamImageSize,
  uuidFromSeed,
} from './runware';
import type { ProviderUsage } from './registry';
import type { TextInferenceCompletion } from './text/types';
import { manifestFromDocumentIR, resolveWriterDocument } from '../skills/document-ir';
import { assembleManifestToPdf } from '../skills/handlers/pdf-illustrated';
import { ILLUSTRATED_PDF_IMAGE_CAP } from '../catalog/illustrated-pdf-contract';
import { mockPngBytes } from './mock-ai';

/** Legacy fallback when bindings not provided. */
const RUNWARE_WRITER_MODEL = 'deepseek:v4@flash';
const OPENROUTER_WRITER_MODEL = 'google/gemini-3.5-flash-lite';
const IMAGE_MODEL = 'bytedance:seedream@5.0-lite';

const TEXT_USD_PER_M_INPUT = 0.076;
const TEXT_USD_PER_M_OUTPUT = 0.153;

export interface IllustratedPdfPipelineInput extends PipelineTextProviderOptions {
  text?: string;
  taskId?: string;
  maxProviderUsd?: number;
  spentProviderUsd?: number;
  /** Override image count for tests / live sample (≤ ILLUSTRATED_PDF_IMAGE_CAP). */
  image_count?: number;
}

export interface IllustratedPdfImageArtifact {
  write_id: string;
  artifact_key: string;
  bytes: Uint8Array;
  mime: 'image/png';
  alt: string;
}

export interface IllustratedPdfPipelineResult {
  outline_markdown: string;
  outline_key: string;
  images: IllustratedPdfImageArtifact[];
  pdf_bytes: Uint8Array;
  pdf_key: string;
  usage: ProviderUsage;
  provider_cost_usd: number;
  prompt_summary: string;
  image_count: number;
  page_count: number;
}

function estimateTextUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * TEXT_USD_PER_M_INPUT +
    (outputTokens / 1_000_000) * TEXT_USD_PER_M_OUTPUT
  );
}

function buildWriterPrompt(brief: string): string {
  return `You write a short illustrated PDF outline as DocumentIR JSON (finalize PDF, not editable Word).

Required blocks:
- heading level 1 title
- heading level 2 "Overview" + 2–4 paragraphs
- heading level 2 "Highlights" + list (3–5 items)
- exactly ${ILLUSTRATED_PDF_IMAGE_CAP} figure blocks with image_ref "illus-1", "illus-2", … and concrete outdoor/visual captions when the brief is about outdoor markets/courtyards
Do not invent live metrics. When the brief describes outdoor courtyard / weekend market: figure captions MUST be outdoor (courtyard, stalls, string lights). Do NOT describe indoor cafe bars.

Brief:
${brief}`;
}

async function completeWriter(input: IllustratedPdfPipelineInput, brief: string): Promise<{
  written: TextInferenceCompletion;
  provider: string;
}> {
  const systemPrompt = withDocumentIrGuardrails(
    'Write illustrated PDF DocumentIR JSON. No model names. No fake metrics. Finalize PDF copy only.',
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
      temperature: 0.4,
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
        temperature: 0.4,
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
        temperature: 0.4,
      }),
      provider: 'openrouter',
    };
  }
  throw new Error('ILLUSTRATED_PDF_WRITER_KEY_MISSING');
}

function extractIllustrationDirections(markdown: string, count: number): string[] {
  const dirs: string[] = [];
  const re = /Illus\s*\d+\s*:\s*(.+)$/gim;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markdown)) && dirs.length < count) {
    const line = m[1]!.trim();
    if (line) dirs.push(line);
  }
  // Also pull figure captions from IR-style markdown (*[Figure: …]*)
  const figRe = /\*\[Figure:\s*(.+?)\]\*/gim;
  while ((m = figRe.exec(markdown)) && dirs.length < count) {
    const line = m[1]!.trim();
    if (line) dirs.push(line);
  }
  while (dirs.length < count) {
    dirs.push(
      dirs.length === 0
        ? 'Outdoor open courtyard weekend market with wooden stalls and warm string lights at dusk, flat limited palette, no text glyphs, no logos'
        : 'Outdoor produce tables and visitors browsing under open sky in a community courtyard market, flat limited palette, no text glyphs, no logos',
    );
  }
  return dirs.slice(0, count);
}

function countPdfPages(pdf: Uint8Array): number {
  const text = new TextDecoder('latin1').decode(pdf);
  const matches = text.match(/\/Type\s*\/Page[^s]/g);
  return matches?.length ?? 0;
}

export async function runIllustratedPdfPipeline(
  input: IllustratedPdfPipelineInput,
): Promise<IllustratedPdfPipelineResult> {
  if (!input.runwareApiKey) throw new Error('RUNWARE_API_KEY_MISSING');
  const brief =
    input.text?.trim() ||
    'Create a 2-page illustrated promo PDF for a fictional community cafe weekend market.';
  const imageCount = Math.min(
    ILLUSTRATED_PDF_IMAGE_CAP,
    Math.max(1, input.image_count ?? ILLUSTRATED_PDF_IMAGE_CAP),
  );
  const maxUsd = input.maxProviderUsd ?? 0.2;
  const spentBase =
    input.spentProviderUsd ?? (Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0);
  if (spentBase + maxUsd >= 4.5) {
    throw new Error('ILLUSTRATED_PDF_BUDGET_STOP');
  }

  const { written, provider: textProvider } = await completeWriter(input, brief);
  const raw = written.text?.trim();
  if (!raw || raw.length < 40) throw new Error('ILLUSTRATED_PDF_OUTLINE_EMPTY');
  const resolved = resolveWriterDocument(raw, { title: 'Illustrated PDF', locale: 'en' });
  const outline = resolved.markdown;
  if (outline.length < 40) throw new Error('ILLUSTRATED_PDF_OUTLINE_EMPTY');
  const inputTokens = written.inputTokens ?? Math.ceil(brief.length / 4);
  const outputTokens = written.outputTokens ?? Math.ceil(raw.length / 4);
  let costUsd = written.costUsd ?? estimateTextUsd(inputTokens, outputTokens);

  const taskId = input.taskId ?? crypto.randomUUID();
  const outlineKey = `users/sample/artifacts/${taskId}/outline.md`;

  const figureCaptions = resolved.ir.blocks
    .filter((b): b is Extract<typeof b, { kind: 'figure' }> => b.kind === 'figure')
    .map((b) => b.caption);
  const directions =
    figureCaptions.length >= imageCount
      ? figureCaptions.slice(0, imageCount)
      : extractIllustrationDirections(outline, imageCount);

  const rw = createRunwareClient({
    apiKey: input.runwareApiKey,
    fetchImpl: input.fetchImpl,
  });
  const images: IllustratedPdfImageArtifact[] = [];

  for (let i = 0; i < imageCount; i += 1) {
    if (spentBase + costUsd + 0.08 >= 4.5) {
      throw new Error('ILLUSTRATED_PDF_BUDGET_STOP_MID_IMAGES');
    }
    const writeId = `illus-${i + 1}.png`;
    const uuid = await uuidFromSeed(`${taskId}:illustrated-pdf:${i}`);
    const imageSize = resolveSeedreamImageSize({
      prompt: directions[i]!,
      defaultSize: '1024x1024',
    });
    const img = await rw.submitAndPollT2I({
      model: IMAGE_MODEL,
      prompt: `${directions[i]!}. Editorial illustration for a printed PDF page, outdoor courtyard weekend market scene when relevant, flat limited palette, no readable text, no watermark, no celebrity likeness. Avoid indoor cafe bar interiors, photorealistic, watermark, logo, readable text, faces, NSFW.`,
      taskUUID: uuid,
      imageSize,
      outputFormat: 'PNG',
    });
    costUsd += img.cost ?? 0.03;
    if (costUsd > maxUsd) {
      throw new Error(`ILLUSTRATED_PDF_HARD_CAP:${costUsd}`);
    }
    images.push({
      write_id: writeId,
      artifact_key: `users/sample/artifacts/${taskId}/${writeId}`,
      bytes: img.bytes,
      mime: 'image/png',
      alt: directions[i]!.slice(0, 120),
    });
  }

  const manifestImages = images.map((img, idx) => ({
    artifact_id: `illus-${idx + 1}`,
    mime: 'image/png' as const,
    placement: { after_block: idx },
    alt: img.alt,
    bytes: img.bytes,
  }));
  const pdfBytes = await assembleManifestToPdf(
    manifestFromDocumentIR(resolved.ir, manifestImages),
  );
  const head = new TextDecoder().decode(pdfBytes.slice(0, 5));
  if (head !== '%PDF-') throw new Error('ILLUSTRATED_PDF_INVALID_MAGIC');

  return {
    outline_markdown: outline,
    outline_key: outlineKey,
    images,
    pdf_bytes: pdfBytes,
    pdf_key: `users/sample/artifacts/${taskId}/output.pdf`,
    usage: {
      provider: textProvider,
      model_route: 'structured-illustrated-pdf',
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      image_count: images.length,
      provider_cost_usd: costUsd,
    },
    provider_cost_usd: costUsd,
    prompt_summary: brief.slice(0, 160),
    image_count: images.length,
    page_count: countPdfPages(pdfBytes),
  };
}

/** Deterministic mock pack for MOCK_AI_PROVIDERS / unit tests (no paid API). */
export function mockIllustratedPdfPipeline(brief: string): IllustratedPdfPipelineResult {
  const outline = `# Community Cafe Weekend

## Overview
A fictional neighborhood cafe hosts a weekend market with local makers.
This finalize PDF is shareable — not an editable Word source.

## Highlights
- Morning pour-over tasting flight
- Kids craft corner with recycled paper
- Soft acoustic set at golden hour

## Illustration notes
- Illus 1: Flat illustration of a cafe storefront with bunting and warm lamps
- Illus 2: Geometric market table with cups and leaf motifs, limited palette
`;
  const png = mockPngBytes();
  const images: IllustratedPdfImageArtifact[] = [1, 2].map((n) => ({
    write_id: `illus-${n}.png`,
    artifact_key: `artifacts/mock-illus-${n}.png`,
    bytes: png,
    mime: 'image/png' as const,
    alt: `Mock illustration ${n}`,
  }));
  // Sync assemble via async wrapper is awkward in mock — use a tiny prebuilt path in tests via async mock.
  return {
    outline_markdown: outline,
    outline_key: 'artifacts/mock-illustrated-outline.md',
    images,
    pdf_bytes: new Uint8Array(0),
    pdf_key: 'artifacts/mock-output.pdf',
    usage: {
      provider: 'mock',
      model_route: 'structured-illustrated-pdf',
      input_tokens: Math.ceil(brief.length / 4),
      output_tokens: Math.ceil(outline.length / 4),
      image_count: 2,
      provider_cost_usd: 0,
    },
    provider_cost_usd: 0,
    prompt_summary: brief.slice(0, 160),
    image_count: 2,
    page_count: 0,
  };
}

export async function mockIllustratedPdfPipelineAsync(
  brief: string,
): Promise<IllustratedPdfPipelineResult> {
  const base = mockIllustratedPdfPipeline(brief);
  const resolved = resolveWriterDocument(base.outline_markdown, {
    title: 'Community Cafe Weekend',
    locale: 'en',
  });
  const pdfBytes = await assembleManifestToPdf(
    manifestFromDocumentIR(
      resolved.ir,
      base.images.map((img, idx) => ({
        artifact_id: `illus-${idx + 1}`,
        mime: 'image/png' as const,
        placement: { after_block: idx },
        alt: img.alt,
        bytes: img.bytes,
      })),
    ),
  );
  return {
    ...base,
    outline_markdown: resolved.markdown,
    pdf_bytes: pdfBytes,
    page_count: countPdfPages(pdfBytes),
  };
}
