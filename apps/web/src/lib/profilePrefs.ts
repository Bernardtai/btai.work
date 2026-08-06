import { useSyncExternalStore } from 'react';

export type ProfileCurrency = 'USD' | 'TWD' | 'CNY';

export type ProfilePrefs = {
  displayName?: string;
  bio?: string;
  avatarUrl?: string;
  avatarSeed?: string;
  currency?: ProfileCurrency;
  pushNotifications?: boolean;
};

const STORAGE_KEY = 'btai_profile_prefs';

const listeners = new Set<() => void>();
let cachedSnapshot: ProfilePrefs = {};

function readPrefs(): ProfilePrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ProfilePrefs;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function rebuildSnapshot(): void {
  cachedSnapshot = readPrefs();
}

function notifyListeners(): void {
  rebuildSnapshot();
  listeners.forEach((listener) => listener());
}

rebuildSnapshot();

export function subscribeProfilePrefs(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getProfilePrefs(): ProfilePrefs {
  return cachedSnapshot;
}

export function updateProfilePrefs(patch: Partial<ProfilePrefs>): ProfilePrefs {
  const next = { ...readPrefs(), ...patch };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  notifyListeners();
  return next;
}

export function useProfilePrefs(): ProfilePrefs {
  return useSyncExternalStore(subscribeProfilePrefs, getProfilePrefs, getProfilePrefs);
}
