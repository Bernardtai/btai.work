import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import type { Env } from '../env';
import { createTestDatabase, seedAuthSession, type TestDatabase } from '../test/sqlite-db';
import { createTestEnv } from '../test/sqlite-db';

describe('User feedback API (P0-C)', () => {
  let db: TestDatabase;
  let env: Env;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    env = createTestEnv(db);
  });

  afterEach(() => db.close());

  it('requires auth', async () => {
    const res = await app.request(
      '/v1/feedback',
      { method: 'POST', body: JSON.stringify({}) },
      env,
    );
    expect(res.status).toBe(401);
  });

  it('creates a feedback record scoped to the user', async () => {
    const { cookie } = await seedAuthSession(db, env);
    const res = await app.request(
      '/v1/feedback',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          scope: 'task',
          scope_id: 'task_123',
          sentiment: 'negative',
          tags: ['wrong_deliverable', 'geo_blocked'],
          comment: '產出同我要求唔同',
        }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { id: string; user_id: string } };
    expect(body.data.id).toBeTruthy();
    expect(body.data.user_id).toBe('test-user-1');
  });

  it('rejects invalid sentiment with 400', async () => {
    const { cookie } = await seedAuthSession(db, env);
    const res = await app.request(
      '/v1/feedback',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ scope: 'task', scope_id: 't', sentiment: 'angry' }),
      },
      env,
    );
    expect(res.status).toBe(400);
  });

  it('lists only the caller own feedback', async () => {
    const { cookie } = await seedAuthSession(db, env);
    await app.request(
      '/v1/feedback',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ scope: 'chat', scope_id: 'chat_a', sentiment: 'positive' }),
      },
      env,
    );
    const res = await app.request('/v1/feedback', { headers: { cookie } }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { feedback: Array<{ scope_id: string }> } };
    expect(body.data.feedback).toHaveLength(1);
    expect(body.data.feedback[0]!.scope_id).toBe('chat_a');
  });
});
