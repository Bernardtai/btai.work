import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { apiError, apiSuccess } from '../http/envelope';
import {
  CatalogUnavailableError,
  getPublicCrew,
  getPublicWorker,
  listPublicCrews,
  listPublicWorkers,
} from './consumer';

export const catalogRoutes = new Hono<HonoEnv>();

catalogRoutes.get('/workers', async (c) => {
  try {
    const catalog = await listPublicWorkers(c.env.DB, c.env.ENVIRONMENT);
    return apiSuccess(c, {
      workers: catalog.workers,
      catalog_version: catalog.catalog_version,
    });
  } catch (error) {
    if (error instanceof CatalogUnavailableError) {
      return apiError(c, 503, 'CATALOG_UNAVAILABLE', 'Published catalog is unavailable.');
    }
    throw error;
  }
});

catalogRoutes.get('/workers/:workerId', async (c) => {
  try {
    const { worker, catalog_version } = await getPublicWorker(
      c.env.DB,
      c.req.param('workerId'),
      c.env.ENVIRONMENT,
    );
    if (!worker) {
      return apiError(c, 404, 'NOT_FOUND', 'Worker not found.');
    }
    return apiSuccess(c, {
      ...worker,
      catalog_version,
    });
  } catch (error) {
    if (error instanceof CatalogUnavailableError) {
      return apiError(c, 503, 'CATALOG_UNAVAILABLE', 'Published catalog is unavailable.');
    }
    throw error;
  }
});

catalogRoutes.get('/crews', async (c) => {
  try {
    const catalog = await listPublicCrews(c.env.DB, c.env.ENVIRONMENT);
    return apiSuccess(c, {
      crews: catalog.crews.map(({ steps: _steps, ...crew }) => crew),
      catalog_version: catalog.catalog_version,
    });
  } catch (error) {
    if (error instanceof CatalogUnavailableError) {
      return apiError(c, 503, 'CATALOG_UNAVAILABLE', 'Published catalog is unavailable.');
    }
    throw error;
  }
});

catalogRoutes.get('/crews/:crewId', async (c) => {
  try {
    const { crew, catalog_version } = await getPublicCrew(
      c.env.DB,
      c.req.param('crewId'),
      c.env.ENVIRONMENT,
    );
    if (!crew) {
      return apiError(c, 404, 'NOT_FOUND', 'Crew not found.');
    }
    return apiSuccess(c, {
      ...crew,
      catalog_version,
    });
  } catch (error) {
    if (error instanceof CatalogUnavailableError) {
      return apiError(c, 503, 'CATALOG_UNAVAILABLE', 'Published catalog is unavailable.');
    }
    throw error;
  }
});
