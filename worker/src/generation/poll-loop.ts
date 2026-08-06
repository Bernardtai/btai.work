/**
 * Pure durable poll loop — usable from Workflow step.sleep orchestration and unit tests.
 */

import { applyProviderUpdate } from './webhook-handler';
import type { ProviderJobRepository } from './repository';
import { DEFAULT_GENERATION_POLICY, leaseTtlMs } from './policy';
import type { DurableStatusResult } from './durable-provider';

export async function runDurablePollLoop(input: {
  repo: ProviderJobRepository;
  jobId: string;
  leaseToken: string;
  modality: 'image' | 'video' | 'other';
  checkStatus: () => Promise<DurableStatusResult>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  maxIterations?: number;
  policy?: typeof DEFAULT_GENERATION_POLICY;
}): Promise<{ terminal: string; iterations: number }> {
  const max = input.maxIterations ?? 10_000;
  let iterations = 0;
  while (iterations < max) {
    iterations += 1;
    const status = await input.checkStatus();
    const applied = await applyProviderUpdate(
      input.repo,
      input.jobId,
      {
        provider: 'runware',
        delivery_id: `poll-${iterations}`,
        provider_job_id: (await input.repo.getById(input.jobId))?.provider_job_id ?? '',
        status,
        source: 'poll',
        now_ms: input.now(),
      },
      { lease_token: input.leaseToken, modality: input.modality },
    );

    if (
      applied.next_state === 'artifact_ready' ||
      applied.next_state === 'failed' ||
      applied.next_state === 'cancelled' ||
      applied.next_state === 'needs_reconciliation'
    ) {
      return { terminal: applied.next_state ?? 'unknown', iterations };
    }

    const sleepMs = applied.sleep_ms ?? 5_000;
    const job = await input.repo.getById(input.jobId);
    if (job?.lease_token === input.leaseToken) {
      await input.repo.renewLease(
        input.jobId,
        input.leaseToken,
        new Date(input.now() + leaseTtlMs(sleepMs, input.policy)).toISOString(),
        new Date(input.now()).toISOString(),
      );
    }
    await input.sleep(sleepMs);
  }
  return { terminal: 'needs_reconciliation', iterations };
}
