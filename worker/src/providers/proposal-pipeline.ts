/**
 * Live Editable Business Proposal Studio pipeline:
 * Runware DeepSeek writer (OpenRouter may 403 by region) → optional Seedream T2I → local DOCX.
 * PDF reference is not emitted (product honesty).
 */

import { createOpenRouterTextProvider } from './text/openrouter';
import { createRunwareTextProvider } from './text/runware';
import {
  createRunwareClient,
  resolveSeedreamImageSize,
  uuidFromSeed,
} from './runware';
import { assembleMarkdownToDocx } from '../skills/handlers/docx-from-markdown';
import { manifestFromMarkdown, type DocumentManifestImage } from '../skills/document-manifest';
import type { ProviderUsage } from './registry';
import type { TextInferenceCompletion } from './text/types';

/** Catalog dual-bind Runware id for researcher/writer-compatible flash text. */
const RUNWARE_WRITER_MODEL = 'deepseek:v4@flash';
const OPENROUTER_WRITER_MODEL = 'google/gemini-3.5-flash-lite';
const IMAGE_MODEL = 'bytedance:seedream@5.0-lite';
const SAMPLE_ILLUSTRATION_COUNT = 1;

const TEXT_USD_PER_M_INPUT = 0.076;
const TEXT_USD_PER_M_OUTPUT = 0.153;

export interface ProposalPipelineInput {
  text?: string;
  preserve_mode?: boolean;
  openRouterApiKey?: string;
  runwareApiKey?: string;
  taskId?: string;
  fetchImpl?: typeof fetch;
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
  return `You are a business proposal writer. Write an editable proposal in Markdown for this fictional brief.

Rules:
- Output Markdown only (no code fences, no AI meta commentary).
- Structure: # Title, then ## sections (3–6): Executive summary, Opportunity, Solution, Pricing (bullets, not complex tables), Timeline, Next steps.
- Use ## / ### headings and bullet lists. Do NOT emit Markdown tables (DOCX path has no native tables yet).
- Keep language matching the brief (default English).
- Invent plausible but clearly fictional numbers; brand is fictional.

Brief:
${brief}`;
}

function extractTitle(markdown: string): string {
  const m = markdown.match(/^#\s+(.+)$/m);
  return m?.[1]?.trim() || 'Business Proposal';
}

function countSections(markdown: string): number {
  const matches = markdown.match(/^##\s+/gm);
  return Math.max(1, matches?.length ?? 1);
}

async function completeWriter(input: ProposalPipelineInput, brief: string): Promise<{
  written: TextInferenceCompletion;
  provider: string;
}> {
  const systemPrompt =
    'Write professional Markdown proposals. No tables. No model/provider names. No AI self-reference.';
  const messages = [{ role: 'user' as const, content: buildWriterPrompt(brief) }];

  // Prefer Runware dual-bind (OpenRouter often 403 by region for Gemini).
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
        maxOutputTokens: 2500,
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
        maxOutputTokens: 2500,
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

  let markdown: string;
  if (input.preserve_mode) {
    markdown = brief;
  } else {
    if (!input.runwareApiKey && !input.openRouterApiKey) {
      throw new Error('TEXT_PROVIDER_KEY_MISSING');
    }
    const writerCeiling = estimateTextUsd(2000, 2500);
    if (spent + writerCeiling > maxUsd) {
      throw new Error(`PROVIDER_BUDGET_EXCEEDED:writer_est=${writerCeiling.toFixed(4)}`);
    }
    const { written, provider } = await completeWriter(input, brief);
    textProvider = provider;
    markdown = written.text.trim();
    inputTokens = written.inputTokens ?? Math.ceil(brief.length / 4);
    outputTokens = written.outputTokens ?? Math.ceil(markdown.length / 4);
    const textCost = written.costUsd ?? estimateTextUsd(inputTokens, outputTokens);
    if (provider === 'runware') runwareCost += textCost;
    else openrouterEst += textCost;
  }

  const images: DocumentManifestImage[] = [];
  if (!input.preserve_mode && input.runwareApiKey && SAMPLE_ILLUSTRATION_COUNT > 0) {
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

  const title = extractTitle(markdown);
  const sections = countSections(markdown);
  const bytes = assembleMarkdownToDocx(
    manifestFromMarkdown(markdown, { title, locale: 'en', images }),
  );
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
