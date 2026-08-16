import { beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import { opaqueWorkerRef } from '../catalog/projection';
import type { Env } from '../env';
import { createTestDatabase, seedAuthSession } from '../test/sqlite-db';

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

describe('My Crew CRUD API', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: Env;
  let writerRef: string;
  let researcherRef: string;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    env = createEnv(db);
    writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    researcherRef = await opaqueWorkerRef('researcher.junior.deepseek-v4-flash');
  });

  it('requires auth for my-crews list', async () => {
    const response = await app.request('/v1/my-crews', {}, env);
    expect(response.status).toBe(401);
  });

  it('creates a private crew by default with opaque worker_ref steps', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: {
          Cookie: cookie,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Research Remix',
          description: 'demo',
          icon: '📝',
          steps: [
            {
              worker_ref: researcherRef,
              role_label: '研究員',
              prompt: 'Research the topic',
              reads: ['user_input'],
              writes: ['notes'],
            },
          ],
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      data: {
        id: string;
        visibility: string;
        status: string;
        steps: Array<{ worker_ref: string; role_label?: string }>;
      };
    };
    expect(created.data.visibility).toBe('private');
    expect(created.data.status).toBe('draft');
    expect(created.data.steps).toHaveLength(1);
    expect(created.data.steps[0]?.worker_ref).toBe(researcherRef);
    expect(JSON.stringify(created.data)).not.toMatch(/deepseek|gemini|openrouter/i);

    const list = await app.request('/v1/my-crews', { headers: { Cookie: cookie } }, env);
    expect(list.status).toBe(200);
    const listed = (await list.json()) as { data: { crews: Array<{ id: string }> } };
    expect(listed.data.crews.map((c) => c.id)).toContain(created.data.id);
  });

  it('accepts runtime_ready animator worker_ref on create', async () => {
    const cookie = await cookieFor(db, env);
    const animatorRef = await opaqueWorkerRef('animator.mid.seedance-2.0-fast');
    const create = await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Video Crew',
          steps: [
            {
              worker_ref: animatorRef,
              prompt: 'Make short I2V ≤5s 480p',
              reads: ['user_input'],
              writes: ['step_1_output'],
            },
          ],
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const body = (await create.json()) as {
      data: { steps: Array<{ worker_ref: string }> };
    };
    expect(body.data.steps[0]?.worker_ref).toBe(animatorRef);
  });

  it('accepts private My Crew with 文件插圖助手 sheet worker', async () => {
    const cookie = await cookieFor(db, env);
    const assistantRef = await opaqueWorkerRef(
      'doc_image_assistant.junior.flux-1-schnell-sheet',
    );
    const create = await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: '文件插圖助手探測',
          visibility: 'private',
          steps: [
            {
              worker_ref: assistantRef,
              role_label: '文件插圖助手',
              prompt: '為文件產出最多四張插圖',
              reads: ['user_input'],
              writes: ['illus-1.png', 'illus-2.png', 'illus-3.png', 'illus-4.png'],
            },
          ],
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
    const body = (await create.json()) as {
      data: { visibility: string; steps: Array<{ role_label?: string; worker_ref: string }> };
    };
    expect(body.data.visibility).toBe('private');
    expect(body.data.steps[0]?.role_label).toBe('文件插圖助手');
    expect(body.data.steps[0]?.worker_ref).toBe(assistantRef);
    expect(JSON.stringify(body)).not.toMatch(/flux|schnell|@cf\//i);
  });

  it('rejects non-runtime_ready worker_ref on create', async () => {
    const cookie = await cookieFor(db, env);
    // audio_converter is executable but not runtime_ready (needs container).
    const audioConverterRef = await opaqueWorkerRef('audio_converter.utility.local');
    const create = await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Bad Crew',
          steps: [{ worker_ref: audioConverterRef, prompt: 'Convert' }],
        }),
      },
      env,
    );
    expect(create.status).toBe(400);
  });

  it('accepts runtime_ready image_converter worker_ref on create', async () => {
    const cookie = await cookieFor(db, env);
    const imageConverterRef = await opaqueWorkerRef('image_converter.utility.local');
    const create = await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Fit Crew',
          steps: [
            {
              worker_ref: imageConverterRef,
              role_label: '圖片轉檔員',
              prompt: 'Crop to 9:16',
              reads: ['user_input'],
              writes: ['step_1_output'],
              config: { fit_mode: 'cover', aspect_ratio: '9:16', output_format: 'png' },
            },
          ],
        }),
      },
      env,
    );
    expect(create.status).toBe(201);
  });

  it('POST /v1/crews alias creates the same way', async () => {
    const cookie = await cookieFor(db, env);
    const response = await app.request(
      '/v1/crews',
      {
        method: 'POST',
        headers: {
          Cookie: cookie,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title: 'Alias Crew', visibility: 'public' }),
      },
      env,
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { data: { visibility: string; title: string } };
    expect(body.data.visibility).toBe('public');
    expect(body.data.title).toBe('Alias Crew');
  });

  it('updates visibility and steps; other user gets 404', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Private Lab' }),
      },
      env,
    );
    const { data: crew } = (await create.json()) as { data: { id: string } };

    const patch = await app.request(
      `/v1/my-crews/${crew.id}`,
      {
        method: 'PATCH',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visibility: 'public',
          status: 'published',
          steps: [
            {
              worker_ref: writerRef,
              prompt: '寫文案',
              reads: ['user_input'],
              writes: ['copy'],
            },
          ],
        }),
      },
      env,
    );
    expect(patch.status).toBe(200);
    const updated = (await patch.json()) as {
      data: { visibility: string; status: string; step_count: number };
    };
    expect(updated.data.visibility).toBe('public');
    expect(updated.data.status).toBe('published');
    expect(updated.data.step_count).toBe(1);

    const now = new Date().toISOString();
    db.sqlite.run(
      `INSERT INTO users (id, email, display_name, role, status, created_at, updated_at)
       VALUES (?, 'other@example.com', 'Other', 'user', 'active', ?, ?)`,
      ['test-user-2', now, now],
    );
    db.sqlite.run(
      `INSERT INTO studio_profiles (user_id, locale, timezone, revision, created_at, updated_at)
       VALUES (?, 'en', 'Asia/Hong_Kong', 1, ?, ?)`,
      ['test-user-2', now, now],
    );
    db.sqlite.run(
      `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
       VALUES (?, 1000, 0, 1, ?)`,
      ['test-user-2', now],
    );

    const otherCookie = await cookieFor(db, env, 'test-user-2');
    const denied = await app.request(
      `/v1/my-crews/${crew.id}`,
      { headers: { Cookie: otherCookie } },
      env,
    );
    expect(denied.status).toBe(404);

    const deniedPatch = await app.request(
      `/v1/crews/${crew.id}`,
      {
        method: 'PATCH',
        headers: { Cookie: otherCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'hijack' }),
      },
      env,
    );
    expect(deniedPatch.status).toBe(404);
  });

  it('deletes own crew and rejects invalid visibility', async () => {
    const cookie = await cookieFor(db, env);
    const create = await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Temp' }),
      },
      env,
    );
    const { data: crew } = (await create.json()) as { data: { id: string } };

    const bad = await app.request(
      `/v1/my-crews/${crew.id}`,
      {
        method: 'PATCH',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ visibility: 'friends' }),
      },
      env,
    );
    expect(bad.status).toBe(400);

    const del = await app.request(
      `/v1/my-crews/${crew.id}`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env,
    );
    expect(del.status).toBe(200);

    const missing = await app.request(
      `/v1/my-crews/${crew.id}`,
      { headers: { Cookie: cookie } },
      env,
    );
    expect(missing.status).toBe(404);
  });

  it('bootstrap includes my_crews snapshot', async () => {
    const cookie = await cookieFor(db, env);
    await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Boot Crew', visibility: 'private' }),
      },
      env,
    );

    const boot = await app.request('/v1/bootstrap', { headers: { Cookie: cookie } }, env);
    expect(boot.status).toBe(200);
    const body = (await boot.json()) as {
      data: {
        crews: unknown[];
        my_crews: Array<{ title: string; visibility: string }>;
      };
    };
    expect(Array.isArray(body.data.crews)).toBe(true);
    expect(body.data.my_crews.some((c) => c.title === 'Boot Crew')).toBe(true);
    expect(body.data.my_crews.every((c) => c.visibility === 'private' || c.visibility === 'public')).toBe(
      true,
    );
  });

  it('favorites own crew idempotently; other user gets 404; list orders favorites first', async () => {
    const cookie = await cookieFor(db, env);
    const createA = await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Regular Crew' }),
      },
      env,
    );
    const createB = await app.request(
      '/v1/my-crews',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Fav Target' }),
      },
      env,
    );
    const { data: regular } = (await createA.json()) as {
      data: { id: string; is_favorite: boolean; favorited_at: string | null };
    };
    const { data: target } = (await createB.json()) as {
      data: { id: string; is_favorite: boolean; favorited_at: string | null };
    };
    expect(regular.is_favorite).toBe(false);
    expect(regular.favorited_at).toBeNull();
    expect(target.is_favorite).toBe(false);

    const fav1 = await app.request(
      `/v1/my-crews/${target.id}/favorite`,
      { method: 'PUT', headers: { Cookie: cookie } },
      env,
    );
    expect(fav1.status).toBe(200);
    const favBody1 = (await fav1.json()) as {
      data: { is_favorite: boolean; favorited_at: string | null };
    };
    expect(favBody1.data.is_favorite).toBe(true);
    expect(favBody1.data.favorited_at).toBeTruthy();
    const firstFavoritedAt = favBody1.data.favorited_at;

    const fav2 = await app.request(
      `/v1/my-crews/${target.id}/favorite`,
      { method: 'PUT', headers: { Cookie: cookie } },
      env,
    );
    expect(fav2.status).toBe(200);
    const favBody2 = (await fav2.json()) as {
      data: { is_favorite: boolean; favorited_at: string | null };
    };
    expect(favBody2.data.is_favorite).toBe(true);
    expect(favBody2.data.favorited_at).toBe(firstFavoritedAt);

    const list = await app.request('/v1/my-crews', { headers: { Cookie: cookie } }, env);
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as {
      data: { crews: Array<{ id: string; is_favorite: boolean; title: string }> };
    };
    expect(listBody.data.crews[0]?.id).toBe(target.id);
    expect(listBody.data.crews[0]?.is_favorite).toBe(true);
    expect(listBody.data.crews.some((c) => c.id === regular.id && !c.is_favorite)).toBe(true);

    const now = new Date().toISOString();
    db.sqlite.run(
      `INSERT INTO users (id, email, display_name, role, status, created_at, updated_at)
       VALUES (?, 'other2@example.com', 'Other2', 'user', 'active', ?, ?)`,
      ['test-user-3', now, now],
    );
    db.sqlite.run(
      `INSERT INTO studio_profiles (user_id, locale, timezone, revision, created_at, updated_at)
       VALUES (?, 'en', 'Asia/Hong_Kong', 1, ?, ?)`,
      ['test-user-3', now, now],
    );
    db.sqlite.run(
      `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
       VALUES (?, 1000, 0, 1, ?)`,
      ['test-user-3', now],
    );
    const otherCookie = await cookieFor(db, env, 'test-user-3');
    const denied = await app.request(
      `/v1/my-crews/${target.id}/favorite`,
      { method: 'PUT', headers: { Cookie: otherCookie } },
      env,
    );
    expect(denied.status).toBe(404);

    const unfav = await app.request(
      `/v1/my-crews/${target.id}/favorite`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env,
    );
    expect(unfav.status).toBe(200);
    const unfavBody = (await unfav.json()) as {
      data: { is_favorite: boolean; favorited_at: string | null };
    };
    expect(unfavBody.data.is_favorite).toBe(false);
    expect(unfavBody.data.favorited_at).toBeNull();

    const unfav2 = await app.request(
      `/v1/my-crews/${target.id}/favorite`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env,
    );
    expect(unfav2.status).toBe(200);
  });
});
