import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { getAuthUser, requireAuth } from '../auth/middleware';
import { apiError, apiSuccess } from '../http/envelope';
import { listPublicCrews } from '../planner/public-crews';
import {
  createMyCrew,
  CrewValidationError,
  deleteMyCrew,
  getMyCrew,
  listMyCrews,
  setMyCrewFavorite,
  updateMyCrew,
} from './service';
import type { CreateMyCrewInput, UpdateMyCrewInput } from './types';
import { assertValidMyCrewSteps } from './validate-steps';
import { geoContextFromRequest } from '../geo';

export const crewRoutes = new Hono<HonoEnv>();

function handleCrewError(c: Parameters<typeof apiError>[0], error: unknown) {
  if (error instanceof CrewValidationError) {
    return apiError(c, 400, error.code, error.message, error.details);
  }
  throw error;
}

/** Thin A2 helper: official published ∪ viewer's public my-crews (Role-forward). */
crewRoutes.get('/public-crews', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const crews = await listPublicCrews(c.env.DB, user.id, {
    environment: c.env.ENVIRONMENT,
  });
  return apiSuccess(c, { crews });
});

crewRoutes.get('/my-crews', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const crews = await listMyCrews(c.env.DB, user.id);
  return apiSuccess(c, { crews });
});

crewRoutes.post('/my-crews', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const body = (await c.req.json<CreateMyCrewInput>()) ?? {};
    await assertValidMyCrewSteps(c.env.DB, body.steps, {
      environment: c.env.ENVIRONMENT,
      title: body.title,
      geo: geoContextFromRequest(c.req.raw, c.env.GEO_ROUTING_MODE),
    });
    const crew = await createMyCrew(c.env.DB, user.id, body);
    return apiSuccess(c, crew, 201);
  } catch (error) {
    return handleCrewError(c, error);
  }
});

crewRoutes.get('/my-crews/:crewId', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const crew = await getMyCrew(c.env.DB, user.id, c.req.param('crewId'));
  if (!crew) {
    return apiError(c, 404, 'NOT_FOUND', 'Crew not found.');
  }
  return apiSuccess(c, crew);
});

crewRoutes.patch('/my-crews/:crewId', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const body = (await c.req.json<UpdateMyCrewInput>()) ?? {};
    await assertValidMyCrewSteps(c.env.DB, body.steps, {
      environment: c.env.ENVIRONMENT,
      title: body.title,
      geo: geoContextFromRequest(c.req.raw, c.env.GEO_ROUTING_MODE),
    });
    const crew = await updateMyCrew(c.env.DB, user.id, c.req.param('crewId'), body);
    if (!crew) {
      return apiError(c, 404, 'NOT_FOUND', 'Crew not found.');
    }
    return apiSuccess(c, crew);
  } catch (error) {
    return handleCrewError(c, error);
  }
});

/** Idempotent favorite — owner My Crew only. */
crewRoutes.put('/my-crews/:crewId/favorite', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const crew = await setMyCrewFavorite(c.env.DB, user.id, c.req.param('crewId'), true);
  if (!crew) {
    return apiError(c, 404, 'NOT_FOUND', 'Crew not found.');
  }
  return apiSuccess(c, crew);
});

/** Idempotent unfavorite — owner My Crew only. */
crewRoutes.delete('/my-crews/:crewId/favorite', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const crew = await setMyCrewFavorite(c.env.DB, user.id, c.req.param('crewId'), false);
  if (!crew) {
    return apiError(c, 404, 'NOT_FOUND', 'Crew not found.');
  }
  return apiSuccess(c, crew);
});

crewRoutes.delete('/my-crews/:crewId', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const deleted = await deleteMyCrew(c.env.DB, user.id, c.req.param('crewId'));
  if (!deleted) {
    return apiError(c, 404, 'NOT_FOUND', 'Crew not found.');
  }
  return apiSuccess(c, { deleted: true });
});

/**
 * HITL: after user consents, append at most one recovery worker (fit/outpaint)
 * or report retry_same (no append). Never auto-runs the crew.
 */
crewRoutes.post('/my-crews/:crewId/append-recovery', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const body = (await c.req.json<{
      reason?: string;
      error_code?: string;
      error_message?: string;
      target_aspect?: string;
      allow_duplicate?: boolean;
    }>()) ?? {};
    const { appendRecoveryStep } = await import('./recovery');
    const result = await appendRecoveryStep(
      c.env.DB,
      user.id,
      c.req.param('crewId'),
      {
        reason: body.reason ?? 'provider_error',
        error_code: body.error_code,
        error_message: body.error_message,
        target_aspect: body.target_aspect,
        allow_duplicate: body.allow_duplicate,
      },
      { environment: c.env.ENVIRONMENT },
    );
    return apiSuccess(c, result);
  } catch (error) {
    return handleCrewError(c, error);
  }
});

/** Preview offer copy (no mutation) for chat pills. */
crewRoutes.post('/my-crews/:crewId/recovery-offer', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const crew = await getMyCrew(c.env.DB, user.id, c.req.param('crewId'));
  if (!crew) {
    return apiError(c, 404, 'NOT_FOUND', 'Crew not found.');
  }
  const body = (await c.req.json<{
    reason?: string;
    error_code?: string;
    error_message?: string;
    target_aspect?: string;
  }>()) ?? {};
  const { buildRecoveryOffer } = await import('./recovery');
  const offer = buildRecoveryOffer({
    reason: body.reason ?? 'provider_error',
    error_code: body.error_code,
    error_message: body.error_message,
    target_aspect: body.target_aspect,
  });
  return apiSuccess(c, { crew_id: crew.id, ...offer });
});

/** Spec aliases: POST/PATCH/DELETE /v1/crews (GET /crews remains official catalog). */
crewRoutes.post('/crews', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const body = (await c.req.json<CreateMyCrewInput>()) ?? {};
    await assertValidMyCrewSteps(c.env.DB, body.steps, {
      environment: c.env.ENVIRONMENT,
      title: body.title,
      geo: geoContextFromRequest(c.req.raw, c.env.GEO_ROUTING_MODE),
    });
    const crew = await createMyCrew(c.env.DB, user.id, body);
    return apiSuccess(c, crew, 201);
  } catch (error) {
    return handleCrewError(c, error);
  }
});

crewRoutes.patch('/crews/:crewId', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const body = (await c.req.json<UpdateMyCrewInput>()) ?? {};
    await assertValidMyCrewSteps(c.env.DB, body.steps, {
      environment: c.env.ENVIRONMENT,
      title: body.title,
      geo: geoContextFromRequest(c.req.raw, c.env.GEO_ROUTING_MODE),
    });
    const crew = await updateMyCrew(c.env.DB, user.id, c.req.param('crewId'), body);
    if (!crew) {
      return apiError(c, 404, 'NOT_FOUND', 'Crew not found.');
    }
    return apiSuccess(c, crew);
  } catch (error) {
    return handleCrewError(c, error);
  }
});

crewRoutes.delete('/crews/:crewId', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const deleted = await deleteMyCrew(c.env.DB, user.id, c.req.param('crewId'));
  if (!deleted) {
    return apiError(c, 404, 'NOT_FOUND', 'Crew not found.');
  }
  return apiSuccess(c, { deleted: true });
});
