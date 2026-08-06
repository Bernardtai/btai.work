/**
 * Durable generation allowlist — pilot only.
 * Multi-stage crews remain on legacy path until migrated (see ADR-0013 amendment).
 */

import type { GenerationOrchestratorMode } from './types';

/** Official Cloudflare Workflow instance id: ≤100 chars, safe charset (no colon). */
export const WORKFLOW_INSTANCE_ID_REGEX = /^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,99}$/;

/** Only crews with a complete durable submit/check/sleep/finalize pilot. */
export const DURABLE_GENERATION_CREW_IDS = new Set([
  'official.photo-restyle-size-pack',
]);

export const PHOTO_RESTYLE_CREW_ID = 'official.photo-restyle-size-pack';
export const PHOTO_RESTYLE_STAGE_KEY = 'restyle';
export const PHOTO_RESTYLE_STAGE_INDEX = 0;

/** @deprecated Use isDurableGenerationCrew — was over-broad. */
export const LONG_MEDIA_CREW_IDS = DURABLE_GENERATION_CREW_IDS;

export function isDurableGenerationCrew(crewId: string): boolean {
  return DURABLE_GENERATION_CREW_IDS.has(crewId);
}

/** @deprecated alias */
export function isLongMediaCrew(crewId: string): boolean {
  return isDurableGenerationCrew(crewId);
}

export function parseOrchestratorMode(
  raw: string | undefined,
): GenerationOrchestratorMode {
  if (raw === 'on') return 'on';
  return 'off';
}

export function attemptNumber(attempt = 1): number {
  return Math.max(1, Math.floor(attempt));
}

export function attemptIdForTask(_taskId: string, attempt = 1): string {
  return `a${attemptNumber(attempt)}`;
}

export function sanitizeWorkflowInstanceIdPart(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-');
  const trimmed = cleaned.replace(/^-+|-+$/g, '');
  if (!trimmed) return 'task';
  // Must not start with hyphen/underscore only; digits OK (UUID may start with 0-9).
  if (/^[_-]/.test(trimmed)) return `t${trimmed}`;
  return trimmed;
}

/**
 * Deterministic Workflow instance id: `gen-{taskUuid}-a{attempt}`
 * @see https://developers.cloudflare.com/workflows/build/workers-api/ (≤100 chars)
 */
export function workflowInstanceIdForTask(taskId: string, attempt = 1): string {
  const safeTask = sanitizeWorkflowInstanceIdPart(taskId);
  let id = `gen-${safeTask}-a${attemptNumber(attempt)}`;
  if (id.length > 100) {
    id = `gen-${safeTask.slice(0, 100 - `gen--a${attemptNumber(attempt)}`.length)}-a${attemptNumber(attempt)}`;
  }
  assertWorkflowInstanceId(id);
  return id;
}

export function assertWorkflowInstanceId(id: string): void {
  if (!WORKFLOW_INSTANCE_ID_REGEX.test(id) || id.length > 100) {
    throw new Error(`INVALID_WORKFLOW_INSTANCE_ID:${id}`);
  }
  if (id.includes(':')) {
    throw new Error(`INVALID_WORKFLOW_INSTANCE_ID_COLON:${id}`);
  }
}
