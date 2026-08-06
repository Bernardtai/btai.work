/**
 * Image fulfillment classifiers + helpers for HITL recovery offers.
 * Silent paid auto-recovery is NOT the product path — see
 * tasks/plan-image-fulfillment-recovery.md
 */

import {
  clampSeedreamImageSize,
  detectImageAspectHint,
  parseSize,
  resolveSeedreamImageSize,
} from '../providers/runware';
import { fitPngBytes, readPngDimensions } from '../skills/handlers/png-fit';

/** Soft cap documentation only — execute must not silent-loop; chat offers once. */
export const IMAGE_FULFILL_MAX_RECOVERY = 1;

export type ImageFulfillProgressPhase =
  | 'adjusting_size'
  | 'recovering_fit'
  | 'recovering_outpaint';

export type ImageFulfillProgress = (
  phase: ImageFulfillProgressPhase,
  detail?: Record<string, unknown>,
) => void | Promise<void>;

/** Detect provider size / pixel-band rejections (Seedream via Runware). */
export function isProviderSizeRejectError(message: string): boolean {
  const m = message.toLowerCase();
  if (/content.?policy|nsfw|safety|moderat/i.test(message)) return false;
  return (
    /pixel/i.test(m) ||
    /image\s*size/i.test(m) ||
    /invalid.*(?:width|height)/i.test(m) ||
    /(?:width|height).*(?:invalid|must|between|range|minimum|maximum)/i.test(m) ||
    /dimensions?\s*(?:invalid|too\s*(?:small|large)|out\s*of\s*range)/i.test(m) ||
    /unsupported\s*(?:size|resolution)/i.test(m) ||
    /3[,.]?686[,.]?400|10[,.]?404[,.]?496/.test(m)
  );
}

export function isContentPolicyError(message: string): boolean {
  return /content.?policy|nsfw|safety.?system|moderat/i.test(message);
}

/**
 * After a size reject, pick a safer WxH: prefer Seedream resolve from prompt,
 * else clamp the attempted size upward into the band.
 */
export function recoverImageSizeAfterReject(opts: {
  prompt: string;
  attemptedSize: string;
  defaultSize?: string;
  isSeedream?: boolean;
}): string {
  if (opts.isSeedream !== false) {
    const resolved = resolveSeedreamImageSize({
      prompt: opts.prompt,
      defaultSize: opts.defaultSize ?? '2048x2048',
    });
    // If resolved equals attempted, bump to known-safe square.
    if (resolved === opts.attemptedSize) {
      return clampSeedreamImageSize('2048x2048');
    }
    return resolved;
  }
  return clampSeedreamImageSize(opts.attemptedSize);
}

export function aspectKeyFromHint(
  hint: ReturnType<typeof detectImageAspectHint>,
): string | null {
  return hint;
}

/** True when PNG dims deviate meaningfully from brief aspect (tolerance ~8%). */
export function pngAspectMismatch(
  pngBytes: Uint8Array,
  prompt: string,
  tolerance = 0.08,
): { mismatch: boolean; hint: string | null; width: number; height: number } {
  const dims = readPngDimensions(pngBytes);
  if (!dims) {
    return { mismatch: false, hint: null, width: 0, height: 0 };
  }
  const hint = detectImageAspectHint(prompt);
  if (!hint) {
    return { mismatch: false, hint: null, ...dims };
  }
  const expected =
    hint === '1:1'
      ? 1
      : hint === '16:9'
        ? 16 / 9
        : hint === '9:16'
          ? 9 / 16
          : hint === '4:3'
            ? 4 / 3
            : 3 / 4;
  const actual = dims.width / dims.height;
  const mismatch = Math.abs(actual - expected) / expected > tolerance;
  return { mismatch, hint, ...dims };
}

/** Local cover-crop / letterbox to brief aspect. Returns null if not applicable. */
export async function recoverFitToBriefAspect(
  pngBytes: Uint8Array,
  prompt: string,
): Promise<{ bytes: Uint8Array; width: number; height: number; aspect: string } | null> {
  const check = pngAspectMismatch(pngBytes, prompt);
  if (!check.mismatch || !check.hint) return null;

  const fitted = await fitPngBytes(pngBytes, {
    aspectRatio: check.hint,
    fitMode: 'cover',
  });
  return {
    bytes: fitted.bytes,
    width: fitted.width,
    height: fitted.height,
    aspect: check.hint,
  };
}

/** Snap positive extent to Runware-friendly step (FLUX Expand / outpaint docs use 64). */
export function snapOutpaintExtent(n: number, step = 64): number {
  if (n <= 0) return 0;
  return Math.max(step, Math.ceil(n / step) * step);
}

/**
 * Compute outpaint extensions to grow src into target WxH (centered).
 * Caps each axis at 2048 (FLUX Outpainting hard limit) after snapping.
 */
export function computeOutpaintExtents(opts: {
  srcWidth: number;
  srcHeight: number;
  targetWidth: number;
  targetHeight: number;
  step?: number;
  maxSide?: number;
}): { top: number; bottom: number; left: number; right: number; width: number; height: number } | null {
  const maxSide = opts.maxSide ?? 2048;
  const step = opts.step ?? 64;
  const tw = Math.min(opts.targetWidth, maxSide);
  const th = Math.min(opts.targetHeight, maxSide);
  if (tw <= opts.srcWidth && th <= opts.srcHeight) return null;

  const padX = Math.max(0, tw - opts.srcWidth);
  const padY = Math.max(0, th - opts.srcHeight);
  let left = snapOutpaintExtent(Math.floor(padX / 2), step);
  let right = snapOutpaintExtent(padX - Math.floor(padX / 2), step);
  let top = snapOutpaintExtent(Math.floor(padY / 2), step);
  let bottom = snapOutpaintExtent(padY - Math.floor(padY / 2), step);

  // If only one side needed padding, keep the other at 0 after snap of 0.
  if (padX === 0) {
    left = 0;
    right = 0;
  }
  if (padY === 0) {
    top = 0;
    bottom = 0;
  }

  let width = opts.srcWidth + left + right;
  let height = opts.srcHeight + top + bottom;
  if (width > maxSide) {
    const overflow = width - maxSide;
    const trimLeft = Math.min(left, Math.ceil(overflow / 2));
    left -= trimLeft;
    right = Math.max(0, right - (overflow - trimLeft));
    width = opts.srcWidth + left + right;
  }
  if (height > maxSide) {
    const overflow = height - maxSide;
    const trimTop = Math.min(top, Math.ceil(overflow / 2));
    top -= trimTop;
    bottom = Math.max(0, bottom - (overflow - trimTop));
    height = opts.srcHeight + top + bottom;
  }

  if (top + bottom + left + right === 0) return null;

  return { top, bottom, left, right, width, height };
}

export function targetSizeForBrief(prompt: string, defaultSize = '2048x2048'): string {
  return resolveSeedreamImageSize({ prompt, defaultSize });
}

export function parseSizeSafe(size: string): { width: number; height: number } {
  return parseSize(size);
}
