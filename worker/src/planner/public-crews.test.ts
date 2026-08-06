import { beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import type { Env } from '../env';
import { createTestDatabase, seedAuthSession } from '../test/sqlite-db';
import { listPublicCrews } from './public-crews';

function createEnv(db: D1Database): Env {
  return {
    ENVIRONMENT: 'test',
    PUBLIC_APP_URL: 'http://localhost:5173',
    PUBLIC_API_URL: 'http://localhost:8787',
    TASK_QUEUE_MODE: 'inline',
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:8787/v1/auth/google/callback',
    AUTH_COOKIE_NAME: 'btai_session',
    AUTH_SESSION_TTL_SECONDS: '604800',
    DB: db,
    KV: {
      async get() {
        return null;
      },
      async put() {},
      async delete() {},
    } as KVNamespace,
    ASSETS: {} as R2Bucket,
  };
}

async function cookieFor(
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  env: Env,
  userId = 'test-user-1',
) {
  const session = await seedAuthSession(db, env, userId);
  return `${env.AUTH_COOKIE_NAME}=${session.token}`;
}

describe('listPublicCrews (A2)', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: Env;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    env = createEnv(db);
  });

  it('includes official published and user public; excludes private', async () => {
    const cookie = await cookieFor(db, env);

    await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Public Montage',
          description: 'My public edit',
          visibility: 'public',
        }),
      },
      env,
    );
    await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Secret Draft',
          visibility: 'private',
        }),
      },
      env,
    );

    const crews = await listPublicCrews(db, 'test-user-1', { environment: 'test' });
    const titles = crews.map((c) => c.title);

    expect(crews.some((c) => c.id === 'official.snow-scene-short')).toBe(true);
    expect(crews.some((c) => c.id === 'official.structured-pdf-studio')).toBe(true);
    const publicMine = crews.find((c) => c.title === 'Public Montage');
    expect(publicMine?.source).toBe('user_public');
    expect(publicMine?.is_mine).toBe(true);
    expect(titles).not.toContain('Secret Draft');
    expect(JSON.stringify(crews)).not.toMatch(/deepseek|gemini|openrouter|seedance|runware/i);

    const http = await app.request('/v1/public-crews', { headers: { Cookie: cookie } }, env);
    expect(http.status).toBe(200);
    const body = (await http.json()) as {
      data: { crews: Array<{ id: string; title: string }> };
    };
    expect(body.data.crews.some((c) => c.title === 'Public Montage')).toBe(true);
    expect(body.data.crews.every((c) => c.title !== 'Secret Draft')).toBe(true);
  });

  it('includes other users public crews but never private', async () => {
    const cookieA = await cookieFor(db, env, 'test-user-1');

    const now = new Date().toISOString();
    db.sqlite.run(
      `INSERT INTO users (id, email, display_name, role, status, created_at, updated_at)
       VALUES ('test-user-2', 'other@example.com', 'Other', 'user', 'active', ?, ?)`,
      [now, now],
    );
    db.sqlite.run(
      `INSERT INTO studio_profiles (user_id, locale, timezone, revision, created_at, updated_at)
       VALUES ('test-user-2', 'en', 'Asia/Hong_Kong', 1, ?, ?)`,
      [now, now],
    );
    db.sqlite.run(
      `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
       VALUES ('test-user-2', 1000, 0, 1, ?)`,
      [now],
    );

    const cookieB = await cookieFor(db, env, 'test-user-2');

    const createdPublic = await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookieB, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'B Public', visibility: 'public' }),
      },
      env,
    );
    expect(createdPublic.status).toBe(201);
    await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookieB, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'B Private', visibility: 'private' }),
      },
      env,
    );

    const forA = await listPublicCrews(db, 'test-user-1', { environment: 'test' });
    const bPublic = forA.find((c) => c.title === 'B Public');
    expect(bPublic).toBeTruthy();
    expect(bPublic?.is_mine).toBe(false);
    expect(forA.every((c) => c.title !== 'B Private')).toBe(true);

    const http = await app.request('/v1/public-crews', { headers: { Cookie: cookieA } }, env);
    const body = (await http.json()) as { data: { crews: Array<{ title: string; is_mine?: boolean }> } };
    expect(body.data.crews.some((c) => c.title === 'B Public' && c.is_mine === false)).toBe(true);
    expect(body.data.crews.every((c) => c.title !== 'B Private')).toBe(true);
  });
});
