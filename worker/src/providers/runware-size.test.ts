import { describe, expect, it } from 'vitest';
import {
  SEEDREAM_PIXEL_MAX,
  SEEDREAM_PIXEL_MIN,
  clampSeedreamImageSize,
  detectImageAspectHint,
  isSeedreamModelId,
  parseSize,
  resolveSeedreamImageSize,
} from './runware';

describe('Seedream image size helpers', () => {
  it('detects seedream model ids', () => {
    expect(isSeedreamModelId('bytedance:seedream@5.0-lite')).toBe(true);
    expect(isSeedreamModelId('runware:100@1')).toBe(false);
  });

  it('detects 9:16 and wallpaper aspects from briefs', () => {
    expect(detectImageAspectHint('要9:16 用来做电话wallpaper')).toBe('9:16');
    expect(detectImageAspectHint('16:9 landscape')).toBe('16:9');
    expect(detectImageAspectHint('正方形 square')).toBe('1:1');
    expect(detectImageAspectHint('plain still art')).toBe(null);
  });

  it('clamps legacy 1024x1024 into Seedream pixel band', () => {
    const clamped = clampSeedreamImageSize('1024x1024');
    const { width, height } = parseSize(clamped);
    const pixels = width * height;
    expect(pixels).toBeGreaterThanOrEqual(SEEDREAM_PIXEL_MIN);
    expect(pixels).toBeLessThanOrEqual(SEEDREAM_PIXEL_MAX);
  });

  it('resolves wallpaper brief to portrait within band', () => {
    const size = resolveSeedreamImageSize({
      prompt: '帮我创作这张图片, 是古代中国风, 要9:16 用来做电话wallpaper',
      defaultSize: '1024x1024',
    });
    const { width, height } = parseSize(size);
    expect(height).toBeGreaterThan(width);
    expect(width * height).toBeGreaterThanOrEqual(SEEDREAM_PIXEL_MIN);
  });

  it('defaults to 2048x2048 when no aspect hint', () => {
    expect(resolveSeedreamImageSize({ prompt: 'a red apple' })).toBe('2048x2048');
  });
});
