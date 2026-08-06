import { describe, expect, it } from 'vitest';
import {
  encodePngRgba,
  fitPngBytes,
  readPngDimensions,
  resolveFitTargetSize,
} from './png-fit';

async function solidPng(
  width: number,
  height: number,
  rgba: [number, number, number, number] = [40, 120, 200, 255],
): Promise<Uint8Array> {
  const buf = new Uint8Array(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = rgba[0];
    buf[i + 1] = rgba[1];
    buf[i + 2] = rgba[2];
    buf[i + 3] = rgba[3];
  }
  return encodePngRgba({ width, height, rgba: buf });
}

describe('png-fit', () => {
  it('resolves explicit target WxH', () => {
    expect(
      resolveFitTargetSize({
        srcW: 800,
        srcH: 600,
        targetWidth: 1080,
        targetHeight: 1920,
      }),
    ).toEqual({ width: 1080, height: 1920 });
  });

  it('cover-fits synthetic PNG to 9:16', async () => {
    const src = await solidPng(640, 480);
    const out = await fitPngBytes(src, {
      aspectRatio: '9:16',
      fitMode: 'cover',
    });
    const dims = readPngDimensions(out.bytes);
    expect(dims).toEqual({ width: out.width, height: out.height });
    expect(out.height / out.width).toBeCloseTo(16 / 9, 1);
  });

  it('letterboxes contain into fixed target canvas', async () => {
    const src = await solidPng(200, 100);
    const out = await fitPngBytes(src, {
      targetWidth: 200,
      targetHeight: 200,
      fitMode: 'contain',
    });
    expect(out.width).toBe(200);
    expect(out.height).toBe(200);
    expect(out.bytes.byteLength).toBeGreaterThan(8);
  });

  it('no-ops when no resize needed', async () => {
    const src = await solidPng(64, 64);
    const out = await fitPngBytes(src, { fitMode: 'contain' });
    expect(out.width).toBe(64);
    expect(out.height).toBe(64);
    expect(out.bytes).toBe(src);
  });
});
