import { Hono } from 'hono';
import {
  bootstrapAdminFromEnv,
  listAdminUsers,
  loginAdmin,
} from '../admin-auth/service';
import {
  getAdminSession,
  getAdminUser,
  requireAdmin,
} from '../admin-auth/middleware';
import {
  buildAdminSessionCookie,
  buildClearedAdminSessionCookie,
  createAdminSession,
  findActiveAdminSessionByToken,
  readAdminSessionTokenFromRequest,
  revokeAdminSession,
} from '../admin-auth/session';
import type { CatalogDocument, CatalogWorker } from '../catalog/document-types';
import {
  createDraftWorker,
  discardDraft,
  getDraftCatalog,
  getPublishedCatalog,
  patchDraftWorker,
  publishDraft,
  reloadDraftFromSeed,
  replaceDraftCatalog,
  syncSeedOverlaysOntoDraft,
} from '../catalog/store';
import type { HonoEnv } from '../env';
import { apiError, apiSuccess } from '../http/envelope';

export const adminRoutes = new Hono<HonoEnv>();

function catalogOpts(c: { env: { ENVIRONMENT: string } }) {
  return { environment: c.env.ENVIRONMENT };
}

// ---------------------------------------------------------------------------
// Session (AdminAuth)
// ---------------------------------------------------------------------------

adminRoutes.post('/session', async (c) => {
  const bootstrap = await bootstrapAdminFromEnv(c.env.DB, c.env);
  if (bootstrap.status === 'fail_closed') {
    return apiError(
      c,
      503,
      'ADMIN_BOOTSTRAP_REQUIRED',
      'No admin users exist and ADMIN_LOGIN/ADMIN_PASS are not configured.',
    );
  }
  if (bootstrap.status === 'skipped') {
    return apiError(
      c,
      503,
      'ADMIN_BOOTSTRAP_REQUIRED',
      'No admin users exist. Set ADMIN_LOGIN and ADMIN_PASS to bootstrap.',
    );
  }

  let body: { username?: string; password?: string };
  try {
    body = (await c.req.json()) as { username?: string; password?: string };
  } catch {
    return apiError(c, 400, 'INVALID_BODY', 'Expected JSON body with username and password.');
  }

  const username = body.username?.trim() ?? '';
  const password = body.password ?? '';
  if (!username || !password) {
    return apiError(c, 400, 'INVALID_BODY', 'username and password are required.');
  }

  const admin = await loginAdmin(c.env.DB, username, password);
  if (!admin) {
    return apiError(c, 401, 'INVALID_CREDENTIALS', 'Invalid username or password.');
  }

  const { token, session } = await createAdminSession(c.env.DB, admin.id, c.env);
  const expiresAt = new Date(session.expires_at);
  c.header('Set-Cookie', buildAdminSessionCookie(c.env, token, expiresAt));

  return apiSuccess(c, {
    admin: {
      id: admin.id,
      username: admin.username,
      status: admin.status,
    },
    expires_at: session.expires_at,
  });
});

adminRoutes.get('/session', async (c) => {
  await bootstrapAdminFromEnv(c.env.DB, c.env);
  const token = readAdminSessionTokenFromRequest(c, c.env);
  if (!token) {
    return apiError(c, 401, 'UNAUTHORIZED', 'Admin authentication required.');
  }
  const active = await findActiveAdminSessionByToken(c.env.DB, token);
  if (!active) {
    return apiError(c, 401, 'UNAUTHORIZED', 'Admin authentication required.');
  }
  return apiSuccess(c, {
    admin: {
      id: active.admin.id,
      username: active.admin.username,
      status: active.admin.status,
    },
    expires_at: active.session.expires_at,
  });
});

adminRoutes.delete('/session', async (c) => {
  const token = readAdminSessionTokenFromRequest(c, c.env);
  if (token) {
    const active = await findActiveAdminSessionByToken(c.env.DB, token);
    if (active) {
      await revokeAdminSession(c.env.DB, active.session.id);
    }
  }
  c.header('Set-Cookie', buildClearedAdminSessionCookie(c.env));
  return apiSuccess(c, { ok: true });
});

// ---------------------------------------------------------------------------
// Guarded routes (mounted sub-app so /session stays public)
// ---------------------------------------------------------------------------

const secured = new Hono<HonoEnv>();
secured.use('*', requireAdmin);

secured.get('/admin-users', async (c) => {
  const users = await listAdminUsers(c.env.DB);
  return apiSuccess(c, {
    admin_users: users.map((u) => ({
      id: u.id,
      username: u.username,
      status: u.status,
      created_at: u.created_at,
    })),
  });
});

secured.get('/users', async (c) => {
  const result = await c.env.DB.prepare(
    `SELECT
       u.id,
       u.email,
       u.display_name,
       u.status,
       u.created_at,
       COALESCE(w.balance_credits, 0) AS balance_credits,
       COALESCE(w.reserved_credits, 0) AS reserved_credits
     FROM users u
     LEFT JOIN wallets w ON w.user_id = u.id
     WHERE u.id != 'platform-official'
     ORDER BY u.created_at DESC
     LIMIT 200`,
  ).all<{
    id: string;
    email: string;
    display_name: string | null;
    status: string;
    created_at: string;
    balance_credits: number;
    reserved_credits: number;
  }>();

  return apiSuccess(c, {
    users: (result.results ?? []).map((row) => ({
      id: row.id,
      email: row.email,
      display_name: row.display_name,
      status: row.status,
      created_at: row.created_at,
      credits: {
        available: row.balance_credits,
        reserved: row.reserved_credits,
      },
    })),
  });
});

secured.get('/catalog/draft', async (c) => {
  const draft = await getDraftCatalog(c.env.DB, catalogOpts(c));
  return apiSuccess(c, {
    lane: 'draft',
    catalog_version: draft.catalog_version,
    updated_at: draft.updated_at,
    catalog: draft.payload,
  });
});

secured.get('/catalog/published', async (c) => {
  const published = await getPublishedCatalog(c.env.DB, catalogOpts(c));
  return apiSuccess(c, {
    lane: 'published',
    catalog_version: published.catalog_version,
    updated_at: published.updated_at,
    catalog: published.payload,
  });
});

secured.put('/catalog/draft', async (c) => {
  const admin = getAdminUser(c);
  let body: { catalog?: CatalogDocument };
  try {
    body = (await c.req.json()) as { catalog?: CatalogDocument };
  } catch {
    return apiError(c, 400, 'INVALID_BODY', 'Expected JSON body with catalog.');
  }
  if (!body.catalog) {
    return apiError(c, 400, 'INVALID_BODY', 'catalog is required.');
  }

  try {
    const draft = await replaceDraftCatalog(
      c.env.DB,
      body.catalog,
      admin.id,
      catalogOpts(c),
    );
    return apiSuccess(c, {
      lane: 'draft',
      catalog_version: draft.catalog_version,
      updated_at: draft.updated_at,
      catalog: draft.payload,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'CATALOG_VALIDATION_FAILED') {
      const issues = (error as Error & { issues?: unknown }).issues ?? null;
      return apiError(c, 400, 'CATALOG_VALIDATION_FAILED', 'Draft catalog failed validation.', issues);
    }
    throw error;
  }
});

secured.get('/workers/:workerId', async (c) => {
  const workerId = c.req.param('workerId');
  const draft = await getDraftCatalog(c.env.DB, catalogOpts(c));
  const worker = draft.payload.workers.find((w) => w.id === workerId);
  if (!worker) {
    return apiError(c, 404, 'WORKER_NOT_FOUND', `Worker not found: ${workerId}`);
  }
  const modelRoute = worker.model_route
    ? draft.payload.model_routes?.[worker.model_route] ?? null
    : null;
  const rateCards: Record<string, unknown> = {};
  for (const rateId of worker.rate_card_ids ?? []) {
    const card = draft.payload.rate_cards?.[rateId];
    if (card) rateCards[rateId] = card;
  }
  return apiSuccess(c, {
    catalog_version: draft.catalog_version,
    updated_at: draft.updated_at,
    worker,
    model_route: modelRoute,
    rate_cards: rateCards,
  });
});

secured.post('/workers', async (c) => {
  const admin = getAdminUser(c);
  let body: CatalogWorker;
  try {
    body = (await c.req.json()) as CatalogWorker;
  } catch {
    return apiError(c, 400, 'INVALID_BODY', 'Expected JSON body for new worker.');
  }

  try {
    const draft = await createDraftWorker(c.env.DB, body, admin.id);
    const worker = draft.payload.workers.find((w) => w.id === body.id);
    return apiSuccess(c, {
      catalog_version: draft.catalog_version,
      updated_at: draft.updated_at,
      worker,
    }, 201);
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKER_ID_REQUIRED') {
      return apiError(c, 400, 'WORKER_ID_REQUIRED', 'worker id is required.');
    }
    if (error instanceof Error && error.message === 'WORKER_ALREADY_EXISTS') {
      return apiError(c, 409, 'WORKER_ALREADY_EXISTS', `Worker already exists: ${body.id}`);
    }
    if (error instanceof Error && error.message === 'CATALOG_VALIDATION_FAILED') {
      const issues = (error as Error & { issues?: unknown }).issues ?? null;
      return apiError(c, 400, 'CATALOG_VALIDATION_FAILED', 'Draft catalog failed validation.', issues);
    }
    throw error;
  }
});

secured.patch('/workers/:workerId', async (c) => {
  const admin = getAdminUser(c);
  const workerId = c.req.param('workerId');
  let patch: Partial<CatalogWorker>;
  try {
    patch = (await c.req.json()) as Partial<CatalogWorker>;
  } catch {
    return apiError(c, 400, 'INVALID_BODY', 'Expected JSON patch body.');
  }

  try {
    const draft = await patchDraftWorker(c.env.DB, workerId, patch, admin.id);
    const worker = draft.payload.workers.find((w) => w.id === workerId);
    return apiSuccess(c, {
      catalog_version: draft.catalog_version,
      updated_at: draft.updated_at,
      worker,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKER_NOT_FOUND') {
      return apiError(c, 404, 'WORKER_NOT_FOUND', `Worker not found: ${workerId}`);
    }
    if (error instanceof Error && error.message === 'CATALOG_VALIDATION_FAILED') {
      const issues = (error as Error & { issues?: unknown }).issues ?? null;
      return apiError(c, 400, 'CATALOG_VALIDATION_FAILED', 'Draft catalog failed validation.', issues);
    }
    throw error;
  }
});

secured.post('/catalog/sync-seed-overlays', async (c) => {
  const admin = getAdminUser(c);
  try {
    const result = await syncSeedOverlaysOntoDraft(c.env.DB, admin.id);
    return apiSuccess(c, {
      updated_worker_ids: result.updated_worker_ids,
      catalog_version: result.catalog.catalog_version,
      updated_at: result.catalog.updated_at,
      catalog: result.catalog.payload,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'CATALOG_VALIDATION_FAILED') {
      const issues = (error as Error & { issues?: unknown }).issues ?? null;
      return apiError(c, 400, 'CATALOG_VALIDATION_FAILED', 'Draft catalog failed validation.', issues);
    }
    throw error;
  }
});

/**
 * DANGEROUS: replace draft with repo seed (worker id migrations).
 * Body: { confirm: "RELOAD_DRAFT_FROM_SEED" }
 */
secured.post('/catalog/reload-draft-from-seed', async (c) => {
  const admin = getAdminUser(c);
  let body: { confirm?: string } = {};
  try {
    body = (await c.req.json()) as { confirm?: string };
  } catch {
    // empty
  }
  try {
    const draft = await reloadDraftFromSeed(c.env.DB, admin.id, {
      confirm: body.confirm,
    });
    return apiSuccess(c, {
      lane: 'draft',
      catalog_version: draft.catalog_version,
      updated_at: draft.updated_at,
      catalog: draft.payload,
      warning:
        'Draft replaced from plan/worker-catalog.json. Published lane unchanged until you publish.',
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'RELOAD_CONFIRMATION_REQUIRED') {
      return apiError(
        c,
        400,
        'RELOAD_CONFIRMATION_REQUIRED',
        'Send JSON body { "confirm": "RELOAD_DRAFT_FROM_SEED" } to proceed.',
      );
    }
    if (error instanceof Error && error.message === 'CATALOG_VALIDATION_FAILED') {
      const issues = (error as Error & { issues?: unknown }).issues ?? null;
      return apiError(c, 400, 'CATALOG_VALIDATION_FAILED', 'Seed catalog failed validation.', issues);
    }
    throw error;
  }
});

secured.patch('/rate-cards/:rateCardId', async (c) => {
  const admin = getAdminUser(c);
  const rateCardId = c.req.param('rateCardId');
  let patch: Record<string, unknown>;
  try {
    patch = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return apiError(c, 400, 'INVALID_BODY', 'Expected JSON patch body.');
  }

  const draft = await getDraftCatalog(c.env.DB);
  const cards = draft.payload.rate_cards ?? {};
  if (!cards[rateCardId]) {
    return apiError(c, 404, 'RATE_CARD_NOT_FOUND', `Rate card not found: ${rateCardId}`);
  }
  cards[rateCardId] = { ...cards[rateCardId], ...patch };
  draft.payload.rate_cards = cards;

  try {
    const saved = await replaceDraftCatalog(c.env.DB, draft.payload, admin.id);
    return apiSuccess(c, {
      catalog_version: saved.catalog_version,
      updated_at: saved.updated_at,
      rate_card: saved.payload.rate_cards?.[rateCardId],
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'CATALOG_VALIDATION_FAILED') {
      const issues = (error as Error & { issues?: unknown }).issues ?? null;
      return apiError(c, 400, 'CATALOG_VALIDATION_FAILED', 'Draft catalog failed validation.', issues);
    }
    throw error;
  }
});

secured.patch('/model-routes/:routeId', async (c) => {
  const admin = getAdminUser(c);
  const routeId = c.req.param('routeId');
  let patch: Record<string, unknown>;
  try {
    patch = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return apiError(c, 400, 'INVALID_BODY', 'Expected JSON patch body.');
  }

  const draft = await getDraftCatalog(c.env.DB);
  const routes = draft.payload.model_routes ?? {};
  if (!routes[routeId]) {
    return apiError(c, 404, 'MODEL_ROUTE_NOT_FOUND', `Model route not found: ${routeId}`);
  }
  routes[routeId] = { ...routes[routeId], ...patch };
  draft.payload.model_routes = routes;

  try {
    const saved = await replaceDraftCatalog(c.env.DB, draft.payload, admin.id);
    return apiSuccess(c, {
      catalog_version: saved.catalog_version,
      updated_at: saved.updated_at,
      model_route: saved.payload.model_routes?.[routeId],
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'CATALOG_VALIDATION_FAILED') {
      const issues = (error as Error & { issues?: unknown }).issues ?? null;
      return apiError(c, 400, 'CATALOG_VALIDATION_FAILED', 'Draft catalog failed validation.', issues);
    }
    throw error;
  }
});

secured.post('/catalog/publish', async (c) => {
  const admin = getAdminUser(c);
  let note: string | undefined;
  try {
    const body = (await c.req.json()) as { note?: string };
    note = body.note;
  } catch {
    // empty body OK
  }

  try {
    const result = await publishDraft(c.env.DB, admin.id, note);
    return apiSuccess(c, {
      catalog_version: result.catalog_version,
      published_at: result.published_at,
      published_by: admin.username,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'CATALOG_VALIDATION_FAILED') {
      const issues = (error as Error & { issues?: unknown }).issues ?? null;
      return apiError(c, 400, 'CATALOG_VALIDATION_FAILED', 'Draft catalog failed validation.', issues);
    }
    throw error;
  }
});

secured.post('/catalog/discard', async (c) => {
  const admin = getAdminUser(c);
  const draft = await discardDraft(c.env.DB, admin.id);
  return apiSuccess(c, {
    lane: 'draft',
    catalog_version: draft.catalog_version,
    updated_at: draft.updated_at,
    catalog: draft.payload,
  });
});

secured.get('/crews', async (c) => {
  const published = await getPublishedCatalog(c.env.DB, catalogOpts(c));
  const official = published.payload.crews.filter(
    (crew) => crew.executable === true || typeof crew.executable === 'boolean',
  );
  return apiSuccess(c, {
    catalog_version: published.catalog_version,
    crews: official.map((crew) => ({
      id: crew.id,
      title: crew.title,
      title_en: crew.title_en,
      executable: Boolean(crew.executable),
      step_count: Array.isArray(crew.steps) ? crew.steps.length : 0,
    })),
  });
});

secured.get('/usage', async (c) => {
  void getAdminSession(c);
  return apiSuccess(c, {
    status: 'coming_soon',
    message: '用量報表即將推出',
  });
});

adminRoutes.route('/', secured);
