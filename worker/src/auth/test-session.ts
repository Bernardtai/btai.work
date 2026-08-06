/**
 * Development/test-only session bootstrap for Playwright / local E2E.
 * Fail-closed in production. Never hardcode the shared secret.
 */

import type { Env } from '../env';
import { createSession } from './session';
import { findUserByEmail } from './register';
import type { Locale, SessionUser } from './types';

export const TEST_SESSION_USER_ID = 'e2e-test-user';
export const TEST_SESSION_EMAIL = 'e2e@btai.test';
export const DEFAULT_TEST_CREDITS = 2_000_000;

const TRIAL_POLICY_KEY = 'new_user_signup';

/** Loose email gate for optional consumer identity override (dev/test only). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type TestSessionEligibility =
  | { ok: true }
  | { ok: false; status: 404 | 403 | 503; code: string; message: string };

export function evaluateTestSessionEligibility(env: Env): TestSessionEligibility {
  // Fail-closed: never available in production, even if secret is present.
  if (env.ENVIRONMENT === 'production') {
    return {
      ok: false,
      status: 404,
      code: 'NOT_FOUND',
      message: 'Not found.',
    };
  }

  if (env.ENVIRONMENT !== 'development' && env.ENVIRONMENT !== 'test') {
    return {
      ok: false,
      status: 404,
      code: 'NOT_FOUND',
      message: 'Not found.',
    };
  }

  const secret = env.TEST_SESSION_SECRET?.trim();
  if (!secret) {
    return {
      ok: false,
      status: 503,
      code: 'TEST_SESSION_NOT_CONFIGURED',
      message: 'Test session is not configured.',
    };
  }

  return { ok: true };
}

export function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export function providedTestSessionSecret(headerValue: string | undefined, bodySecret?: string): string {
  const fromHeader = headerValue?.trim() ?? '';
  if (fromHeader) return fromHeader;
  return typeof bodySecret === 'string' ? bodySecret.trim() : '';
}

export function normalizeTestSessionEmail(raw: string | undefined): string | null {
  if (raw == null) return null;
  const email = raw.trim().toLowerCase();
  if (!email) return null;
  if (!EMAIL_RE.test(email) || email.length > 254) {
    throw new Error('TEST_SESSION_EMAIL_INVALID');
  }
  return email;
}

async function setWalletBalance(
  db: D1Database,
  userId: string,
  credits: number,
): Promise<void> {
  await db
    .prepare(
      `UPDATE wallets
       SET balance_credits = ?,
           reserved_credits = 0,
           revision = revision + 1,
           updated_at = ?
       WHERE user_id = ?`,
    )
    .bind(credits, new Date().toISOString(), userId)
    .run();
}

async function ensureDefaultTestUser(
  db: D1Database,
  locale: Locale,
  credits: number,
): Promise<SessionUser> {
  const existing = await db
    .prepare(
      `SELECT
         u.id,
         u.email,
         u.display_name,
         u.avatar_url,
         u.created_at,
         sp.locale
       FROM users u
       INNER JOIN studio_profiles sp ON sp.user_id = u.id
       WHERE u.id = ? OR u.email = ?
       LIMIT 1`,
    )
    .bind(TEST_SESSION_USER_ID, TEST_SESSION_EMAIL)
    .first<{
      id: string;
      email: string;
      display_name: string | null;
      avatar_url: string | null;
      created_at: string;
      locale: Locale;
    }>();

  if (existing) {
    // Keep default E2E wallet topped up for repeatable scripted runs.
    await setWalletBalance(db, existing.id, credits);
    return {
      id: existing.id,
      email: existing.email,
      display_name: existing.display_name,
      avatar_url: existing.avatar_url,
      locale: existing.locale,
      created_at: existing.created_at,
    };
  }

  const now = new Date().toISOString();
  const policy = await db
    .prepare(
      `SELECT id, amount_credits, entry_type
       FROM promotional_credit_policies
       WHERE policy_key = ? AND status = 'active'
       LIMIT 1`,
    )
    .bind(TRIAL_POLICY_KEY)
    .first<{ id: string; amount_credits: number; entry_type: string }>();

  const statements = [
    db
      .prepare(
        `INSERT INTO users (id, email, display_name, avatar_url, role, status, created_at, updated_at)
         VALUES (?, ?, ?, NULL, 'user', 'active', ?, ?)`,
      )
      .bind(TEST_SESSION_USER_ID, TEST_SESSION_EMAIL, 'E2E Test User', now, now),
    db
      .prepare(
        `INSERT INTO studio_profiles (user_id, studio_name, locale, timezone, revision, created_at, updated_at)
         VALUES (?, ?, ?, 'UTC', 1, ?, ?)`,
      )
      .bind(TEST_SESSION_USER_ID, 'E2E Studio', locale, now, now),
    db
      .prepare(
        `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
         VALUES (?, ?, 0, 1, ?)`,
      )
      .bind(TEST_SESSION_USER_ID, credits, now),
  ];

  if (policy) {
    statements.push(
      db
        .prepare(
          `INSERT INTO ledger_entries (
             id, user_id, entry_type, amount_credits, balance_after_credits,
             reference_type, reference_id, metadata_json, created_at
           ) VALUES (?, ?, ?, ?, ?, 'promotional_credit_policy', ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          TEST_SESSION_USER_ID,
          policy.entry_type,
          credits,
          credits,
          policy.id,
          JSON.stringify({ source: 'test_session', policy_key: TRIAL_POLICY_KEY }),
          now,
        ),
    );
  }

  const result = await db.batch(statements);
  if (result.some((entry) => !entry.success)) {
    throw new Error('TEST_SESSION_USER_CREATE_FAILED');
  }

  return {
    id: TEST_SESSION_USER_ID,
    email: TEST_SESSION_EMAIL,
    display_name: 'E2E Test User',
    avatar_url: null,
    locale,
    created_at: now,
  };
}

/**
 * Resolve a consumer (or other) identity by email for local live E2E.
 * Reuses existing users; never creates a second row for the same email.
 * Does not reset wallet unless `credits` is explicitly provided.
 */
async function ensureUserByEmail(
  db: D1Database,
  email: string,
  locale: Locale,
  credits: number | undefined,
): Promise<SessionUser> {
  const existing = await findUserByEmail(db, email);
  if (existing) {
    if (credits != null) {
      await setWalletBalance(db, existing.id, credits);
    }
    return existing;
  }

  const now = new Date().toISOString();
  const userId = crypto.randomUUID();
  const initialCredits = credits ?? DEFAULT_TEST_CREDITS;
  const displayName = email.split('@')[0] || 'Test User';

  const result = await db.batch([
    db
      .prepare(
        `INSERT INTO users (id, email, display_name, avatar_url, role, status, created_at, updated_at)
         VALUES (?, ?, ?, NULL, 'user', 'active', ?, ?)`,
      )
      .bind(userId, email, displayName, now, now),
    db
      .prepare(
        `INSERT INTO studio_profiles (user_id, studio_name, locale, timezone, revision, created_at, updated_at)
         VALUES (?, ?, ?, 'UTC', 1, ?, ?)`,
      )
      .bind(userId, `${displayName} Studio`, locale, now, now),
    db
      .prepare(
        `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
         VALUES (?, ?, 0, 1, ?)`,
      )
      .bind(userId, initialCredits, now),
  ]);
  if (result.some((entry) => !entry.success)) {
    // Race: another request may have created the same email — reuse.
    const raced = await findUserByEmail(db, email);
    if (raced) return raced;
    throw new Error('TEST_SESSION_USER_CREATE_FAILED');
  }

  return {
    id: userId,
    email,
    display_name: displayName,
    avatar_url: null,
    locale,
    created_at: now,
  };
}

export async function issueTestSession(
  env: Env,
  opts: { locale?: Locale; credits?: number; email?: string } = {},
): Promise<{ user: SessionUser; token: string; expires_at: string }> {
  const locale = opts.locale ?? 'zh-TW';
  const email = normalizeTestSessionEmail(opts.email);
  const user = email
    ? await ensureUserByEmail(env.DB, email, locale, opts.credits)
    : await ensureDefaultTestUser(env.DB, locale, opts.credits ?? DEFAULT_TEST_CREDITS);
  const { token, session } = await createSession(env.DB, user.id, env);
  return { user, token, expires_at: session.expires_at };
}
