/**
 * Live Photo Restyle → Size Pack:
 * Riverflow I2I restyle → local image_converter fit/crop size pack (PNG).
 * Outcome-first; no model/provider strings in consumer artifacts.
 */

import { createRunwareClient, bytesToDataUrl, uuidFromSeed } from './runware';
import { fitPngBytes, isPng, trimUniformBorderPngBytes } from '../skills/handlers/png-fit';
import { mockI2iTransformPng, mockPngBytes } from './mock-ai';
import type { ProviderUsage } from './registry';
import {
  PHOTO_RESTYLE_SIZE_PACK,
  PHOTO_RESTYLE_SIZE_COUNT,
} from '../catalog/photo-restyle-contract';

const IMAGE_MODEL = 'sourceful:riverflow-2.0@fast';
const DEFAULT_STYLE =
  'Restyle as a clean flat illustration with soft limited palette, gentle shapes, no readable text, no logos, no watermark. Keep composition recognizable. Not photorealistic.';

export interface PhotoRestylePipelineInput {
  imageBytes: Uint8Array;
  mimeType: string;
  /** Style / edit instruction (consumer brief). */
  text?: string;
  runwareApiKey?: string;
  taskId?: string;
  fetchImpl?: typeof fetch;
  maxProviderUsd?: number;
  spentProviderUsd?: number;
}

export interface PhotoRestyleSizeArtifact {
  write_id: string;
  artifact_key: string;
  bytes: Uint8Array;
  mime: 'image/png';
  width: number;
  height: number;
}

export interface PhotoRestylePipelineResult {
  restyle: PhotoRestyleSizeArtifact;
  sizes: PhotoRestyleSizeArtifact[];
  usage: ProviderUsage;
  provider_cost_usd: number;
  prompt_summary: string;
  size_count: number;
}

function assertBudget(spentBase: number, maxUsd: number): void {
  if (spentBase + maxUsd >= 4.5) {
    throw new Error('PHOTO_RESTYLE_BUDGET_STOP');
  }
}

export async function runPhotoRestylePipeline(
  input: PhotoRestylePipelineInput,
): Promise<PhotoRestylePipelineResult> {
  if (!input.runwareApiKey) throw new Error('RUNWARE_API_KEY_MISSING');
  if (!input.imageBytes?.byteLength) throw new Error('PHOTO_RESTYLE_IMAGE_MISSING');
  const maxUsd = input.maxProviderUsd ?? 0.15;
  const spentBase =
    input.spentProviderUsd ?? (Number(process.env.BTAI_SAMPLE_SPENT_USD) || 0);
  assertBudget(spentBase, maxUsd);

  const style = (input.text?.trim() || DEFAULT_STYLE).slice(0, 2000);
  const taskId = input.taskId ?? crypto.randomUUID();
  const { assertConstraintsOrThrow } = await import('../crew-lifecycle/capability-adapters');
  assertConstraintsOrThrow(
    [
      {
        kind: 'riverflow_no_negative_prompt',
        adapter_id: 'adapter.riverflow.negative_prompt',
        notes: 'photo restyle I2I',
      },
    ],
    { includes_negative_prompt: false },
  );
  const rw = createRunwareClient({
    apiKey: input.runwareApiKey,
    fetchImpl: input.fetchImpl,
  });
  const uuid = await uuidFromSeed(`${taskId}:photo-restyle:0`);
  const img = await rw.submitAndPollI2I({
    model: IMAGE_MODEL,
    prompt: style,
    imageDataUrl: bytesToDataUrl(input.imageBytes, input.mimeType),
    taskUUID: uuid,
    imageSize: '1024x1024',
    outputFormat: 'PNG',
  });
  const costUsd = img.cost ?? 0.02;
  if (costUsd > maxUsd) {
    throw new Error(`PHOTO_RESTYLE_HARD_CAP:${costUsd}`);
  }
  if (spentBase + costUsd >= 4.5) {
    throw new Error('PHOTO_RESTYLE_BUDGET_STOP_AFTER_I2I');
  }

  const restyleBytesRaw = img.bytes;
  if (!isPng(restyleBytesRaw)) {
    throw new Error('PHOTO_RESTYLE_MIME_NOT_PNG');
  }
  return continuePhotoRestyleFromPngBytes({
    restyleBytes: restyleBytesRaw,
    taskId,
    costUsd,
    style,
  });
}

/**
 * Local deterministic continuation after I2I artifact bytes are ready.
 * Shared by legacy poll path and durable Workflow/reconciler finalize.
 */
export async function continuePhotoRestyleFromPngBytes(input: {
  restyleBytes: Uint8Array;
  taskId: string;
  costUsd: number;
  style: string;
}): Promise<PhotoRestylePipelineResult> {
  const restyleBytesRaw = input.restyleBytes;
  if (!isPng(restyleBytesRaw)) {
    throw new Error('PHOTO_RESTYLE_MIME_NOT_PNG');
  }
  const taskId = input.taskId;
  const costUsd = input.costUsd;
  const style = input.style;

  // Providers may pad a landscape scene into a square — trim before size-pack cover crops.
  const trimmed = await trimUniformBorderPngBytes(restyleBytesRaw);
  const restyleBytes = trimmed.bytes;

  const restyle: PhotoRestyleSizeArtifact = {
    write_id: 'restyle.png',
    artifact_key: `users/sample/artifacts/${taskId}/restyle.png`,
    bytes: restyleBytes,
    mime: 'image/png',
    width: trimmed.width,
    height: trimmed.height,
  };

  const sizes: PhotoRestyleSizeArtifact[] = [];
  for (const spec of PHOTO_RESTYLE_SIZE_PACK) {
    const fitted = await fitPngBytes(restyleBytes, {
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
    restyle,
    sizes,
    usage: {
      provider: 'runware',
      model_route: 'photo-restyle-size-pack',
      image_count: 1,
      job_count: PHOTO_RESTYLE_SIZE_COUNT,
      provider_cost_usd: costUsd,
    },
    provider_cost_usd: costUsd,
    prompt_summary: style.slice(0, 160),
    size_count: sizes.length,
  };
}

/** Deterministic mock pack — real PNG transforms via image_converter path, no paid API. */
export async function mockPhotoRestylePipeline(
  imageBytes?: Uint8Array,
  brief = DEFAULT_STYLE,
): Promise<PhotoRestylePipelineResult> {
  const source = imageBytes?.byteLength ? imageBytes : mockPngBytes();
  const restyleBytes = await mockI2iTransformPng(source);
  if (!isPng(restyleBytes)) throw new Error('PHOTO_RESTYLE_MOCK_PNG_FAILED');

  const restyle: PhotoRestyleSizeArtifact = {
    write_id: 'restyle.png',
    artifact_key: 'artifacts/mock-photo-restyle.png',
    bytes: restyleBytes,
    mime: 'image/png',
    width: 32,
    height: 32,
  };
  const sizes: PhotoRestyleSizeArtifact[] = [];
  for (const spec of PHOTO_RESTYLE_SIZE_PACK) {
    // Keep mock sizes small for vitest speed; write_ids match contract.
    const fitted = await fitPngBytes(restyleBytes, {
      targetWidth: Math.min(spec.width, 48),
      targetHeight: Math.min(spec.height, 48),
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
    restyle,
    sizes,
    usage: {
      provider: 'mock',
      model_route: 'photo-restyle-size-pack',
      image_count: 1,
      job_count: PHOTO_RESTYLE_SIZE_COUNT,
      provider_cost_usd: 0,
    },
    provider_cost_usd: 0,
    prompt_summary: brief.slice(0, 160),
    size_count: sizes.length,
  };
}
