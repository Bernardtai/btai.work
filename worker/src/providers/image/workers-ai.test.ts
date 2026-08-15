import { describe, expect, it } from 'vitest';
import * as jpeg from 'jpeg-js';
import { encodePngRgba } from '../../skills/handlers/png-fit';
import { runWorkersAiStill, WORKERS_AI_STILL_MODEL, WORKERS_AI_STILL_STEPS } from './workers-ai';

function jpegB64(width: number, height: number): string {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = (40 + (i * 13) % 180) & 255;
    data[i * 4 + 1] = (80 + (i * 7) % 140) & 255;
    data[i * 4 + 2] = (160 + (i * 3) % 80) & 255;
    data[i * 4 + 3] = 255;
  }
  return Buffer.from(jpeg.encode({ data, width, height }, 85).data).toString('base64');
}

describe('Workers AI still adapter', () => {
  it('decodes flux JPEG into a usable PNG', async () => {
    const result = await runWorkersAiStill({
      ai: {
        async run(model, input) {
          expect(model).toBe(WORKERS_AI_STILL_MODEL);
          expect((input as { steps?: number }).steps).toBe(WORKERS_AI_STILL_STEPS);
          expect(String((input as { prompt?: string }).prompt).length).toBeGreaterThan(0);
          return { image: jpegB64(512, 512) };
        },
      },
      prompt: 'a blue mountain still',
    });
    expect(result.png[0]).toBe(0x89);
    expect(result.width).toBe(512);
    expect(result.height).toBe(512);
    expect(result.model).toBe(WORKERS_AI_STILL_MODEL);
  });

  it('rejects empty and tiny images instead of shipping them', async () => {
    await expect(
      runWorkersAiStill({
        ai: { async run() { return { image: '' }; } },
        prompt: 'x',
      }),
    ).rejects.toThrow(/EMPTY|UNUSABLE/i);

    const tiny = await encodePngRgba({
      width: 8,
      height: 8,
      rgba: new Uint8Array(8 * 8 * 4).fill(255),
    });
    await expect(
      runWorkersAiStill({
        ai: {
          async run() {
            return { image: Buffer.from(tiny).toString('base64') };
          },
        },
        prompt: 'x',
      }),
    ).rejects.toThrow(/UNUSABLE|tiny/i);
  });
});
