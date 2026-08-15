/**
 * Shared guardrails for official Crew text steps on Workers AI (glm-4.7-flash).
 * Injected into pipeline system prompts — never shown as user-facing copy.
 */

import { DOCUMENT_IR_WRITER_RULES } from '../../skills/document-ir';

/**
 * One page of structured Markdown / DocumentIR. GLM-4.7-Flash is a reasoning model:
 * catalog 8192 max_tokens lets it think+write for minutes on wrangler remote AI.
 */
export const OFFICIAL_TEXT_MAX_OUTPUT_TOKENS = 1024;

export const OFFICIAL_TEXT_GUARDRAILS = [
  'Language: match the user brief exactly. Traditional Chinese (zh-TW) stays Traditional — never Simplified Chinese. English stays English.',
  'Never mention model names, providers, Cloudflare, Workers AI, OpenRouter, Gemini, GLM, DeepSeek, Runware, or Credits.',
  'No AI meta commentary, no "as an AI".',
  'Keep to the requested length. Short sections. Do not pad, repeat, or add unused chapters.',
  'Use ONLY facts from the user brief. Never invent downloads, revenue, URLs, ratings, or other metrics. Put missing facts in unknowns / open questions.',
].join('\n');

export { DOCUMENT_IR_WRITER_RULES };

export function withOfficialTextGuardrails(systemPrompt: string): string {
  return `${systemPrompt.trim()}\n\n${OFFICIAL_TEXT_GUARDRAILS}`;
}

export function withDocumentIrGuardrails(systemPrompt: string): string {
  return `${withOfficialTextGuardrails(systemPrompt)}\n\n${DOCUMENT_IR_WRITER_RULES}`;
}
