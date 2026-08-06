import { describe, expect, it } from 'vitest';
import app from '../app';
import {
  evaluateTestSessionEligibility,
  issueTestSession,
  timingSafeEqualString,
} from './test-session';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import type { Env } from '../env';

describe('test-session auth (dev/test only)', () => {
  it('fail-closed in production', () => {
    const result = evaluateTestSessionEligibility({
      ENVIRONMENT: 'production',
      TEST_SESSION_SECRET: 'should-not-matter',
    } as Env);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(404);
  });

  it('requires secret configuration in development', () => {
    const result = evaluateTestSessionEligibility({
      ENVIRONMENT: 'development',
      TEST_SESSION_SECRET: '',
    } as Env);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(503);
  });

  it('timingSafeEqualString rejects mismatched lengths', () => {
    expect(timingSafeEqualString('abc', 'ab')).toBe(false);
    expect(timingSafeEqualString('secret', 'secret')).toBe(true);
  });

  it('POST /v1/auth/test-session issues HttpOnly cookie in test env', async () => {
    const db = await createTestDatabase(true);
    const secret = 'unit-test-session-secret';
    const env = createTestEnv(db, {
      ENVIRONMENT: 'test',
      TEST_SESSION_SECRET: secret,
    });

    const denied = await app.request(
      '/v1/auth/test-session',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Test-Session-Secret': 'wrong' },
        body: '{}',
      },
      env,
    );
    expect(denied.status).toBe(403);

    const ok = await app.request(
      '/v1/auth/test-session',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Test-Session-Secret': secret },
        body: JSON.stringify({ locale: 'zh-TW' }),
      },
      env,
    );
    expect(ok.status).toBe(200);
    const setCookie = ok.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toMatch(/btai_session=/);
    expect(setCookie).toMatch(/HttpOnly/i);

    const body = (await ok.json()) as { data: { user: { email: string } } };
    expect(body.data.user.email).toBe('e2e@btai.test');

    const session = await app.request(
      '/v1/auth/session',
      { headers: { Cookie: setCookie.split(';')[0]! } },
      env,
    );
    expect(session.status).toBe(200);

    db.close();
  });

  it('production env returns 404 even with secret header', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, {
      ENVIRONMENT: 'production',
      TEST_SESSION_SECRET: 'prod-should-ignore',
    });
    const res = await app.request(
      '/v1/auth/test-session',
      {
        method: 'POST',
        headers: { 'X-Test-Session-Secret': 'prod-should-ignore' },
      },
      env,
    );
    expect(res.status).toBe(404);
    db.close();
  });

  it('issueTestSession creates wallet balance', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, { ENVIRONMENT: 'test', TEST_SESSION_SECRET: 'x' });
    const issued = await issueTestSession(env, { credits: 1_500_000 });
    expect(issued.token.length).toBeGreaterThan(10);
    const wallet = await db
      .prepare('SELECT balance_credits FROM wallets WHERE user_id = ?')
      .bind(issued.user.id)
      .first<{ balance_credits: number }>();
    expect(wallet?.balance_credits).toBe(1_500_000);
    db.close();
  });

  it('reuses existing user by email without creating a duplicate identity', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, { ENVIRONMENT: 'test', TEST_SESSION_SECRET: 'x' });
    const now = new Date().toISOString();
    const existingId = 'consumer-user-uuid-1';
    const email = 'consumer@example.com';
    await db
      .prepare(
        `INSERT INTO users (id, email, display_name, avatar_url, role, status, created_at, updated_at)
         VALUES (?, ?, ?, NULL, 'user', 'active', ?, ?)`,
      )
      .bind(existingId, email, 'Consumer', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO studio_profiles (user_id, studio_name, locale, timezone, revision, created_at, updated_at)
         VALUES (?, ?, 'zh-TW', 'UTC', 1, ?, ?)`,
      )
      .bind(existingId, 'Studio', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
         VALUES (?, 50000, 0, 1, ?)`,
      )
      .bind(existingId, now)
      .run();

    const first = await issueTestSession(env, { email });
    expect(first.user.id).toBe(existingId);
    expect(first.user.email).toBe(email);
    const walletAfter = await db
      .prepare('SELECT balance_credits FROM wallets WHERE user_id = ?')
      .bind(existingId)
      .first<{ balance_credits: number }>();
    // Reuse must not silently reset consumer wallet to the E2E default.
    expect(walletAfter?.balance_credits).toBe(50_000);

    const second = await issueTestSession(env, { email });
    expect(second.user.id).toBe(existingId);
    const count = await db
      .prepare('SELECT COUNT(*) AS n FROM users WHERE email = ?')
      .bind(email)
      .first<{ n: number }>();
    expect(count?.n).toBe(1);
    db.close();
  });

  it('rejects invalid email override', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db, { ENVIRONMENT: 'test', TEST_SESSION_SECRET: 'x' });
    await expect(issueTestSession(env, { email: 'not-an-email' })).rejects.toThrow(
      /TEST_SESSION_EMAIL_INVALID/,
    );
    db.close();
  });
});