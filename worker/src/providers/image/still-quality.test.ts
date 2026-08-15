import { describe, expect, it } from 'vitest';
import * as jpeg from 'jpeg-js';
import { encodePngRgba } from '../../skills/handlers/png-fit';
import { mockPngBytes } from '../mock-ai';
import {
  STILL_MIN_BYTES,
  STILL_MIN_SIDE_PX,
  isUsableStillImage,
  stillBytesToPng,
  stillRejectReason,
} from './still-quality';

async function noisyPng(width: number, height: number, rgb: [number, number, number]): Promise<Uint8Array> {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = (rgb[0] + (i * 13) % 40) & 255;
    rgba[i * 4 + 1] = (rgb[1] + (i * 7) % 40) & 255;
    rgba[i * 4 + 2] = (rgb[2] + (i * 3) % 40) & 255;
    rgba[i * 4 + 3] = 255;
  }
  return encodePngRgba({ width, height, rgba });
}

function noisyJpeg(width: number, height: number, rgb: [number, number, number]): Uint8Array {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = (rgb[0] + (i * 13) % 40) & 255;
    data[i * 4 + 1] = (rgb[1] + (i * 7) % 40) & 255;
    data[i * 4 + 2] = (rgb[2] + (i * 3) % 40) & 255;
    data[i * 4 + 3] = 255;
  }
  const encoded = jpeg.encode({ data, width, height }, 90);
  return new Uint8Array(encoded.data);
}

describe('still quality gate', () => {
  it('rejects empty, undecodable, and 32×32 mock PNG', () => {
    expect(isUsableStillImage(new Uint8Array())).toBe(false);
    expect(stillRejectReason(new Uint8Array())).toBe('empty_image');
    expect(isUsableStillImage(new Uint8Array([1, 2, 3]))).toBe(false);
    expect(stillRejectReason(mockPngBytes())).toMatch(/tiny/);
    expect(STILL_MIN_SIDE_PX).toBe(256);
    expect(STILL_MIN_BYTES).toBe(1024);
  });

  it('accepts a real 256×256 PNG and JPEG, and converts JPEG to PNG', async () => {
    const png = await noisyPng(512, 512, [30, 80, 200]);
    expect(isUsableStillImage(png)).toBe(true);
    const kept = await stillBytesToPng(png);
    expect(kept.width).toBe(512);
    expect(kept.height).toBe(512);

    const jpg = noisyJpeg(512, 512, [200, 40, 40]);
    expect(isUsableStillImage(jpg)).toBe(true);
    const converted = await stillBytesToPng(jpg);
    expect(converted.width).toBe(512);
    expect(converted.height).toBe(512);
    expect(converted.png[0]).toBe(0x89);
    expect(converted.png[1]).toBe(0x50);
  });
});
