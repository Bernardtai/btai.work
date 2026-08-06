import type { Context } from 'hono';
import type { Env } from '../env';
import { generateSessionToken, hashSessionToken } from '../auth/crypto';
import {
  getAdminCookieName,
  getAdminSessionTtlSeconds,
  isProduction,
} from './config';
import type { AdminSessionRecord, AdminUserRecord } from './types';

function toIsoTimestamp(date: Date): string {
  return date.toISOString();
}

export function buildAdminSessionCookie(
  env: Env,
  token: string,
  expiresAt: Date,
): string {
  const parts = [
    `${getAdminCookieName(env)}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${getAdminSessionTtlSeconds(env)}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (isProduction(env)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearedAdminSessionCookie(env: Env): string {
  const parts = [
    `${getAdminCookieName(env)}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (isProduction(env)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function readAdminSessionTokenFromRequest(
  c: Context,
  env: Env,
): string | null {
  const cookieHeader = c.req.header('Cookie');
  if (!cookieHeader) return null;

  const cookieName = getAdminCookieName(env);
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === cookieName) {
      const value = rest.join('=').trim();
      return value || null;
    }
  }
  return null;
}

export async function createAdminSession(
  db: D1Database,
  adminUserId: string,
  env: Env,
): Promise<{ token: string; session: AdminSessionRecord }> {
  const token = generateSessionToken();
  const tokenHash = await hashSessionToken(token);
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + getAdminSessionTtlSeconds(env) * 1000);
  const expiresAtIso = toIsoTimestamp(expiresAt);

  await db
    .prepare(
      `INSERT INTO admin_sessions (id, admin_user_id, token_hash, expires_at, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(sessionId, adminUserId, tokenHash, expiresAtIso, expiresAtIso, expiresAtIso)
    .run();

  return {
    token,
    session: {
      id: sessionId,
      admin_user_id: adminUserId,
      expires_at: expiresAtIso,
    },
  };
}

export async function revokeAdminSession(
  db: D1Database,
  sessionId: string,
): Promise<void> {
  const revokedAt = toIsoTimestamp(new Date());
  await db
    .prepare(
      'UPDATE admin_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
    )
    .bind(revokedAt, sessionId)
    .run();
}

export async function findActiveAdminSessionByToken(
  db: D1Database,
  token: string,
): Promise<{ session: AdminSessionRecord; admin: AdminUserRecord } | null> {
  const tokenHash = await hashSessionToken(token);
  const now = toIsoTimestamp(new Date());

  const row = await db
    .prepare(
      `SELECT
         s.id AS session_id,
         s.admin_user_id,
         s.expires_at,
         u.username,
         u.status,
         u.created_at
       FROM admin_sessions s
       INNER JOIN admin_users u ON u.id = s.admin_user_id
       WHERE s.token_hash = ?
         AND s.revoked_at IS NULL
         AND s.expires_at > ?
         AND u.status = 'active'`,
    )
    .bind(tokenHash, now)
    .first<{
      session_id: string;
      admin_user_id: string;
      expires_at: string;
      username: string;
      status: AdminUserRecord['status'];
      created_at: string;
    }>();

  if (!row) return null;

  await db
    .prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE id = ?')
    .bind(now, row.session_id)
    .run();

  return {
    session: {
      id: row.session_id,
      admin_user_id: row.admin_user_id,
      expires_at: row.expires_at,
    },
    admin: {
      id: row.admin_user_id,
      username: row.username,
      status: row.status,
      created_at: row.created_at,
    },
  };
}
