/**
 * Artifact ↔ Markets preview lineage contract.
 *
 * Rule: preview must derive from the exact downloadable artifact (or an honest
 * extract), never an unlabeled HTML marketing restyle claiming to be a DOCX page.
 */

export const PREVIEW_RENDERERS = [
  /** LibreOffice / Word page raster of the exact DOCX/PDF bytes. */
  'docx_page_raster',
  'pdf_page_raster',
  /** First/last frame or poster extracted from the exact MP4. */
  'video_frame_extract',
  /** Deterministic thumbnail from the exact image bytes. */
  'image_thumbnail',
  /**
   * Honest fallback when no page rasterizer is available:
   * show extracted text / document chrome and tell the user to download.
   * Must NOT claim to be a Word/LibreOffice screenshot.
   */
  'honest_text_extract',
  /** Forbidden for publish when labeled as DOCX/PDF screenshot. */
  'html_marketing_restyle',
] as const;

export type PreviewRenderer = (typeof PREVIEW_RENDERERS)[number];

export type PreviewLineage = {
  source_artifact_sha256: string;
  preview_sha256: string;
  renderer: PreviewRenderer;
  renderer_version: string;
  rendered_at: string;
  /** 1-based page / frame index when applicable. */
  page_or_frame?: number;
  /** Honest user-facing note (must disclose extract vs page raster). */
  honesty_note_en: string;
};

export type PreviewLineageGateResult =
  | { ok: true; lineage: PreviewLineage }
  | { ok: false; reason: string };

const SHA256_RE = /^[a-f0-9]{64}$/i;

/** Renderers allowed for Markets document posters claiming sample honesty. */
export const ALLOWED_DOCUMENT_PREVIEW_RENDERERS: ReadonlySet<PreviewRenderer> = new Set([
  'docx_page_raster',
  'pdf_page_raster',
  'honest_text_extract',
]);

export function assertPreviewLineage(raw: unknown): PreviewLineageGateResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'preview_lineage missing' };
  }
  const o = raw as Record<string, unknown>;
  const source = typeof o.source_artifact_sha256 === 'string' ? o.source_artifact_sha256 : '';
  const preview = typeof o.preview_sha256 === 'string' ? o.preview_sha256 : '';
  const renderer = o.renderer as PreviewRenderer;
  const version = typeof o.renderer_version === 'string' ? o.renderer_version : '';
  const renderedAt = typeof o.rendered_at === 'string' ? o.rendered_at : '';
  const note = typeof o.honesty_note_en === 'string' ? o.honesty_note_en : '';

  if (!SHA256_RE.test(source)) {
    return { ok: false, reason: 'source_artifact_sha256 invalid' };
  }
  if (!SHA256_RE.test(preview)) {
    return { ok: false, reason: 'preview_sha256 invalid' };
  }
  if (!PREVIEW_RENDERERS.includes(renderer)) {
    return { ok: false, reason: `unknown renderer: ${String(o.renderer)}` };
  }
  if (!version.trim()) {
    return { ok: false, reason: 'renderer_version missing' };
  }
  if (!renderedAt.trim()) {
    return { ok: false, reason: 'rendered_at missing' };
  }
  if (!note.trim()) {
    return { ok: false, reason: 'honesty_note_en missing' };
  }

  if (renderer === 'html_marketing_restyle') {
    return {
      ok: false,
      reason:
        'html_marketing_restyle cannot publish as DOCX/PDF sample preview (must use page raster or honest_text_extract)',
    };
  }

  if (
    (renderer === 'docx_page_raster' || renderer === 'pdf_page_raster') &&
    /html.?restyl|marketing.?mock|not a (word|libreoffice)/i.test(note) === false &&
    /download.*(docx|pdf)|page raster|libreoffice|word/i.test(note) === false
  ) {
    // Soft: page rasters should mention tool; not hard-fail here.
  }

  if (renderer === 'honest_text_extract') {
    if (!/download|extract|not a (word|page|libreoffice)|layout/i.test(note)) {
      return {
        ok: false,
        reason:
          'honest_text_extract must disclose download-to-view / not a Word page raster in honesty_note_en',
      };
    }
  }

  const lineage: PreviewLineage = {
    source_artifact_sha256: source.toLowerCase(),
    preview_sha256: preview.toLowerCase(),
    renderer,
    renderer_version: version,
    rendered_at: renderedAt,
    honesty_note_en: note,
  };
  if (typeof o.page_or_frame === 'number' && Number.isFinite(o.page_or_frame)) {
    lineage.page_or_frame = o.page_or_frame;
  }
  return { ok: true, lineage };
}

export function isDocumentPreviewPublishable(lineage: PreviewLineage): boolean {
  return ALLOWED_DOCUMENT_PREVIEW_RENDERERS.has(lineage.renderer);
}
