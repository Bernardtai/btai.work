/**
 * Minimal experience trajectory envelope — append/dedupe-friendly.
 * NOT a durable Queue/D1 event bus. Persistence (if any) must use unique event_id + idempotency.
 * Do not claim durable delivery.
 */

export const TRAJECTORY_SCHEMA_VERSION = 1 as const;

export type TrajectoryOutcomeStatus =
  | 'unknown'
  | 'quoted'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'abandoned'
  | 'needs_requote';

export type TrajectoryFeedbackStatus = 'none' | 'accepted' | 'rejected' | 'retry' | 'unrated';

export type MinimalTrajectoryEvent = {
  event_id: string;
  trajectory_id: string;
  schema_version: typeof TRAJECTORY_SCHEMA_VERSION;
  contract_hash: string;
  task_class: string;
  candidate_route_refs: string[];
  selected_route: string | null;
  reason_codes: string[];
  release_version: string | null;
  catalog_version: string | null;
  evaluator_version: string | null;
  quote_id: string | null;
  task_id: string | null;
  outcome_status: TrajectoryOutcomeStatus;
  feedback_status: TrajectoryFeedbackStatus;
  created_at: string;
};

export type TrajectoryAppendResult =
  | { ok: true; appended: boolean; event: MinimalTrajectoryEvent }
  | { ok: false; code: 'DUPLICATE_EVENT_PAYLOAD_MISMATCH'; message: string };

/** In-memory idempotent store for tests / process-local wiring. Not durable. */
export class InMemoryTrajectoryStore {
  private byEventId = new Map<string, MinimalTrajectoryEvent>();
  private byTrajectory = new Map<string, string[]>();

  append(event: MinimalTrajectoryEvent): TrajectoryAppendResult {
    const existing = this.byEventId.get(event.event_id);
    if (existing) {
      if (stableEventFingerprint(existing) !== stableEventFingerprint(event)) {
        return {
          ok: false,
          code: 'DUPLICATE_EVENT_PAYLOAD_MISMATCH',
          message: `event_id ${event.event_id} already stored with different payload`,
        };
      }
      return { ok: true, appended: false, event: existing };
    }
    this.byEventId.set(event.event_id, event);
    const list = this.byTrajectory.get(event.trajectory_id) ?? [];
    list.push(event.event_id);
    this.byTrajectory.set(event.trajectory_id, list);
    return { ok: true, appended: true, event };
  }

  get(eventId: string): MinimalTrajectoryEvent | undefined {
    return this.byEventId.get(eventId);
  }

  list(trajectoryId: string): MinimalTrajectoryEvent[] {
    return (this.byTrajectory.get(trajectoryId) ?? [])
      .map((id) => this.byEventId.get(id)!)
      .filter(Boolean);
  }
}

function stableEventFingerprint(event: MinimalTrajectoryEvent): string {
  const { created_at: _c, ...rest } = event;
  void _c;
  return JSON.stringify(rest, (_k, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const o = v as Record<string, unknown>;
      const s: Record<string, unknown> = {};
      for (const k of Object.keys(o).sort()) s[k] = o[k];
      return s;
    }
    return v;
  });
}

export function createTrajectoryEvent(
  partial: Omit<MinimalTrajectoryEvent, 'schema_version' | 'created_at'> & {
    created_at?: string;
  },
): MinimalTrajectoryEvent {
  return {
    ...partial,
    schema_version: TRAJECTORY_SCHEMA_VERSION,
    created_at: partial.created_at ?? new Date().toISOString(),
  };
}
