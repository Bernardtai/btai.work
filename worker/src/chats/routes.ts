import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { getAuthUser, requireAuth } from '../auth/middleware';
import { apiError, apiSuccess } from '../http/envelope';
import {
  createAssistantPlanner,
  createScriptedPlanner,
  PlannerConfigError,
} from '../planner';
import { MOCK_E2E_INTENT_FIXTURES } from '../planner/mock-e2e-fixtures';
import { createD1PlannerAttemptSink } from '../planner/attempts';
import { withIdempotency } from '../http/idempotency';
import { PlannerUnavailableError } from '../planner/openrouter-planner';
import {
  buildCrewFromChat,
  ChatValidationError,
  createChatSession,
  CrewDraftError,
  deleteChatSession,
  flushChatMessages,
  getChatSessionDetail,
  listChatSessions,
  postChatMessage,
  updateChatSession,
} from './service';
import type {
  BuildCrewFromChatInput,
  CreateChatSessionInput,
  FlushChatMessagesInput,
  PostChatMessageInput,
  UpdateChatSessionInput,
} from './types';
import { isScriptedPlannerEnabled } from '../planner/planner-env';
import { geoContextFromRequest } from '../geo';

export const chatRoutes = new Hono<HonoEnv>();

function plannerForEnv(env: HonoEnv['Bindings'], ctx: { sessionId?: string; ownerUserId?: string } = {}) {
  // E2E only: scripted IntentBrief fixtures — gated by SCRIPTED_PLANNER (not MOCK_AI_PROVIDERS).
  // Daily development may mock providers while still using the live LLM planner.
  if (isScriptedPlannerEnabled(env)) {
    return createScriptedPlanner({ fixtures: MOCK_E2E_INTENT_FIXTURES });
  }
  return createAssistantPlanner({
    openRouterApiKey: env.OPENROUTER_API_KEY,
    runwareApiKey: env.RUNWARE_API_KEY,
    apiKey: env.OPENROUTER_API_KEY,
    attemptSink: env.DB
      ? createD1PlannerAttemptSink(env.DB)
      : undefined,
    sessionId: ctx.sessionId,
    ownerUserId: ctx.ownerUserId,
  });
}

/** D1 missing chat_* tables (migration 0006 not applied). */
function isMissingChatSchema(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /no such table:\s*chat_(sessions|messages)/i.test(message);
}

function handleChatError(c: Parameters<typeof apiError>[0], error: unknown) {
  if (error instanceof ChatValidationError) {
    const status =
      error.code === 'ASSET_NOT_FOUND'
        ? 404
        : error.code === 'STALE_CLARIFICATION'
          ? 409
          : error.code === 'INVALID_CHOICE'
            ? 422
            : error.code === 'ASSET_LIMIT_EXCEEDED' ||
                error.code === 'ASSET_MIME_NOT_ALLOWED' ||
                error.code === 'ASSET_NOT_READY' ||
                error.code === 'ASSET_IDS_INVALID'
              ? 400
              : 400;
    return apiError(c, status, error.code, error.message);
  }
  if (error instanceof CrewDraftError) {
    return apiError(c, 400, error.code, error.message, error.details);
  }
  if (error instanceof PlannerConfigError || error instanceof PlannerUnavailableError) {
    return apiError(c, 503, error.code, error.message);
  }
  if (isMissingChatSchema(error)) {
    console.error(
      '[chats] chat_sessions/chat_messages missing — run: npm run db:migrate:local',
      error,
    );
    return apiError(
      c,
      503,
      'CHAT_SCHEMA_MISSING',
      'Chat tables missing. Apply D1 migration 0006 (npm run db:migrate:local).',
    );
  }
  throw error;
}

chatRoutes.get('/chats', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const sessions = await listChatSessions(c.env.DB, user.id);
    return apiSuccess(c, { sessions });
  } catch (error) {
    if (isMissingChatSchema(error)) {
      console.error(
        '[chats] chat_sessions missing — run: npm run db:migrate:local',
        error,
      );
      // Empty list so the UI can recover after migrate; create still needs schema.
      return apiSuccess(c, { sessions: [] });
    }
    return handleChatError(c, error);
  }
});

chatRoutes.post('/chats', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const body = (await c.req.json<CreateChatSessionInput>()) ?? {};
    const session = await createChatSession(
      c.env.DB,
      user.id,
      body,
      plannerForEnv(c.env),
      {
        environment: c.env.ENVIRONMENT,
        kv: c.env.KV,
        geo: geoContextFromRequest(c.req.raw, c.env.GEO_ROUTING_MODE),
        attachmentEnv: {
          ASSETS: c.env.ASSETS,
          KV: c.env.KV,
          AI: c.env.AI,
          ATTACHMENT_TO_MARKDOWN: c.env.ATTACHMENT_TO_MARKDOWN,
        },
      },
    );
    return apiSuccess(c, session, 201);
  } catch (error) {
    return handleChatError(c, error);
  }
});

chatRoutes.get('/chats/:sessionId', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const sinceRaw = c.req.query('since_seq');
  const sinceSeq = sinceRaw ? Number.parseInt(sinceRaw, 10) : 0;
  if (Number.isNaN(sinceSeq) || sinceSeq < 0) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'since_seq must be a non-negative integer.');
  }

  try {
    const session = await getChatSessionDetail(
      c.env.DB,
      user.id,
      c.req.param('sessionId'),
      sinceSeq,
    );
    if (!session) {
      return apiError(c, 404, 'NOT_FOUND', 'Chat session not found.');
    }
    return apiSuccess(c, session);
  } catch (error) {
    return handleChatError(c, error);
  }
});

chatRoutes.patch('/chats/:sessionId', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const body = (await c.req.json<UpdateChatSessionInput>()) ?? {};
    const session = await updateChatSession(
      c.env.DB,
      user.id,
      c.req.param('sessionId'),
      body,
    );
    if (!session) {
      return apiError(c, 404, 'NOT_FOUND', 'Chat session not found.');
    }
    return apiSuccess(c, session);
  } catch (error) {
    return handleChatError(c, error);
  }
});

chatRoutes.delete('/chats/:sessionId', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const deleted = await deleteChatSession(c.env.DB, user.id, c.req.param('sessionId'));
  if (!deleted) {
    return apiError(c, 404, 'NOT_FOUND', 'Chat session not found.');
  }
  return apiSuccess(c, { deleted: true });
});

chatRoutes.get('/chats/:sessionId/messages', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const sinceRaw = c.req.query('since_seq');
  const sinceSeq = sinceRaw ? Number.parseInt(sinceRaw, 10) : 0;
  if (Number.isNaN(sinceSeq) || sinceSeq < 0) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'since_seq must be a non-negative integer.');
  }

  try {
    const session = await getChatSessionDetail(
      c.env.DB,
      user.id,
      c.req.param('sessionId'),
      sinceSeq,
    );
    if (!session) {
      return apiError(c, 404, 'NOT_FOUND', 'Chat session not found.');
    }
    return apiSuccess(c, {
      messages: session.messages,
      cursor_seq: session.cursor_seq,
    });
  } catch (error) {
    return handleChatError(c, error);
  }
});

chatRoutes.post('/chats/:sessionId/messages', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const body = (await c.req.json<PostChatMessageInput>()) ?? {};
    const result = await postChatMessage(
      c.env.DB,
      user.id,
      c.req.param('sessionId'),
      body,
      plannerForEnv(c.env, { sessionId: c.req.param('sessionId'), ownerUserId: user.id }),
      {
        environment: c.env.ENVIRONMENT,
        kv: c.env.KV,
        geo: geoContextFromRequest(c.req.raw, c.env.GEO_ROUTING_MODE),
        attachmentEnv: {
          ASSETS: c.env.ASSETS,
          KV: c.env.KV,
          AI: c.env.AI,
          ATTACHMENT_TO_MARKDOWN: c.env.ATTACHMENT_TO_MARKDOWN,
        },
        videoProcessEnv: {
          VIDEO_PROCESSOR_HTTP_URL: c.env.VIDEO_PROCESSOR_HTTP_URL ?? c.env.SNOW_MUX_HTTP_URL,
          VIDEO_PROCESSOR: c.env.VIDEO_PROCESSOR ?? c.env.SNOW_MUX,
          SNOW_MUX_HTTP_URL: c.env.SNOW_MUX_HTTP_URL,
          SNOW_MUX: c.env.SNOW_MUX,
        },
      },
    );
    if (!result) {
      return apiError(c, 404, 'NOT_FOUND', 'Chat session not found.');
    }
    return apiSuccess(c, result, 201);
  } catch (error) {
    return handleChatError(c, error);
  }
});

/**
 * B-draft: one-click My Crew from chat context (platform-billed Planner).
 * Persists private draft via My Crew create; returns crew_id for edit UI.
 */
chatRoutes.post('/chats/:sessionId/actions/build-crew', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const sessionId = c.req.param('sessionId');
  const idempotencyKey = c.req.header('Idempotency-Key');
  try {
    const body = (await c.req.json<BuildCrewFromChatInput>().catch(() => ({}))) ?? {};
    const result = await withIdempotency(
      c.env.DB,
      user.id,
      `chats.build_crew:${sessionId}`,
      idempotencyKey,
      body,
      () =>
        buildCrewFromChat(
          c.env.DB,
          user.id,
          sessionId,
          body,
          plannerForEnv(c.env, { sessionId, ownerUserId: user.id }),
          {
            environment: c.env.ENVIRONMENT,
            kv: c.env.KV,
            geo: geoContextFromRequest(c.req.raw, c.env.GEO_ROUTING_MODE),
            videoProcessEnv: {
              VIDEO_PROCESSOR_HTTP_URL: c.env.VIDEO_PROCESSOR_HTTP_URL ?? c.env.SNOW_MUX_HTTP_URL,
              VIDEO_PROCESSOR: c.env.VIDEO_PROCESSOR ?? c.env.SNOW_MUX,
              SNOW_MUX_HTTP_URL: c.env.SNOW_MUX_HTTP_URL,
              SNOW_MUX: c.env.SNOW_MUX,
            },
          },
        ),
    );
    if (!result) {
      return apiError(c, 404, 'NOT_FOUND', 'Chat session not found.');
    }
    return apiSuccess(c, result, 201);
  } catch (error) {
    if (error instanceof Error && error.message === 'IDEMPOTENCY_CONFLICT') {
      return apiError(
        c,
        409,
        'IDEMPOTENCY_CONFLICT',
        'Idempotency key reused with different payload.',
      );
    }
    return handleChatError(c, error);
  }
});

/** Flush optimistic local user messages; does not run planner. */
chatRoutes.post('/chats/:sessionId/flush', requireAuth, async (c) => {
  const user = getAuthUser(c);
  try {
    const body = (await c.req.json<FlushChatMessagesInput>()) ?? { messages: [] };
    const session = await flushChatMessages(
      c.env.DB,
      user.id,
      c.req.param('sessionId'),
      body,
    );
    if (!session) {
      return apiError(c, 404, 'NOT_FOUND', 'Chat session not found.');
    }
    return apiSuccess(c, session);
  } catch (error) {
    return handleChatError(c, error);
  }
});
