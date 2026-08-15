import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();

function installLocalStorage() {
  store.clear();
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
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('window', { localStorage });
}

describe('crewRunRegistry', () => {
  beforeEach(() => {
    installLocalStorage();
  });

  afterEach(async () => {
    const { resetCrewRunRegistryForTests } = await import('./crewRunRegistry');
    resetCrewRunRegistryForTests();
    vi.unstubAllGlobals();
  });

  it('tracks and untracks a run', async () => {
    const { track, untrack, getTrackedRuns, resetCrewRunRegistryForTests } =
      await import('./crewRunRegistry');
    resetCrewRunRegistryForTests();
    track({ taskId: 'task_1', url: '/app/chats/sess_1', crewTitle: 'Snow' });
    expect(getTrackedRuns()).toEqual([
      { taskId: 'task_1', url: '/app/chats/sess_1', crewTitle: 'Snow' },
    ]);
    untrack('task_1');
    expect(getTrackedRuns()).toEqual([]);
  });

  it('persists and resumes after reload', async () => {
    const registry = await import('./crewRunRegistry');
    registry.resetCrewRunRegistryForTests();
    registry.track({ taskId: 'task_2', url: '/tasks/task_2' });
    registry.claimNotification('already');
    registry.resetCrewRunRegistryForTests();
    expect(registry.getTrackedRuns()).toEqual([{ taskId: 'task_2', url: '/tasks/task_2' }]);
    expect(registry.hasNotified('already')).toBe(true);
  });

  it('notifies subscribers when the set changes', async () => {
    const { track, untrack, subscribe, resetCrewRunRegistryForTests } =
      await import('./crewRunRegistry');
    resetCrewRunRegistryForTests();
    const listener = vi.fn();
    const stop = subscribe(listener);
    track({ taskId: 'task_3', url: '/tasks/task_3' });
    untrack('task_3');
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it('claimNotification is first-writer-wins', async () => {
    const { claimNotification, hasNotified, resetCrewRunRegistryForTests } =
      await import('./crewRunRegistry');
    resetCrewRunRegistryForTests();
    expect(claimNotification('task_4')).toBe(true);
    expect(claimNotification('task_4')).toBe(false);
    expect(hasNotified('task_4')).toBe(true);
  });

  it('keeps notified ids after untrack so hydrate cannot double-notify', async () => {
    const registry = await import('./crewRunRegistry');
    registry.resetCrewRunRegistryForTests();
    registry.track({ taskId: 'task_5', url: '/tasks/task_5' });
    expect(registry.claimNotification('task_5')).toBe(true);
    registry.untrack('task_5');
    registry.resetCrewRunRegistryForTests();
    expect(registry.getTrackedRuns()).toEqual([]);
    expect(registry.hasNotified('task_5')).toBe(true);
    expect(registry.claimNotification('task_5')).toBe(false);
  });
});
