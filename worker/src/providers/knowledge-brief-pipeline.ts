/**
 * Live Honest Knowledge Brief pipeline:
 * researcher (source/assumption ledger) → writer (honest brief.md).
 * NOT live web search — no browsing tool; citations only to user input.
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
import type { ProviderUsage } from './registry';
import type { TextInferenceCompletion } from './text/types';

/** Legacy fallback when bindings not provided. */
const RUNWARE_TEXT_MODEL = 'deepseek:v4@flash';
const OPENROUTER_RESEARCHER_MODEL = 'deepseek/deepseek-v4-flash-0731';
const OPENROUTER_WRITER_MODEL = 'google/gemini-3.5-flash-lite';

const TEXT_USD_PER_M_INPUT = 0.076;
const TEXT_USD_PER_M_OUTPUT = 0.153;

export interface KnowledgeBriefPipelineInput extends PipelineTextProviderOptions {
  text?: string;
  taskId?: string;
  maxProviderUsd?: number;
  spentProviderUsd?: number;
}

export interface KnowledgeBriefPipelineResult {
  ledger_markdown: string;
  ledger_key: string;
  brief_markdown: string;
  brief_key: string;
  usage: ProviderUsage;
  provider_cost_usd: number;
  prompt_summary: string;
}

function estimateTextUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * TEXT_USD_PER_M_INPUT +
    (outputTokens / 1_000_000) * TEXT_USD_PER_M_OUTPUT
  );
}

const HONESTY_BANNER = `## Honesty notice
This is **not live web search**. There is no browsing or retrieval tool attached.
Content is based on **user-provided materials** and/or **built-in model knowledge**, which **may be outdated**.
There is **no live citation guarantee**. Do not treat this as verified online research.`;

function buildLedgerPrompt(userInput: string): string {
  return `You produce a Source / Assumption Ledger for an Honest Knowledge Brief.

Rules:
- Output Markdown only (no code fences, no AI meta, no model/provider names).
- Start with this exact honesty notice (keep wording):
${HONESTY_BANNER}
- Then use EXACTLY these sections:
# Source / Assumption Ledger
## Facts from provided materials
- Bullet items that are explicitly stated in the user input. Cite as (input: "quoted snippet") — quote must appear in the user input.
## Model inferences
- Reasonable inferences labeled as inference (not verified facts).
## Assumptions
- Explicit assumptions.
## Unknowns
- What is not known from the input.
## Needs human verification
- Items a human should check before relying on them.
- NEVER invent web URLs, paper titles, DOI, “accessed on” dates, or online citations.
- NEVER claim live search, browsing, or cited research from the internet.
- Language matches the user input (Traditional Chinese stays zh-TW; default English if mixed/unknown).

User input:
${userInput}`;
}

function buildBriefPrompt(userInput: string, ledger: string): string {
  return `You write an Honest Knowledge Brief in Markdown.

Rules:
- Output Markdown only (no code fences, no AI meta, no model/provider names).
- Start with this exact honesty notice (keep wording):
${HONESTY_BANNER}
- Structure:
  # <Title>
  ## Summary
  ## Key points
  ## Details
  ## Limits & unknowns
  ## Source / assumption pointer
  - Point readers to the companion source-assumption-ledger.md
  - If you cite material, cite only (input: "...") snippets that appear in the user input
- Use the ledger below; do not contradict its Facts vs Assumptions separation.
- NEVER invent web URLs, fake citations, verification timestamps, or claim live web search.
- Do not call this a “search” or “cited research report.”
- Language matches the user input (Traditional Chinese stays zh-TW; default English if mixed/unknown). Concise (~350–800 words).

User input:
${userInput}

Ledger:
${ledger}`;
}

async function completeText(
  input: KnowledgeBriefPipelineInput,
  opts: {
    systemPrompt: string;
    userPrompt: string;
    preferResearcherModel?: boolean;
  },
): Promise<{ written: TextInferenceCompletion; provider: string }> {
  const messages = [{ role: 'user' as const, content: opts.userPrompt }];
  const bindings = resolvePipelineTextBindings(
    opts.preferResearcherModel
      ? (input.researcherBindings ?? input.textBindings)
      : (input.writerBindings ?? input.textBindings),
    input.workersAi,
  );

  if (hasCatalogTextBindings(bindings)) {
    const written = await completeCatalogText({
      bindings: bindings!,
      systemPrompt: opts.systemPrompt,
      messages,
      maxOutputTokens: OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
      temperature: 0.3,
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
        model: RUNWARE_TEXT_MODEL,
        systemPrompt: opts.systemPrompt,
        messages,
        maxOutputTokens: OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
        temperature: 0.3,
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
        model: opts.preferResearcherModel
          ? OPENROUTER_RESEARCHER_MODEL
          : OPENROUTER_WRITER_MODEL,
        systemPrompt: opts.systemPrompt,
        messages,
        maxOutputTokens: OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
        temperature: 0.3,
      }),
      provider: 'openrouter',
    };
  }
  throw new Error('KNOWLEDGE_BRIEF_TEXT_KEY_MISSING');
}

export function ensureHonestyBanner(text: string): string {
  if (/not live web search/i.test(text)) return text.trim();
  return `${HONESTY_BANNER}\n\n${text.trim()}`;
}

export { HONESTY_BANNER };

function assertHonestOutput(text: string, label: string): void {
  if (!/not live web search/i.test(text)) {
    throw new Error(`KNOWLEDGE_BRIEF_MISSING_HONESTY:${label}`);
  }
  if (/https?:\/\/|doi:\s*\d|accessed on\s+\d{4}/i.test(text)) {
    throw new Error(`KNOWLEDGE_BRIEF_FAKE_WEB_CITATION:${label}`);
  }
  // Strip honesty banner, then reject affirmative live-search / cited-web claims.
  const stripped = text.replace(/##\s*Honesty notice[\s\S]*?(?=\n#\s|\n##\s(?!Honesty))/i, '');
  if (
    /\b(is|was|via|using|performed|ran)\b.{0,24}\blive web search\b/i.test(stripped) ||
    /browsed the (web|internet)|即時上網搜尋|实时上网搜索|cited research from the (web|internet)/i.test(
      stripped,
    )
  ) {
    throw new Error(`KNOWLEDGE_BRIEF_LIVE_SEARCH_CLAIM:${label}`);
  }
}

export async function runKnowledgeBriefPipeline(
  input: KnowledgeBriefPipelineInput,
): Promise<KnowledgeBriefPipelineResult> {
  const userInput =
    input.text?.trim() ||
    'Topic: small-batch linen care for coastal climates. User notes: wash cold; air dry preferred; avoid bleach. Locale: en.';
  const maxUsd = input.maxProviderUsd ?? 0.05;
  const spentBase =
    input.spentProviderUsd ?? (Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0);
  if (spentBase + maxUsd >= 4.5) {
    throw new Error('KNOWLEDGE_BRIEF_BUDGET_STOP');
  }

  const researcher = await completeText(input, {
    systemPrompt: withOfficialTextGuardrails(
      'Produce honest source/assumption ledgers. Never claim live web search. Never invent URLs or online citations.',
    ),
    userPrompt: buildLedgerPrompt(userInput),
    preferResearcherModel: true,
  });
  const ledgerRaw = researcher.written.text?.trim();
  if (!ledgerRaw || ledgerRaw.length < 120) throw new Error('KNOWLEDGE_BRIEF_LEDGER_EMPTY');
  const ledger = ensureHonestyBanner(ledgerRaw);
  assertHonestOutput(ledger, 'ledger');
  if (!/#\s*Source\s*\/\s*Assumption Ledger/i.test(ledger)) {
    throw new Error('KNOWLEDGE_BRIEF_LEDGER_SHAPE');
  }
  if (
    !/##\s*Facts from provided materials/i.test(ledger) ||
    !/##\s*Assumptions/i.test(ledger) ||
    !/##\s*Needs human verification/i.test(ledger)
  ) {
    throw new Error('KNOWLEDGE_BRIEF_LEDGER_SECTIONS');
  }

  let costUsd =
    researcher.written.costUsd ??
    estimateTextUsd(
      researcher.written.inputTokens ?? Math.ceil(userInput.length / 4),
      researcher.written.outputTokens ?? Math.ceil(ledger.length / 4),
    );

  const writer = await completeText(input, {
    systemPrompt: withOfficialTextGuardrails(
      'Write Honest Knowledge Briefs. Always disclose not live web search. Never invent web citations.',
    ),
    userPrompt: buildBriefPrompt(userInput, ledger),
    preferResearcherModel: false,
  });
  const briefRaw = writer.written.text?.trim();
  if (!briefRaw || briefRaw.length < 120) throw new Error('KNOWLEDGE_BRIEF_BRIEF_EMPTY');
  const brief = ensureHonestyBanner(briefRaw);
  assertHonestOutput(brief, 'brief');

  costUsd +=
    writer.written.costUsd ??
    estimateTextUsd(
      writer.written.inputTokens ?? Math.ceil((userInput.length + ledger.length) / 4),
      writer.written.outputTokens ?? Math.ceil(brief.length / 4),
    );
  if (costUsd > maxUsd) throw new Error(`KNOWLEDGE_BRIEF_HARD_CAP:${costUsd}`);
  if (spentBase + costUsd >= 4.5) throw new Error('KNOWLEDGE_BRIEF_BUDGET_STOP_AFTER');

  const taskId = input.taskId ?? crypto.randomUUID();
  return {
    ledger_markdown: ledger,
    ledger_key: `users/sample/artifacts/${taskId}/source-assumption-ledger.md`,
    brief_markdown: brief,
    brief_key: `users/sample/artifacts/${taskId}/brief.md`,
    usage: {
      provider: writer.provider,
      model_route: 'honest-knowledge-brief',
      input_tokens:
        (researcher.written.inputTokens ?? 0) + (writer.written.inputTokens ?? 0),
      output_tokens:
        (researcher.written.outputTokens ?? 0) + (writer.written.outputTokens ?? 0),
      provider_cost_usd: costUsd,
    },
    provider_cost_usd: costUsd,
    prompt_summary: userInput.slice(0, 160),
  };
}

export function mockKnowledgeBriefPipeline(userInput: string): KnowledgeBriefPipelineResult {
  const ledger = [
    HONESTY_BANNER,
    '',
    '# Source / Assumption Ledger',
    '',
    '## Facts from provided materials',
    '- Wash cold (input: "wash cold")',
    '- Air dry preferred (input: "air dry preferred")',
    '- Avoid bleach (input: "avoid bleach")',
    '',
    '## Model inferences',
    '- Coastal humidity may slow air-drying (inference — not verified from input).',
    '',
    '## Assumptions',
    '- User means household linen garments/home textiles, not industrial fabric.',
    '',
    '## Unknowns',
    '- Exact fiber blend and dye type are not specified.',
    '',
    '## Needs human verification',
    '- Confirm care label for the specific product before washing.',
  ].join('\n');

  const brief = [
    HONESTY_BANNER,
    '',
    '# Honest Knowledge Brief — Linen care (coastal climates)',
    '',
    '## Summary',
    'Based on the user notes, cold wash, air dry, and no bleach are the stated care constraints for linen in coastal climates.',
    '',
    '## Key points',
    '- Prefer cold water washes (input: "wash cold").',
    '- Prefer air drying (input: "air dry preferred").',
    '- Avoid bleach (input: "avoid bleach").',
    '',
    '## Details',
    'Treat humidity-related drying time as an inference, not a measured fact. Do not invent online guides or URLs.',
    '',
    '## Limits & unknowns',
    'Fiber blend and dye type are unknown from the provided materials.',
    '',
    '## Source / assumption pointer',
    'See companion source-assumption-ledger.md for Facts vs Assumptions vs Needs human verification.',
    `Topic context: ${userInput.slice(0, 120)}`,
  ].join('\n');

  return {
    ledger_markdown: ledger,
    ledger_key: 'artifacts/mock-source-assumption-ledger.md',
    brief_markdown: brief,
    brief_key: 'artifacts/mock-brief.md',
    usage: {
      provider: 'mock',
      model_route: 'honest-knowledge-brief',
      input_tokens: Math.ceil(userInput.length / 4),
      output_tokens: Math.ceil((ledger.length + brief.length) / 4),
      provider_cost_usd: 0,
    },
    provider_cost_usd: 0,
    prompt_summary: userInput.slice(0, 160),
  };
}
