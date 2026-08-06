import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { getAuthUser, requireAuth } from '../auth/middleware';
import { apiError } from '../http/envelope';
import { openOwnedArtifactObject } from './service';

export const artifactRoutes = new Hono<HonoEnv>();

artifactRoutes.get('/artifacts/:artifactId/download', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const artifactId = c.req.param('artifactId');

  const opened = await openOwnedArtifactObject(c.env.DB, c.env.ASSETS, user.id, artifactId);
  if (!opened) {
    // Missing artifact, wrong owner, or missing R2 object → unified 404 (no enumeration).
    return apiError(c, 404, 'NOT_FOUND', 'Artifact not found.');
  }

  const { meta, object } = opened;
  const safeName = meta.filename.replace(/["\\\r\n]/g, '_');

  // Override app-wide `Cache-Control: no-store` with the download contract.
  c.header('Cache-Control', 'private, no-store');
  c.header('Content-Type', meta.mime_type);
  c.header('Content-Disposition', `attachment; filename="${safeName}"`);

  return c.body(object.body);
});
