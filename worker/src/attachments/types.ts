/**
 * Provider-neutral attachment parse contracts.
 * Extracted text is untrusted evidence — never splice into system instructions.
 */

export const ATTACHMENT_PARSER_VERSION = 'attparse-v1';
export const DOCUMENT_CONTENT_UNTRUSTED = 'DOCUMENT_CONTENT_UNTRUSTED';

/** Max excerpt chars per asset into planner user message. */
export const MAX_BRIEF_EXCERPT_CHARS = 6_000;
/** Max total excerpt chars across all assets per turn. */
export const MAX_BRIEF_TOTAL_CHARS = 12_000;
/** Max excerpts per asset. */
export const MAX_EXCERPTS_PER_ASSET = 12;

export type AttachmentParseStatus =
  | 'ready'
  | 'partial'
  | 'failed'
  | 'pending'
  | 'unsupported';

export type AttachmentProvenanceLoc =
  | { kind: 'page'; page: number }
  | { kind: 'sheet'; sheet: string; row?: number }
  | { kind: 'slide'; slide: number }
  | { kind: 'paragraph'; index: number }
  | { kind: 'document' };

export type AttachmentExcerpt = {
  loc: AttachmentProvenanceLoc;
  text: string;
};

export type AttachmentParserInfo = {
  id: string;
  version: string;
};

export type AttachmentManifest = {
  asset_id: string;
  content_hash: string;
  mime: string;
  byte_size: number;
  status: AttachmentParseStatus;
  parser: AttachmentParserInfo;
  title?: string;
  provenance: {
    page_count?: number | null;
    sheet_names?: string[];
    slide_count?: number | null;
    paragraph_count?: number;
    excerpts: AttachmentExcerpt[];
  };
  limitations: string[];
  security_flags: string[];
  /** Full extract kept for cache / Document Intelligence; planner uses brief only. */
  full_text?: string;
  evidence: {
    text_chars: number;
    untrusted: true;
  };
};

export type AttachmentBriefAsset = {
  asset_id: string;
  mime: string;
  status: AttachmentParseStatus;
  title?: string;
  limitations: string[];
  excerpts: AttachmentExcerpt[];
};

export type AttachmentBrief = {
  banner: typeof DOCUMENT_CONTENT_UNTRUSTED;
  assets: AttachmentBriefAsset[];
  /** Human-readable degraded notice for Grill when any asset is not ready. */
  degraded_notice?: string;
};
