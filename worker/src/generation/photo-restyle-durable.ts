/**
 * Photo Restyle durable pilot helpers — submit/check/continue without billing ownership.
 * Capture/release belong solely to Workflow / reconciler finalize.
 */

import {
  bytesToDataUrl,
  createRunwareClient,
  uuidFromSeed,
} from '../providers/runware';
import {
  continuePhotoRestyleFromPngBytes,
  type PhotoRestylePipelineResult,
} from '../providers/photo-restyle-pipeline';
import { createRunwareDurableProvider } from './runware-durable';
import type { DurableStatusResult } from './durable-provider';
import {
  PHOTO_RESTYLE_CREW_ID,
  PHOTO_RESTYLE_STAGE_INDEX,
  PHOTO_RESTYLE_STAGE_KEY,
} from './long-media';

export const PHOTO_RESTYLE_IMAGE_MODEL = 'sourceful:riverflow-2.0@fast';
export const PHOTO_RESTYLE_DEFAULT_STYLE =
  'Restyle as a clean flat illustration with soft limited palette, gentle shapes, no readable text, no logos, no watermark. Keep composition recognizable. Not photorealistic.';

export function photoRestyleIdempotencyKey(taskId: string, attemptId: string): string {
  return `runware:${taskId}:${attemptId}:${PHOTO_RESTYLE_STAGE_KEY}`;
}

export async function photoRestyleTaskUUID(taskId: string): Promise<string> {
  return uuidFromSeed(`${taskId}:photo-restyle:0`);
}

export async function submitPhotoRestyleI2IOnce(input: {
  apiKey: string;
  imageBytes: Uint8Array;
  mimeType: string;
  text?: string;
  taskId: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<{
  providerJobId: string;
  immediateCompleted: boolean;
  artifactUrl?: string;
  cost?: number;
  style: string;
}> {
  const { assertConstraintsOrThrow } = await import('../crew-lifecycle/capability-adapters');
  assertConstraintsOrThrow(
    [
      {
        kind: 'riverflow_no_negative_prompt',
        adapter_id: 'adapter.riverflow.negative_prompt',
        notes: 'photo restyle I2I durable',
      },
    ],
    { includes_negative_prompt: false },
  );

  const style = (input.text?.trim() || PHOTO_RESTYLE_DEFAULT_STYLE).slice(0, 2000);
  const rw = createRunwareClient({
    apiKey: input.apiKey,
    fetchImpl: input.fetchImpl,
  });
  const taskUUID = await photoRestyleTaskUUID(input.taskId);
  const submitted = await rw.submitI2IOnce({
    model: PHOTO_RESTYLE_IMAGE_MODEL,
    prompt: style,
    imageDataUrl: bytesToDataUrl(input.imageBytes, input.mimeType),
    taskUUID,
    imageSize: '1024x1024',
    outputFormat: 'PNG',
    signal: input.signal,
  });
  return { ...submitted, style };
}

export async function checkPhotoRestyleStatus(input: {
  apiKey: string;
  providerJobId: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<DurableStatusResult> {
  const durable = createRunwareDurableProvider(
    createRunwareClient({ apiKey: input.apiKey, fetchImpl: input.fetchImpl }),
  );
  return durable.checkStatus(input.providerJobId, { signal: input.signal });
}

export async function fetchPhotoRestyleArtifact(input: {
  apiKey: string;
  providerJobId: string;
  url?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ bytes: Uint8Array; url: string; cost?: number }> {
  const durable = createRunwareDurableProvider(
    createRunwareClient({ apiKey: input.apiKey, fetchImpl: input.fetchImpl }),
  );
  const art = await durable.fetchArtifact(input.providerJobId, { url: input.url });
  return { bytes: art.bytes, url: art.url };
}

export async function continuePhotoRestyleLocal(input: {
  bytes: Uint8Array;
  taskId: string;
  costUsd: number;
  style: string;
}): Promise<PhotoRestylePipelineResult> {
  return continuePhotoRestyleFromPngBytes({
    restyleBytes: input.bytes,
    taskId: input.taskId,
    costUsd: input.costUsd,
    style: input.style,
  });
}

export function isPhotoRestylePilot(crewId: string): boolean {
  return crewId === PHOTO_RESTYLE_CREW_ID;
}

export { PHOTO_RESTYLE_STAGE_KEY, PHOTO_RESTYLE_STAGE_INDEX };
