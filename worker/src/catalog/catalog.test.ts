import { beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import { CATALOG_VERSION } from './constants';
import { listCrews, listWorkers } from './service';
import type { Env } from '../env';
import { createTestDatabase, seedAuthSession } from '../test/sqlite-db';
import { getDraftCatalog, publishDraft, replaceDraftCatalog } from './store';

describe('catalog service', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeEach(async () => {
    db = await createTestDatabase(true);
  });

  it('returns official workers from seed', async () => {
    const workers = await listWorkers(db, false);
    expect(workers.length).toBeGreaterThanOrEqual(42);
    expect(
      workers.find((worker) => worker.id === 'animator.mid.seedance-2.0-fast')?.executable,
    ).toBe(true);
    expect(workers.find((worker) => worker.id === 'vision_analyst.standard')).toBeUndefined();
  });

  it('filters executable workers', async () => {
    const workers = await listWorkers(db, true);
    expect(workers).toHaveLength(42);
  });

  it('returns official crews with executable filter defaulting to all in service', async () => {
    const crews = await listCrews(db, false);
    expect(crews).toHaveLength(12);
    expect(crews.filter((crew) => crew.executable)).toHaveLength(12);
  });
});

function createCatalogEnv(db: D1Database): Env {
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

async function createSessionCookie(db: D1Database, env: Env, userId = 'test-user-1') {
  const session = await seedAuthSession(db as Awaited<ReturnType<typeof createTestDatabase>>, env, userId);
  return session.token;
}

describe('catalog API routes', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeEach(async () => {
    db = await createTestDatabase(true);
  });

  it('allows unauthenticated catalog reads', async () => {
    const env = createCatalogEnv(db);
    const response = await app.request('/v1/workers', {}, env);
    expect(response.status).toBe(200);
  });

  it('lists only published projected workers without execution internals', async () => {
    const env = createCatalogEnv(db);
    const token = await createSessionCookie(db, env);

    const response = await app.request(
      '/v1/workers',
      { headers: { Cookie: `btai_session=${token}` } },
      env,
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: {
        catalog_version: string;
        workers: Array<{ public_worker_id: string; worker_ref: string; executable: boolean }>;
      };
    };
    expect(body.data.catalog_version).toBe(CATALOG_VERSION);
    expect(body.data.workers.length).toBeGreaterThanOrEqual(31);
    expect(body.data.workers.every((worker) => worker.executable)).toBe(true);
    expect(body.data.workers[0]?.public_worker_id).toMatch(/^wkr_[a-f0-9]{24}$/);
    expect(body.data.workers[0]?.worker_ref).toBe(body.data.workers[0]?.public_worker_id);
    expect(JSON.stringify(body.data)).not.toMatch(
      /seedance|runware|logical_model_id|bindings|abilities|config_schema|base_prompt|rate_card_ids|provider/i,
    );
  });

  it('does not expose draft changes until they are published', async () => {
    const env = createCatalogEnv(db);
    const draft = await getDraftCatalog(db, { environment: env.ENVIRONMENT });
    const worker = draft.payload.workers.find((entry) => entry.display_name === '動畫師');
    expect(worker).toBeDefined();
    worker!.display_name = 'Draft-only animator';
    await replaceDraftCatalog(db, draft.payload, 'admin-1', {
      environment: env.ENVIRONMENT,
    });

    const beforePublish = await app.request('/v1/workers', {}, env);
    expect(beforePublish.status).toBe(200);
    expect(JSON.stringify(await beforePublish.json())).not.toContain('Draft-only animator');

    const published = await publishDraft(db, 'admin-1');
    const afterPublish = await app.request('/v1/workers', {}, env);
    const body = (await afterPublish.json()) as {
      data: { catalog_version: string; workers: Array<{ display_name: string }> };
    };
    expect(afterPublish.status).toBe(200);
    expect(body.data.catalog_version).toBe(published.catalog_version);
    expect(body.data.workers.some((entry) => entry.display_name === 'Draft-only animator')).toBe(
      true,
    );
  });

  it('uses worker references in worker and crew detail routes', async () => {
    const env = createCatalogEnv(db);
    const workersResponse = await app.request('/v1/workers', {}, env);
    const workersBody = (await workersResponse.json()) as {
      data: { workers: Array<{ worker_ref: string }> };
    };
    const workerRef = workersBody.data.workers[0]!.worker_ref;

    const workerResponse = await app.request(`/v1/workers/${workerRef}`, {}, env);
    expect(workerResponse.status).toBe(200);
    expect(JSON.stringify(await workerResponse.json())).not.toMatch(
      /seedance|runware|logical_model_id|bindings|abilities|config_schema|base_prompt|rate_card_ids|provider/i,
    );
    expect((await app.request('/v1/workers/animator.mid.seedance-2.0-fast', {}, env)).status).toBe(
      404,
    );

    const crewResponse = await app.request('/v1/crews/official.structured-pdf-studio', {}, env);
    const crewBody = (await crewResponse.json()) as {
      data: { steps: Array<{ worker_ref: string; worker_id?: string }> };
    };
    expect(crewResponse.status).toBe(200);
    expect(crewBody.data.steps[0]?.worker_ref).toMatch(/^wkr_[a-f0-9]{24}$/);
    expect(crewBody.data.steps[0]).not.toHaveProperty('worker_id');
    expect(JSON.stringify(crewBody.data)).not.toMatch(/seedance|runware|provider/i);

    const snowLive = await app.request('/v1/crews/official.snow-scene-short', {}, env);
    expect(snowLive.status).toBe(200);
  });

  it('fails closed when the published catalog is empty', async () => {
    const env = createCatalogEnv(db);
    const initial = await app.request('/v1/workers', {}, env);
    const initialBody = (await initial.json()) as { data: { catalog_version: string } };
    await db
      .prepare(
        `UPDATE catalog_documents
         SET payload_json = ?
         WHERE lane = 'published'`,
      )
      .bind(
        JSON.stringify({
          catalog_version: initialBody.data.catalog_version,
          workers: [],
          crews: [],
          model_routes: {},
        }),
      )
      .run();

    const response = await app.request('/v1/workers', {}, env);
    expect(response.status).toBe(503);
    expect((await response.json() as { code: string }).code).toBe('CATALOG_UNAVAILABLE');
  });

  it('fails closed when the published catalog is corrupt', async () => {
    const env = createCatalogEnv(db);
    await app.request('/v1/workers', {}, env);
    await db
      .prepare(`UPDATE catalog_documents SET payload_json = '{invalid' WHERE lane = 'published'`)
      .run();

    const response = await app.request('/v1/crews', {}, env);
    expect(response.status).toBe(503);
    expect((await response.json() as { code: string }).code).toBe('CATALOG_UNAVAILABLE');
  });

  it('lists executable crews by default', async () => {
    const env = createCatalogEnv(db);
    const token = await createSessionCookie(db, env);

    const response = await app.request(
      '/v1/crews',
      { headers: { Cookie: `btai_session=${token}` } },
      env,
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { crews: Array<{ id: string; executable: boolean }> };
    };
    expect(body.data.crews).toHaveLength(12);
    expect(body.data.crews.every((crew) => crew.executable)).toBe(true);
    expect(body.data.crews.map((c) => c.id).sort()).toEqual([
      'official.brand-visual-draft',
      'official.document-intelligence',
      'official.idea-to-video-concept',
      'official.mobile-wallpaper-outpaint',
      'official.photo-restyle-size-pack',
      'official.qa-polished-brief-pack',
      'official.research-brief',
      'official.short-video-mux',
      'official.snow-scene-short',
      'official.social-post-pack',
      'official.structured-illustrated-pdf',
      'official.structured-pdf-studio',
    ]);
  });
});
