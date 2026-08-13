import type { ChatCrewRunPersist } from './chatSessions';

/**
 * Returns the CSS class string for the desktop split-view container.
 *
 * When a crew run for the active plan message is running or completed
 * (status running/succeeded/failed), render a two-column split on desktop
 * (lg:grid lg:grid-cols-2). On mobile keep current single-column stack.
 *
 * This is purely a layout change on top of existing CHAT_TASK_POLL_MS polling.
 * No server sync changes.
 */
export function splitViewContainerClass({
  runStatus,
  isDesktop,
}: {
  runStatus: ChatCrewRunPersist['status'];
  isDesktop: boolean;
}): string {
  const isActive = runStatus === 'running' || runStatus === 'succeeded' || runStatus === 'failed';
  if (!isActive) return '';
  if (!isDesktop) return '';
  return 'lg:grid lg:grid-cols-2 lg:gap-4';
}
