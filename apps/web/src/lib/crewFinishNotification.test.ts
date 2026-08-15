import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t, type Locale } from '../i18n';
import { getProfilePrefs, updateProfilePrefs } from './profilePrefs';
import { resetCrewRunRegistryForTests } from './crewRunRegistry';
import {
  assembleCrewFinishCopy,
  ensureCrewNotificationPermission,
  isViewingThisRun,
  notifyCrewFinished,
  setCrewNotificationsEnabled,
  taskIdFromViewPath,
} from './crewFinishNotification';

const store = new Map<string, string>();
const shown: Array<{ title: string; options?: NotificationOptions }> = [];
let permission: NotificationPermission = 'default';
const requestPermission = vi.fn(async () => permission);
const showNotification = vi.fn(async (title: string, options?: NotificationOptions) => {
  shown.push({ title, options });
});

function installBrowserStubs() {
  store.clear();
  shown.length = 0;
  permission = 'default';
  requestPermission.mockReset();
  requestPermission.mockImplementation(async () => permission);
  showNotification.mockReset();
  showNotification.mockImplementation(async (title: string, options?: NotificationOptions) => {
    shown.push({ title, options });
  });

  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };

  class MockNotification {
    static get permission() {
      return permission;
    }
    static requestPermission = requestPermission;
    title: string;
    options?: NotificationOptions;
    constructor(title: string, options?: NotificationOptions) {
      this.title = title;
      this.options = options;
      shown.push({ title, options });
    }
  }

  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('window', { localStorage });
  vi.stubGlobal('Notification', MockNotification);
  vi.stubGlobal('navigator', {
    serviceWorker: {
      ready: Promise.resolve({ showNotification }),
    },
  });
}

describe('crewFinishNotification', () => {
  beforeEach(() => {
    installBrowserStubs();
    resetCrewRunRegistryForTests();
    updateProfilePrefs({ pushNotifications: false });
  });

  afterEach(() => {
    resetCrewRunRegistryForTests();
    vi.unstubAllGlobals();
  });

  it('does not notify when prefs are off', async () => {
    permission = 'granted';
    const sent = await notifyCrewFinished({
      taskId: 't1',
      status: 'succeeded',
      url: '/tasks/t1',
      locale: 'en',
      pathname: '/app',
    });
    expect(sent).toBe(false);
    expect(shown).toHaveLength(0);
  });

  it('does not notify when permission is denied', async () => {
    updateProfilePrefs({ pushNotifications: true });
    permission = 'denied';
    const sent = await notifyCrewFinished({
      taskId: 't2',
      status: 'failed',
      url: '/tasks/t2',
      locale: 'en',
      pathname: '/app',
    });
    expect(sent).toBe(false);
    expect(shown).toHaveLength(0);
  });

  it('suppresses OS notify when viewing this task path', async () => {
    updateProfilePrefs({ pushNotifications: true });
    permission = 'granted';
    const sent = await notifyCrewFinished({
      taskId: 't3',
      status: 'succeeded',
      url: '/tasks/t3',
      locale: 'en',
      pathname: '/tasks/t3',
    });
    expect(sent).toBe(false);
    expect(shown).toHaveLength(0);
  });

  it('suppresses OS notify when viewing the matching chat session', async () => {
    updateProfilePrefs({ pushNotifications: true });
    permission = 'granted';
    const sent = await notifyCrewFinished({
      taskId: 't4',
      status: 'succeeded',
      url: '/app/chats/sess_1',
      locale: 'zh-TW',
      pathname: '/app/chats/sess_1',
      sessionTaskIds: ['t4'],
    });
    expect(sent).toBe(false);
    expect(shown).toHaveLength(0);
  });

  it('notifies from Home even when the document is visible', async () => {
    updateProfilePrefs({ pushNotifications: true });
    permission = 'granted';
    const sent = await notifyCrewFinished({
      taskId: 't5',
      status: 'succeeded',
      url: '/app/chats/sess_1',
      locale: 'en',
      crewTitle: 'Snow Scene',
      pathname: '/app',
    });
    expect(sent).toBe(true);
    expect(showNotification).toHaveBeenCalledOnce();
    expect(shown[0]?.options?.tag).toBe('crew-task-t5');
    expect(shown[0]?.options?.data).toEqual({ url: '/app/chats/sess_1' });
    expect(shown[0]?.title).toContain('Snow Scene');
  });

  it('does not double-notify after claim (Chat poll + Watcher)', async () => {
    updateProfilePrefs({ pushNotifications: true });
    permission = 'granted';
    const first = await notifyCrewFinished({
      taskId: 't6',
      status: 'failed',
      url: '/tasks/t6',
      locale: 'en',
      pathname: '/app',
    });
    const second = await notifyCrewFinished({
      taskId: 't6',
      status: 'failed',
      url: '/tasks/t6',
      locale: 'en',
      pathname: '/app',
    });
    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(shown).toHaveLength(1);
  });

  it('is a no-op in Tauri', async () => {
    updateProfilePrefs({ pushNotifications: true });
    permission = 'granted';
    vi.stubGlobal('window', { localStorage, __TAURI_INTERNALS__: {} });
    const sent = await notifyCrewFinished({
      taskId: 't7',
      status: 'succeeded',
      url: '/tasks/t7',
      locale: 'en',
      pathname: '/app',
    });
    expect(sent).toBe(false);
    expect(shown).toHaveLength(0);
  });

  it('treats /app/tasks/:id as viewing this run', () => {
    expect(taskIdFromViewPath('/app/tasks/abc')).toBe('abc');
    expect(taskIdFromViewPath('/tasks/abc')).toBe('abc');
    expect(taskIdFromViewPath('/app/tasks')).toBeNull();
    expect(isViewingThisRun('abc', { pathname: '/app/tasks/abc' })).toBe(true);
    expect(isViewingThisRun('abc', { pathname: '/app' })).toBe(false);
  });
});

describe('ensureCrewNotificationPermission', () => {
  beforeEach(() => {
    installBrowserStubs();
    resetCrewRunRegistryForTests();
    updateProfilePrefs({ pushNotifications: false });
  });

  afterEach(() => {
    resetCrewRunRegistryForTests();
    vi.unstubAllGlobals();
  });

  it('requests permission on first start and stores grant', async () => {
    permission = 'default';
    requestPermission.mockImplementation(async () => {
      permission = 'granted';
      return 'granted';
    });
    const granted = await ensureCrewNotificationPermission();
    expect(granted).toBe(true);
    expect(requestPermission).toHaveBeenCalledOnce();
    expect(getProfilePrefs().pushNotifications).toBe(true);
  });

  it('stores false on deny and does not throw', async () => {
    permission = 'default';
    requestPermission.mockImplementation(async () => {
      permission = 'denied';
      return 'denied';
    });
    const granted = await ensureCrewNotificationPermission();
    expect(granted).toBe(false);
    expect(getProfilePrefs().pushNotifications).toBe(false);
  });

  it('does not re-prompt when prefs are already on', async () => {
    permission = 'granted';
    updateProfilePrefs({ pushNotifications: true });
    const granted = await ensureCrewNotificationPermission();
    expect(granted).toBe(true);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('does not re-enable from Start after a prior deny', async () => {
    permission = 'denied';
    const granted = await ensureCrewNotificationPermission();
    expect(granted).toBe(false);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('does not re-enable from Start after the user turned prefs off', async () => {
    permission = 'granted';
    updateProfilePrefs({ pushNotifications: false });
    const granted = await ensureCrewNotificationPermission();
    expect(granted).toBe(false);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('Profile enable keeps false when permission is denied', async () => {
    permission = 'denied';
    const enabled = await setCrewNotificationsEnabled(true);
    expect(enabled).toBe(false);
    expect(getProfilePrefs().pushNotifications).toBe(false);
  });
});

describe('crewNotify i18n', () => {
  const locales: Locale[] = ['en', 'zh-TW', 'zh-CN'];
  const keys = [
    'crewNotify.fallbackName',
    'crewNotify.succeededTitle',
    'crewNotify.succeededBody',
    'crewNotify.failedTitle',
    'crewNotify.failedBody',
    'profile.settings.pushNotificationsHint',
    'profile.settings.pushDenied',
  ];

  it('resolves copy in en / zh-TW / zh-CN', () => {
    for (const locale of locales) {
      for (const key of keys) {
        const value = t(locale, key);
        expect(value).not.toBe(key);
        expect(value.length).toBeGreaterThan(0);
      }
      const hint = t(locale, 'profile.settings.pushNotificationsHint');
      expect(hint.length).toBeGreaterThan(20);
      expect(hint).toMatch(/background|背景|后台/);
      expect(hint).toMatch(/Force-clos|關掉|关闭/);
      expect(hint).toMatch(/timer|計時|计时/);
    }
  });

  it('assembles title/body at call time with the crew name', () => {
    const copy = assembleCrewFinishCopy('zh-TW', 'succeeded', '雪景短片');
    expect(copy.title).toContain('雪景短片');
    expect(copy.title).not.toContain('{name}');
  });
});
