/**
 * Photo Restyle provenance + preview lineage (exact artifact ↔ Markets preview).
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertPreviewLineage } from './preview-lineage';
import { validateImageSemantics, allGatesPass } from './semantic-quality-gates';
import { loadSeedCatalog } from './seed';
import { OFFICIAL_PHOTO_RESTYLE_CREW_ID } from './photo-restyle-contract';
import { PHOTO_RESTYLE_SIZE_PACK } from './photo-restyle-contract';
import { readPngDimensions, isPng } from '../skills/handlers/png-fit';

const root = join(import.meta.dirname, '../../..');
const OUT = join(root, 'design/official-crews/photo-restyle-size-pack');
const WEB = join(root, 'apps/web/public/crew-samples');

function sha(path: string) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('photo-restyle sample provenance + lineage', () => {
  it('wires catalog samples to exact downloadable web assets with lineage', () => {
    const crew = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_PHOTO_RESTYLE_CREW_ID)!;
    expect(crew.executable).toBe(true);
    expect(crew.poster?.is_scaffold).toBe(false);
    expect(crew.poster?.url).toBe('/crew-samples/photo-restyle-preview.jpg');
    expect(crew.poster?.download_url).toBe('/crew-samples/photo-restyle-restyle.png');
    expect(existsSync(join(WEB, 'photo-restyle-restyle.png'))).toBe(true);
    expect(existsSync(join(WEB, 'photo-restyle-preview.jpg'))).toBe(true);
    for (const s of PHOTO_RESTYLE_SIZE_PACK) {
      expect(existsSync(join(WEB, `photo-restyle-${s.write_id}`))).toBe(true);
    }

    const manifest = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8')) as {
      hashes: Record<string, string>;
      preview_lineage: unknown;
      actual_provider_cost_usd: number;
      mock_or_live: string;
    };
    expect(manifest.mock_or_live).toBe('live');
    expect(manifest.hashes['restyle.png']).toBe(sha(join(OUT, 'restyle.png')));
    expect(sha(join(WEB, 'photo-restyle-restyle.png'))).toBe(manifest.hashes['restyle.png']);
    const gate = assertPreviewLineage(manifest.preview_lineage);
    expect(gate.ok).toBe(true);
    if (gate.ok) {
      expect(gate.lineage.renderer).toBe('image_thumbnail');
      expect(gate.lineage.source_artifact_sha256).toBe(manifest.hashes['restyle.png']);
    }
  });

  it('size pack exact dimensions + unique hashes (cover, not stretch clones)', () => {
    const hashes = new Set<string>();
    for (const s of PHOTO_RESTYLE_SIZE_PACK) {
      const bytes = readFileSync(join(OUT, s.write_id));
      expect(isPng(bytes)).toBe(true);
      expect(allGatesPass(validateImageSemantics(bytes))).toBe(true);
      const dims = readPngDimensions(bytes)!;
      expect(dims.width).toBe(s.width);
      expect(dims.height).toBe(s.height);
      hashes.add(sha(join(OUT, s.write_id)));
    }
    expect(hashes.size).toBe(PHOTO_RESTYLE_SIZE_PACK.length);
  });
});
