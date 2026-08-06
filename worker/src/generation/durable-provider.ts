/**
 * Durable media provider interface — short I/O only; no in-process long poll.
 */

import type { ProviderNormalizedStatus } from './types';

export interface DurableSubmitInput {
  idempotencyKey: string;
  /** Opaque submit payload prepared by caller (already mapped; no second provider map). */
  submit: () => Promise<{ providerJobId: string; immediateStatus?: ProviderNormalizedStatus }>;
}

export interface DurableStatusResult {
  status: ProviderNormalizedStatus;
  progress?: number | null;
  artifactUrl?: string | null;
  errorClass?: string | null;
  rawStatus?: string | null;
  /** Fingerprint inputs only — never full prompt. */
  metadataHint?: string | null;
}

export interface DurableArtifact {
  url: string;
  bytes: Uint8Array;
  mime?: string;
  cost?: number;
}

export interface DurableMediaProvider {
  readonly provider: string;
  submitOnce(input: DurableSubmitInput): Promise<{ providerJobId: string }>;
  checkStatus(providerJobId: string, opts?: { signal?: AbortSignal }): Promise<DurableStatusResult>;
  fetchArtifact(
    providerJobId: string,
    opts?: { signal?: AbortSignal; url?: string },
  ): Promise<DurableArtifact>;
}
