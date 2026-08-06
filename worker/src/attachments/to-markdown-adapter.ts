/**
 * Optional Workers AI toMarkdown adapter seam.
 * Disabled unless ATTACHMENT_TO_MARKDOWN=on AND env.AI is bound.
 * Unit tests must inject a fake — never require live network.
 */

import { DOCX_MIME, PDF_MIME, XLSX_MIME } from '../assets/mime-allowlist';
import type { AttachmentManifest } from './types';
import { ATTACHMENT_PARSER_VERSION } from './types';

/** Minimal type surface matching CF AI.toMarkdown (binding). */
export type ToMarkdownDocument = {
  name: string;
  blob: Blob;
};

export type ToMarkdownResult = {
  name: string;
  mimeType?: string;
  format?: string;
  tokens?: number;
  data?: string;
};

export type AiToMarkdownBinding = {
  toMarkdown(
    documents: ToMarkdownDocument | ToMarkdownDocument[],
  ): Promise<ToMarkdownResult | ToMarkdownResult[]>;
};

export type ToMarkdownAdapter = {
  convert(input: {
    name: string;
    bytes: Uint8Array;
    mime: string;
  }): Promise<{ markdown: string; tokens?: number } | null>;
};

const TOMARKDOWN_MIMES = new Set([
  PDF_MIME,
  DOCX_MIME,
  XLSX_MIME,
  'application/vnd.ms-excel',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function attachmentToMarkdownEnabled(env: {
  ATTACHMENT_TO_MARKDOWN?: string;
  AI?: AiToMarkdownBinding;
}): boolean {
  return (
    env.ATTACHMENT_TO_MARKDOWN?.trim().toLowerCase() === 'on' && Boolean(env.AI)
  );
}

export function createWorkersAiToMarkdownAdapter(
  ai: AiToMarkdownBinding,
): ToMarkdownAdapter {
  return {
    async convert(input) {
      if (!TOMARKDOWN_MIMES.has(input.mime)) return null;
      // PPTX intentionally unsupported by Workers AI toMarkdown (official formats list).
      const result = await ai.toMarkdown({
        name: input.name,
        blob: new Blob([input.bytes], { type: input.mime }),
      });
      const row = Array.isArray(result) ? result[0] : result;
      const markdown = row?.data?.trim();
      if (!markdown) return null;
      return { markdown, tokens: row?.tokens };
    },
  };
}

/**
 * Enrich a local manifest with toMarkdown text when adapter returns content.
 * Never upgrades scanned-empty PDF to "ready" without text; marks parser id.
 */
export function mergeToMarkdownEnrichment(
  local: AttachmentManifest,
  markdown: string,
): AttachmentManifest {
  const text = markdown.trim();
  if (!text) return local;
  const limitations = [
    ...local.limitations.filter((l) => l !== 'needs_ocr'),
    'enriched_via_workers_ai_tomarkdown',
  ];
  const excerpts = [
    ...local.provenance.excerpts,
    { loc: { kind: 'document' as const }, text: text.slice(0, 4_000) },
  ].slice(0, 40);
  const status =
    local.status === 'failed' || local.status === 'unsupported'
      ? local.status
      : text.length >= 40
        ? 'ready'
        : local.status;
  return {
    ...local,
    status,
    parser: {
      id: 'local+workers-ai-tomarkdown',
      version: ATTACHMENT_PARSER_VERSION,
    },
    provenance: { ...local.provenance, excerpts },
    limitations,
    full_text: [local.full_text, text].filter(Boolean).join('\n\n'),
    evidence: {
      text_chars: (local.full_text?.length ?? 0) + text.length,
      untrusted: true,
    },
  };
}
