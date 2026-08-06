import type { Context } from 'hono';
import type { Env } from '../env';
import { getSessionCookieName, getSessionTtlSeconds, isProduction } from './config';
import { generateSessionToken, hashSessionToken } from './crypto';
import type { SessionRecord, SessionUser } from './types';

function toIsoTimestamp(date: Date): string {
  return date.toISOString();
}

export function buildSessionCookie(
  env: Env,
  token: string,
  expiresAt: Date,
): string {
  const parts = [
    `${getSessionCookieName(env)}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${getSessionTtlSeconds(env)}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (isProduction(env)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearedSessionCookie(env: Env): string {
  const parts = [
    `${getSessionCookieName(env)}=`,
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

export function readSessionTokenFromRequest(c: Context, env: Env): string | null {
  const cookieHeader = c.req.header('Cookie');
  if (!cookieHeader) return null;

  const cookieName = getSessionCookieName(env);
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === cookieName) {
      const value = rest.join('=').trim();
      return value || null;
    }
  }
  return null;
}

export async function createSession(
  db: D1Database,
  userId: string,
  env: Env,
): Promise<{ token: string; session: SessionRecord }> {
  const token = generateSessionToken();
  const tokenHash = await hashSessionToken(token);
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + getSessionTtlSeconds(env) * 1000);
  const expiresAtIso = toIsoTimestamp(expiresAt);

  await db
    .prepare(
      `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(sessionId, userId, tokenHash, expiresAtIso, expiresAtIso, expiresAtIso)
    .run();

  return {
    token,
    session: {
      id: sessionId,
      user_id: userId,
      expires_at: expiresAtIso,
    },
  };
}

export async function revokeSession(db: D1Database, sessionId: string): Promise<void> {
  const revokedAt = toIsoTimestamp(new Date());
  await db
    .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
    .bind(revokedAt, sessionId)
    .run();
}

export async function findActiveSessionByToken(
  db: D1Database,
  token: string,
): Promise<{ session: SessionRecord; user: SessionUser } | null> {
  const tokenHash = await hashSessionToken(token);
  const now = toIsoTimestamp(new Date());

  const row = await db
    .prepare(
      `SELECT
         s.id AS session_id,
         s.user_id,
         s.expires_at,
         u.email,
         u.display_name,
         u.avatar_url,
         u.created_at,
         sp.locale
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       INNER JOIN studio_profiles sp ON sp.user_id = u.id
       WHERE s.token_hash = ?
         AND s.revoked_at IS NULL
         AND s.expires_at > ?
         AND u.status = 'active'`,
    )
    .bind(tokenHash, now)
    .first<{
      session_id: string;
      user_id: string;
      expires_at: string;
      email: string;
      display_name: string | null;
      avatar_url: string | null;
      created_at: string;
      locale: SessionUser['locale'];
    }>();

  if (!row) return null;

  await db
    .prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?')
    .bind(now, row.session_id)
    .run();

  return {
    session: {
      id: row.session_id,
      user_id: row.user_id,
      expires_at: row.expires_at,
    },
    user: {
      id: row.user_id,
      email: row.email,
      display_name: row.display_name,
      avatar_url: row.avatar_url,
      locale: row.locale,
      created_at: row.created_at,
    },
  };
}
