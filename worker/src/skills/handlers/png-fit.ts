/**
 * Minimal non-interlaced PNG decode/encode for Cloudflare Workers.
 * Supports color types 2 (RGB) and 6 (RGBA), 8-bit, no ancillary chunks required.
 */

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function u32be(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

function readU32(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset]! << 24) | (buf[offset + 1]! << 16) | (buf[offset + 2]! << 8) | buf[offset + 3]!) >>>
    0
  );
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export type PngRgba = {
  width: number;
  height: number;
  /** Length = width * height * 4 (RGBA). */
  rgba: Uint8Array;
};

export function isPng(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIG[i]) return false;
  }
  return true;
}

/** Fast IHDR-only read (no inflate). */
export function readPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (!isPng(bytes) || bytes.byteLength < 24) return null;
  // IHDR is typically the first chunk after signature.
  const length = readU32(bytes, 8);
  const type = String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!);
  if (type !== 'IHDR' || length < 13) return null;
  return { width: readU32(bytes, 16), height: readU32(bytes, 20) };
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export async function decodePngRgba(bytes: Uint8Array): Promise<PngRgba> {
  if (!isPng(bytes)) {
    throw new Error('PNG_SIGNATURE_INVALID');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  const idatParts: Uint8Array[] = [];

  let offset = 8;
  while (offset + 8 <= bytes.byteLength) {
    const length = readU32(bytes, offset);
    const type = String.fromCharCode(
      bytes[offset + 4]!,
      bytes[offset + 5]!,
      bytes[offset + 6]!,
      bytes[offset + 7]!,
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.byteLength) break;
    const data = bytes.subarray(dataStart, dataEnd);

    if (type === 'IHDR') {
      width = readU32(data, 0);
      height = readU32(data, 4);
      bitDepth = data[8]!;
      colorType = data[9]!;
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
        throw new Error(`PNG_UNSUPPORTED colorType=${colorType} bitDepth=${bitDepth}`);
      }
      if (data[10] !== 0 || data[11] !== 0 || data[12] !== 0) {
        throw new Error('PNG_UNSUPPORTED compression/filter/interlace');
      }
    } else if (type === 'IDAT') {
      idatParts.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || idatParts.length === 0) {
    throw new Error('PNG_INCOMPLETE');
  }

  const compressedLen = idatParts.reduce((n, p) => n + p.byteLength, 0);
  const compressed = new Uint8Array(compressedLen);
  let w = 0;
  for (const part of idatParts) {
    compressed.set(part, w);
    w += part.byteLength;
  }

  const inflated = await inflate(compressed);
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const rgba = new Uint8Array(width * height * 4);

  let inPos = 0;
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = inflated[inPos++]!;
    const row = inflated.subarray(inPos, inPos + stride);
    inPos += stride;
    const cur = new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const x = row[i]!;
      const a = i >= bpp ? cur[i - bpp]! : 0;
      const b = prev[i]!;
      const c = i >= bpp ? prev[i - bpp]! : 0;
      let val: number;
      switch (filter) {
        case 0:
          val = x;
          break;
        case 1:
          val = (x + a) & 0xff;
          break;
        case 2:
          val = (x + b) & 0xff;
          break;
        case 3:
          val = (x + Math.floor((a + b) / 2)) & 0xff;
          break;
        case 4:
          val = (x + paeth(a, b, c)) & 0xff;
          break;
        default:
          throw new Error(`PNG_BAD_FILTER ${filter}`);
      }
      cur[i] = val;
    }
    for (let x = 0; x < width; x++) {
      const si = x * bpp;
      const di = (y * width + x) * 4;
      rgba[di] = cur[si]!;
      rgba[di + 1] = cur[si + 1]!;
      rgba[di + 2] = cur[si + 2]!;
      rgba[di + 3] = bpp === 4 ? cur[si + 3]! : 255;
    }
    prev = cur;
  }

  return { width, height, rgba };
}

function writeChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const len = u32be(data.byteLength);
  const body = new Uint8Array(4 + data.byteLength);
  body.set(typeBytes, 0);
  body.set(data, 4);
  const crc = u32be(crc32(body));
  const out = new Uint8Array(12 + data.byteLength);
  out.set(len, 0);
  out.set(body, 4);
  out.set(crc, 8 + data.byteLength);
  return out;
}

export async function encodePngRgba(img: PngRgba): Promise<Uint8Array> {
  const { width, height, rgba } = img;
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    raw.set(rgba.subarray(y * stride, y * stride + stride), rowStart + 1);
  }
  const compressed = await deflate(raw);

  const ihdr = new Uint8Array(13);
  ihdr.set(u32be(width), 0);
  ihdr.set(u32be(height), 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const parts = [PNG_SIG, writeChunk('IHDR', ihdr), writeChunk('IDAT', compressed), writeChunk('IEND', new Uint8Array())];
  const total = parts.reduce((n, p) => n + p.byteLength, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.byteLength;
  }
  return out;
}

export type FitMode = 'contain' | 'cover' | 'stretch' | 'none';

export type AspectRatioKey = 'original' | '1:1' | '16:9' | '4:3' | '9:16' | '3:4';

const ASPECT_VALUES: Record<Exclude<AspectRatioKey, 'original'>, number> = {
  '1:1': 1,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '4:3': 4 / 3,
  '3:4': 3 / 4,
};

export function parseAspectRatio(value: string | null | undefined): number | null {
  if (!value || value === 'original') return null;
  if (value in ASPECT_VALUES) return ASPECT_VALUES[value as Exclude<AspectRatioKey, 'original'>]!;
  const m = /^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/.exec(value.trim());
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!(w > 0 && h > 0)) return null;
  return w / h;
}

function sampleNearest(
  src: PngRgba,
  sx: number,
  sy: number,
): [number, number, number, number] {
  const x = Math.max(0, Math.min(src.width - 1, Math.round(sx)));
  const y = Math.max(0, Math.min(src.height - 1, Math.round(sy)));
  const i = (y * src.width + x) * 4;
  return [src.rgba[i]!, src.rgba[i + 1]!, src.rgba[i + 2]!, src.rgba[i + 3]!];
}

/**
 * Fit / crop / letterbox an RGBA image into a target canvas.
 * - cover: center-crop to fill target
 * - contain: letterbox (pad) to fit inside target
 * - stretch: ignore aspect
 * - none: copy centered without scale (clip if larger)
 */
export function fitRgba(
  src: PngRgba,
  targetW: number,
  targetH: number,
  fitMode: FitMode,
  padRgba: [number, number, number, number] = [0, 0, 0, 255],
): PngRgba {
  const out = new Uint8Array(targetW * targetH * 4);
  // Fill pad.
  for (let i = 0; i < out.length; i += 4) {
    out[i] = padRgba[0];
    out[i + 1] = padRgba[1];
    out[i + 2] = padRgba[2];
    out[i + 3] = padRgba[3];
  }

  if (fitMode === 'none') {
    const ox = Math.floor((targetW - src.width) / 2);
    const oy = Math.floor((targetH - src.height) / 2);
    for (let y = 0; y < src.height; y++) {
      const dy = y + oy;
      if (dy < 0 || dy >= targetH) continue;
      for (let x = 0; x < src.width; x++) {
        const dx = x + ox;
        if (dx < 0 || dx >= targetW) continue;
        const si = (y * src.width + x) * 4;
        const di = (dy * targetW + dx) * 4;
        out[di] = src.rgba[si]!;
        out[di + 1] = src.rgba[si + 1]!;
        out[di + 2] = src.rgba[si + 2]!;
        out[di + 3] = src.rgba[si + 3]!;
      }
    }
    return { width: targetW, height: targetH, rgba: out };
  }

  let scaleX: number;
  let scaleY: number;
  if (fitMode === 'stretch') {
    scaleX = targetW / src.width;
    scaleY = targetH / src.height;
  } else if (fitMode === 'cover') {
    const s = Math.max(targetW / src.width, targetH / src.height);
    scaleX = s;
    scaleY = s;
  } else {
    // contain
    const s = Math.min(targetW / src.width, targetH / src.height);
    scaleX = s;
    scaleY = s;
  }

  const drawW = src.width * scaleX;
  const drawH = src.height * scaleY;
  const ox = (targetW - drawW) / 2;
  const oy = (targetH - drawH) / 2;

  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const sx = (x - ox) / scaleX;
      const sy = (y - oy) / scaleY;
      if (sx < 0 || sy < 0 || sx >= src.width || sy >= src.height) {
        if (fitMode === 'cover') {
          // cover always fills; still sample edge
        } else {
          continue; // keep pad
        }
      }
      if (fitMode === 'cover' || (sx >= 0 && sy >= 0 && sx < src.width && sy < src.height)) {
        const [r, g, b, a] = sampleNearest(src, sx, sy);
        const di = (y * targetW + x) * 4;
        out[di] = r;
        out[di + 1] = g;
        out[di + 2] = b;
        out[di + 3] = a;
      }
    }
  }

  return { width: targetW, height: targetH, rgba: out };
}

/** Resolve output WxH from source + optional aspect + max / explicit target bounds. */
export function resolveFitTargetSize(opts: {
  srcW: number;
  srcH: number;
  aspectRatio?: string | null;
  maxWidth?: number | null;
  maxHeight?: number | null;
  targetWidth?: number | null;
  targetHeight?: number | null;
  fitMode?: FitMode;
}): { width: number; height: number } {
  // Explicit target canvas wins (crop / letterbox / stretch into fixed WxH).
  if (
    opts.targetWidth &&
    opts.targetWidth > 0 &&
    opts.targetHeight &&
    opts.targetHeight > 0
  ) {
    let width = Math.round(opts.targetWidth);
    let height = Math.round(opts.targetHeight);
    if (width % 2 === 1) width += 1;
    if (height % 2 === 1) height += 1;
    return { width, height };
  }

  const aspect = parseAspectRatio(opts.aspectRatio ?? null);
  let width = opts.srcW;
  let height = opts.srcH;

  if (aspect && aspect > 0) {
    const srcAspect = opts.srcW / opts.srcH;
    if (opts.fitMode === 'cover' || opts.fitMode === 'contain' || !opts.fitMode) {
      // Keep the larger side roughly, reshape to target aspect.
      if (srcAspect > aspect) {
        height = opts.srcH;
        width = Math.max(1, Math.round(height * aspect));
      } else {
        width = opts.srcW;
        height = Math.max(1, Math.round(width / aspect));
      }
    }
  }

  const maxW = opts.maxWidth && opts.maxWidth > 0 ? opts.maxWidth : null;
  const maxH = opts.maxHeight && opts.maxHeight > 0 ? opts.maxHeight : null;
  if (maxW || maxH) {
    let scale = 1;
    if (maxW) scale = Math.min(scale, maxW / width);
    if (maxH) scale = Math.min(scale, maxH / height);
    if (scale < 1) {
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }
  }

  // Even dims play nicer with video/provider pipelines.
  if (width % 2 === 1) width += 1;
  if (height % 2 === 1) height += 1;
  return { width, height };
}

export async function fitPngBytes(
  pngBytes: Uint8Array,
  opts: {
    aspectRatio?: string | null;
    maxWidth?: number | null;
    maxHeight?: number | null;
    targetWidth?: number | null;
    targetHeight?: number | null;
    fitMode?: FitMode;
    padRgba?: [number, number, number, number];
  },
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const decoded = await decodePngRgba(pngBytes);
  const fitMode = opts.fitMode ?? 'contain';
  const needsAspect = Boolean(parseAspectRatio(opts.aspectRatio ?? null));
  const needsMax = Boolean(
    (opts.maxWidth && opts.maxWidth > 0 && decoded.width > opts.maxWidth) ||
      (opts.maxHeight && opts.maxHeight > 0 && decoded.height > opts.maxHeight),
  );
  const needsTarget = Boolean(
    opts.targetWidth &&
      opts.targetWidth > 0 &&
      opts.targetHeight &&
      opts.targetHeight > 0,
  );

  if (!needsAspect && !needsMax && !needsTarget && fitMode !== 'stretch') {
    return { bytes: pngBytes, width: decoded.width, height: decoded.height };
  }

  const target = resolveFitTargetSize({
    srcW: decoded.width,
    srcH: decoded.height,
    aspectRatio: opts.aspectRatio,
    maxWidth: opts.maxWidth,
    maxHeight: opts.maxHeight,
    targetWidth: opts.targetWidth,
    targetHeight: opts.targetHeight,
    fitMode,
  });

  const fitted = fitRgba(decoded, target.width, target.height, fitMode, opts.padRgba);
  const bytes = await encodePngRgba(fitted);
  return { bytes, width: fitted.width, height: fitted.height };
}

/**
 * Crop near-uniform border padding (letterbox/pillarbox) from an RGBA image.
 * Used after I2I when providers pad a landscape scene into a square canvas.
 */
export function trimUniformBorderRgba(
  src: PngRgba,
  opts: { luminanceThreshold?: number; maxTrimRatio?: number } = {},
): PngRgba {
  const thr = opts.luminanceThreshold ?? 245;
  // Riverflow often pads ~40–45% as letterbox into square canvases.
  const maxTrimRatio = opts.maxTrimRatio ?? 0.48;
  const { width: w, height: h, rgba } = src;
  const lumAt = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return 0.2126 * rgba[i]! + 0.7152 * rgba[i + 1]! + 0.0722 * rgba[i + 2]!;
  };
  const rowNearPad = (y: number) => {
    let n = 0;
    for (let x = 0; x < w; x++) if (lumAt(x, y) >= thr) n++;
    return n / w >= 0.98;
  };
  const colNearPad = (x: number) => {
    let n = 0;
    for (let y = 0; y < h; y++) if (lumAt(x, y) >= thr) n++;
    return n / h >= 0.98;
  };

  let top = 0;
  while (top < h && rowNearPad(top)) top++;
  let bot = h - 1;
  while (bot >= 0 && rowNearPad(bot)) bot--;
  let left = 0;
  while (left < w && colNearPad(left)) left++;
  let right = w - 1;
  while (right >= 0 && colNearPad(right)) right--;

  if (top === 0 && left === 0 && bot === h - 1 && right === w - 1) return src;
  if (bot <= top || right <= left) return src;

  const trimmedH = bot - top + 1;
  const trimmedW = right - left + 1;
  if (trimmedH / h < 1 - maxTrimRatio || trimmedW / w < 1 - maxTrimRatio) {
    // Refuse extreme trims (likely false positive on pale scenes).
    return src;
  }

  const out = new Uint8Array(trimmedW * trimmedH * 4);
  for (let y = 0; y < trimmedH; y++) {
    for (let x = 0; x < trimmedW; x++) {
      const si = ((top + y) * w + (left + x)) * 4;
      const di = (y * trimmedW + x) * 4;
      out[di] = rgba[si]!;
      out[di + 1] = rgba[si + 1]!;
      out[di + 2] = rgba[si + 2]!;
      out[di + 3] = rgba[si + 3]!;
    }
  }
  return { width: trimmedW, height: trimmedH, rgba: out };
}

export async function trimUniformBorderPngBytes(
  pngBytes: Uint8Array,
  opts?: { luminanceThreshold?: number; maxTrimRatio?: number },
): Promise<{ bytes: Uint8Array; width: number; height: number; trimmed: boolean }> {
  const decoded = await decodePngRgba(pngBytes);
  const trimmed = trimUniformBorderRgba(decoded, opts);
  if (trimmed.width === decoded.width && trimmed.height === decoded.height) {
    return { bytes: pngBytes, width: decoded.width, height: decoded.height, trimmed: false };
  }
  const bytes = await encodePngRgba(trimmed);
  return { bytes, width: trimmed.width, height: trimmed.height, trimmed: true };
}
