/**
 * Persist RunContext onto chat session(s) linked by crew_ref (My Crew id).
 * Kept separate from chats/service to avoid tasks↔chats circular imports.
 */

import type { RunContextV1 } from './run-context';

export async function persistChatRunContext(
  db: D1Database,
  ownerUserId: string,
  crewRef: string,
  context: RunContextV1,
  rollingSummary?: string | null,
): Promise<void> {
  const ts = new Date().toISOString();
  await db
    .prepare(
      `UPDATE chat_sessions
       SET run_context_json = ?, rolling_summary = COALESCE(?, rolling_summary), updated_at = ?
       WHERE owner_user_id = ? AND crew_ref = ?`,
    )
    .bind(
      JSON.stringify(context),
      rollingSummary ?? null,
      ts,
      ownerUserId,
      crewRef,
    )
    .run();
}
