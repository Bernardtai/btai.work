import { beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import { CATALOG_VERSION } from '../catalog/constants';
import {
  getDraftCatalog,
  getPublishedCatalog,
  publishDraft,
  replaceDraftCatalog,
} from '../catalog/store';
import type { Env } from '../env';
import { createTestDatabase, seedAuthSession } from '../test/sqlite-db';
import { applySyncMutations, buildBootstrap } from './service';

describe('sync service', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeEach(async () => {
    db = await createTestDatabase(true);
  });

  it('builds bootstrap snapshot from published catalog version', async () => {
    const published = await getPublishedCatalog(db, { environment: 'test' });
    const snapshot = await buildBootstrap(
      db,
      {
        id: 'test-user-1',
        email: 'test@example.com',
        display_name: 'Test User',
        avatar_url: null,
        locale: 'en',
        created_at: new Date().toISOString(),
      },
      'test',
    );

    expect(snapshot.wallet.available_credits).toBe(500_000);
    expect(snapshot.catalog_version).toBe(published.catalog_version);
    expect(snapshot.catalog_version).toBe(CATALOG_VERSION);
    expect(snapshot.crews).toHaveLength(12);
    expect(snapshot.crews.every((crew) => crew.executable)).toBe(true);
    expect(snapshot.crews.some((crew) => crew.id === 'official.snow-scene-short')).toBe(true);
    // Proposal list estimate is null in seed (R-card Quote is pricing truth) — omit invented ceilings.
    expect(
      snapshot.crews.find((crew) => crew.id === 'official.structured-pdf-studio')
        ?.estimated_credits_min,
    ).toBeUndefined();
    expect(JSON.stringify(snapshot.crews)).not.toMatch(
      /seedance|runware|logical_model_id|bindings|abilities|config_schema|base_prompt|rate_card_ids|provider|estimated_credits_standard/i,
    );
  });

  it('keeps bootstrap catalog_version aligned with published row after publish', async () => {
    const draft = await getDraftCatalog(db, { environment: 'test' });
    const proposal = draft.payload.crews.find(
      (crew) => crew.id === 'official.structured-pdf-studio',
    );
    expect(proposal).toBeDefined();
    proposal!.title = 'Published proposal title';
    await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
    const published = await publishDraft(db, 'admin-1');

    const snapshot = await buildBootstrap(
      db,
      {
        id: 'test-user-1',
        email: 'test@example.com',
        display_name: 'Test User',
        avatar_url: null,
        locale: 'en',
        created_at: new Date().toISOString(),
      },
      'test',
    );

    expect(snapshot.catalog_version).toBe(published.catalog_version);
    expect(snapshot.catalog_version).not.toBe(CATALOG_VERSION);
    expect(snapshot.crews.some((crew) => crew.title === 'Published proposal title')).toBe(true);
  });

  it('does not expose draft-only crew changes in bootstrap', async () => {
    const draft = await getDraftCatalog(db, { environment: 'test' });
    const proposal = draft.payload.crews.find(
      (crew) => crew.id === 'official.structured-pdf-studio',
    );
    expect(proposal).toBeDefined();
    proposal!.title = 'Draft-only proposal';
    await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });

    const snapshot = await buildBootstrap(
      db,
      {
        id: 'test-user-1',
        email: 'test@example.com',
        display_name: 'Test User',
        avatar_url: null,
        locale: 'en',
        created_at: new Date().toISOString(),
      },
      'test',
    );

    expect(JSON.stringify(snapshot.crews)).not.toContain('Draft-only proposal');
    expect(snapshot.catalog_version).toBe(CATALOG_VERSION);
  });

  it('applies locale mutation idempotently', async () => {
    const mutation = {
      client_mutation_id: 'client-mutation-1',
      entity_type: 'user.preferences.locale' as const,
      payload: { locale: 'zh-TW' as const },
    };

    const first = await applySyncMutations(db, 'test-user-1', [mutation]);
    const second = await applySyncMutations(db, 'test-user-1', [mutation]);

    expect(first[0]?.status).toBe('applied');
    expect(second[0]?.status).toBe('duplicate');
  });
});

function createSyncEnv(db: D1Database): Env {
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

describe('bootstrap API route', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeEach(async () => {
    db = await createTestDatabase(true);
  });

  it('returns the same catalog_version as GET /crews', async () => {
    const env = createSyncEnv(db);
    const session = await seedAuthSession(db, env, 'test-user-1');
    const headers = { Cookie: `btai_session=${session.token}` };

    const bootstrap = await app.request('/v1/bootstrap', { headers }, env);
    const crews = await app.request('/v1/crews', { headers }, env);

    expect(bootstrap.status).toBe(200);
    expect(crews.status).toBe(200);

    const bootstrapBody = (await bootstrap.json()) as {
      data: { catalog_version: string; crews: Array<{ id: string }> };
    };
    const crewsBody = (await crews.json()) as {
      data: { catalog_version: string; crews: Array<{ id: string }> };
    };

    expect(bootstrapBody.data.catalog_version).toBe(crewsBody.data.catalog_version);
    expect(bootstrapBody.data.crews.map((crew) => crew.id).sort()).toEqual(
      crewsBody.data.crews.map((crew) => crew.id).sort(),
    );
  });

  it('fails closed when published catalog is empty', async () => {
    const env = createSyncEnv(db);
    const session = await seedAuthSession(db, env, 'test-user-1');
    await app.request('/v1/crews', {}, env);
    await db
      .prepare(
        `UPDATE catalog_documents
         SET payload_json = ?
         WHERE lane = 'published'`,
      )
      .bind(
        JSON.stringify({
          catalog_version: CATALOG_VERSION,
          workers: [],
          crews: [],
          model_routes: {},
        }),
      )
      .run();

    const response = await app.request(
      '/v1/bootstrap',
      { headers: { Cookie: `btai_session=${session.token}` } },
      env,
    );
    expect(response.status).toBe(503);
    expect((await response.json() as { code: string }).code).toBe('CATALOG_UNAVAILABLE');
  });
});
