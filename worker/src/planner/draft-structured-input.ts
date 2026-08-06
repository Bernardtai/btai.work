/**
 * Exact draftCrew → completeStructured input builder.
 * Shared by OpenRouter adapter, Chat preflight, and stub — one construction, no drift.
 */

import type { CrewDraftInput, PlannerWorkerContext } from './types';
import { plannerLanguageInstruction } from './language';
import { isPdfAssembler } from './deterministic-draft';
import type { StructuredCompleteMeterFields } from './task-contract/budget';
import type { StructuredCompleteInput } from './router';

function compactWorkersForDraft(workers: PlannerWorkerContext[]) {
  return workers.map((w) => ({
    worker_ref: w.worker_ref,
    role_title: w.role_title,
    ...(w.tier ? { tier: w.tier } : {}),
    ...(w.specialties?.length ? { specialties: w.specialties } : {}),
    ...(w.search_tags?.length ? { search_tags: w.search_tags } : {}),
    ...(w.input_modalities?.length ? { input_modalities: w.input_modalities } : {}),
    ...(w.output_modalities?.length ? { output_modalities: w.output_modalities } : {}),
    ...(w.io_contract ? { io_contract: w.io_contract } : {}),
    ...(w.description ? { description: w.description } : {}),
    ...(w.base_prompt_summary ? { base_prompt_summary: w.base_prompt_summary } : {}),
    abilities: w.abilities,
  }));
}

export function buildDraftSystemPrompt(
  allowlist: PlannerWorkerContext[],
  semanticSkeleton?: CrewDraftInput['semanticSkeleton'],
): string {
  const hasPdfAssembler = allowlist.some(isPdfAssembler);

  return [
    'You are the btai.work Studio crew drafter.',
    plannerLanguageInstruction(),
    'Fill title, summary/description, and step prompts for a My Crew from the confirmed BRIEF only.',
    'Reply with a single JSON object only (no markdown).',
    'Never invent workers, models, providers, Credits, or wallets.',
    '',
    'JSON schema (one of):',
    '{"kind":"crew_plan","title":"...","summary":"...","steps":[{"worker_ref":"wkr_...","role_label":"...","prompt":"...","reads":["user_input"],"writes":["step_1_output"]}]}',
    '{"kind":"draft","title":"...","description":"...","steps":[{"worker_ref":"wkr_...","role_label":"...","prompt":"...","reads":["user_input"],"writes":["step_1_output"]}]}',
    '{"kind":"capability_gap","message":"..."}',
    '',
    'Rules:',
    '- When SERVER_SEMANTIC_SKELETON is present: keep its step count, order, worker_ref, reads, writes, and output modality exactly. Only improve title/summary and task prompts without dropping brief details.',
    '- Each step prompt MUST state: exact input artifact(s), task, constraints, and expected output.',
    '- steps[].worker_ref MUST come from WORKERS_ALLOWLIST. Prefer ≤4 steps; reads/writes closed artifact ids.',
    '- If the allowlist cannot cover an unknown combo, return capability_gap honestly.',
    hasPdfAssembler
      ? '- PDF crews must end with the document assembler (application/pdf). Writer/clerk drafts Markdown from the BRIEF — never a generic promo template.'
      : '- Do not invent a PDF step if no assembler is allowlisted.',
    '',
    `WORKERS_ALLOWLIST (${allowlist.length}):`,
    JSON.stringify(compactWorkersForDraft(allowlist), null, 0),
    '',
    `SERVER_SEMANTIC_SKELETON: ${semanticSkeleton ? JSON.stringify(semanticSkeleton) : '(free draft)'}`,
  ].join('\n');
}

function historyMessages(
  history: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return history
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-12)
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));
}

/**
 * Exact meter fields for draftCrew → completeStructured (excludes parse).
 */
export function buildDraftCrewStructuredCompleteFields(
  input: CrewDraftInput,
  meta?: { sessionId?: string | null; ownerUserId?: string | null },
): StructuredCompleteMeterFields {
  const briefBlock = input.confirmedBrief
    ? `CONFIRMED_BRIEF:\n${JSON.stringify(input.confirmedBrief, null, 0)}`
    : '';
  return {
    operation: 'draft',
    systemPrompt: buildDraftSystemPrompt(input.workerAllowlist, input.semanticSkeleton),
    messages: [
      ...historyMessages(input.history),
      {
        role: 'user',
        content: [
          'Draft prompts/title for this confirmed requirement (do not change known worker skeletons).',
          briefBlock,
          '',
          input.requirementSummary,
        ]
          .filter(Boolean)
          .join('\n'),
      },
    ],
    maxOutputTokens: 1536,
    temperature: 0.2,
    jsonSchema: { type: 'object' },
    fallbackRepairInstruction:
      'Return ONLY valid draft JSON. worker_ref must come from WORKERS_ALLOWLIST.',
    sessionId: meta?.sessionId ?? null,
    ownerUserId: meta?.ownerUserId ?? null,
  };
}

export function buildDraftCrewStructuredCompleteInput(
  input: CrewDraftInput,
  meta: {
    sessionId?: string | null;
    ownerUserId?: string | null;
    parse: (text: string) => unknown | null;
  },
): StructuredCompleteInput {
  const fields = buildDraftCrewStructuredCompleteFields(input, meta);
  return {
    operation: 'draft',
    systemPrompt: fields.systemPrompt,
    messages: fields.messages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    maxOutputTokens: fields.maxOutputTokens,
    temperature: fields.temperature,
    jsonSchema: fields.jsonSchema,
    fallbackRepairInstruction: fields.fallbackRepairInstruction,
    sessionId: fields.sessionId,
    ownerUserId: fields.ownerUserId,
    parse: meta.parse,
  };
}
