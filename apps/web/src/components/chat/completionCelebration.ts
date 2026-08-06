import type { TaskStatus } from '../../lib/api';

export type CompletionSource = 'live' | 'hydrate';

export function shouldCelebrateTaskCompletion({
  previousStatus,
  nextStatus,
  source,
  reducedMotion,
  alreadyCelebrated,
}: {
  previousStatus: TaskStatus | 'idle' | null;
  nextStatus: TaskStatus;
  source: CompletionSource;
  reducedMotion: boolean;
  alreadyCelebrated: boolean;
}): boolean {
  return (
    source === 'live' &&
    !reducedMotion &&
    !alreadyCelebrated &&
    nextStatus === 'succeeded' &&
    previousStatus !== 'succeeded'
  );
}
