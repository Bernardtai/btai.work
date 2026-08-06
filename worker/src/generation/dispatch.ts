/**
 * Short Queue dispatch → Workflow create (idempotent by instance id).
 * Only Photo Restyle pilot when flag on + binding present.
 */

import type { Env } from '../env';
import {
  attemptIdForTask,
  isDurableGenerationCrew,
  parseOrchestratorMode,
  workflowInstanceIdForTask,
  assertWorkflowInstanceId,
} from './long-media';
import type { GenerationWorkflowParams } from './types';
import { emitGenerationEvent } from './telemetry';

export class GenerationOrchestratorUnavailableError extends Error {
  readonly code = 'GENERATION_ORCHESTRATOR_UNAVAILABLE';
  /** When true, Queue should retry (do not ack / do not terminal-fail task). */
  readonly retryable: boolean;
  constructor(message: string, retryable = true) {
    super(message);
    this.name = 'GenerationOrchestratorUnavailableError';
    this.retryable = retryable;
  }
}

/**
 * Dispatch Workflow only for allowlisted pilot + flag on.
 * Binding is checked separately via assertDurableBindingReady (retryable).
 * Flag off → false (caller uses legacy path; does not lock crew).
 */
export function shouldDispatchToGenerationWorkflow(
  env: Env,
  crewId: string,
): boolean {
  if (!isDurableGenerationCrew(crewId)) return false;
  return parseOrchestratorMode(env.GENERATION_ORCHESTRATOR) === 'on';
}

/**
 * Flag on but binding missing: throw retryable before any provider submit.
 * Must not mark task failed+hold orphan.
 */
export function assertDurableBindingReady(env: Env, crewId: string): void {
  if (!isDurableGenerationCrew(crewId)) return;
  if (parseOrchestratorMode(env.GENERATION_ORCHESTRATOR) !== 'on') return;
  if (!env.GENERATION_WORKFLOW) {
    throw new GenerationOrchestratorUnavailableError(
      'GENERATION_ORCHESTRATOR=on but GENERATION_WORKFLOW binding unavailable; retry later (no provider submit yet).',
      true,
    );
  }
}

/** @deprecated — production no longer fail-closes pilot when flag off. */
export function assertLongMediaDispatchAllowed(_env: Env, _crewId: string): void {
  // intentional no-op: flag off keeps legacy path
}

export async function dispatchGenerationWorkflow(
  env: Env,
  message: {
    task_id: string;
    crew_id: string;
    user_id: string;
    input?: GenerationWorkflowParams['input'];
  },
): Promise<{ instance_id: string; created: boolean }> {
  assertDurableBindingReady(env, message.crew_id);
  if (!shouldDispatchToGenerationWorkflow(env, message.crew_id)) {
    throw new GenerationOrchestratorUnavailableError(
      'Durable dispatch not enabled for this crew/flag',
      false,
    );
  }

  const attemptId = attemptIdForTask(message.task_id, 1);
  const instanceId = workflowInstanceIdForTask(message.task_id, 1);
  assertWorkflowInstanceId(instanceId);

  const params: GenerationWorkflowParams = {
    task_id: message.task_id,
    crew_id: message.crew_id,
    user_id: message.user_id,
    attempt_id: attemptId,
    input: message.input,
  };

  const binding = env.GENERATION_WORKFLOW!;

  try {
    const instance = await binding.create({ id: instanceId, params });
    emitGenerationEvent({
      event: 'generation_submitted',
      task_id: message.task_id,
      attempt_id: attemptId,
      workflow_instance_id: instance.id,
      outcome: 'workflow_created',
    });
    return { instance_id: instance.id, created: true };
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    if (/already|exists|in use/i.test(messageText)) {
      const existing = await binding.get(instanceId);
      emitGenerationEvent({
        event: 'generation_submitted',
        task_id: message.task_id,
        attempt_id: attemptId,
        workflow_instance_id: existing.id,
        outcome: 'workflow_existing',
      });
      return { instance_id: existing.id, created: false };
    }
    // Transient create failure → retryable (do not ack as terminal)
    throw new GenerationOrchestratorUnavailableError(
      `Workflow create failed: ${messageText}`,
      true,
    );
  }
}
