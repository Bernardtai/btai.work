/**
 * Crop a square 2×2 contact sheet (FLUX 1024²) into up to four PNG panels.
 * In-worker only — uses png-fit decode/encode (no Cloudflare Images).
 */

import { decodePngRgba, encodePngRgba, type PngRgba } from './png-fit';

export const SHEET_MAX_PANELS = 4;
export const SHEET_DEFAULT_SIZE = 1024;

export type SliceSheet2x2Options = {
  /** Pixels skipped between the four cells (default 0). */
  gutter?: number;
};

export type SheetPanel = {
  index: number;
  bytes: Uint8Array;
  width: number;
  height: number;
  mostly_white: boolean;
};

export type SheetCropRgba = {
  index: number;
  rgba: PngRgba;
  mostly_white: boolean;
};

function cropRgba(src: PngRgba, x0: number, y0: number, cell: number): PngRgba {
  const width = cell;
  const height = cell;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = y0 + y;
    for (let x = 0; x < width; x++) {
      const sx = x0 + x;
      const si = (sy * src.width + sx) * 4;
      const di = (y * width + x) * 4;
      rgba[di] = src.rgba[si]!;
      rgba[di + 1] = src.rgba[si + 1]!;
      rgba[di + 2] = src.rgba[si + 2]!;
      rgba[di + 3] = src.rgba[si + 3]!;
    }
  }
  return { width, height, rgba };
}

/** True when ≥ `ratio` of pixels are near-white (empty grid cell). */
export function isMostlyWhiteRgba(img: PngRgba, ratio = 0.96, lumaMin = 248): boolean {
  const total = img.width * img.height;
  if (total <= 0) return true;
  let white = 0;
  for (let i = 0; i < img.rgba.length; i += 4) {
    if (img.rgba[i]! >= lumaMin && img.rgba[i + 1]! >= lumaMin && img.rgba[i + 2]! >= lumaMin) {
      white += 1;
    }
  }
  return white / total >= ratio;
}

/**
 * Split a square PNG into four quadrant crops (TL, TR, BL, BR).
 * Requires a square canvas (FLUX 1024²). Optional gutter skips the center cross.
 */
export async function sliceSheet2x2(
  pngBytes: Uint8Array,
  opts: SliceSheet2x2Options = {},
): Promise<Uint8Array[]> {
  const panels = await sliceSheet2x2Detailed(pngBytes, opts);
  return panels.map((p) => p.bytes);
}

/** Crop a decoded square sheet into 2×2 RGBA cells — no PNG encode. */
export function cropSheet2x2Rgba(
  decoded: PngRgba,
  opts: SliceSheet2x2Options = {},
): SheetCropRgba[] {
  if (decoded.width !== decoded.height) {
    throw new Error(`SHEET_NOT_SQUARE:${decoded.width}x${decoded.height}`);
  }
  if (decoded.width < 64) {
    throw new Error(`SHEET_TOO_SMALL:${decoded.width}`);
  }

  const gutter = Math.max(0, Math.round(opts.gutter ?? 0));
  const cell = Math.floor((decoded.width - gutter) / 2);
  if (cell < 16) {
    throw new Error(`SHEET_GUTTER_TOO_LARGE:${gutter}`);
  }

  const origins: Array<[number, number]> = [
    [0, 0],
    [cell + gutter, 0],
    [0, cell + gutter],
    [cell + gutter, cell + gutter],
  ];

  const crops: SheetCropRgba[] = [];
  for (let i = 0; i < SHEET_MAX_PANELS; i++) {
    const [x0, y0] = origins[i]!;
    const cropped = cropRgba(decoded, x0, y0, cell);
    crops.push({
      index: i,
      rgba: cropped,
      mostly_white: isMostlyWhiteRgba(cropped),
    });
  }
  return crops;
}

export async function sliceSheet2x2Detailed(
  pngBytes: Uint8Array,
  opts: SliceSheet2x2Options = {},
): Promise<SheetPanel[]> {
  let decoded: PngRgba;
  try {
    decoded = await decodePngRgba(pngBytes);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`SHEET_DECODE_FAILED:${message}`);
  }
  const crops = cropSheet2x2Rgba(decoded, opts);
  const panels: SheetPanel[] = [];
  for (const crop of crops) {
    const bytes = await encodePngRgba(crop.rgba);
    panels.push({
      index: crop.index,
      bytes,
      width: crop.rgba.width,
      height: crop.rgba.height,
      mostly_white: crop.mostly_white,
    });
  }
  return panels;
}

/**
 * Return real (non-white) panels only, in grid order, capped at `wanted` (1–4).
 * Empty white cells are dropped — do not pad with blanks.
 */
export function selectRealSheetPanels<T extends { mostly_white: boolean }>(
  panels: T[],
  wanted: number,
): T[] {
  const cap = Math.min(SHEET_MAX_PANELS, Math.max(1, Math.round(wanted)));
  const real = panels.filter((p) => !p.mostly_white);
  if (real.length === 0) return [];
  return real.slice(0, cap);
}
