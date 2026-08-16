/**
 * JPEG helpers for Workers AI stills (flux-1-schnell returns JFIF).
 * SOF scan is allocation-free; full decode uses jpeg-js (nodejs_compat).
 */

import * as jpeg from 'jpeg-js';

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

export function readJpegDimensions(
  bytes: Uint8Array,
): { width: number; height: number } | null {
  if (!isJpeg(bytes)) return null;
  let offset = 2;
  while (offset + 4 <= bytes.byteLength) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1]!;
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    if (marker === 0xda) break;
    if (offset + 4 > bytes.byteLength) break;
    const length = (bytes[offset + 2]! << 8) | bytes[offset + 3]!;
    if (length < 2) break;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && offset + 9 <= bytes.byteLength) {
      const height = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
      const width = (bytes[offset + 7]! << 8) | bytes[offset + 8]!;
      if (width > 0 && height > 0) return { width, height };
      return null;
    }
    offset += 2 + length;
  }
  return null;
}

function jpegEncodeFn(): typeof jpeg.encode {
  const mod = jpeg as typeof jpeg & { default?: { encode: typeof jpeg.encode } };
  const encode = mod.encode ?? mod.default?.encode;
  if (!encode) throw new Error('JPEG_ENCODE_MISSING');
  return encode;
}

export function decodeJpegToRgba(bytes: Uint8Array): {
  width: number;
  height: number;
  rgba: Uint8Array;
} {
  if (!isJpeg(bytes)) throw new Error('JPEG_SIGNATURE_INVALID');
  const decoded = jpeg.decode(Buffer.from(bytes), { useTArray: true });
  if (!decoded?.width || !decoded.height || !decoded.data) {
    throw new Error('JPEG_DECODE_EMPTY');
  }
  return {
    width: decoded.width,
    height: decoded.height,
    rgba: decoded.data instanceof Uint8Array ? decoded.data : new Uint8Array(decoded.data),
  };
}

/** RGBA → JPEG. Used so illustrated assemble can DCTDecode instead of PNG→RGB Flate. */
export function encodeJpegRgba(
  img: { width: number; height: number; rgba: Uint8Array },
  quality = 78,
): Uint8Array {
  const encode = jpegEncodeFn();
  const result = encode(
    { data: Buffer.from(img.rgba), width: img.width, height: img.height },
    quality,
  );
  const data = result.data;
  return data instanceof Uint8Array ? new Uint8Array(data) : Uint8Array.from(data);
}
