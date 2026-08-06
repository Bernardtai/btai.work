import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  decodePngRgba,
  trimUniformBorderPngBytes,
  trimUniformBorderRgba,
} from '../skills/handlers/png-fit';

const root = join(import.meta.dirname, '../../..');

describe('trimUniformBorder letterbox', () => {
  it('trims provider-padded restyle.raw-provider.png when present', async () => {
    const path = join(
      root,
      'design/official-crews/photo-restyle-size-pack/restyle.raw-provider.png',
    );
    const bytes = readFileSync(path);
    const result = await trimUniformBorderPngBytes(bytes);
    expect(result.trimmed).toBe(true);
    expect(result.height).toBeLessThan(1024);
    expect(result.width).toBe(1024);
  });

  it('trims synthetic white letterbox RGBA', () => {
    const w = 100;
    const h = 100;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const content = y >= 30 && y < 70;
        rgba[i] = content ? 80 : 255;
        rgba[i + 1] = content ? 60 : 255;
        rgba[i + 2] = content ? 40 : 255;
        rgba[i + 3] = 255;
      }
    }
    const trimmed = trimUniformBorderRgba(
      { width: w, height: h, rgba },
      { maxTrimRatio: 0.7 },
    );
    expect(trimmed.height).toBe(40);
    expect(trimmed.width).toBe(100);
  });
});
