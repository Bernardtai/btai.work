/**
 * GenerationWorkflow — Photo Restyle durable pilot only.
 * Never calls executeTask or submitAndPoll*.
 *
 * @see https://developers.cloudflare.com/workflows/build/workers-api/
 * @see https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/
 */

import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from 'cloudflare:workers';
import type { Env } from '../env';
import { releaseCredits } from '../ledger/service';
import {
  finalizeDurablePhotoRestyle,
  loadOwnedReadyImageAsset,
} from '../tasks/service';
import { ProviderJobRepository } from './repository';
import { policyFromEnv } from './policy';
import {
  attemptIdForTask,
  isDurableGenerationCrew,
  PHOTO_RESTYLE_CREW_ID,
} from './long-media';
import {
  checkPhotoRestyleStatus,
  continuePhotoRestyleLocal,
  fetchPhotoRestyleArtifact,
  PHOTO_RESTYLE_DEFAULT_STYLE,
  submitPhotoRestyleI2IOnce,
} from './photo-restyle-durable';
import {
  runPhotoRestyleDurableOrchestration,
  workflowStepAdapter,
} from './photo-restyle-orchestrator';
import type { GenerationWorkflowParams } from './types';
import { NonRetryableError } from 'cloudflare:workflows';

export { runDurablePollLoop } from './poll-loop';
export { runPhotoRestyleDurableOrchestration } from './photo-restyle-orchestrator';

export class GenerationWorkflow extends WorkflowEntrypoint<
  Env,
  GenerationWorkflowParams
> {
  async run(
    event: Readonly<WorkflowEvent<GenerationWorkflowParams>>,
    step: WorkflowStep,
  ): Promise<{ status: string; task_id: string }> {
    const params = event.payload;
    if (params.crew_id !== PHOTO_RESTYLE_CREW_ID || !isDurableGenerationCrew(params.crew_id)) {
      throw new NonRetryableError(
        `DURABLE_PILOT_ONLY:${params.crew_id} — multi-stage crews are not on the durable allowlist`,
      );
    }

    const attemptId = params.attempt_id || attemptIdForTask(params.task_id, 1);
    const leaseToken = await step.do('mint-lease-token', async () => crypto.randomUUID());
    const style = (params.input?.text?.trim() || PHOTO_RESTYLE_DEFAULT_STYLE).slice(0, 2000);
    const policy = policyFromEnv(this.env);
    const repo = new ProviderJobRepository(this.env.DB);
    const adapter = workflowStepAdapter(step);

    const assetId = params.input?.asset_ids?.[0];
    if (!assetId) {
      throw new NonRetryableError('PHOTO_RESTYLE_ASSET_REQUIRED');
    }

    if (!this.env.RUNWARE_API_KEY && this.env.MOCK_AI_PROVIDERS !== '1') {
      throw new NonRetryableError('RUNWARE_API_KEY_MISSING');
    }

    const useMock = this.env.MOCK_AI_PROVIDERS === '1' && this.env.ENVIRONMENT !== 'production';

    const result = await runPhotoRestyleDurableOrchestration(adapter, {
      repo,
      taskId: params.task_id,
      attemptId,
      userId: params.user_id,
      workflowInstanceId: event.instanceId,
      leaseToken,
      style,
      policy,
      now: () => Date.now(),
      markTaskRunning: async () => {
        await this.env.DB.prepare(
          `UPDATE tasks SET status = 'running', updated_at = ? WHERE id = ? AND status NOT IN ('succeeded', 'failed', 'cancelled')`,
        )
          .bind(new Date().toISOString(), params.task_id)
          .run();
      },
      submit: async () => {
        if (useMock) {
          const { uuidFromSeed } = await import('../providers/runware');
          const id = await uuidFromSeed(`${params.task_id}:photo-restyle:0`);
          return {
            providerJobId: id,
            immediateCompleted: true,
            artifactUrl: 'mock://photo-restyle.png',
            cost: 0,
          };
        }
        const image = await loadOwnedReadyImageAsset(
          this.env,
          params.user_id,
          assetId,
        );
        return submitPhotoRestyleI2IOnce({
          apiKey: this.env.RUNWARE_API_KEY!,
          imageBytes: image.bytes,
          mimeType: image.mime_type,
          text: params.input?.text,
          taskId: params.task_id,
        });
      },
      checkStatus: async (providerJobId) => {
        if (useMock) {
          return {
            status: 'completed' as const,
            progress: 100,
            artifactUrl: 'mock://photo-restyle.png',
            rawStatus: 'success',
          };
        }
        return checkPhotoRestyleStatus({
          apiKey: this.env.RUNWARE_API_KEY!,
          providerJobId,
        });
      },
      fetchArtifact: async (providerJobId, url) => {
        if (useMock) {
          const { mockI2iTransformPng, mockPngBytes } = await import('../providers/mock-ai');
          const image = await loadOwnedReadyImageAsset(
            this.env,
            params.user_id,
            assetId,
          ).catch(() => null);
          const source = image?.bytes?.byteLength ? image.bytes : mockPngBytes();
          const bytes = await mockI2iTransformPng(source);
          return { bytes, url: url ?? 'mock://photo-restyle.png' };
        }
        return fetchPhotoRestyleArtifact({
          apiKey: this.env.RUNWARE_API_KEY!,
          providerJobId,
          url,
        });
      },
      storeArtifactBytes: async (bytes) => {
        const key = `durable-staging/${params.task_id}/${attemptId}/restyle-raw.png`;
        await this.env.ASSETS.put(key, bytes, {
          httpMetadata: { contentType: 'image/png' },
        });
        return { storage_key: key };
      },
      loadArtifactBytes: async (storageKey) => {
        const obj = await this.env.ASSETS.get(storageKey);
        if (!obj) throw new Error('STAGING_ARTIFACT_MISSING');
        return new Uint8Array(await obj.arrayBuffer());
      },
      continueLocal: async (bytes, costUsd, st) => {
        const pack = await continuePhotoRestyleLocal({
          bytes,
          taskId: params.task_id,
          costUsd,
          style: st,
        });
        return { ...pack, actual_credits: 3_339 };
      },
      finalize: async (pack) =>
        finalizeDurablePhotoRestyle(this.env, params.task_id, params.user_id, pack),
      releaseOnFail: async () => {
        await releaseCredits(this.env.DB, params.user_id, params.task_id);
      },
    });

    return { status: result.status, task_id: result.task_id };
  }
}
