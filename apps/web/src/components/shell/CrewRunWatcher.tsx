import { useEffect } from 'react';
import { chatSessionIdFromPath } from '../../lib/routes';
import { getChatSession } from '../chat/chatSessions';
import { api } from '../../lib/api';
import {
  notifyCrewFinished,
  type CrewFinishStatus,
} from '../../lib/crewFinishNotification';
import {
  getTrackedRuns,
  subscribe,
  untrack,
} from '../../lib/crewRunRegistry';
import { useLocale } from '../../hooks/useLocale';

/** Between Chat (1.5s) and TaskPage (2s) poll cadence. */
export const CREW_RUN_WATCH_POLL_MS = 1800;

function sessionTaskIdsForPath(pathname: string): string[] {
  const sessionId = chatSessionIdFromPath(pathname);
  if (!sessionId) return [];
  const session = getChatSession(sessionId);
  if (!session) return [];
  const ids: string[] = [];
  if (session.lastTaskId) ids.push(session.lastTaskId);
  for (const message of session.messages ?? []) {
    if (message.crewRun?.taskId) ids.push(message.crewRun.taskId);
  }
  return ids;
}

/**
 * AppLayout-level poller. Survives leaving Chat / closing the mobile drawer.
 * ChatScreen and TaskPage may still poll for UI; only this watcher notifies.
 */
export function CrewRunWatcher() {
  const locale = useLocale();

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    const pollOnce = async () => {
      if (cancelled || inFlight) return;
      const runs = getTrackedRuns();
      if (runs.length === 0) return;
      inFlight = true;
      try {
        for (const run of runs) {
          if (cancelled) return;
          try {
            const task = await api.getTask(run.taskId);
            if (cancelled) return;
            if (task.status === 'cancelled') {
              untrack(run.taskId);
              continue;
            }
            if (task.status !== 'succeeded' && task.status !== 'failed') continue;
            const pathname = window.location.pathname;
            await notifyCrewFinished({
              taskId: run.taskId,
              status: task.status as CrewFinishStatus,
              url: run.url,
              locale,
              crewTitle: run.crewTitle ?? task.crew_title,
              pathname,
              sessionTaskIds: sessionTaskIdsForPath(pathname),
            });
            untrack(run.taskId);
          } catch {
            // Keep the run in the registry; the next tick retries.
          }
        }
      } finally {
        inFlight = false;
      }
    };

    void pollOnce();
    const timer = window.setInterval(() => void pollOnce(), CREW_RUN_WATCH_POLL_MS);
    const stop = subscribe(() => {
      void pollOnce();
    });
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      stop();
    };
  }, [locale]);

  return null;
}
