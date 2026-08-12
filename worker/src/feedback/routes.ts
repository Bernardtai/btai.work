import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { getAuthUser, requireAuth } from '../auth/middleware';
import { apiError, apiSuccess } from '../http/envelope';
import { createFeedback, FeedbackValidationError, listFeedbackByUser } from './service';
import type { CreateFeedbackInput } from './service';

export const feedbackRoutes = new Hono<HonoEnv>();

function handleFeedbackError(c: Parameters<typeof apiError>[0], error: unknown) {
  if (error instanceof FeedbackValidationError) {
    return apiError(c, 400, error.code, error.message, error.details);
  }
  throw error;
}

/** Submit inline user feedback on a task / chat / crew result. */
feedbackRoutes.post('/feedback', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const body = (await c.req.json<CreateFeedbackInput>()) ?? {};
    const record = await createFeedback(c.env.DB, user.id, body);
    return apiSuccess(c, record, 201);
  } catch (error) {
    return handleFeedbackError(c, error);
  }
});

/** List the caller's own feedback (newest first). */
feedbackRoutes.get('/feedback', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const limitRaw = Number(c.req.query('limit') ?? '50');
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 100) : 50;
  const records = await listFeedbackByUser(c.env.DB, user.id, limit);
  return apiSuccess(c, { feedback: records });
});
