import { describe, expect, it } from 'vitest';
import {
  APP_HOME_PATH,
  APP_MARKETS_PATH,
  APP_MY_CREWS_PATH,
  APP_PROFILE_PATH,
  APP_TASKS_PATH,
  getTabId,
  isMyCrewsRoute,
  isTaskDetailRoute,
  isTasksRoute,
  myCrewPath,
  navTabs,
  showsMobileBottomNav,
  taskPath,
} from './routes';

describe('navTabs (shared shell nav)', () => {
  it('replaces Tasks with a single My Crews tab', () => {
    expect(navTabs.map((tab) => tab.id)).toEqual(['home', 'myCrews', 'markets', 'profile']);
    expect(navTabs.some((tab) => tab.to === APP_TASKS_PATH)).toBe(false);
    expect(navTabs.some((tab) => tab.labelKey === 'nav.myTasks')).toBe(false);
    expect(navTabs.filter((tab) => tab.id === 'myCrews')).toHaveLength(1);
    expect(navTabs.find((tab) => tab.id === 'myCrews')?.to).toBe(APP_MY_CREWS_PATH);
    expect(APP_MY_CREWS_PATH).toBe('/app/mycrews');
  });

  it('keeps primary tab routes in order', () => {
    expect(navTabs.map((tab) => tab.to)).toEqual([
      APP_HOME_PATH,
      APP_MY_CREWS_PATH,
      APP_MARKETS_PATH,
      APP_PROFILE_PATH,
    ]);
  });
});

describe('Tasks routes remain addressable (not nav)', () => {
  it('recognizes list and detail paths', () => {
    expect(isTasksRoute(APP_TASKS_PATH)).toBe(true);
    expect(isTasksRoute(taskPath('pdf-gen-0726'))).toBe(true);
    expect(isTaskDetailRoute(taskPath('pdf-gen-0726'))).toBe(true);
    expect(isTaskDetailRoute(APP_TASKS_PATH)).toBe(false);
  });

  it('never shows mobile bottom nav (side-menu-only shell)', () => {
    expect(showsMobileBottomNav(APP_TASKS_PATH)).toBe(false);
    expect(showsMobileBottomNav(taskPath('pdf-gen-0726'))).toBe(false);
    expect(showsMobileBottomNav(APP_HOME_PATH)).toBe(false);
  });

  it('does not map /app/tasks to a shell tab id', () => {
    expect(getTabId(APP_TASKS_PATH)).toBeNull();
    expect(getTabId(APP_HOME_PATH)).toBe('home');
    expect(getTabId(APP_MY_CREWS_PATH)).toBe('myCrews');
    expect(getTabId(myCrewPath('crew_01'))).toBe('myCrews');
    expect(getTabId(APP_MARKETS_PATH)).toBe('markets');
    expect(getTabId(APP_PROFILE_PATH)).toBe('profile');
  });
});

describe('My Crews routes', () => {
  it('recognizes canonical /app/mycrews paths', () => {
    expect(isMyCrewsRoute(APP_MY_CREWS_PATH)).toBe(true);
    expect(isMyCrewsRoute(myCrewPath('crew_01'))).toBe(true);
    expect(showsMobileBottomNav(APP_MY_CREWS_PATH)).toBe(false);
  });
});
