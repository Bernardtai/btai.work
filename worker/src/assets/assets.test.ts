import { beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';

describe('assets upload → R2 → download', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;
  let authCookie: string;
  let assets: {
    storage: Map<string, ArrayBuffer | Uint8Array>;
    put: (key: string, value: Uint8Array) => Promise<void>;
  };

  beforeEach(async () => {
    db = await createTestDatabase(true);
    env = createTestEnv(db);
    assets = env.ASSETS as unknown as typeof assets;
    const session = await seedAuthSession(db, env);
    authCookie = session.cookie;
  });

  it('creates upload intent pointing at Worker PUT path (not a mock blob URL)', async () => {
    const res = await app.request(
      'http://localhost/v1/assets/upload-intents',
      {
        method: 'POST',
        headers: {
          Cookie: authCookie,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          purpose: 'snow_photo',
          mime_type: 'image/jpeg',
          byte_size: 4,
          filename: 'ref.jpg',
        }),
      },
      env,
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      data: { asset_id: string; upload_url: string; headers?: Record<string, string> };
    };
    expect(body.data.asset_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(body.data.upload_url).toBe(
      `http://localhost:8787/v1/assets/${body.data.asset_id}/upload`,
    );
    expect(body.data.headers?.['Content-Type']).toBe('image/jpeg');
  });

  it('PUT stores bytes in R2, complete marks ready, GET download returns bytes', async () => {
    const intentRes = await app.request(
      'http://localhost/v1/assets/upload-intents',
      {
        method: 'POST',
        headers: {
          Cookie: authCookie,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          purpose: 'generic',
          mime_type: 'image/png',
          byte_size: 4,
        }),
      },
      env,
    );
    const intent = (await intentRes.json()) as { data: { asset_id: string } };
    const assetId = intent.data.asset_id;
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

    const putRes = await app.request(
      `http://localhost/v1/assets/${assetId}/upload`,
      {
        method: 'PUT',
        headers: {
          Cookie: authCookie,
          'Content-Type': 'image/png',
        },
        body: bytes,
      },
      env,
    );
    expect(putRes.status).toBe(200);
    expect(assets.storage.size).toBe(1);

    const completeRes = await app.request(
      `http://localhost/v1/assets/${assetId}/complete`,
      {
        method: 'POST',
        headers: {
          Cookie: authCookie,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      },
      env,
    );
    expect(completeRes.status).toBe(200);
    const complete = (await completeRes.json()) as {
      data: { id: string; status: string; download_url: string };
    };
    expect(complete.data.status).toBe('ready');
    expect(complete.data.download_url).toBe(
      `http://localhost:8787/v1/assets/${assetId}/download`,
    );

    const downloadRes = await app.request(
      `http://localhost/v1/assets/${assetId}/download`,
      { headers: { Cookie: authCookie } },
      env,
    );
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers.get('Content-Type')).toBe('image/png');
    const downloaded = new Uint8Array(await downloadRes.arrayBuffer());
    expect([...downloaded]).toEqual([...bytes]);
  });

  it('complete fails closed when R2 object is missing', async () => {
    const intentRes = await app.request(
      'http://localhost/v1/assets/upload-intents',
      {
        method: 'POST',
        headers: {
          Cookie: authCookie,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          purpose: 'generic',
          mime_type: 'image/jpeg',
          byte_size: 2,
        }),
      },
      env,
    );
    const intent = (await intentRes.json()) as { data: { asset_id: string } };

    const completeRes = await app.request(
      `http://localhost/v1/assets/${intent.data.asset_id}/complete`,
      {
        method: 'POST',
        headers: {
          Cookie: authCookie,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      },
      env,
    );
    expect(completeRes.status).toBe(409);
    const body = (await completeRes.json()) as { code: string };
    expect(body.code).toBe('ASSET_OBJECT_MISSING');
  });
});
