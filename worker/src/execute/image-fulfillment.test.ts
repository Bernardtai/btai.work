import { describe, expect, it } from 'vitest';
import {
  computeOutpaintExtents,
  isProviderSizeRejectError,
  snapOutpaintExtent,
} from './image-fulfillment';

describe('image-fulfillment helpers', () => {
  it('snaps extents to 64px steps', () => {
    expect(snapOutpaintExtent(0)).toBe(0);
    expect(snapOutpaintExtent(1)).toBe(64);
    expect(snapOutpaintExtent(64)).toBe(64);
    expect(snapOutpaintExtent(65)).toBe(128);
  });

  it('computes centered outpaint pads for taller target', () => {
    const e = computeOutpaintExtents({
      srcWidth: 1024,
      srcHeight: 1024,
      targetWidth: 1024,
      targetHeight: 1792,
    });
    expect(e).not.toBeNull();
    expect(e!.left).toBe(0);
    expect(e!.right).toBe(0);
    expect(e!.top + e!.bottom).toBeGreaterThanOrEqual(768);
    expect(e!.height).toBe(e!.top + e!.bottom + 1024);
    expect(e!.height).toBeLessThanOrEqual(2048);
  });

  it('returns null when target is smaller or equal', () => {
    expect(
      computeOutpaintExtents({
        srcWidth: 1024,
        srcHeight: 1024,
        targetWidth: 512,
        targetHeight: 512,
      }),
    ).toBeNull();
  });

  it('detects size-reject provider errors', () => {
    expect(isProviderSizeRejectError('Invalid image size: pixels out of range')).toBe(true);
    expect(isProviderSizeRejectError('NSFW content policy')).toBe(false);
  });
});
