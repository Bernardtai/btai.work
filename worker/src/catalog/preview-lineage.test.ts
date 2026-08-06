import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assertPreviewLineage,
  isDocumentPreviewPublishable,
  type PreviewLineage,
} from './preview-lineage';
import { loadSeedCatalog } from './seed';
import { OFFICIAL_PROPOSAL_CREW_ID } from './official-crew-contract';

const root = join(import.meta.dirname, '../../..');
const DOCX = join(root, 'design/official-crews/structured-pdf-studio/sample.docx');
const PREVIEW_JPG = join(root, 'apps/web/public/crew-samples/proposal-preview.jpg');
const MANIFEST = join(root, 'design/official-crews/structured-pdf-studio/manifest.json');
const RENDER_SCRIPT = join(root, 'scripts/render-proposal-preview.mts');

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('proposal preview lineage (artifact-derived)', () => {
  it('rejects html_marketing_restyle as publishable document preview', () => {
    const fake: PreviewLineage = {
      source_artifact_sha256: 'a'.repeat(64),
      preview_sha256: 'b'.repeat(64),
      renderer: 'html_marketing_restyle',
      renderer_version: 'render-proposal-preview@legacy',
      rendered_at: '2026-08-02T00:00:00.000Z',
      honesty_note_en: 'Editable DOCX real sample preview',
    };
    const gate = assertPreviewLineage(fake);
    expect(gate.ok).toBe(false);
    if (!gate.ok) {
      expect(gate.reason).toMatch(/html_marketing_restyle/);
    }
    expect(isDocumentPreviewPublishable(fake)).toBe(false);
  });

  it('requires manifest.preview_lineage matching DOCX + preview hashes', () => {
    expect(existsSync(DOCX)).toBe(true);
    expect(existsSync(PREVIEW_JPG)).toBe(true);
    expect(existsSync(MANIFEST)).toBe(true);

    const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
      artifact_hash?: { sample_docx?: string };
      preview_lineage?: unknown;
      limitations?: string[];
    };

    const docxSha = sha256File(DOCX);
    const previewSha = sha256File(PREVIEW_JPG);
    expect(manifest.artifact_hash?.sample_docx).toBe(docxSha);

    const gate = assertPreviewLineage(manifest.preview_lineage);
    expect(gate.ok).toBe(true);
    if (!gate.ok) throw new Error(gate.reason);

    expect(gate.lineage.source_artifact_sha256).toBe(docxSha);
    expect(gate.lineage.preview_sha256).toBe(previewSha);
    expect(gate.lineage.renderer).not.toBe('html_marketing_restyle');
    expect(isDocumentPreviewPublishable(gate.lineage)).toBe(true);
    expect(gate.lineage.honesty_note_en).toMatch(/download|extract|not a (word|page)/i);
  });

  it('forbids render script from claiming Word/LibreOffice page raster when HTML restyling', () => {
    const src = readFileSync(RENDER_SCRIPT, 'utf8');
    // Legacy bug: HTML card screenshot marketed as DOCX real preview.
    expect(src).not.toMatch(/真實範例預覽/);
    expect(src).toMatch(/honest_text_extract|honesty_note/);
    expect(src).not.toMatch(/grid-template-columns:\s*1fr 1fr 1fr/);
  });

  it('catalog poster alt/caption disclose extract-or-download honesty (not page screenshot)', () => {
    const proposal = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_PROPOSAL_CREW_ID)!;
    const altEn = proposal.poster?.alt?.en ?? '';
    const captionEn = proposal.poster?.caption?.en ?? '';
    const blob = `${altEn}\n${captionEn}`;
    expect(blob).toMatch(/download|extract|text extract|not a (word|page|libreoffice)/i);
    expect(blob).not.toMatch(/真實範例預覽(?!.*下載)/);
    // Must disclose non-page-raster honesty (allowed to say "not a Word page screenshot").
    expect(altEn.toLowerCase()).toMatch(/not a word page|text extract|download/);
    expect(altEn.toLowerCase()).not.toMatch(
      /(?:^|[^.])\b(?:word|libreoffice)\s+(?:page\s+)?(?:screenshot|raster)\b(?!\s*—|\s*;)/i,
    );
  });
});
