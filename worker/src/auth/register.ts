import type { Env } from '../env';
import type { GoogleUserInfo, Locale, SessionUser } from './types';

const TRIAL_POLICY_KEY = 'new_user_signup';

interface TrialPolicyRow {
  id: string;
  amount_credits: number;
  entry_type: string;
}

export async function findUserByEmail(
  db: D1Database,
  email: string,
): Promise<SessionUser | null> {
  const row = await db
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
       WHERE u.email = ?
         AND u.status = 'active'`,
    )
    .bind(email)
    .first<{
      id: string;
      email: string;
      display_name: string | null;
      avatar_url: string | null;
      created_at: string;
      locale: Locale;
    }>();

  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    locale: row.locale,
    created_at: row.created_at,
  };
}

export async function registerGoogleUser(
  db: D1Database,
  googleUser: GoogleUserInfo,
  locale: Locale,
): Promise<SessionUser> {
  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const displayName = googleUser.name?.trim() || null;
  const avatarUrl = googleUser.picture?.trim() || null;

  const policy = await db
    .prepare(
      `SELECT id, amount_credits, entry_type
       FROM promotional_credit_policies
       WHERE policy_key = ? AND status = 'active'
       LIMIT 1`,
    )
    .bind(TRIAL_POLICY_KEY)
    .first<TrialPolicyRow>();

  if (!policy) {
    throw new Error('TRIAL_POLICY_NOT_FOUND');
  }

  const statements = [
    db
      .prepare(
        `INSERT INTO users (id, email, display_name, avatar_url, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?)`,
      )
      .bind(userId, googleUser.email, displayName, avatarUrl, now, now),
    db
      .prepare(
        `INSERT INTO studio_profiles (user_id, studio_name, locale, timezone, revision, created_at, updated_at)
         VALUES (?, ?, ?, 'Asia/Hong_Kong', 1, ?, ?)`,
      )
      .bind(userId, displayName, locale, now, now),
    db
      .prepare(
        `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
         VALUES (?, ?, 0, 1, ?)`,
      )
      .bind(userId, policy.amount_credits, now),
    db
      .prepare(
        `INSERT INTO ledger_entries (
           id, user_id, entry_type, amount_credits, balance_after_credits,
           reference_type, reference_id, metadata_json, created_at
         ) VALUES (?, ?, ?, ?, ?, 'promotional_credit_policy', ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        userId,
        policy.entry_type,
        policy.amount_credits,
        policy.amount_credits,
        policy.id,
        JSON.stringify({ policy_key: TRIAL_POLICY_KEY }),
        now,
      ),
  ];

  const result = await db.batch(statements);
  if (result.some((entry) => !entry.success)) {
    throw new Error('USER_REGISTRATION_FAILED');
  }

  return {
    id: userId,
    email: googleUser.email,
    display_name: displayName,
    avatar_url: avatarUrl,
    locale,
    created_at: now,
  };
}

export async function findOrCreateGoogleUser(
  db: D1Database,
  googleUser: GoogleUserInfo,
  locale: Locale,
): Promise<{ user: SessionUser; isNewUser: boolean }> {
  const existing = await findUserByEmail(db, googleUser.email);
  if (existing) {
    return { user: existing, isNewUser: false };
  }

  const user = await registerGoogleUser(db, googleUser, locale);
  return { user, isNewUser: true };
}
