import app from './app';
import { handleTaskQueueBatch } from './queue/consumer';
import { GenerationWorkflow } from './generation/workflow';
import { reconcileGenerationJobs } from './generation/reconciler';
import { sweepExpiredCreditBuckets } from './billing/expiry-sweep';
import type { Env } from './env';

export { GenerationWorkflow };

export default {
  fetch: app.fetch,
  queue: handleTaskQueueBatch,
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(
      reconcileGenerationJobs(env).catch((error) => {
        console.error('[generation-reconciler] failed', error);
      }),
    );
    ctx.waitUntil(
      sweepExpiredCreditBuckets(env).catch((error) => {
        console.error('[credit-bucket-expiry] failed', error);
      }),
    );
  },
};
