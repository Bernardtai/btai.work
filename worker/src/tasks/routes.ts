import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { getAuthUser, requireAuth } from '../auth/middleware';
import { withIdempotency } from '../http/idempotency';
import { apiError, apiSuccess } from '../http/envelope';
import { InsufficientCreditsError } from '../ledger/errors';
import { assertOwnedReadyAssets, AssetOwnershipError, ALLOWED_EXECUTE_MIMES } from '../assets/ownership';
import {
  createTaskFromQuote,
  getTask,
  listTaskEvents,
  listTasks,
  replanRemainingFromFailedTask,
  ReplanError,
} from './service';

export const taskRoutes = new Hono<HonoEnv>();

function executionCtxOrUndefined(c: {
  executionCtx: { waitUntil(promise: Promise<unknown>): void };
}): { waitUntil(promise: Promise<unknown>): void } | undefined {
  try {
    return c.executionCtx;
  } catch {
    return undefined;
  }
}
taskRoutes.post('/tasks', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const idempotencyKey = c.req.header('Idempotency-Key');
  const body = await c.req.json<{
    quote_id: string;
    input?: { asset_ids?: string[]; text?: string; preserve_mode?: boolean };
  }>();

  if (!body.quote_id) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'quote_id is required.');
  }

  try {
    if (body.input?.asset_ids?.length) {
      await assertOwnedReadyAssets(c.env.DB, user.id, body.input.asset_ids, {
        allowedMimes: ALLOWED_EXECUTE_MIMES,
      });
    }
    const task = await withIdempotency(
      c.env.DB,
      user.id,
      'tasks.create',
      idempotencyKey,
      body,
      () => {
        return createTaskFromQuote(c.env, user.id, body.quote_id, body.input ?? {}, {
          executionCtx: executionCtxOrUndefined(c),
        });
      },
    );
    return apiSuccess(c, task, 201);
  } catch (error) {
    if (error instanceof AssetOwnershipError) {
      const status = error.code === 'ASSET_NOT_FOUND' ? 404 : 400;
      return apiError(c, status, error.code, error.message);
    }
    if (error instanceof InsufficientCreditsError) {
      return apiError(c, 402, error.code, error.message);
    }
    if (error instanceof Error && error.message === 'IDEMPOTENCY_CONFLICT') {
      return apiError(c, 409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key reused with different payload.');
    }
    if (error instanceof Error && error.message === 'QUOTE_NOT_FOUND') {
      return apiError(c, 404, 'NOT_FOUND', 'Quote not found.');
    }
    if (error instanceof Error && ['QUOTE_NOT_ACTIVE', 'QUOTE_EXPIRED'].includes(error.message)) {
      return apiError(c, 409, error.message, 'Quote cannot be consumed.');
    }
    if (
      error instanceof Error &&
      (error.message === 'SNAPSHOT_INVALID' ||
        error.message === 'SNAPSHOT_MISSING' ||
        error.message.startsWith('SNAPSHOT_'))
    ) {
      return apiError(c, 409, 'SNAPSHOT_INVALID', 'Quote execution snapshot is missing or invalid.');
    }
    throw error;
  }
});

taskRoutes.post('/tasks/:taskId/actions/replan-remaining', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const idempotencyKey = c.req.header('Idempotency-Key');
  const body = await c.req.json<{
    approval?: boolean;
    input?: { asset_ids?: string[]; text?: string };
    replacement_worker_ref?: string;
  }>();

  try {
    if (body.input?.asset_ids?.length) {
      await assertOwnedReadyAssets(c.env.DB, user.id, body.input.asset_ids, {
        allowedMimes: ALLOWED_EXECUTE_MIMES,
      });
    }
    const result = await withIdempotency(
      c.env.DB,
      user.id,
      'tasks.replan_remaining',
      idempotencyKey,
      { taskId: c.req.param('taskId'), ...body },
      () =>
        replanRemainingFromFailedTask(
          c.env,
          user.id,
          c.req.param('taskId'),
          {
            approval: body.approval === true,
            text: body.input?.text,
            asset_ids: body.input?.asset_ids,
            replacement_worker_ref: body.replacement_worker_ref,
          },
          { executionCtx: executionCtxOrUndefined(c) },
        ),
    );
    return apiSuccess(c, result, 201);
  } catch (error) {
    if (error instanceof AssetOwnershipError) {
      const status = error.code === 'ASSET_NOT_FOUND' ? 404 : 400;
      return apiError(c, status, error.code, error.message);
    }
    if (error instanceof ReplanError) {
      const status =
        error.code === 'REPLAN_TASK_NOT_FOUND'
          ? 404
          : error.code === 'REPLAN_APPROVAL_REQUIRED' ||
              error.code === 'REPLAN_HANDOFF_INVALID' ||
              error.code === 'REPLAN_TASK_NOT_FAILED' ||
              error.code === 'REPLAN_NO_REMAINDER' ||
              error.code === 'REPLAN_CANDIDATE_INVALID' ||
              error.code === 'REPLAN_CANDIDATE_NOT_READY' ||
              error.code === 'REPLAN_CANDIDATE_INCOMPATIBLE' ||
              error.code === 'REPLAN_CANDIDATE_UNHEALTHY' ||
              error.code === 'REPLAN_NO_CANDIDATE'
            ? 409
            : 400;
      return apiError(c, status, error.code, error.message);
    }
    if (error instanceof InsufficientCreditsError) {
      return apiError(c, 402, error.code, error.message);
    }
    if (error instanceof Error && error.message === 'IDEMPOTENCY_CONFLICT') {
      return apiError(c, 409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key reused with different payload.');
    }
    throw error;
  }
});

taskRoutes.get('/tasks', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const limitRaw = c.req.query('limit');
  const limit = limitRaw ? Number.parseInt(limitRaw, 10) : 20;
  const cursor = c.req.query('cursor') ?? null;
  const page = await listTasks(c.env.DB, user.id, {
    limit: Number.isFinite(limit) ? limit : 20,
    cursor,
  });
  return apiSuccess(c, page);
});

taskRoutes.get('/tasks/:taskId', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const task = await getTask(c.env.DB, user.id, c.req.param('taskId'));
  if (!task) {
    return apiError(c, 404, 'NOT_FOUND', 'Task not found.');
  }
  return apiSuccess(c, task);
});

taskRoutes.get('/tasks/:taskId/events', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const events = await listTaskEvents(
    c.env.DB,
    user.id,
    c.req.param('taskId'),
    c.req.query('since') ?? null,
  );
  if (!events) {
    return apiError(c, 404, 'NOT_FOUND', 'Task not found.');
  }
  return apiSuccess(c, { events });
});
