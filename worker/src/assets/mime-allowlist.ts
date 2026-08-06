/**
 * Shared upload / chat ownership MIME allowlist.
 * Single source for Worker upload intent + ownership gates.
 * Keep in sync with apps/web CLOUD_ATTACH_ACCEPT + inferUploadMimeType.
 */

export const PDF_MIME = 'application/pdf';
export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export type MimeAllowRule = {
  purpose: string[];
  maxBytes: number;
};

const MB = 1024 * 1024;

/** Upload intent allowlist (purpose ∩ mime ∩ size). */
export const MIME_ALLOWLIST: Record<string, MimeAllowRule> = {
  'image/jpeg': { purpose: ['snow_photo', 'generic'], maxBytes: 10 * MB },
  'image/png': { purpose: ['snow_photo', 'generic'], maxBytes: 10 * MB },
  'image/webp': { purpose: ['snow_photo', 'generic'], maxBytes: 10 * MB },
  'text/markdown': { purpose: ['pdf_markdown', 'generic', 'text_brief'], maxBytes: 2 * MB },
  'text/plain': { purpose: ['pdf_markdown', 'generic', 'text_brief'], maxBytes: 2 * MB },
  [PDF_MIME]: { purpose: ['document_upload', 'generic'], maxBytes: 20 * MB },
  [DOCX_MIME]: { purpose: ['document_upload', 'generic'], maxBytes: 20 * MB },
  [XLSX_MIME]: { purpose: ['document_upload', 'generic'], maxBytes: 20 * MB },
  [PPTX_MIME]: { purpose: ['document_upload', 'generic'], maxBytes: 20 * MB },
  'video/mp4': { purpose: ['video_audio_mux', 'generic'], maxBytes: 80 * MB },
  'audio/mpeg': { purpose: ['video_audio_mux', 'generic'], maxBytes: 20 * MB },
  'audio/mp4': { purpose: ['video_audio_mux', 'generic'], maxBytes: 20 * MB },
  'audio/mp3': { purpose: ['video_audio_mux', 'generic'], maxBytes: 20 * MB },
};

/**
 * Chat / Assistant ownership gate — documents + images + text briefs.
 * Intentionally narrower than full upload allowlist (no video/audio in chat yet).
 */
export const ALLOWED_CHAT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/markdown',
  'text/plain',
  PDF_MIME,
  DOCX_MIME,
  XLSX_MIME,
  PPTX_MIME,
]);

/** Task execute default (images + text); callers may override. */
export const ALLOWED_TASK_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/markdown',
  'text/plain',
]);

/** Quote / Task asset gate: chat documents + media used by execute crews. */
export const ALLOWED_EXECUTE_MIMES = new Set([
  ...ALLOWED_CHAT_MIMES,
  'video/mp4',
  'audio/mpeg',
  'audio/mp4',
  'audio/mp3',
]);

export function isChatDocumentMime(mime: string): boolean {
  return (
    mime === PDF_MIME ||
    mime === DOCX_MIME ||
    mime === XLSX_MIME ||
    mime === PPTX_MIME
  );
}

export function isChatImageMime(mime: string): boolean {
  return /^image\/(png|jpeg|jpg|webp)$/i.test(mime);
}
