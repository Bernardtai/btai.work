import { APP_VERSION } from '../../app-version';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { adminRoutes } from './admin/routes';
import { isAdminOriginAllowed } from './admin-auth/config';
import { artifactRoutes } from './artifacts/routes';
import { assetRoutes } from './assets/routes';
import { authRoutes } from './auth/routes';
import { billingRoutes } from './billing/routes';
import { catalogRoutes } from './catalog/routes';
import { chatRoutes } from './chats/routes';
import { crewRoutes } from './crews/routes';
import type { HonoEnv } from './env';
import { feedbackRoutes } from './feedback/routes';
import { apiError, apiSuccess } from './http/envelope';
import { resolvePlannerProviderMode } from './planner/planner-env';
import { quoteRoutes } from './quotes/routes';
import { syncRoutes } from './sync/routes';
import { taskRoutes } from './tasks/routes';
import { walletRoutes } from './wallet/routes';

const app = new Hono<HonoEnv>();

app.use('*', async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);
  c.header('X-Request-Id', requestId);
  c.header('Cache-Control', 'no-store');
  await next();
});

app.use(
  '*',
  cors({
    origin: (origin, c) => {
      const appUrl = c.env.PUBLIC_APP_URL.replace(/\/$/, '');
      if (!origin) return appUrl;
      if (origin === appUrl || origin.startsWith('http://localhost:')) return origin;
      if (isAdminOriginAllowed(origin, c.env)) return origin;
      const adminUrl = c.env.PUBLIC_ADMIN_URL?.replace(/\/$/, '');
      if (adminUrl && origin === adminUrl) return origin;
      return appUrl;
    },
    credentials: true,
    // Cross-origin fetch (Vite → Worker) must read download filename; CD is not safelisted.
    exposeHeaders: ['Content-Disposition', 'Content-Type', 'X-Request-Id'],
  }),
);

const v1 = new Hono<HonoEnv>();

v1.get('/health', async (c) => {
  const includeDb = c.req.query('db') === '1';
  const mode = resolvePlannerProviderMode(c.env);
  const base = {
    ok: true,
    service: 'btai-work-v2-api',
    version: APP_VERSION,
    environment: c.env.ENVIRONMENT,
    api_base: `${c.env.PUBLIC_API_URL.replace(/\/$/, '')}/v1`,
    task_queue_mode: c.env.TASK_QUEUE_MODE ?? 'cloudflare',
    /** Non-secret test-mode signals for UI banner (never include keys). */
    mock_ai_providers: mode.mock_ai_providers,
    scripted_planner: mode.scripted_planner,
  };

  if (!includeDb) {
    return apiSuccess(c, base);
  }

  try {
    const row = await c.env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='users'",
    ).first<{ name: string }>();
    return apiSuccess(c, {
      ...base,
      db: {
        ok: Boolean(row?.name),
        database: 'btai-work-v2',
      },
    });
  } catch {
    return apiSuccess(c, {
      ...base,
      db: { ok: false, database: 'btai-work-v2' },
    });
  }
});

v1.route('/', syncRoutes);
v1.route('/auth', authRoutes);
v1.route('/admin', adminRoutes);
v1.route('/', catalogRoutes);
v1.route('/', crewRoutes);
v1.route('/', chatRoutes);
v1.route('/', feedbackRoutes);
v1.route('/', assetRoutes);
v1.route('/', artifactRoutes);
v1.route('/', quoteRoutes);
v1.route('/', taskRoutes);
v1.route('/', walletRoutes);
v1.route('/', billingRoutes);

app.route('/v1', v1);

app.get('/', (c) =>
  c.json({
    service: 'btai.work API',
    version: 'v2',
    docs: `${c.env.PUBLIC_API_URL.replace(/\/$/, '')}/v1/health`,
    message: 'Use /v1/* endpoints. Legacy /api/* routes are no longer served.',
  }),
);

app.all('/api/*', (c) =>
  apiError(
    c,
    404,
    'LEGACY_ROUTE_DEPRECATED',
    'Legacy /api routes were retired with btai.work v2. Use /v1/* instead.',
  ),
);

app.notFound((c) => apiError(c, 404, 'NOT_FOUND', 'Route not found.'));

app.onError((err, c) => {
  console.error('[btai-work-v2-api] unhandled error', err);
  return apiError(c, 503, 'INTERNAL_ERROR', 'Unexpected server error.');
});

export default app;
