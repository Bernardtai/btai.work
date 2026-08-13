import type { TaskStatus } from '../../lib/api';

/**
 * Trigger a bootstrap refresh when a crew task reaches a terminal status
 * (succeeded / failed / cancelled), so CreditDisplay re-renders with the
 * server-authoritative credit balance immediately — no local deduction.
 *
 * The live feel comes ONLY from this refresh() call. Credit balance remains
 * server-authoritative (server credit buckets).
 *
 * Swallows errors so polling / UI is never broken by a failed refresh.
 */
export async function triggerCreditRefreshOnTerminalTask(
  refresh: (() => Promise<unknown>) | undefined | null,
  taskStatus: TaskStatus,
): Promise<void> {
  if (!refresh) return;
  if (!isTerminalStatus(taskStatus)) return;
  try {
    await refresh();
  } catch {
    // network / API failure on refresh must not break the chat polling loop
  }
}

function isTerminalStatus(status: TaskStatus): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'cancelled';
}
