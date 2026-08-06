/**
 * Live Mobile Wallpaper + Outpaint Set:
 * Seedream T2I (pixel-band valid square) → local downscale to outpaint base →
 * FLUX generative outpaint to 9:16 → local image_converter size pack.
 * Outpaint is never stretch/crop fake. Local downscale is honest prep so extents exist
 * (Seedream min pixels exceed phone canvas).
 */

import {
  createRunwareClient,
  uuidFromSeed,
  bytesToDataUrl,
  clampSeedreamImageSize,
} from './runware';
import { fitPngBytes, isPng, readPngDimensions, decodePngRgba, encodePngRgba } from '../skills/handlers/png-fit';
import { mockPngBytes } from './mock-ai';
import type { ProviderUsage } from './registry';
import { computeOutpaintExtents } from '../execute/image-fulfillment';
import {
  WALLPAPER_T2I_SIZE,
  WALLPAPER_BASE_SIZE,
  WALLPAPER_OUTPAINT_TARGET,
  WALLPAPER_SIZE_PACK,
  WALLPAPER_SIZE_COUNT,
} from '../catalog/wallpaper-outpaint-contract';

const IMAGE_MODEL = 'bytedance:seedream@5.0-lite';
const OUTPAINT_MODEL = 'bfl:flux@outpainting';

const DEFAULT_BRIEF =
  'Fictional soft aurora night wallpaper for a phone lock screen. Abstract gradients, gentle hills silhouette, no text, no logos, no people, no celebrity likeness, no trademarks.';

export interface WallpaperOutpaintPipelineInput {
  text?: string;
  runwareApiKey?: string;
  taskId?: string;
  fetchImpl?: typeof fetch;
  maxProviderUsd?: number;
  spentProviderUsd?: number;
}

export interface WallpaperImageArtifact {
  write_id: string;
  artifact_key: string;
  bytes: Uint8Array;
  mime: 'image/png';
  width: number;
  height: number;
}

export interface WallpaperOutpaintPipelineResult {
  wallpaper: WallpaperImageArtifact;
  outpaint: WallpaperImageArtifact;
  sizes: WallpaperImageArtifact[];
  usage: ProviderUsage;
  provider_cost_usd: number;
  prompt_summary: string;
  size_count: number;
  outpaint_extents: { top: number; bottom: number; left: number; right: number };
}

function assertBudget(spentBase: number, maxUsd: number): void {
  if (spentBase + maxUsd >= 4.5) {
    throw new Error('WALLPAPER_OUTPAINT_BUDGET_STOP');
  }
}

/**
 * Mock generative outpaint: center-blit source on larger canvas with solid margin fill.
 * Deliberately NOT bilinear stretch — margins are constant color (detectable vs stretch).
 */
export async function mockGenerativeOutpaintPad(
  sourcePng: Uint8Array,
  targetW: number,
  targetH: number,
): Promise<{ bytes: Uint8Array; extents: { top: number; bottom: number; left: number; right: number } }> {
  const src = await decodePngRgba(sourcePng);
  const extents = computeOutpaintExtents({
    srcWidth: src.width,
    srcHeight: src.height,
    targetWidth: targetW,
    targetHeight: targetH,
  });
  if (!extents) {
    throw new Error('WALLPAPER_MOCK_OUTPAINT_NO_EXTENTS');
  }
  const w = extents.width;
  const h = extents.height;
  const rgba = new Uint8Array(w * h * 4);
  // Margin fill: distinct teal (not a stretch of edge pixels).
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 32;
    rgba[i + 1] = 96;
    rgba[i + 2] = 112;
    rgba[i + 3] = 255;
  }
  const ox = extents.left;
  const oy = extents.top;
  for (let y = 0; y < src.height; y += 1) {
    for (let x = 0; x < src.width; x += 1) {
      const si = (y * src.width + x) * 4;
      const di = ((oy + y) * w + (ox + x)) * 4;
      rgba[di] = src.rgba[si]!;
      rgba[di + 1] = src.rgba[si + 1]!;
      rgba[di + 2] = src.rgba[si + 2]!;
      rgba[di + 3] = src.rgba[si + 3]!;
    }
  }
  const bytes = await encodePngRgba({ width: w, height: h, rgba });
  return {
    bytes,
    extents: {
      top: extents.top,
      bottom: extents.bottom,
      left: extents.left,
      right: extents.right,
    },
  };
}

export async function runWallpaperOutpaintPipeline(
  input: WallpaperOutpaintPipelineInput,
): Promise<WallpaperOutpaintPipelineResult> {
  if (!input.runwareApiKey) throw new Error('RUNWARE_API_KEY_MISSING');
  const maxUsd = input.maxProviderUsd ?? 0.55;
  const spentBase =
    input.spentProviderUsd ?? (Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0);
  assertBudget(spentBase, maxUsd);

  const brief = (input.text?.trim() || DEFAULT_BRIEF).slice(0, 2000);
  const taskId = input.taskId ?? crypto.randomUUID();
  const rw = createRunwareClient({
    apiKey: input.runwareApiKey,
    fetchImpl: input.fetchImpl,
  });

  const t2iUuid = await uuidFromSeed(`${taskId}:wallpaper:t2i`);
  // Seedream rejects <~3.6M pixels (1024² invalid). Request band-valid square, then
  // locally downscale to WALLPAPER_BASE_SIZE so FLUX extents into 1080×1920 are positive.
  const { assertConstraintsOrThrow } = await import('../crew-lifecycle/capability-adapters');
  assertConstraintsOrThrow(
    [
      {
        kind: 'seedream_pixels',
        adapter_id: 'adapter.seedream.pixels',
        notes: 'wallpaper T2I',
      },
    ],
    {
      image_pixels: WALLPAPER_T2I_SIZE.width * WALLPAPER_T2I_SIZE.height,
      width: WALLPAPER_T2I_SIZE.width,
      height: WALLPAPER_T2I_SIZE.height,
    },
  );
  const imageSize = clampSeedreamImageSize(
    `${WALLPAPER_T2I_SIZE.width}x${WALLPAPER_T2I_SIZE.height}`,
  );
  const t2i = await rw.submitAndPollT2I({
    model: IMAGE_MODEL,
    prompt: `${brief}. Square mobile wallpaper art, soft limited palette, abstract, no readable text, no watermark, no logos, no people faces, no celebrity likeness.`,
    taskUUID: t2iUuid,
    imageSize,
    outputFormat: 'PNG',
  });
  let costUsd = t2i.cost ?? 0.03;
  if (costUsd > maxUsd) throw new Error(`WALLPAPER_HARD_CAP:${costUsd}`);
  if (!isPng(t2i.bytes)) throw new Error('WALLPAPER_MIME_NOT_PNG');

  const downscaled = await fitPngBytes(t2i.bytes, {
    targetWidth: WALLPAPER_BASE_SIZE.width,
    targetHeight: WALLPAPER_BASE_SIZE.height,
    fitMode: 'cover',
  });
  const srcDims = {
    width: downscaled.width,
    height: downscaled.height,
  };
  if (
    srcDims.width !== WALLPAPER_BASE_SIZE.width ||
    srcDims.height !== WALLPAPER_BASE_SIZE.height
  ) {
    throw new Error('WALLPAPER_BASE_DOWNSCALE_MISMATCH');
  }
  const extents = computeOutpaintExtents({
    srcWidth: srcDims.width,
    srcHeight: srcDims.height,
    targetWidth: WALLPAPER_OUTPAINT_TARGET.width,
    targetHeight: WALLPAPER_OUTPAINT_TARGET.height,
  });
  if (!extents) throw new Error('WALLPAPER_OUTPAINT_NO_EXTENTS');

  assertConstraintsOrThrow(
    [
      {
        kind: 'outpaint_positive_extents',
        adapter_id: 'adapter.outpaint.extents',
        notes: 'wallpaper outpaint',
      },
    ],
    {
      outpaint_extents: {
        top: extents.top,
        bottom: extents.bottom,
        left: extents.left,
        right: extents.right,
      },
    },
  );

  if (spentBase + costUsd + 0.28 >= 4.5) {
    throw new Error('WALLPAPER_BUDGET_STOP_BEFORE_OUTPAINT');
  }

  const outUuid = await uuidFromSeed(`${taskId}:wallpaper:outpaint`);
  const out = await rw.submitAndPollOutpaint({
    model: OUTPAINT_MODEL,
    imageDataUrl: bytesToDataUrl(downscaled.bytes, 'image/png'),
    taskUUID: outUuid,
    width: extents.width,
    height: extents.height,
    outpaint: {
      top: extents.top,
      right: extents.right,
      bottom: extents.bottom,
      left: extents.left,
    },
    mode: 'fast',
    autoCrop: true,
  });
  costUsd += out.cost ?? 0.2;
  if (costUsd > maxUsd) throw new Error(`WALLPAPER_HARD_CAP:${costUsd}`);
  if (!isPng(out.bytes)) throw new Error('WALLPAPER_OUTPAINT_MIME_NOT_PNG');

  const outDims = readPngDimensions(out.bytes) ?? {
    width: extents.width,
    height: extents.height,
  };

  const wallpaper: WallpaperImageArtifact = {
    write_id: 'wallpaper.png',
    artifact_key: `users/sample/artifacts/${taskId}/wallpaper.png`,
    bytes: downscaled.bytes,
    mime: 'image/png',
    width: srcDims.width,
    height: srcDims.height,
  };
  const outpaintArt: WallpaperImageArtifact = {
    write_id: WALLPAPER_OUTPAINT_TARGET.write_id,
    artifact_key: `users/sample/artifacts/${taskId}/outpaint.png`,
    bytes: out.bytes,
    mime: 'image/png',
    width: outDims.width,
    height: outDims.height,
  };

  const sizes: WallpaperImageArtifact[] = [];
  for (const spec of WALLPAPER_SIZE_PACK) {
    const fitted = await fitPngBytes(out.bytes, {
      targetWidth: spec.width,
      targetHeight: spec.height,
      fitMode: spec.fit_mode,
    });
    sizes.push({
      write_id: spec.write_id,
      artifact_key: `users/sample/artifacts/${taskId}/${spec.write_id}`,
      bytes: fitted.bytes,
      mime: 'image/png',
      width: fitted.width,
      height: fitted.height,
    });
  }

  return {
    wallpaper,
    outpaint: outpaintArt,
    sizes,
    usage: {
      provider: 'runware',
      model_route: 'mobile-wallpaper-outpaint',
      image_count: 2,
      job_count: WALLPAPER_SIZE_COUNT,
      provider_cost_usd: costUsd,
    },
    provider_cost_usd: costUsd,
    prompt_summary: brief.slice(0, 160),
    size_count: sizes.length,
    outpaint_extents: {
      top: extents.top,
      bottom: extents.bottom,
      left: extents.left,
      right: extents.right,
    },
  };
}

export async function mockWallpaperOutpaintPipeline(
  brief = DEFAULT_BRIEF,
): Promise<WallpaperOutpaintPipelineResult> {
  const base = mockPngBytes();
  // Expand tiny mock PNG to a workable square via fit.
  const wallpaperBytes = await fitPngBytes(base, {
    targetWidth: 64,
    targetHeight: 64,
    fitMode: 'cover',
  });
  const padded = await mockGenerativeOutpaintPad(wallpaperBytes.bytes, 108, 192);
  const sizes: WallpaperImageArtifact[] = [];
  for (const spec of WALLPAPER_SIZE_PACK) {
    const fitted = await fitPngBytes(padded.bytes, {
      targetWidth: Math.max(8, Math.round(spec.width / 10)),
      targetHeight: Math.max(8, Math.round(spec.height / 10)),
      fitMode: spec.fit_mode,
    });
    sizes.push({
      write_id: spec.write_id,
      artifact_key: `artifacts/mock-${spec.write_id}`,
      bytes: fitted.bytes,
      mime: 'image/png',
      width: fitted.width,
      height: fitted.height,
    });
  }
  return {
    wallpaper: {
      write_id: 'wallpaper.png',
      artifact_key: 'artifacts/mock-wallpaper.png',
      bytes: wallpaperBytes.bytes,
      mime: 'image/png',
      width: wallpaperBytes.width,
      height: wallpaperBytes.height,
    },
    outpaint: {
      write_id: 'outpaint.png',
      artifact_key: 'artifacts/mock-outpaint.png',
      bytes: padded.bytes,
      mime: 'image/png',
      width: 108,
      height: 192,
    },
    sizes,
    usage: {
      provider: 'mock',
      model_route: 'mobile-wallpaper-outpaint',
      image_count: 2,
      job_count: WALLPAPER_SIZE_COUNT,
      provider_cost_usd: 0,
    },
    provider_cost_usd: 0,
    prompt_summary: brief.slice(0, 160),
    size_count: sizes.length,
    outpaint_extents: padded.extents,
  };
}
