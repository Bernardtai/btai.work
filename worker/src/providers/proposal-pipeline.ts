/**
 * Live Editable Business Proposal Studio pipeline:
 * Catalog text bindings (Workers AI glm-4.7-flash primary) → optional Seedream T2I → local DOCX.
 * PDF reference is not emitted (product honesty).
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
import { assembleMarkdownToDocx } from '../skills/handlers/docx-from-markdown';
import type { DocumentManifestImage } from '../skills/document-manifest';
import {
  countIrSections,
  manifestFromDocumentIR,
  resolveWriterDocument,
} from '../skills/document-ir';
import type { ProviderUsage } from './registry';
import type { TextInferenceCompletion } from './text/types';

/** Legacy fallback when textBindings not provided (tests / pre-Wave-3 Quotes). */
const RUNWARE_WRITER_MODEL = 'deepseek:v4@flash';
const OPENROUTER_WRITER_MODEL = 'google/gemini-3.5-flash-lite';
const IMAGE_MODEL = 'bytedance:seedream@5.0-lite';
const SAMPLE_ILLUSTRATION_COUNT = 1;

const TEXT_USD_PER_M_INPUT = 0.076;
const TEXT_USD_PER_M_OUTPUT = 0.153;

export interface ProposalPipelineInput extends PipelineTextProviderOptions {
  text?: string;
  preserve_mode?: boolean;
  taskId?: string;
  maxProviderUsd?: number;
  spentProviderUsd?: number;
}

export interface ProposalPipelineResult {
  artifact_key: string;
  artifact_bytes: Uint8Array;
  artifact_type: 'docx';
  usage: ProviderUsage;
  actual_credits: number;
  sections: number;
  provider_cost_usd: number;
  openrouter_cost_usd_est: number;
  runware_cost_usd: number;
  pdf_reference_emitted: false;
  prompt_summary: string;
}

function estimateTextUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * TEXT_USD_PER_M_INPUT +
    (outputTokens / 1_000_000) * TEXT_USD_PER_M_OUTPUT
  );
}

function buildWriterPrompt(brief: string): string {
  return `You are a business proposal writer. Produce a DocumentIR JSON for this brief.

Required sections (heading level 2): Executive summary, Opportunity, Solution, Pricing, Timeline, Next steps.
Optional: one figure block with image_ref "illus-1" if a cover illustration helps.
You MAY use table blocks for simple pricing (Item | Amount).
Do NOT invent metrics. Brand may be fictional only when the brief says so.

Brief:
${brief}`;
}

async function completeWriter(input: ProposalPipelineInput, brief: string): Promise<{
  written: TextInferenceCompletion;
  provider: string;
}> {
  const systemPrompt = withDocumentIrGuardrails(
    'Write professional DocumentIR JSON proposals. No invented metrics. No model/provider names.',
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

  // Legacy hardcoded path (backward compat for tests without Quote bindings).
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
  throw new Error('TEXT_PROVIDER_KEY_MISSING');
}

export async function runProposalLivePipeline(
  input: ProposalPipelineInput,
): Promise<ProposalPipelineResult> {
  const brief = (input.text ?? '').trim() || 'Fictional SMB SaaS launch proposal.';
  const taskId = input.taskId ?? crypto.randomUUID();
  const spent =
    input.spentProviderUsd ?? (Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0);
  const maxUsd =
    input.maxProviderUsd ?? (Number(process.env.BTAI_SAMPLE_MAX_USD) || 4.5);
  let runwareCost = 0;
  let openrouterEst = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let imageCount = 0;
  let textProvider = 'local';

  let resolved = resolveWriterDocument(brief, { title: 'Business Proposal', locale: 'en' });
  if (input.preserve_mode) {
    resolved = resolveWriterDocument(brief, { title: 'Business Proposal', locale: 'en' });
  } else {
    const hasBindings = hasCatalogTextBindings(input.textBindings ?? input.writerBindings);
    if (!hasBindings && !input.runwareApiKey && !input.openRouterApiKey && !input.workersAi) {
      throw new Error('TEXT_PROVIDER_KEY_MISSING');
    }
    const writerCeiling = estimateTextUsd(2000, 2500);
    if (spent + writerCeiling > maxUsd) {
      throw new Error(`PROVIDER_BUDGET_EXCEEDED:writer_est=${writerCeiling.toFixed(4)}`);
    }
    const { written, provider } = await completeWriter(input, brief);
    textProvider = provider;
    resolved = resolveWriterDocument(written.text.trim(), {
      title: 'Business Proposal',
      locale: 'en',
    });
    inputTokens = written.inputTokens ?? Math.ceil(brief.length / 4);
    outputTokens = written.outputTokens ?? Math.ceil(written.text.length / 4);
    const textCost = written.costUsd ?? estimateTextUsd(inputTokens, outputTokens);
    if (provider === 'runware') runwareCost += textCost;
    else openrouterEst += textCost;
  }

  const wantsFigure =
    !input.preserve_mode &&
    SAMPLE_ILLUSTRATION_COUNT > 0 &&
    (resolved.ir.blocks.some((b) => b.kind === 'figure') ||
      resolved.source === 'markdown_fallback');

  const images: DocumentManifestImage[] = [];
  if (wantsFigure && input.runwareApiKey) {
    const imageCeiling = 0.05;
    if (spent + openrouterEst + runwareCost + imageCeiling > maxUsd) {
      throw new Error(`PROVIDER_BUDGET_EXCEEDED:image_est=${imageCeiling.toFixed(4)}`);
    }
    try {
      const rw = createRunwareClient({
        apiKey: input.runwareApiKey,
        fetchImpl: input.fetchImpl,
      });
      const illusUUID = await uuidFromSeed(`${taskId}:proposal-illus-1`);
      const imageSize = resolveSeedreamImageSize({
        prompt: 'flat limited palette business illustration',
        defaultSize: '1280x720',
      });
      const illus = await rw.submitAndPollT2I({
        model: IMAGE_MODEL,
        prompt:
          'Flat limited-palette business illustration for a fictional SaaS proposal cover: abstract dashboard and growth chart, no readable text, no logos, no people faces, clean geometric shapes, soft teal and charcoal. Avoid photorealistic, watermark, logo, readable text, faces, NSFW.',
        taskUUID: illusUUID,
        imageSize,
      });
      runwareCost += illus.cost ?? 0.024;
      imageCount = 1;
      images.push({
        artifact_id: 'illus-1',
        mime: 'image/png',
        placement: { after_block: 2 },
        alt: 'Proposal illustration sample',
        bytes: illus.bytes,
      });
    } catch {
      imageCount = 0;
    }
  }

  const sections = countIrSections(resolved.ir);
  const bytes = assembleMarkdownToDocx(manifestFromDocumentIR(resolved.ir, images));
  const providerCost = openrouterEst + runwareCost;
  const actualCredits = Math.round(
    (input.preserve_mode ? 0 : Math.max(500, Math.ceil((inputTokens + outputTokens) / 10))) +
      imageCount * 4000 +
      10,
  );

  return {
    artifact_key: `artifacts/proposal-${taskId.slice(0, 8)}.docx`,
    artifact_bytes: bytes,
    artifact_type: 'docx',
    usage: {
      provider: input.preserve_mode
        ? 'local'
        : textProvider === 'runware'
          ? 'runware'
          : 'openrouter+runware',
      model_route: 'text.mid',
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      image_count: imageCount,
      provider_cost_usd: providerCost > 0 ? providerCost : undefined,
    },
    actual_credits: actualCredits,
    sections,
    provider_cost_usd: providerCost,
    openrouter_cost_usd_est: openrouterEst,
    runware_cost_usd: runwareCost,
    pdf_reference_emitted: false,
    prompt_summary: brief.slice(0, 180),
  };
}
