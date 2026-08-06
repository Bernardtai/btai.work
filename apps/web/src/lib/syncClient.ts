import {
  enqueueLocaleMutation,
  flushOutbox,
  openSyncDb,
  saveBootstrapSnapshot,
  type BtaiSyncDb,
  type SyncApiClient,
  type SyncLocale,
} from '@btai/sync';
import { api } from './api';

let dbPromise: Promise<BtaiSyncDb> | null = null;

export function getSyncDb(): Promise<BtaiSyncDb> {
  if (!dbPromise) {
    dbPromise = openSyncDb();
  }
  return dbPromise;
}

export const syncApiClient: SyncApiClient = {
  async fetchBootstrap() {
    return api.getBootstrap();
  },

  async fetchSyncChanges(cursor) {
    const path = cursor
      ? `/sync/changes?cursor=${encodeURIComponent(cursor)}`
      : '/sync/changes';
    return apiFetchSyncChanges(path);
  },

  async postMutations(mutations, idempotencyKey) {
    const response = await api.postSyncMutations(
      mutations.map((mutation) => ({
        client_mutation_id: mutation.client_mutation_id,
        entity_type: mutation.entity_type,
        payload: mutation.payload,
      })),
      idempotencyKey,
    );
    return response;
  },
};

async function apiFetchSyncChanges(path: string) {
  const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8787/v1';
  const response = await fetch(`${API_BASE}${path}`, { credentials: 'include' });
  const body = (await response.json()) as {
    data: {
      changes: Array<{ cursor: string; payload: { locale: SyncLocale }; revision: number }>;
      next_cursor: string;
      has_more: boolean;
    };
  };
  return body.data;
}

export async function persistBootstrap(snapshot: unknown) {
  const db = await getSyncDb();
  await saveBootstrapSnapshot(db, snapshot);
}

export async function syncLocaleToServer(locale: SyncLocale, baseRevision?: number) {
  const db = await getSyncDb();
  await enqueueLocaleMutation(db, locale);

  try {
    await flushOutbox(db, syncApiClient);
  } catch {
    await api.patchPreferences(locale).catch(() => undefined);
  }

  await db.preferences.put({
    locale,
    revision: baseRevision ?? 1,
    updated_at: new Date().toISOString(),
  });
}
