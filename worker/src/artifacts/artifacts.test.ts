import { beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';

async function seedSecondUser(db: Awaited<ReturnType<typeof createTestDatabase>>) {
  const userId = 'test-user-2';
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO users (id, email, display_name, role, status, created_at, updated_at)
       VALUES (?, 'other@example.com', 'Other User', 'user', 'active', ?, ?)`,
    )
    .bind(userId, now, now)
    .run();
  await db
    .prepare(
      `INSERT INTO studio_profiles (user_id, locale, timezone, revision, created_at, updated_at)
       VALUES (?, 'en', 'Asia/Hong_Kong', 1, ?, ?)`,
    )
    .bind(userId, now, now)
    .run();
  await db
    .prepare(
      `INSERT INTO wallets (user_id, balance_credits, reserved_credits, revision, updated_at)
       VALUES (?, 500000, 0, 1, ?)`,
    )
    .bind(userId, now)
    .run();
  return userId;
}

async function insertOwnedArtifact(
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  assets: { put: (key: string, value: Uint8Array) => Promise<void> },
  opts: {
    userId: string;
    artifactId: string;
    objectKey: string;
    mime?: string;
    bytes?: Uint8Array;
    version?: number;
    skipR2?: boolean;
  },
) {
  const now = new Date().toISOString();
  const versionId = crypto.randomUUID();
  const mime = opts.mime ?? 'video/mp4';
  const version = opts.version ?? 1;

  await db
    .prepare(
      `INSERT INTO artifacts (id, user_id, task_id, title, artifact_type, status, created_at)
       VALUES (?, ?, NULL, 'video_mp4', 'video_mp4', 'active', ?)`,
    )
    .bind(opts.artifactId, opts.userId, now)
    .run();

  await db
    .prepare(
      `INSERT INTO artifact_versions (id, artifact_id, version, object_key, mime_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(versionId, opts.artifactId, version, opts.objectKey, mime, now)
    .run();

  if (!opts.skipR2) {
    await assets.put(opts.objectKey, opts.bytes ?? new Uint8Array([1, 2, 3, 4]));
  }
}

describe('GET /v1/artifacts/:artifactId/download', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;
  let authCookie: string;
  let assets: { storage: Map<string, Uint8Array>; put: (key: string, value: Uint8Array) => Promise<void> };

  beforeEach(async () => {
    db = await createTestDatabase(true);
    env = createTestEnv(db);
    assets = env.ASSETS as unknown as typeof assets;
    const auth = await seedAuthSession(db, env);
    authCookie = auth.cookie;
  });

  it('streams owned artifact bytes with download headers', async () => {
    const artifactId = 'art-owned-1';
    const bytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    await insertOwnedArtifact(db, assets, {
      userId: 'test-user-1',
      artifactId,
      objectKey: `users/test-user-1/artifacts/${artifactId}/snow.mp4`,
      bytes,
    });

    const response = await app.request(
      `/v1/artifacts/${artifactId}/download`,
      { headers: { Cookie: authCookie } },
      env,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('video/mp4');
    expect(response.headers.get('Content-Disposition')).toBe(
      `attachment; filename="${artifactId}.mp4"`,
    );
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');

    const body = new Uint8Array(await response.arrayBuffer());
    expect(body).toEqual(bytes);
  });

  it('streams PDF with application/pdf and .pdf filename', async () => {
    const artifactId = 'art-pdf-1';
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); // %PDF-1.4
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO artifacts (id, user_id, task_id, title, artifact_type, status, created_at)
         VALUES (?, 'test-user-1', NULL, 'pdf', 'pdf', 'active', ?)`,
      )
      .bind(artifactId, now)
      .run();
    await db
      .prepare(
        `INSERT INTO artifact_versions (id, artifact_id, version, object_key, mime_type, created_at)
         VALUES (?, ?, 1, ?, 'application/pdf', ?)`,
      )
      .bind(
        crypto.randomUUID(),
        artifactId,
        `users/test-user-1/artifacts/${artifactId}/doc.pdf`,
        now,
      )
      .run();
    await assets.put(
      `users/test-user-1/artifacts/${artifactId}/doc.pdf`,
      bytes,
    );

    const response = await app.request(
      `/v1/artifacts/${artifactId}/download`,
      {
        headers: {
          Cookie: authCookie,
          Origin: 'http://localhost:5173',
        },
      },
      env,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/pdf');
    expect(response.headers.get('Content-Disposition')).toBe(
      `attachment; filename="${artifactId}.pdf"`,
    );
    const expose = response.headers.get('Access-Control-Expose-Headers') ?? '';
    expect(expose.toLowerCase()).toContain('content-disposition');
  });

  it('maps catalog video artifact_type to .mp4 even when type is video', async () => {
    const { extensionFor } = await import('./service');
    expect(extensionFor('video', 'video/mp4')).toBe('mp4');
    expect(extensionFor('pdf', 'application/pdf')).toBe('pdf');
    expect(extensionFor('pdf', 'application/pdf; charset=binary')).toBe('pdf');
    expect(extensionFor('markdown', 'text/markdown; charset=utf-8')).toBe('md');
  });

  it('uses the latest version when multiple versions exist', async () => {
    const artifactId = 'art-versioned';
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO artifacts (id, user_id, task_id, title, artifact_type, status, created_at)
         VALUES (?, 'test-user-1', NULL, 'video_mp4', 'video_mp4', 'active', ?)`,
      )
      .bind(artifactId, now)
      .run();

    await db
      .prepare(
        `INSERT INTO artifact_versions (id, artifact_id, version, object_key, mime_type, created_at)
         VALUES (?, ?, 1, ?, 'video/mp4', ?)`,
      )
      .bind(crypto.randomUUID(), artifactId, `users/test-user-1/artifacts/${artifactId}/v1.mp4`, now)
      .run();
    await db
      .prepare(
        `INSERT INTO artifact_versions (id, artifact_id, version, object_key, mime_type, created_at)
         VALUES (?, ?, 2, ?, 'video/mp4', ?)`,
      )
      .bind(crypto.randomUUID(), artifactId, `users/test-user-1/artifacts/${artifactId}/v2.mp4`, now)
      .run();

    await assets.put(
      `users/test-user-1/artifacts/${artifactId}/v1.mp4`,
      new Uint8Array([1]),
    );
    await assets.put(
      `users/test-user-1/artifacts/${artifactId}/v2.mp4`,
      new Uint8Array([2, 2]),
    );

    const response = await app.request(
      `/v1/artifacts/${artifactId}/download`,
      { headers: { Cookie: authCookie } },
      env,
    );

    expect(response.status).toBe(200);
    const body = new Uint8Array(await response.arrayBuffer());
    expect(body).toEqual(new Uint8Array([2, 2]));
  });

  it('returns 401 without auth', async () => {
    const response = await app.request(`/v1/artifacts/art-any/download`, {}, env);
    expect(response.status).toBe(401);
  });

  it('returns unified 404 for missing artifact', async () => {
    const response = await app.request(
      `/v1/artifacts/${crypto.randomUUID()}/download`,
      { headers: { Cookie: authCookie } },
      env,
    );
    expect(response.status).toBe(404);
    const json = (await response.json()) as { code: string };
    expect(json.code).toBe('NOT_FOUND');
  });

  it('returns unified 404 for another user artifact (no enumeration)', async () => {
    await seedSecondUser(db);
    const artifactId = 'art-other-owner';
    await insertOwnedArtifact(db, assets, {
      userId: 'test-user-2',
      artifactId,
      objectKey: `users/test-user-2/artifacts/${artifactId}/snow.mp4`,
    });

    const response = await app.request(
      `/v1/artifacts/${artifactId}/download`,
      { headers: { Cookie: authCookie } },
      env,
    );

    expect(response.status).toBe(404);
    const json = (await response.json()) as { code: string; message: string };
    expect(json.code).toBe('NOT_FOUND');
    expect(json.message).toBe('Artifact not found.');
  });

  it('returns 404 when metadata exists but R2 object is missing', async () => {
    const artifactId = 'art-missing-r2';
    await insertOwnedArtifact(db, assets, {
      userId: 'test-user-1',
      artifactId,
      objectKey: `users/test-user-1/artifacts/${artifactId}/gone.mp4`,
      skipR2: true,
    });

    const response = await app.request(
      `/v1/artifacts/${artifactId}/download`,
      { headers: { Cookie: authCookie } },
      env,
    );

    expect(response.status).toBe(404);
  });

  it('rejects client-supplied object keys (path is artifact id only)', async () => {
    const artifactId = 'art-key-probe';
    await insertOwnedArtifact(db, assets, {
      userId: 'test-user-1',
      artifactId,
      objectKey: `users/test-user-1/artifacts/${artifactId}/snow.mp4`,
      bytes: new Uint8Array([9, 9, 9]),
    });

    // Even if a caller guesses an object key in the path, route param is artifactId — not a key.
    const response = await app.request(
      `/v1/artifacts/${encodeURIComponent('users/test-user-1/artifacts/art-key-probe/snow.mp4')}/download`,
      { headers: { Cookie: authCookie } },
      env,
    );
    expect(response.status).toBe(404);
  });
});
