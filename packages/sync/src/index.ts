export type SyncLocale = 'en' | 'zh-TW' | 'zh-CN';

export interface BootstrapRecord {
  snapshot: unknown;
  fetched_at: string;
}

export interface SyncMetaRecord {
  cursor: string;
  server_revision: number;
  last_pull_at: string;
}

export interface OutboxRecord {
  client_mutation_id: string;
  entity_type: 'user.preferences.locale';
  payload: { locale: SyncLocale };
  created_at: string;
}

export interface PreferencesRecord {
  locale: SyncLocale;
  revision: number;
  updated_at: string;
}

export interface BtaiSyncDb {
  bootstrap: {
    get(key: 'snapshot'): Promise<BootstrapRecord | undefined>;
    put(record: BootstrapRecord): Promise<void>;
  };
  sync_meta: {
    get(key: 'meta'): Promise<SyncMetaRecord | undefined>;
    put(record: SyncMetaRecord): Promise<void>;
  };
  outbox: {
    getAll(): Promise<OutboxRecord[]>;
    put(record: OutboxRecord): Promise<void>;
    delete(clientMutationId: string): Promise<void>;
  };
  preferences: {
    get(key: 'current'): Promise<PreferencesRecord | undefined>;
    put(record: PreferencesRecord): Promise<void>;
  };
}

const DB_NAME = 'btai-sync';
const DB_VERSION = 1;

export async function openSyncDb(): Promise<BtaiSyncDb> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('bootstrap')) {
        database.createObjectStore('bootstrap', { keyPath: 'key' });
      }
      if (!database.objectStoreNames.contains('sync_meta')) {
        database.createObjectStore('sync_meta', { keyPath: 'key' });
      }
      if (!database.objectStoreNames.contains('outbox')) {
        database.createObjectStore('outbox', { keyPath: 'client_mutation_id' });
      }
      if (!database.objectStoreNames.contains('preferences')) {
        database.createObjectStore('preferences', { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  function store(name: string) {
    return {
      async get<T>(key: string): Promise<T | undefined> {
        return new Promise((resolve, reject) => {
          const tx = db.transaction(name, 'readonly');
          const request = tx.objectStore(name).get(key);
          request.onsuccess = () => resolve((request.result?.value ?? request.result) as T | undefined);
          request.onerror = () => reject(request.error);
        });
      },
      async put<T extends Record<string, unknown>>(key: string, value: T): Promise<void> {
        return new Promise((resolve, reject) => {
          const tx = db.transaction(name, 'readwrite');
          tx.objectStore(name).put({ key, ...value });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      },
      async delete(key: string): Promise<void> {
        return new Promise((resolve, reject) => {
          const tx = db.transaction(name, 'readwrite');
          tx.objectStore(name).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      },
      async getAll<T>(): Promise<T[]> {
        return new Promise((resolve, reject) => {
          const tx = db.transaction(name, 'readonly');
          const request = tx.objectStore(name).getAll();
          request.onsuccess = () =>
            resolve((request.result ?? []).map((entry) => ({ ...entry })) as T[]);
          request.onerror = () => reject(request.error);
        });
      },
    };
  }

  const bootstrapStore = store('bootstrap');
  const syncMetaStore = store('sync_meta');
  const outboxStore = store('outbox');
  const preferencesStore = store('preferences');

  return {
    bootstrap: {
      get: () => bootstrapStore.get<BootstrapRecord>('snapshot'),
      put: (record) => bootstrapStore.put('snapshot', record),
    },
    sync_meta: {
      get: () => syncMetaStore.get<SyncMetaRecord>('meta'),
      put: (record) => syncMetaStore.put('meta', record),
    },
    outbox: {
      getAll: async () => {
        const rows = await outboxStore.getAll<OutboxRecord & { key?: string }>();
        return rows.map(({ key: _key, ...record }) => record);
      },
      put: (record) => outboxStore.put(record.client_mutation_id, record),
      delete: (clientMutationId) => outboxStore.delete(clientMutationId),
    },
    preferences: {
      get: () => preferencesStore.get<PreferencesRecord>('current'),
      put: (record) => preferencesStore.put('current', record),
    },
  };
}

export interface SyncApiClient {
  fetchBootstrap(): Promise<unknown>;
  fetchSyncChanges(cursor: string | null): Promise<{
    changes: Array<{ cursor: string; payload: { locale: SyncLocale }; revision: number }>;
    next_cursor: string;
    has_more: boolean;
  }>;
  postMutations(
    mutations: OutboxRecord[],
    idempotencyKey: string,
  ): Promise<{ results: Array<{ client_mutation_id: string; status: string }> }>;
}

export async function saveBootstrapSnapshot(db: BtaiSyncDb, snapshot: unknown) {
  await db.bootstrap.put({
    snapshot,
    fetched_at: new Date().toISOString(),
  });
}

export async function enqueueLocaleMutation(db: BtaiSyncDb, locale: SyncLocale) {
  const record: OutboxRecord = {
    client_mutation_id: crypto.randomUUID(),
    entity_type: 'user.preferences.locale',
    payload: { locale },
    created_at: new Date().toISOString(),
  };
  await db.outbox.put(record);
  return record;
}

export async function flushOutbox(db: BtaiSyncDb, api: SyncApiClient) {
  const pending = await db.outbox.getAll();
  if (pending.length === 0) return { flushed: 0 };

  const response = await api.postMutations(pending, crypto.randomUUID());
  for (const result of response.results) {
    if (result.status === 'applied' || result.status === 'duplicate') {
      await db.outbox.delete(result.client_mutation_id);
    }
  }
  return { flushed: response.results.length };
}
