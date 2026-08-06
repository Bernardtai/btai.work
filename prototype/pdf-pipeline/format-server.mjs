/**
 * PROTOTYPE — simulates production format_converter server crew seam.
 * Production: separate server crews render PDF / DOCX / XLSX (not local pdfkit).
 * This stub routes format requests; PDF uses pdfkit only inside the adapter.
 */
import { renderPdf, renderShortPdf, renderPreservePdf } from './render-pdf.mjs';

export const FORMAT_UTILITY = 'format_converter.server';

const SUPPORTED_FORMATS = ['pdf', 'docx', 'xlsx'];

/**
 * @param {{ format: 'pdf'|'docx'|'xlsx', mode?: 'long'|'short-2p'|'preserve', title: string, subtitle?: string, sections: object[], coverImagePath?: string, imagePaths?: string[], contentImagePaths?: string[], illustrationPlacements?: number[], destPath: string }} opts
 */
export async function renderDocument({
  format = 'pdf',
  mode = 'long',
  title,
  subtitle,
  sections,
  coverImagePath,
  imagePaths,
  contentImagePaths,
  illustrationPlacements,
  destPath,
}) {
  if (!SUPPORTED_FORMATS.includes(format)) {
    throw new Error(`format_converter.server: unsupported format "${format}"`);
  }

  if (format === 'docx') {
  // PROTOTYPE: production → server format_converter crew (DOCX)
    console.log('[format_converter.server] DOCX seam — would dispatch to docx generation crew');
    return {
      utility: FORMAT_UTILITY,
      format: 'docx',
      stub: true,
      message: 'DOCX generation not implemented in prototype; interface reserved',
    };
  }

  if (format === 'xlsx') {
  // PROTOTYPE: production → server format_converter crew (XLSX)
    console.log('[format_converter.server] XLSX seam — would dispatch to xlsx generation crew');
    return {
      utility: FORMAT_UTILITY,
      format: 'xlsx',
      stub: true,
      message: 'XLSX generation not implemented in prototype; interface reserved',
    };
  }

  // PDF — routed through server adapter; pdfkit is prototype-only implementation detail
  const renderFn =
    mode === 'short-2p' ? renderShortPdf : mode === 'preserve' ? renderPreservePdf : renderPdf;
  const fontMeta = await renderFn({
    title,
    subtitle,
    sections,
    coverImagePath,
    imagePaths,
    contentImagePaths,
    illustrationPlacements,
    destPath,
  });

  return {
    utility: FORMAT_UTILITY,
    format: 'pdf',
    mode,
    stub: false,
    implementation: 'prototype-pdfkit-adapter',
    seamNote: 'PROTOTYPE: production → server format_converter crew; pdfkit is not the production path',
    ...fontMeta,
    destPath,
  };
}
