/**
 * Normalize provider status rows into durable ProviderNormalizedStatus.
 */

import { isRunwareCompletedResult } from '../providers/runware';
import type { DurableStatusResult } from './durable-provider';
import type { ProviderNormalizedStatus } from './types';

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' ? (value as JsonRecord) : null;
}

export function normalizeRunwareStatus(input: {
  row: JsonRecord | null;
  success: JsonRecord | null;
  error: { message?: string; code?: string } | null;
  empty?: boolean;
  networkError?: boolean;
}): DurableStatusResult {
  if (input.networkError) {
    return { status: 'unknown', rawStatus: 'network_error' };
  }
  if (input.error) {
    return {
      status: 'failed',
      errorClass: input.error.code || 'PROVIDER_ERROR',
      rawStatus: 'error',
    };
  }
  const row = input.success ?? input.row;
  if (!row) {
    return {
      status: input.empty ? 'not_found' : 'unknown',
      rawStatus: input.empty ? 'empty' : 'missing',
    };
  }

  const raw =
    typeof row.status === 'string' ? row.status.toLowerCase() : '';
  const progress = typeof row.progress === 'number' ? row.progress : null;
  const artifactUrl =
    typeof row.imageURL === 'string'
      ? row.imageURL
      : typeof row.videoURL === 'string'
        ? row.videoURL
        : null;

  if (input.success || isRunwareCompletedResult(row)) {
    return {
      status: 'completed',
      progress: progress ?? 100,
      artifactUrl,
      rawStatus: raw || 'success',
      metadataHint: artifactUrl ? 'artifact' : null,
    };
  }

  if (raw === 'error' || raw === 'failed') {
    return {
      status: 'failed',
      errorClass: 'PROVIDER_STATUS_ERROR',
      rawStatus: raw,
    };
  }

  if (raw === 'pending' || raw === 'queued') {
    return { status: 'queued', progress, rawStatus: raw || 'queued' };
  }

  if (typeof progress === 'number' && progress > 0 && progress < 100) {
    return {
      status: 'progress',
      progress,
      rawStatus: raw || 'processing',
      metadataHint: `p${Math.round(progress)}`,
    };
  }

  if (raw === 'processing' || raw === '' || !raw) {
    return {
      status: 'processing',
      progress,
      rawStatus: raw || 'processing',
    };
  }

  return { status: 'unknown', progress, rawStatus: raw, artifactUrl };
}

export function normalizeProviderStatus(
  provider: string,
  payload: unknown,
): DurableStatusResult {
  if (provider === 'runware') {
    const rec = asRecord(payload);
    if (!rec) return { status: 'unknown' };
    return normalizeRunwareStatus({
      row: asRecord(rec.row) ?? rec,
      success: asRecord(rec.success),
      error: asRecord(rec.error) as { message?: string; code?: string } | null,
      empty: Boolean(rec.empty),
      networkError: Boolean(rec.networkError),
    });
  }
  return { status: 'unknown' };
}
