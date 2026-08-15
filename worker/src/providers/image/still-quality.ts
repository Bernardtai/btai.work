/**
 * Still-image quality gate for Workers AI T2I.
 * Reject empty / tiny / undecodable bytes so we never ship a fake success.
 */

import { encodePngRgba, isPng, readPngDimensions } from '../../skills/handlers/png-fit';
import { decodeJpegToRgba, isJpeg, readJpegDimensions } from '../../skills/handlers/jpeg-decode';

/** Smallest side we accept as a usable still (flux-1-schnell is typically 1024). */
export const STILL_MIN_SIDE_PX = 256;
/** Empty or stub payloads (32×32 mock PNG is ~100B; 1×1 JPEG ~600B). */
export const STILL_MIN_BYTES = 1_024;

export type StillImageInfo = {
  width: number;
  height: number;
  bytes: number;
  mime: 'image/png' | 'image/jpeg';
};

export function stillImageInfo(bytes: Uint8Array): StillImageInfo | null {
  if (!bytes || bytes.byteLength === 0) return null;
  if (isPng(bytes)) {
    const dims = readPngDimensions(bytes);
    if (!dims) return null;
    return { ...dims, bytes: bytes.byteLength, mime: 'image/png' };
  }
  if (isJpeg(bytes)) {
    const dims = readJpegDimensions(bytes);
    if (!dims) return null;
    return { ...dims, bytes: bytes.byteLength, mime: 'image/jpeg' };
  }
  return null;
}

export function isUsableStillImage(bytes: Uint8Array): boolean {
  const info = stillImageInfo(bytes);
  if (!info) return false;
  if (info.bytes < STILL_MIN_BYTES) return false;
  if (info.width < STILL_MIN_SIDE_PX || info.height < STILL_MIN_SIDE_PX) return false;
  return true;
}

export function stillRejectReason(bytes: Uint8Array): string {
  if (!bytes || bytes.byteLength === 0) return 'empty_image';
  const info = stillImageInfo(bytes);
  if (!info) return 'undecodable_image';
  if (info.bytes < STILL_MIN_BYTES) return 'tiny_bytes';
  if (info.width < STILL_MIN_SIDE_PX || info.height < STILL_MIN_SIDE_PX) {
    return 'tiny_dimensions';
  }
  return 'unusable_image';
}

/**
 * Normalize a live still to PNG. JPEG (flux-1-schnell) is decoded then re-encoded.
 * Throws if the payload is empty, tiny, or cannot be turned into a real PNG.
 */
export async function stillBytesToPng(bytes: Uint8Array): Promise<{
  png: Uint8Array;
  width: number;
  height: number;
}> {
  if (!isUsableStillImage(bytes)) {
    throw new Error(`STILL_IMAGE_UNUSABLE:${stillRejectReason(bytes)}`);
  }
  if (isPng(bytes)) {
    const dims = readPngDimensions(bytes)!;
    return { png: bytes, width: dims.width, height: dims.height };
  }
  const rgba = decodeJpegToRgba(bytes);
  if (rgba.width < STILL_MIN_SIDE_PX || rgba.height < STILL_MIN_SIDE_PX) {
    throw new Error('STILL_IMAGE_UNUSABLE:tiny_dimensions');
  }
  const png = await encodePngRgba(rgba);
  if (!isPng(png)) {
    throw new Error('STILL_IMAGE_UNUSABLE:png_encode_failed');
  }
  return { png, width: rgba.width, height: rgba.height };
}
