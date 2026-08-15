import type { TaskStatus } from '../../lib/api';

export type CreditRefreshFn = ((options?: { soft?: boolean }) => Promise<unknown>) | undefined | null;

/**
 * Soft-refresh bootstrap wallet when a crew task succeeds so CreditDisplay
 * updates from the server-authoritative balance — without a loading skeleton flicker.
 *
 * Only `succeeded` triggers a refresh (failed/cancelled do not change captured Credits
 * in a way that needs an immediate top-bar pulse for the user).
 *
 * Swallows errors so polling / UI is never broken by a failed refresh.
 */
export async function triggerCreditRefreshOnTerminalTask(
  refresh: CreditRefreshFn,
  taskStatus: TaskStatus,
): Promise<void> {
  if (!refresh) return;
  if (taskStatus !== 'succeeded') return;
  try {
    await refresh({ soft: true });
  } catch {
    // network / API failure on refresh must not break the chat polling loop
  }
}
