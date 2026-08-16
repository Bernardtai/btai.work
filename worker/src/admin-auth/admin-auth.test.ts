import { beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import type { Env } from '../env';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { bootstrapAdminFromEnv, loginAdmin } from './service';
import { hashPassword, verifyPassword } from './password';

describe('admin password hashing', () => {
  it('hashes and verifies without storing plaintext', async () => {
    const hash = await hashPassword('secret-pass');
    expect(hash).not.toContain('secret-pass');
    expect(await verifyPassword('secret-pass', hash)).toBe(true);
    expect(await verifyPassword('wrong', hash)).toBe(false);
  });
});

describe('admin bootstrap + login', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: Env;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    env = createTestEnv(db, {
      ADMIN_LOGIN: 'ops',
      ADMIN_PASS: 'ops-secret',
    });
  });

  it('creates first admin from env when table is empty', async () => {
    const result = await bootstrapAdminFromEnv(db, env);
    expect(result.status).toBe('created');
    if (result.status !== 'created') return;
    expect(result.admin.username).toBe('ops');

    const again = await bootstrapAdminFromEnv(db, env);
    expect(again.status).toBe('exists');
  });

  it('logs in with username/password', async () => {
    await bootstrapAdminFromEnv(db, env);
    const admin = await loginAdmin(db, 'ops', 'ops-secret');
    expect(admin?.username).toBe('ops');
    expect(await loginAdmin(db, 'ops', 'nope')).toBeNull();
  });

  it('fail_closed in production when env missing', async () => {
    const prodEnv = createTestEnv(db, {
      ENVIRONMENT: 'production',
      ADMIN_LOGIN: undefined,
      ADMIN_PASS: undefined,
    });
    const result = await bootstrapAdminFromEnv(db, prodEnv);
    expect(result.status).toBe('fail_closed');
  });
});

describe('admin session API', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: Env;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    env = createTestEnv(db, {
      ADMIN_LOGIN: 'ops',
      ADMIN_PASS: 'ops-secret',
      PUBLIC_ADMIN_URL: 'http://localhost:5174',
    });
  });

  it('rejects unauthenticated catalog draft', async () => {
    const response = await app.request('/v1/admin/catalog/draft', {}, env);
    expect(response.status).toBe(401);
  });

  it('login → draft catalog → publish vertical slice', async () => {
    const loginRes = await app.request(
      '/v1/admin/session',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'ops', password: 'ops-secret' }),
      },
      env,
    );
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toContain('btai_admin_session=');
    const token = /btai_admin_session=([^;]+)/.exec(setCookie)?.[1];
    expect(token).toBeTruthy();

    const draftRes = await app.request(
      '/v1/admin/catalog/draft',
      { headers: { Cookie: `btai_admin_session=${token}` } },
      env,
    );
    expect(draftRes.status).toBe(200);
    const draftBody = (await draftRes.json()) as {
      data: {
        catalog_version: string;
        catalog: { workers: Array<{ id: string }>; v0_roster_ids?: string[] };
      };
    };
    expect(draftBody.data.catalog.workers.length).toBeGreaterThanOrEqual(9);
    expect(draftBody.data.catalog.v0_roster_ids).toContain(
      'animator.mid.seedance-2.0-fast',
    );
    expect(draftBody.data.catalog.v0_roster_ids).toContain(
      'document_assembler.utility.local',
    );
    expect(draftBody.data.catalog.v0_roster_ids).toContain(
      'clerk.intern.gemma-4-31b-it-free',
    );

    const publishRes = await app.request(
      '/v1/admin/catalog/publish',
      {
        method: 'POST',
        headers: {
          Cookie: `btai_admin_session=${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ note: 'test publish' }),
      },
      env,
    );
    expect(publishRes.status).toBe(200);
    const publishBody = (await publishRes.json()) as {
      data: { catalog_version: string };
    };
    expect(publishBody.data.catalog_version).toContain('+p');
  });

  it('creates and patches draft worker with person_names', async () => {
    const loginRes = await app.request(
      '/v1/admin/session',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'ops', password: 'ops-secret' }),
      },
      env,
    );
    const setCookie = loginRes.headers.get('Set-Cookie') ?? '';
    const token = /btai_admin_session=([^;]+)/.exec(setCookie)?.[1];
    expect(token).toBeTruthy();

    const createRes = await app.request(
      '/v1/admin/workers',
      {
        method: 'POST',
        headers: {
          Cookie: `btai_admin_session=${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: 'demo.junior.demo-model',
          person_names: { en: 'Ms Demo', 'zh-TW': '示範小姐', 'zh-CN': '示范小姐' },
          tier: 'junior',
          input_modalities: ['text'],
          output_modalities: ['text'],
          status: 'draft',
        }),
      },
      env,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      data: { worker: { id: string; person_names?: { en?: string }; status?: string } };
    };
    expect(created.data.worker.id).toBe('demo.junior.demo-model');
    expect(created.data.worker.person_names?.en).toBe('Ms Demo');
    expect(created.data.worker.status).toBe('draft');

    const patchRes = await app.request(
      '/v1/admin/workers/demo.junior.demo-model',
      {
        method: 'PATCH',
        headers: {
          Cookie: `btai_admin_session=${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          person_names: { en: 'Ms Demo', 'zh-TW': '示範小姐', 'zh-CN': '示范小姐' },
          notes: 'internal note',
        }),
      },
      env,
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as {
      data: { worker: { notes?: string } };
    };
    expect(patched.data.worker.notes).toBe('internal note');

    const detailRes = await app.request(
      '/v1/admin/workers/demo.junior.demo-model',
      { headers: { Cookie: `btai_admin_session=${token}` } },
      env,
    );
    expect(detailRes.status).toBe(200);
  });

  it('rejects role-tier-only worker ids and can reload draft from seed', async () => {
    const loginRes = await app.request(
      '/v1/admin/session',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'ops', password: 'ops-secret' }),
      },
      env,
    );
    const setCookie = loginRes.headers.get('Set-Cookie') ?? '';
    const token = /btai_admin_session=([^;]+)/.exec(setCookie)?.[1];
    expect(token).toBeTruthy();

    const badCreate = await app.request(
      '/v1/admin/workers',
      {
        method: 'POST',
        headers: {
          Cookie: `btai_admin_session=${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: 'clerk.intern',
          person_names: { en: 'Bad', 'zh-TW': '壞', 'zh-CN': '坏' },
          tier: 'intern',
          status: 'draft',
        }),
      },
      env,
    );
    expect(badCreate.status).toBe(400);

    const reloadRes = await app.request(
      '/v1/admin/catalog/reload-draft-from-seed',
      {
        method: 'POST',
        headers: {
          Cookie: `btai_admin_session=${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirm: 'RELOAD_DRAFT_FROM_SEED' }),
      },
      env,
    );
    expect(reloadRes.status).toBe(200);
    const reloadBody = (await reloadRes.json()) as {
      data: { catalog: { workers: Array<{ id: string }>; catalog_version: string } };
    };
    expect(reloadBody.data.catalog.catalog_version).toBe('2026-08-16-doc-image-assistant-sheet-v1');
    expect(
      reloadBody.data.catalog.workers.some((w) => w.id === 'document_assembler.utility.local'),
    ).toBe(true);
    expect(
      reloadBody.data.catalog.workers.some((w) => w.id === 'text_normalizer.utility.local'),
    ).toBe(true);
    expect(
      reloadBody.data.catalog.workers.some((w) => w.id === 'format_converter.utility.utility-local'),
    ).toBe(false);
    expect(reloadBody.data.catalog.workers.some((w) => w.id === 'clerk.intern')).toBe(false);
  });
});
