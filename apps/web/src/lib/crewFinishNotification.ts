import type { Locale } from '../i18n';
import { t } from '../i18n';
import { claimNotification } from './crewRunRegistry';
import { getProfilePrefs, updateProfilePrefs } from './profilePrefs';

export type CrewFinishStatus = 'succeeded' | 'failed';

export type CrewFinishNotifyInput = {
  taskId: string;
  status: CrewFinishStatus;
  url: string;
  locale: Locale;
  crewTitle?: string;
  pathname?: string;
  sessionTaskIds?: string[];
};

const NOTIFICATION_ICON = '/icons/icon.svg';

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
}

export function taskIdFromViewPath(pathname: string): string | null {
  const match = pathname.match(/^\/(?:app\/)?tasks\/([^/]+)$/);
  return match?.[1] ?? null;
}

export function isViewingThisRun(
  taskId: string,
  context: { pathname?: string; sessionTaskIds?: string[] },
): boolean {
  if (context.pathname && taskIdFromViewPath(context.pathname) === taskId) return true;
  return Boolean(context.sessionTaskIds?.includes(taskId));
}

export function assembleCrewFinishCopy(
  locale: Locale,
  status: CrewFinishStatus,
  crewTitle?: string,
): { title: string; body: string } {
  const name = crewTitle?.trim() || t(locale, 'crewNotify.fallbackName');
  if (status === 'succeeded') {
    return {
      title: t(locale, 'crewNotify.succeededTitle').replace('{name}', name),
      body: t(locale, 'crewNotify.succeededBody').replace('{name}', name),
    };
  }
  return {
    title: t(locale, 'crewNotify.failedTitle').replace('{name}', name),
    body: t(locale, 'crewNotify.failedBody').replace('{name}', name),
  };
}

function notificationSupported(): boolean {
  return typeof Notification !== 'undefined';
}

/**
 * First Start/Execute gesture: prompt only when prefs are off and permission is
 * still `default`. Grant → pushNotifications true. Deny → false, do not block.
 * Later re-enable only via Profile.
 */
export async function ensureCrewNotificationPermission(): Promise<boolean> {
  if (isTauriRuntime()) return false;
  if (!notificationSupported()) return false;
  if (getProfilePrefs().pushNotifications) return Notification.permission === 'granted';
  if (Notification.permission !== 'default') return false;
  const result = await Notification.requestPermission();
  const granted = result === 'granted';
  updateProfilePrefs({ pushNotifications: granted });
  return granted;
}

/** Profile toggle. Denied permission keeps prefs false. */
export async function setCrewNotificationsEnabled(enabled: boolean): Promise<boolean> {
  if (!enabled) {
    updateProfilePrefs({ pushNotifications: false });
    return false;
  }
  if (isTauriRuntime() || !notificationSupported()) {
    updateProfilePrefs({ pushNotifications: false });
    return false;
  }
  if (Notification.permission === 'granted') {
    updateProfilePrefs({ pushNotifications: true });
    return true;
  }
  if (Notification.permission === 'denied') {
    updateProfilePrefs({ pushNotifications: false });
    return false;
  }
  const result = await Notification.requestPermission();
  const granted = result === 'granted';
  updateProfilePrefs({ pushNotifications: granted });
  return granted;
}

async function showOsNotification(
  title: string,
  options: NotificationOptions,
): Promise<void> {
  const ready = navigator.serviceWorker?.ready;
  if (ready) {
    try {
      const registration = await ready;
      if (registration?.showNotification) {
        await registration.showNotification(title, options);
        return;
      }
    } catch {
      // Fall through to the constructor when SW is missing (Vite dev).
    }
  }
  new Notification(title, options);
}

export async function notifyCrewFinished(input: CrewFinishNotifyInput): Promise<boolean> {
  if (isTauriRuntime()) return false;
  if (!getProfilePrefs().pushNotifications) return false;
  if (!notificationSupported() || Notification.permission !== 'granted') return false;
  if (
    isViewingThisRun(input.taskId, {
      pathname: input.pathname,
      sessionTaskIds: input.sessionTaskIds,
    })
  ) {
    return false;
  }
  if (!claimNotification(input.taskId)) return false;

  const { title, body } = assembleCrewFinishCopy(input.locale, input.status, input.crewTitle);
  const url = input.url.trim() || '/app';
  try {
    await showOsNotification(title, {
      body,
      icon: NOTIFICATION_ICON,
      tag: `crew-task-${input.taskId}`,
      data: { url },
    });
  } catch {
    // Claimed; Watcher still untracks even if the OS API throws.
  }
  return true;
}
