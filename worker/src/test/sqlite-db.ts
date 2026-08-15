import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs, { type Database } from 'sql.js';
import { createSession } from '../auth/session';
import type { Env } from '../env';
import { createMockKv } from './mock-d1';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');

let sqlJsPromise: ReturnType<typeof initSqlJs> | null = null;

async function getSqlJs() {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs({
      locateFile: (file) => join(root, 'node_modules/sql.js/dist', file),
    });
  }
  return sqlJsPromise;
}

export interface TestDatabase extends D1Database {
  sqlite: Database;
  close(): void;
}

function wrapStatement(sqlite: Database, sql: string) {
  let boundParams: unknown[] = [];

  const runSync = (): { success: true; meta: { changes: number } } => {
    sqlite.run(sql, boundParams as never[]);
    return { success: true, meta: { changes: sqlite.getRowsModified() } };
  };

  const statement = {
    bind(...params: unknown[]) {
      boundParams = params;
      return statement;
    },
    async first<T>(): Promise<T | null> {
      const stmt = sqlite.prepare(sql);
      try {
        stmt.bind(boundParams as never[]);
        if (stmt.step()) {
          const row = stmt.getAsObject() as T;
          return row;
        }
        return null;
      } finally {
        stmt.free();
      }
    },
    async all<T>(): Promise<{ results: T[] }> {
      const stmt = sqlite.prepare(sql);
      const results: T[] = [];
      try {
        stmt.bind(boundParams as never[]);
        while (stmt.step()) {
          results.push(stmt.getAsObject() as T);
        }
        return { results };
      } finally {
        stmt.free();
      }
    },
    runSync,
    async run(): Promise<{ success: true; meta: { changes: number } }> {
      return runSync();
    },
  };

  return statement;
}

export async function createTestDatabase(seedUser = true): Promise<TestDatabase> {
  const SQL = await getSqlJs();
  const sqlite = new SQL.Database();
  const migrations = [
    '0001_initial.sql',
    '0002_mvp_seed.sql',
    '0003_task_sync_extensions.sql',
    '0004_admin_catalog.sql',
    '0005_user_crews.sql',
    '0006_chat_sessions.sql',
    '0007_chat_brief_json.sql',
    '0008_planner_attempts.sql',
    '0009_task_failure_checkpoints.sql',
    '0010_chat_run_context.sql',
    '0011_chat_asset_ids.sql',
    '0012_crew_favorites.sql',
    '0013_provider_jobs.sql',
    '0014_provider_jobs_stages.sql',
    '0015_subscription_credit_buckets.sql',
    '0016_stripe_webhook_processing.sql',
    '0017_webhook_claim_lease.sql',
    '0018_user_feedback.sql',
    '0019_planner_attempts_workers_ai.sql',
  ];

  for (const file of migrations) {
    const sql = readFileSync(join(root, 'worker/migrations', file), 'utf8');
    sqlite.exec(sql);
  }

  if (seedUser) {
    const userId = 'test-user-1';
    const now = new Date().toISOString();
    sqlite.run(
      `INSERT INTO users (id, email, display_name, role, status, created_at, updated_at)
       VALUES (?, 'test@example.com', 'Test User', 'user', 'active', ?, ?)`,
      [userId, now, now],
    );
    sqlite.run(
      `INSERT INTO studio_profiles (user_id, locale, timezone, revision, created_at, updated_at)
       VALUES (?, 'en', 'Asia/Hong_Kong', 1, ?, ?)`,
      [userId, now, now],
    );
    sqlite.run(
      `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
       VALUES (?, 500000, 0, 1, ?)`,
      [userId, now],
    );
  }

  const db = {
    sqlite,
    prepare(sql: string) {
      return wrapStatement(sqlite, sql);
    },
    async batch(
      statements: Array<{
        run: () => Promise<{ success: true; meta: { changes: number } }>;
        runSync?: () => { success: true; meta: { changes: number } };
      }>,
    ) {
      // IMMEDIATE + sync statement execution prevents Promise.all interleaving
      // mid-transaction (sql.js is single-threaded but await yields).
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map((statement) =>
          statement.runSync ? statement.runSync() : undefined,
        );
        for (let i = 0; i < statements.length; i += 1) {
          if (!results[i]) {
            results[i] = await statements[i]!.run();
          }
        }
        sqlite.exec('COMMIT');
        return results as Array<{ success: true; meta: { changes: number } }>;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    close() {
      sqlite.close();
    },
  };

  return db as TestDatabase;
}

export function createTestEnv(db: TestDatabase, overrides: Partial<Env> = {}): Env {
  const assets = {
    storage: new Map<string, ArrayBuffer | Uint8Array>(),
    async put(key: string, value: ArrayBuffer | Uint8Array) {
      this.storage.set(key, value);
    },
    async get(key: string) {
      const value = this.storage.get(key);
      if (!value) return null;
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
      const size = bytes.byteLength;
      return {
        body: bytes,
        size,
        async arrayBuffer() {
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        },
      };
    },
  };

  return {
    ENVIRONMENT: 'test',
    PUBLIC_APP_URL: 'http://localhost:5173',
    PUBLIC_API_URL: 'http://localhost:8787',
    TASK_QUEUE_MODE: 'inline',
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:8787/v1/auth/google/callback',
    DB: db,
    KV: createMockKv(),
    ASSETS: assets as unknown as R2Bucket,
    ...overrides,
  };
}

export async function seedAuthSession(db: TestDatabase, env: Env, userId = 'test-user-1') {
  const { token } = await createSession(db, userId, env);
  return {
    cookie: `btai_session=${token}`,
    token,
  };
}
