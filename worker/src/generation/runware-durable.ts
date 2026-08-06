/**
 * DurableMediaProvider adapter over existing RunwareClient — no second provider map.
 */

import type { RunwareClient } from '../providers/runware';
import { RunwareError } from '../providers/runware';
import type {
  DurableArtifact,
  DurableMediaProvider,
  DurableStatusResult,
  DurableSubmitInput,
} from './durable-provider';
import { normalizeRunwareStatus } from './status-normalize';

export function createRunwareDurableProvider(client: RunwareClient): DurableMediaProvider {
  return {
    provider: 'runware',

    async submitOnce(input: DurableSubmitInput): Promise<{ providerJobId: string }> {
      const result = await input.submit();
      if (!result.providerJobId) {
        throw new RunwareError('DURABLE_SUBMIT_MISSING_JOB_ID', {
          code: 'DURABLE_SUBMIT_MISSING_JOB_ID',
        });
      }
      return { providerJobId: result.providerJobId };
    },

    async checkStatus(
      providerJobId: string,
      opts: { signal?: AbortSignal } = {},
    ): Promise<DurableStatusResult> {
      try {
        const once = await client.checkOnce(providerJobId, opts);
        return normalizeRunwareStatus({
          row: once.row,
          success: once.success,
          error: once.error,
          empty: once.empty,
        });
      } catch (error) {
        // Attempt-level failure → unknown (degraded), not provider explicit fail
        if (error instanceof RunwareError && error.code && /error|fail/i.test(error.code)) {
          // HTTP 4xx with explicit task error body may already be classified in checkOnce
        }
        return normalizeRunwareStatus({
          row: null,
          success: null,
          error: null,
          networkError: true,
        });
      }
    },

    async fetchArtifact(
      providerJobId: string,
      opts: { signal?: AbortSignal; url?: string } = {},
    ): Promise<DurableArtifact> {
      let url = opts.url;
      if (!url) {
        const status = await this.checkStatus(providerJobId, { signal: opts.signal });
        if (status.status !== 'completed' || !status.artifactUrl) {
          throw new RunwareError('ARTIFACT_NOT_READY', {
            code: 'ARTIFACT_NOT_READY',
            body: { providerJobId, status: status.status },
          });
        }
        url = status.artifactUrl;
      }
      const bytes = await client.downloadBytes(url);
      const mime = url.includes('.mp4')
        ? 'video/mp4'
        : url.includes('.jpg') || url.includes('.jpeg')
          ? 'image/jpeg'
          : 'image/png';
      return { url, bytes, mime };
    },
  };
}
