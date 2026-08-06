import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { getAuthUser, requireAuth } from '../auth/middleware';
import { apiError, apiSuccess } from '../http/envelope';
import { completeAssetUpload, createUploadIntent } from './service';

export const assetRoutes = new Hono<HonoEnv>();

assetRoutes.post('/assets/upload-intents', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const body = await c.req.json<{
    purpose: string;
    mime_type: string;
    byte_size: number;
    filename?: string;
  }>();

  try {
    const intent = await createUploadIntent(
      c.env.DB,
      c.env.ASSETS,
      c.env.PUBLIC_API_URL,
      user.id,
      body,
    );
    return apiSuccess(
      c,
      {
        asset_id: intent.asset_id,
        upload_url: intent.upload_url,
        expires_at: intent.expires_at,
        headers: intent.headers,
      },
      201,
    );
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'MIME_NOT_ALLOWED') {
        return apiError(c, 400, 'MIME_NOT_ALLOWED', 'MIME type is not allowed.');
      }
      if (error.message === 'PURPOSE_NOT_ALLOWED') {
        return apiError(c, 400, 'PURPOSE_NOT_ALLOWED', 'Purpose is not allowed for this MIME type.');
      }
      if (error.message === 'BYTE_SIZE_INVALID') {
        return apiError(c, 400, 'BYTE_SIZE_INVALID', 'byte_size is out of allowed range.');
      }
    }
    throw error;
  }
});

assetRoutes.post('/assets/:assetId/complete', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const asset = await completeAssetUpload(
      c.env.DB,
      c.env.ASSETS,
      c.env.PUBLIC_API_URL,
      user.id,
      c.req.param('assetId'),
    );
    return apiSuccess(c, asset);
  } catch (error) {
    if (error instanceof Error && error.message === 'ASSET_NOT_FOUND') {
      return apiError(c, 404, 'NOT_FOUND', 'Asset not found.');
    }
    if (error instanceof Error && error.message === 'ASSET_OBJECT_MISSING') {
      return apiError(c, 409, 'ASSET_OBJECT_MISSING', 'Upload object missing from storage.');
    }
    throw error;
  }
});

assetRoutes.put('/assets/:assetId/upload', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const assetId = c.req.param('assetId');
  const row = await c.env.DB.prepare(
    `SELECT object_key, status FROM assets WHERE id = ? AND user_id = ? LIMIT 1`,
  )
    .bind(assetId, user.id)
    .first<{ object_key: string; status: string }>();

  if (!row || row.status !== 'uploading') {
    return apiError(c, 404, 'NOT_FOUND', 'Upload intent not found.');
  }

  const body = await c.req.arrayBuffer();
  await c.env.ASSETS.put(row.object_key, body, {
    httpMetadata: {
      contentType: c.req.header('content-type') ?? 'application/octet-stream',
    },
  });

  return apiSuccess(c, { ok: true });
});

assetRoutes.get('/assets/:assetId/download', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const assetId = c.req.param('assetId');
  const row = await c.env.DB.prepare(
    `SELECT object_key, mime_type, status FROM assets WHERE id = ? AND user_id = ? LIMIT 1`,
  )
    .bind(assetId, user.id)
    .first<{ object_key: string; mime_type: string; status: string }>();

  if (!row || row.status !== 'ready') {
    return apiError(c, 404, 'NOT_FOUND', 'Asset not ready.');
  }

  const object = await c.env.ASSETS.get(row.object_key);
  if (!object) {
    return apiError(c, 404, 'NOT_FOUND', 'Asset object missing.');
  }

  return new Response(object.body, {
    headers: {
      'Content-Type': row.mime_type,
      'Cache-Control': 'private, max-age=3600',
    },
  });
});
