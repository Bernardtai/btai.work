import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertPreviewLineage } from './preview-lineage';
import { validateMp4Semantics, allGatesPass } from './semantic-quality-gates';

const root = join(import.meta.dirname, '../../..');
const MP4 = join(root, 'apps/web/public/crew-samples/idea-to-video-concept.mp4');
const POSTER = join(root, 'apps/web/public/crew-samples/idea-to-video-poster.jpg');
const MANIFEST = join(root, 'design/official-crews/idea-to-video-concept/manifest.json');

describe('idea-to-video preview lineage', () => {
  it('binds poster to exact downloadable MP4 via video_frame_extract', () => {
    expect(existsSync(MP4)).toBe(true);
    expect(existsSync(POSTER)).toBe(true);
    const mp4Sha = createHash('sha256').update(readFileSync(MP4)).digest('hex');
    const posterSha = createHash('sha256').update(readFileSync(POSTER)).digest('hex');
    const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
      artifact_hash?: { 'concept.mp4'?: string };
      preview_lineage?: unknown;
    };
    expect(manifest.artifact_hash?.['concept.mp4']).toBe(mp4Sha);
    expect(allGatesPass(validateMp4Semantics(readFileSync(MP4)))).toBe(true);

    const gate = assertPreviewLineage(manifest.preview_lineage);
    expect(gate.ok).toBe(true);
    if (!gate.ok) throw new Error(gate.reason);
    expect(gate.lineage.renderer).toBe('video_frame_extract');
    expect(gate.lineage.source_artifact_sha256).toBe(mp4Sha);
    expect(gate.lineage.preview_sha256).toBe(posterSha);
    expect(gate.lineage.honesty_note_en).toMatch(/exact downloadable|same MP4/i);
  });
});
