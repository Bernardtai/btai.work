import type { Env } from '../env';
import { isProduction } from './config';
import { hashPassword, verifyPassword } from './password';
import type { AdminBootstrapResult, AdminUserRecord } from './types';

/**
 * If admin_users is empty and ADMIN_LOGIN / ADMIN_PASS are set, create the first admin.
 * Never logs plaintext password. Production with empty table and missing env → fail_closed.
 */
export async function bootstrapAdminFromEnv(
  db: D1Database,
  env: Env,
): Promise<AdminBootstrapResult> {
  const countRow = await db
    .prepare('SELECT COUNT(*) AS c FROM admin_users')
    .first<{ c: number }>();
  const count = Number(countRow?.c ?? 0);
  if (count > 0) {
    return { status: 'exists' };
  }

  const login = env.ADMIN_LOGIN?.trim();
  const pass = env.ADMIN_PASS;
  if (!login || !pass) {
    if (isProduction(env)) {
      return { status: 'fail_closed' };
    }
    return { status: 'skipped' };
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(pass);

  await db
    .prepare(
      `INSERT INTO admin_users (id, username, password_hash, status, created_at, updated_at)
       VALUES (?, ?, ?, 'active', ?, ?)`,
    )
    .bind(id, login, passwordHash, now, now)
    .run();

  const admin: AdminUserRecord = {
    id,
    username: login,
    status: 'active',
    created_at: now,
  };

  return { status: 'created', admin };
}

export async function loginAdmin(
  db: D1Database,
  username: string,
  password: string,
): Promise<AdminUserRecord | null> {
  const row = await db
    .prepare(
      `SELECT id, username, password_hash, status, created_at
       FROM admin_users
       WHERE username = ?
       LIMIT 1`,
    )
    .bind(username.trim())
    .first<{
      id: string;
      username: string;
      password_hash: string;
      status: AdminUserRecord['status'];
      created_at: string;
    }>();

  if (!row || row.status !== 'active') return null;

  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) return null;

  return {
    id: row.id,
    username: row.username,
    status: row.status,
    created_at: row.created_at,
  };
}

export async function listAdminUsers(db: D1Database): Promise<AdminUserRecord[]> {
  const result = await db
    .prepare(
      `SELECT id, username, status, created_at
       FROM admin_users
       ORDER BY created_at ASC`,
    )
    .all<AdminUserRecord>();
  return result.results ?? [];
}
