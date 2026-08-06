/** Post-login landing path for OAuth and session redirects. */
export const POST_LOGIN_PATH = '/app';

export const APP_HOME_PATH = '/app';
export const APP_CHATS_PATH = '/app/chats';
export const APP_TASKS_PATH = '/app/tasks';

/** Mock / UX-prototype task detail under the app shell (`/app/tasks/:id`). */
export function taskPath(taskId: string): string {
  return `${APP_TASKS_PATH}/${taskId}`;
}

/** Live API task polling page (`GET /v1/tasks/:id`). */
export function liveTaskPath(taskId: string): string {
  return `/tasks/${taskId}`;
}

const LIVE_TASK_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** True for API task ids (UUID). Mock demo ids like `pdf-gen-0726` stay on `/app/tasks`. */
export function isLiveTaskId(taskId: string | undefined | null): boolean {
  return Boolean(taskId && LIVE_TASK_ID_RE.test(taskId));
}
export const APP_MARKETS_PATH = '/app/markets';
export const APP_MY_CREWS_PATH = '/app/mycrews';
export const APP_PROFILE_PATH = '/app/profile';

export function myCrewPath(crewId: string): string {
  return `${APP_MY_CREWS_PATH}/${crewId}`;
}

export function myCrewBuildPath(crewId: string): string {
  return `${APP_MY_CREWS_PATH}/${crewId}/build`;
}
export const APP_PROFILE_EDIT_PATH = '/app/profile/edit';
export const APP_PROFILE_CREDITS_PATH = '/app/profile/credits';
export const APP_PROFILE_HELP_PATH = '/app/profile/help';
export const APP_PROFILE_API_KEY_PATH = '/app/profile/api-key';
export const APP_PROFILE_SUBSCRIPTION_PATH = '/app/profile/subscription';
export const APP_PROFILE_DEVELOPERS_PATH = '/app/profile/developers';
export const APP_PROFILE_SETTINGS_PATH = '/app/profile/settings';

export function chatSessionPath(sessionId: string): string {
  return `${APP_CHATS_PATH}/${sessionId}`;
}

export function crewPath(crewId: string): string {
  return `/crews/${crewId}`;
}

export function crewRunPath(crewId: string): string {
  return `/crews/${crewId}/run`;
}

/** True on `/crews/:id` or `/crews/:id/run`. */
export function isCrewSubpageRoute(pathname: string): boolean {
  return /^\/crews\/[^/]+(\/run)?$/.test(pathname);
}

export type NavTabId = 'home' | 'myCrews' | 'markets' | 'profile';

export interface NavTabConfig {
  id: NavTabId;
  to: string;
  labelKey: string;
  end?: boolean;
}

/**
 * Shared desktop sidebar + mobile bottom nav tabs.
 * Tasks (`/app/tasks`) stay deep-linkable but are not a shell tab.
 * Canonical My Crews path is `/app/mycrews` (hyphen form redirects).
 */
export const navTabs: NavTabConfig[] = [
  { id: 'home', to: APP_HOME_PATH, labelKey: 'nav.home', end: true },
  { id: 'myCrews', to: APP_MY_CREWS_PATH, labelKey: 'nav.myCrews' },
  { id: 'markets', to: APP_MARKETS_PATH, labelKey: 'nav.markets', end: true },
  { id: 'profile', to: APP_PROFILE_PATH, labelKey: 'nav.profile', end: true },
];

/** Exact paths where mobile bottom nav is shown (main tab roots only). */
const MOBILE_BOTTOM_NAV_ROOTS = new Set([
  APP_HOME_PATH,
  APP_CHATS_PATH,
  APP_TASKS_PATH,
  APP_MARKETS_PATH,
  APP_MY_CREWS_PATH,
  APP_PROFILE_PATH,
]);

/** True on main tab roots; false on subpages with back navigation (mobile hides bottom nav). */
export function showsMobileBottomNav(pathname: string): boolean {
  return MOBILE_BOTTOM_NAV_ROOTS.has(pathname);
}

/** Routes where mobile floating actions (chat history) appear. */
export function showsFloatingActions(pathname: string): boolean {
  return pathname === APP_HOME_PATH;
}

/** True when pathname is `/app/tasks` or a task detail route. */
export function isTasksRoute(pathname: string): boolean {
  return pathname === APP_TASKS_PATH || isTaskDetailRoute(pathname);
}

/** True when pathname is `/app/tasks/:taskId` (not the list index). */
export function isTaskDetailRoute(pathname: string): boolean {
  return /^\/app\/tasks\/[^/]+$/.test(pathname);
}

/** True when pathname is `/app/mycrews` or a my-crew detail/build route. */
export function isMyCrewsRoute(pathname: string): boolean {
  return pathname === APP_MY_CREWS_PATH || isMyCrewDetailRoute(pathname) || isMyCrewBuildRoute(pathname);
}

/** True when pathname is `/app/mycrews/:id` (detail, not build). */
export function isMyCrewDetailRoute(pathname: string): boolean {
  return /^\/app\/mycrews\/[^/]+$/.test(pathname);
}

/** True when pathname is `/app/mycrews/:id/build`. */
export function isMyCrewBuildRoute(pathname: string): boolean {
  return /^\/app\/mycrews\/[^/]+\/build$/.test(pathname);
}

/** Bottom-nav section for a pathname, or null when outside the shell tabs. */
export function getTabId(pathname: string): NavTabId | null {
  for (const tab of navTabs) {
    if (tab.end) {
      if (pathname === tab.to) return tab.id;
    } else if (pathname === tab.to || pathname.startsWith(`${tab.to}/`)) {
      return tab.id;
    }
  }
  return null;
}

/** True when navigation switches bottom-nav tabs (instant swap, no push slide). */
export function isTabSwitch(prevPathname: string, nextPathname: string): boolean {
  const prevTab = getTabId(prevPathname);
  const nextTab = getTabId(nextPathname);
  return prevTab !== null && nextTab !== null && prevTab !== nextTab;
}

/**
 * AnimatedOutlet key. On mobile (`animateTaskDetail` true), task list → detail uses
 * distinct keys so the page slides. On desktop, task/chat ids normalize to the
 * section path so split-view task switches do not re-mount the shell.
 */
export function outletAnimationKey(pathname: string, animateTaskDetail = true): string {
  if (animateTaskDetail) return pathname;

  const taskMatch = pathname.match(/^(\/app\/tasks)\/[^/]+$/);
  if (taskMatch) return taskMatch[1];

  const myCrewMatch = pathname.match(/^(\/app\/mycrews)\/[^/]+(?:\/build)?$/);
  if (myCrewMatch) return myCrewMatch[1];

  const chatMatch = pathname.match(/^(\/app\/chats)\/[^/]+$/);
  if (chatMatch) return chatMatch[1];

  return pathname;
}

/** Routes where desktop chat sessions panel appears beside main content. */
export function showsDesktopHistory(pathname: string): boolean {
  return pathname === APP_HOME_PATH || pathname.startsWith(`${APP_CHATS_PATH}`);
}

/** True when the main column should show a chat session instead of the home prompt. */
export function isChatSessionRoute(pathname: string): boolean {
  return /^\/app\/chats\/[^/]+$/.test(pathname);
}

/** Extract chat session id from `/app/chats/:sessionId`, or null. */
export function chatSessionIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/app\/chats\/([^/]+)$/);
  return match?.[1] ?? null;
}
