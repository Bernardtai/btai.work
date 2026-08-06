import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertPreviewLineage } from './preview-lineage';
import { validateMp4Semantics, allGatesPass } from './semantic-quality-gates';
import { sniffMp4HasAvTracks } from '../media/video-process-runtime';

const root = join(import.meta.dirname, '../../..');
const MP4 = join(root, 'apps/web/public/crew-samples/short-video-mux.mp4');
const POSTER = join(root, 'apps/web/public/crew-samples/short-video-mux-poster.jpg');
const MANIFEST = join(root, 'design/official-crews/short-video-mux/manifest.json');

describe('short-video-mux preview lineage', () => {
  it('binds poster to exact downloadable muxed MP4 with audio track', () => {
    expect(existsSync(MP4)).toBe(true);
    expect(existsSync(POSTER)).toBe(true);
    const mp4 = readFileSync(MP4);
    const mp4Sha = createHash('sha256').update(mp4).digest('hex');
    const posterSha = createHash('sha256').update(readFileSync(POSTER)).digest('hex');
    const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
      silent?: boolean;
      has_audio?: boolean;
      artifact_hash?: { 'muxed.mp4'?: string };
      preview_lineage?: unknown;
    };
    expect(manifest.silent).toBe(false);
    expect(manifest.has_audio).toBe(true);
    expect(manifest.artifact_hash?.['muxed.mp4']).toBe(mp4Sha);
    expect(allGatesPass(validateMp4Semantics(mp4))).toBe(true);
    const sniff = sniffMp4HasAvTracks(new Uint8Array(mp4));
    expect(sniff.has_video).toBe(true);
    expect(sniff.has_audio).toBe(true);

    const gate = assertPreviewLineage(manifest.preview_lineage);
    expect(gate.ok).toBe(true);
    if (!gate.ok) throw new Error(gate.reason);
    expect(gate.lineage.renderer).toBe('video_frame_extract');
    expect(gate.lineage.source_artifact_sha256).toBe(mp4Sha);
    expect(gate.lineage.preview_sha256).toBe(posterSha);
    expect(gate.lineage.honesty_note_en).toMatch(/exact downloadable|same MP4/i);
  });
});
