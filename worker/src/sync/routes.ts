import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { getAuthUser, requireAuth } from '../auth/middleware';
import type { Locale } from '../auth/types';
import { CatalogUnavailableError } from '../catalog/consumer';
import { apiError, apiSuccess } from '../http/envelope';
import {
  applySyncMutations,
  buildBootstrap,
  getSyncStatus,
  listSyncChanges,
  patchUserPreferences,
} from './service';

export const syncRoutes = new Hono<HonoEnv>();

syncRoutes.get('/bootstrap', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const snapshot = await buildBootstrap(c.env.DB, user, c.env.ENVIRONMENT);
    return apiSuccess(c, snapshot);
  } catch (error) {
    if (error instanceof CatalogUnavailableError) {
      return apiError(c, 503, 'CATALOG_UNAVAILABLE', 'Published catalog is unavailable.');
    }
    throw error;
  }
});

syncRoutes.get('/sync/status', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const status = await getSyncStatus(c.env.DB, user.id);
  return apiSuccess(c, status);
});

syncRoutes.get('/sync/changes', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const cursor = c.req.query('cursor') ?? null;
  const limit = Number(c.req.query('limit') ?? '100');

  try {
    const page = await listSyncChanges(c.env.DB, user.id, cursor, limit);
    return apiSuccess(c, page);
  } catch {
    return apiError(c, 400, 'INVALID_CURSOR', 'Sync cursor is invalid.');
  }
});

syncRoutes.post('/sync/mutations', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const body = await c.req.json<{ mutations: Array<{
    client_mutation_id: string;
    entity_type: 'user.preferences.locale';
    payload: { locale: Locale };
    base_revision?: number;
  }> }>();

  if (!body.mutations?.length) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'At least one mutation is required.');
  }

  const results = await applySyncMutations(c.env.DB, user.id, body.mutations);
  return apiSuccess(c, { results });
});

syncRoutes.patch('/me/preferences', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const body = await c.req.json<{ locale?: Locale }>();

  if (!body.locale) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'locale is required.');
  }

  const preferences = await patchUserPreferences(c.env.DB, user.id, body.locale);
  return apiSuccess(c, preferences);
});
