/**
 * Desktop chat session uses a fixed two-column workspace:
 * left = conversation, right = Crew panel (empty / ready / running / done).
 * Mobile stays single-column; Crew opens in a bottom sheet instead.
 */
export function chatWorkspaceClass({ isDesktop }: { isDesktop: boolean }): string {
  if (!isDesktop) return 'chat-workspace chat-workspace--mobile';
  return 'chat-workspace chat-workspace--desktop';
}

/**
 * @deprecated Prefer chatWorkspaceClass — desktop now always splits the chat session.
 * Kept for transitional callers / tests.
 */
export function splitViewContainerClass({
  runStatus,
  isDesktop,
}: {
  runStatus: 'idle' | 'running' | 'succeeded' | 'failed';
  isDesktop: boolean;
}): string {
  if (!isDesktop) return '';
  // Always reserve the Crew column on desktop once a plan exists or a run is active.
  if (runStatus === 'idle') {
    return 'lg:grid lg:grid-cols-2 lg:gap-4';
  }
  return 'lg:grid lg:grid-cols-2 lg:gap-4';
}
