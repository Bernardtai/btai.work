export type CrewRunRecord = {
  taskId: string;
  url: string;
  crewTitle?: string;
};

type PersistedRegistry = {
  runs: CrewRunRecord[];
  notified: string[];
};

const STORAGE_KEY = 'btai_crew_run_registry';
const MAX_NOTIFIED = 200;

const listeners = new Set<() => void>();
let inflight = new Map<string, CrewRunRecord>();
let notified = new Set<string>();
let snapshot: CrewRunRecord[] = [];
let hydrated = false;

function readStorage(): string | null {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

function writeStorage(raw: string): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, raw);
  } catch {
    // Ignore quota / private-mode failures; in-memory state still works.
  }
}

function rebuildSnapshot(): void {
  snapshot = Array.from(inflight.values());
}

function persist(): void {
  const payload: PersistedRegistry = {
    runs: snapshot,
    notified: Array.from(notified).slice(-MAX_NOTIFIED),
  };
  writeStorage(JSON.stringify(payload));
}

function notifyListeners(): void {
  rebuildSnapshot();
  persist();
  listeners.forEach((listener) => listener());
}

function parseRecord(value: unknown): CrewRunRecord | null {
  if (!value || typeof value !== 'object') return null;
  const rec = value as { taskId?: unknown; url?: unknown; crewTitle?: unknown };
  if (typeof rec.taskId !== 'string' || !rec.taskId.trim()) return null;
  if (typeof rec.url !== 'string' || !rec.url.trim()) return null;
  return {
    taskId: rec.taskId,
    url: rec.url,
    crewTitle: typeof rec.crewTitle === 'string' && rec.crewTitle.trim() ? rec.crewTitle : undefined,
  };
}

function ensureHydrated(): void {
  if (hydrated) return;
  hydrated = true;
  inflight = new Map();
  notified = new Set();
  const raw = readStorage();
  if (!raw) {
    rebuildSnapshot();
    return;
  }
  try {
    const parsed = JSON.parse(raw) as PersistedRegistry;
    const runs = Array.isArray(parsed.runs) ? parsed.runs : [];
    for (const item of runs) {
      const rec = parseRecord(item);
      if (rec) inflight.set(rec.taskId, rec);
    }
    const ids = Array.isArray(parsed.notified) ? parsed.notified : [];
    for (const id of ids) {
      if (typeof id === 'string' && id.trim()) notified.add(id);
    }
  } catch {
    inflight = new Map();
    notified = new Set();
  }
  rebuildSnapshot();
}

export function subscribe(listener: () => void): () => void {
  ensureHydrated();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getTrackedRuns(): CrewRunRecord[] {
  ensureHydrated();
  return snapshot;
}

export function track(entry: { taskId: string; url: string; crewTitle?: string }): void {
  ensureHydrated();
  const taskId = entry.taskId.trim();
  const url = entry.url.trim();
  if (!taskId || !url) return;
  inflight.set(taskId, {
    taskId,
    url,
    crewTitle: entry.crewTitle?.trim() || undefined,
  });
  notifyListeners();
}

export function untrack(taskId: string): void {
  ensureHydrated();
  if (!inflight.delete(taskId)) return;
  notifyListeners();
}

export function hasNotified(taskId: string): boolean {
  ensureHydrated();
  return notified.has(taskId);
}

/** First caller wins. Marks the task so Chat UI poll + Watcher cannot double-notify. */
export function claimNotification(taskId: string): boolean {
  ensureHydrated();
  if (notified.has(taskId)) return false;
  notified.add(taskId);
  persist();
  return true;
}

/** Test helper: drop in-memory state and re-read localStorage on next access. */
export function resetCrewRunRegistryForTests(): void {
  inflight = new Map();
  notified = new Set();
  snapshot = [];
  hydrated = false;
  listeners.clear();
}
