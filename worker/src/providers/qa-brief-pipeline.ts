/**
 * Live QA-Polished Brief Pack:
 * writer (draft Markdown) → quality_inspector (distinct checklist) → local DOCX assemble.
 * QI is a separate model call with validation I/O — not a relabeled writer blob.
 */

import { createOpenRouterTextProvider } from './text/openrouter';
import { createRunwareTextProvider } from './text/runware';
import {
  completeCatalogText,
  hasCatalogTextBindings,
  resolvePipelineTextBindings,
} from './text/catalog-text';
import type { PipelineTextProviderOptions } from './text/pipeline-text-options';
import { withOfficialTextGuardrails, withDocumentIrGuardrails, OFFICIAL_TEXT_MAX_OUTPUT_TOKENS } from './text/official-text-rules';
import type { ProviderUsage } from './registry';
import type { TextInferenceCompletion } from './text/types';
import {
  resolveWriterDocument,
  manifestFromDocumentIR,
  markdownToDocumentIR,
} from '../skills/document-ir';
import { assembleMarkdownToDocx } from '../skills/handlers/docx-from-markdown';

/** Legacy fallback when bindings not provided. */
const RUNWARE_TEXT_MODEL = 'deepseek:v4@flash';
const OPENROUTER_WRITER_MODEL = 'google/gemini-3.5-flash-lite';
const OPENROUTER_QI_MODEL = 'deepseek/deepseek-v4-flash-0731';

const TEXT_USD_PER_M_INPUT = 0.076;
const TEXT_USD_PER_M_OUTPUT = 0.153;

export interface QaBriefPipelineInput extends PipelineTextProviderOptions {
  text?: string;
  taskId?: string;
  maxProviderUsd?: number;
  spentProviderUsd?: number;
}

export interface QaBriefPipelineResult {
  draft_markdown: string;
  draft_key: string;
  checklist_markdown: string;
  checklist_key: string;
  docx_bytes: Uint8Array;
  docx_key: string;
  usage: ProviderUsage;
  provider_cost_usd: number;
  prompt_summary: string;
  qi_finding_count: number;
}

function estimateTextUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * TEXT_USD_PER_M_INPUT +
    (outputTokens / 1_000_000) * TEXT_USD_PER_M_OUTPUT
  );
}

function buildWriterPrompt(userDraft: string): string {
  return `You are a professional brief writer. Turn the user's draft notes into a DocumentIR JSON product brief.

Required heading level-2 sections: Goal, Audience, Requirements, Constraints, Facts, Assumptions, Open questions.
Keep Facts vs Assumptions clearly separated. Do not invent live metrics, ratings, or web-search claims.
Put off-topic requests in dropped. Put missing facts in unknowns.

User draft:
${userDraft}`;
}

function buildQiPrompt(draftMarkdown: string): string {
  return `You are a Quality Inspector. Review the brief below. You do NOT rewrite it as the author.

Output Markdown only with EXACTLY these sections:
# QA Checklist
## Verdict
- One of: PASS / PASS_WITH_GAPS / FAIL
## Coverage
- Checklist of whether Goal, Audience, Requirements, Constraints, Facts, Assumptions, Open questions are present (Yes/No + one-line note).
## Facts vs Assumptions
- Note any fact that looks like an assumption (or vice versa).
## Contradictions and gaps
- Bullet list of contradictions, missing requirements, or underspecified items. Use "None found" if empty.
## Sensitivity / IP
- Flag any celebrity, trademark, or sensitive personal data risk. Use "None found" if empty.
## Fix suggestions
- 3–6 concrete, actionable bullets for the writer (do not paste a full rewritten brief).

Never invent model/provider names. Never claim live web search.

Brief under review:
${draftMarkdown}`;
}

async function completeText(
  input: QaBriefPipelineInput,
  opts: {
    systemPrompt: string;
    userContent: string;
    preferQiModel?: boolean;
    maxOutputTokens?: number;
  },
): Promise<{ written: TextInferenceCompletion; provider: string }> {
  const messages = [{ role: 'user' as const, content: opts.userContent }];
  const bindings = resolvePipelineTextBindings(
    opts.preferQiModel
      ? (input.qiBindings ?? input.textBindings)
      : (input.writerBindings ?? input.textBindings),
    input.workersAi,
  );

  if (hasCatalogTextBindings(bindings)) {
    const written = await completeCatalogText({
      bindings: bindings!,
      systemPrompt: opts.systemPrompt,
      messages,
      maxOutputTokens: opts.maxOutputTokens ?? OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
      temperature: opts.preferQiModel ? 0.2 : 0.4,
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
        maxOutputTokens: opts.maxOutputTokens ?? OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
        temperature: opts.preferQiModel ? 0.2 : 0.4,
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
        model: opts.preferQiModel ? OPENROUTER_QI_MODEL : OPENROUTER_WRITER_MODEL,
        systemPrompt: opts.systemPrompt,
        messages,
        maxOutputTokens: opts.maxOutputTokens ?? OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
        temperature: opts.preferQiModel ? 0.2 : 0.4,
      }),
      provider: 'openrouter',
    };
  }
  throw new Error('QA_BRIEF_TEXT_KEY_MISSING');
}

function countQiFindings(checklist: string): number {
  const bullets = checklist.match(/^[-*]\s+.+/gm) ?? [];
  return bullets.length;
}

function assertChecklistShape(checklist: string): void {
  const required = [
    '# QA Checklist',
    '## Verdict',
    '## Coverage',
    '## Facts vs Assumptions',
    '## Contradictions and gaps',
    '## Sensitivity / IP',
    '## Fix suggestions',
  ];
  for (const h of required) {
    if (!checklist.includes(h)) {
      throw new Error(`QA_BRIEF_CHECKLIST_MISSING:${h}`);
    }
  }
  if (!/PASS|FAIL/i.test(checklist)) {
    throw new Error('QA_BRIEF_CHECKLIST_NO_VERDICT');
  }
}

export async function runQaBriefPipeline(
  input: QaBriefPipelineInput,
): Promise<QaBriefPipelineResult> {
  const maxUsd = input.maxProviderUsd ?? 0.05;
  const spentBase =
    input.spentProviderUsd ?? (Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0);
  if (spentBase + maxUsd >= 4.5) {
    throw new Error('QA_BRIEF_BUDGET_STOP');
  }

  const userDraft =
    input.text?.trim() ||
    'Draft product brief for a fictional neighborhood cafe autumn launch. Audience: local regulars. Goal: weekend foot traffic. Constraints: no paid ads.';

  const writer = await completeText(input, {
    systemPrompt: withDocumentIrGuardrails(
      'Write structured product briefs as DocumentIR JSON. Separate Facts from Assumptions. No model names. No fake metrics.',
    ),
    userContent: buildWriterPrompt(userDraft),
    preferQiModel: false,
    maxOutputTokens: OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
  });
  const rawDraft = writer.written.text?.trim();
  if (!rawDraft || rawDraft.length < 40) throw new Error('QA_BRIEF_DRAFT_EMPTY');
  const draftResolved = resolveWriterDocument(rawDraft, { title: 'Product Brief', locale: 'en' });
  const draft = draftResolved.markdown;
  if (draft.length < 40) throw new Error('QA_BRIEF_DRAFT_EMPTY');
  let costUsd =
    writer.written.costUsd ??
    estimateTextUsd(
      writer.written.inputTokens ?? Math.ceil(userDraft.length / 4),
      writer.written.outputTokens ?? Math.ceil(rawDraft.length / 4),
    );

  const qi = await completeText(input, {
    systemPrompt: withOfficialTextGuardrails(
      'You are a Quality Inspector. Emit structured QA checklists only. Never rewrite the brief as the author. No model names.',
    ),
    userContent: buildQiPrompt(draft),
    preferQiModel: true,
    maxOutputTokens: OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
  });
  const checklist = qi.written.text?.trim();
  if (!checklist || checklist.length < 80) throw new Error('QA_BRIEF_CHECKLIST_EMPTY');
  assertChecklistShape(checklist);
  costUsd +=
    qi.written.costUsd ??
    estimateTextUsd(
      qi.written.inputTokens ?? Math.ceil(draft.length / 4),
      qi.written.outputTokens ?? Math.ceil(checklist.length / 4),
    );
  if (costUsd > maxUsd) throw new Error(`QA_BRIEF_HARD_CAP:${costUsd}`);

  const packMarkdown = [
    '# QA-Polished Brief Pack',
    '',
    '> Pack includes the structured brief plus an observable QA checklist from a separate Quality Inspector step.',
    '',
    draft,
    '',
    '---',
    '',
    checklist,
  ].join('\n');

  const packIr = markdownToDocumentIR(packMarkdown, {
    title: 'QA-Polished Brief Pack',
    locale: 'en',
  });
  const docxBytes = assembleMarkdownToDocx(manifestFromDocumentIR(packIr));
  if (docxBytes[0] !== 0x50 || docxBytes[1] !== 0x4b) {
    throw new Error('QA_BRIEF_DOCX_INVALID');
  }

  const taskId = input.taskId ?? crypto.randomUUID();
  return {
    draft_markdown: draft,
    draft_key: `users/sample/artifacts/${taskId}/draft-brief.md`,
    checklist_markdown: checklist,
    checklist_key: `users/sample/artifacts/${taskId}/qa-checklist.md`,
    docx_bytes: docxBytes,
    docx_key: `users/sample/artifacts/${taskId}/brief.docx`,
    usage: {
      provider: writer.provider,
      model_route: 'qa-polished-brief-pack',
      input_tokens:
        (writer.written.inputTokens ?? 0) + (qi.written.inputTokens ?? 0),
      output_tokens:
        (writer.written.outputTokens ?? 0) + (qi.written.outputTokens ?? 0),
      provider_cost_usd: costUsd,
    },
    provider_cost_usd: costUsd,
    prompt_summary: userDraft.slice(0, 160),
    qi_finding_count: countQiFindings(checklist),
  };
}

/** Deterministic mock — distinct draft + checklist + real DOCX bytes (no paid API). */
export function mockQaBriefPipeline(brief: string): QaBriefPipelineResult {
  const draft = `# Cedar Steam Autumn Brief

## Goal
Increase weekend foot traffic for the fictional Cedar Steam cafe.

## Audience
Neighborhood regulars and nearby remote workers.

## Requirements
- Autumn latte tasting flight
- Quiet seating window campaign
- Community chalkboard invites

## Constraints
- No paid ads
- No celebrity endorsements
- Fictional brand only

## Facts
- Cafe opens at 8:00 local time on weekends.
- Courtyard seats about twenty guests.

## Assumptions
- Regulars prefer quiet mornings.
- Chalkboard invites convert better than social ads for this block.

## Open questions
- Outdoor heater availability in November?
- Volunteer host for kids craft corner?
`;

  const checklist = `# QA Checklist

## Verdict
- PASS_WITH_GAPS

## Coverage
- Goal: Yes — clear weekend foot-traffic outcome
- Audience: Yes — regulars + remote workers
- Requirements: Yes — three concrete items
- Constraints: Yes — no paid ads / no celebrity
- Facts: Yes — hours and courtyard capacity
- Assumptions: Yes — preference and conversion assumptions
- Open questions: Yes — heaters and volunteer host

## Facts vs Assumptions
- "Chalkboard invites convert better" is an assumption, correctly placed.

## Contradictions and gaps
- Missing success metric (e.g. target weekend visits).
- Accessibility needs for courtyard not specified.

## Sensitivity / IP
- None found (fictional brand).

## Fix suggestions
- Add one measurable success metric.
- Clarify seating capacity vs walk-in overflow.
- Note weather contingency for courtyard.
- Confirm chalkboard copy tone guidelines.
`;

  const packMarkdown = `${draft}\n\n---\n\n${checklist}`;
  const packIr = markdownToDocumentIR(packMarkdown, {
    title: 'QA-Polished Brief Pack',
    locale: 'en',
  });
  const docxBytes = assembleMarkdownToDocx(manifestFromDocumentIR(packIr));

  return {
    draft_markdown: draft,
    draft_key: 'artifacts/mock-draft-brief.md',
    checklist_markdown: checklist,
    checklist_key: 'artifacts/mock-qa-checklist.md',
    docx_bytes: docxBytes,
    docx_key: 'artifacts/mock-brief.docx',
    usage: {
      provider: 'mock',
      model_route: 'qa-polished-brief-pack',
      input_tokens: Math.ceil(brief.length / 4),
      output_tokens: Math.ceil(draft.length / 4) + Math.ceil(checklist.length / 4),
      provider_cost_usd: 0,
    },
    provider_cost_usd: 0,
    prompt_summary: brief.slice(0, 160),
    qi_finding_count: countQiFindings(checklist),
  };
}
