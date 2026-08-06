import { describe, expect, it } from 'vitest';
import { DEV_GOOGLE_OAUTH_CALLBACK_URI } from '../auth/google';
import { createAuthRoutes } from '../auth/routes';
import { hashSessionToken } from '../auth/crypto';
import { parseLocaleFromAcceptLanguage } from '../auth/locale';
import { requireAuth, getAuthUser } from '../auth/middleware';
import type { GoogleOAuthClient } from '../auth/types';
import type { Env } from '../env';
import app from '../app';
import { createMockD1, createMockKv, getMockTableRows, type MockD1 } from '../test/mock-d1';

const TRIAL_CREDITS = 420_000;

function createAuthEnv(overrides: Partial<Env> = {}): Env {
  return {
    ENVIRONMENT: 'test',
    PUBLIC_APP_URL: 'http://localhost:5173',
    PUBLIC_API_URL: 'http://localhost:8787',
    TASK_QUEUE_MODE: 'inline',
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:8787/v1/auth/google/callback',
    AUTH_COOKIE_NAME: 'btai_session',
    AUTH_SESSION_TTL_SECONDS: '604800',
    DB: createMockD1({
      promotional_credit_policies: [
        {
          id: 'promo-new-user-trial',
          policy_key: 'new_user_signup',
          amount_credits: TRIAL_CREDITS,
          entry_type: 'trial_grant',
          status: 'active',
        },
      ],
    }),
    KV: createMockKv(),
    ASSETS: {} as R2Bucket,
    ...overrides,
  };
}

function createMockGoogleClient(user = {
  sub: 'google-sub-1',
  email: 'creator@example.com',
  name: 'Creator',
  picture: 'https://example.com/avatar.png',
}): GoogleOAuthClient {
  return {
    async exchangeCode() {
      return { access_token: 'mock-access-token' };
    },
    async getUserInfo() {
      return user;
    },
  };
}

async function seedOAuthState(env: Env, state = 'oauth-state-1') {
  await env.KV.put(
    `oauth:state:${state}`,
    JSON.stringify({
      redirect_uri: 'http://localhost:5173',
      locale: 'zh-TW',
      created_at: new Date().toISOString(),
    }),
  );
  return state;
}

async function createSessionForUser(env: Env, db: MockD1, user: {
  id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  locale: 'en' | 'zh-TW' | 'zh-CN';
  created_at: string;
}) {
  const token = 'session-token-raw-value';
  const tokenHash = await hashSessionToken(token);
  const expiresAt = new Date(Date.now() + 60_000).toISOString();

  db.tables.set('users', {
    rows: [{ ...user, status: 'active' }],
  });
  db.tables.set('studio_profiles', {
    rows: [{ user_id: user.id, locale: user.locale }],
  });
  db.tables.set('sessions', {
    rows: [
      {
        id: 'session-1',
        user_id: user.id,
        token_hash: tokenHash,
        expires_at: expiresAt,
        revoked_at: null,
      },
    ],
  });

  return token;
}

describe('locale parsing', () => {
  it('maps Accept-Language to supported locales with en fallback', () => {
    expect(parseLocaleFromAcceptLanguage('zh-TW,zh;q=0.9')).toBe('zh-TW');
    expect(parseLocaleFromAcceptLanguage('zh-CN,zh;q=0.9')).toBe('zh-CN');
    expect(parseLocaleFromAcceptLanguage('fr-FR,fr;q=0.9')).toBe('en');
  });
});

describe('GET /v1/auth/google/start', () => {
  it('redirects to Google and stores oauth state in KV', async () => {
    const env = createAuthEnv();
    const response = await app.request(
      '/v1/auth/google/start?redirect_uri=http://localhost:5173&locale=zh-TW',
      {
        headers: { 'Accept-Language': 'en-US,en;q=0.9' },
      },
      env,
    );

    expect(response.status).toBe(302);
    const location = response.headers.get('Location');
    expect(location).toContain('https://accounts.google.com/o/oauth2/v2/auth');
    expect(location).toContain('client_id=test-google-client-id');
    expect(location).toContain('state=');
    expect(new URL(location!).searchParams.get('redirect_uri')).toBe(DEV_GOOGLE_OAUTH_CALLBACK_URI);

    const state = new URL(location!).searchParams.get('state');
    const stored = await env.KV.get(`oauth:state:${state}`);
    expect(stored).toContain('"locale":"zh-TW"');
    expect(stored).toContain('"redirect_uri":"http://localhost:5173"');
  });
});

describe('GET /v1/auth/google/callback', () => {
  it('creates a new user, wallet, trial credits, and session cookie', async () => {
    const db = createMockD1({
      promotional_credit_policies: [
        {
          id: 'promo-new-user-trial',
          policy_key: 'new_user_signup',
          amount_credits: TRIAL_CREDITS,
          entry_type: 'trial_grant',
          status: 'active',
        },
      ],
    });
    const env = createAuthEnv({ DB: db });
    const state = await seedOAuthState(env);
    const authApp = createAuthRoutes(createMockGoogleClient());

    const response = await authApp.request(
      `/google/callback?code=auth-code&state=${state}`,
      {},
      env,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('http://localhost:5173');
    const setCookie = response.headers.get('Set-Cookie');
    expect(setCookie).toContain('btai_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    const users = getMockTableRows(db, 'users');
    expect(users).toHaveLength(1);
    expect(users[0].email).toBe('creator@example.com');

    const profiles = getMockTableRows(db, 'studio_profiles');
    expect(profiles).toHaveLength(1);
    expect(profiles[0].locale).toBe('zh-TW');

    const wallets = getMockTableRows(db, 'wallets');
    expect(wallets).toHaveLength(1);
    expect(wallets[0].balance_credits).toBe(TRIAL_CREDITS);

    const ledger = getMockTableRows(db, 'ledger_entries');
    expect(ledger).toHaveLength(1);
    expect(ledger[0].entry_type).toBe('trial_grant');
    expect(ledger[0].amount_credits).toBe(TRIAL_CREDITS);

    const sessions = getMockTableRows(db, 'sessions');
    expect(sessions).toHaveLength(1);
    expect(sessions[0].user_id).toBe(users[0].id);
  });

  it('returns an oauth error for invalid state', async () => {
    const env = createAuthEnv();

    const response = await app.request(
      '/v1/auth/google/callback?code=auth-code&state=missing-state',
      {},
      env,
    );

    expect(response.status).toBe(400);
    const body = (await response.json()) as { code: string; request_id: string };
    expect(body.code).toBe('AUTH_OAUTH_STATE_INVALID');
    expect(body.request_id).toMatch(/^[0-9a-f-]{36}$/i);
  });
});

describe('auth session middleware', () => {
  it('returns 401 without a session cookie', async () => {
    const env = createAuthEnv();
    const response = await app.request('/v1/auth/session', {}, env);

    expect(response.status).toBe(401);
    const body = (await response.json()) as { code: string; request_id: string };
    expect(body.code).toBe('UNAUTHORIZED');
    expect(body.request_id).toBeTruthy();
  });

  it('returns the active session for authenticated requests', async () => {
    const db = createMockD1({
      promotional_credit_policies: [
        {
          id: 'promo-new-user-trial',
          policy_key: 'new_user_signup',
          amount_credits: TRIAL_CREDITS,
          entry_type: 'trial_grant',
          status: 'active',
        },
      ],
    });
    const env = createAuthEnv({ DB: db });
    const token = await createSessionForUser(env, db, {
      id: 'user-1',
      email: 'creator@example.com',
      display_name: 'Creator',
      avatar_url: null,
      locale: 'zh-TW',
      created_at: '2026-07-26T00:00:00.000Z',
    });

    const response = await app.request(
      '/v1/auth/session',
      {
        headers: { Cookie: `btai_session=${token}` },
      },
      env,
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { user: { email: string; locale: string }; expires_at: string };
      request_id: string;
    };
    expect(body.data.user.email).toBe('creator@example.com');
    expect(body.data.user.locale).toBe('zh-TW');
    expect(body.data.expires_at).toBeTruthy();
    expect(body.request_id).toBeTruthy();
  });

  it('can be reused by protected routes', async () => {
    const { Hono } = await import('hono');
    const protectedApp = new Hono<{ Bindings: Env; Variables: { requestId: string; user?: { id: string } } }>();
    protectedApp.use('*', async (c, next) => {
      c.set('requestId', crypto.randomUUID());
      await next();
    });
    protectedApp.get('/protected', requireAuth, (c) => c.json({ user_id: getAuthUser(c).id }));

    const db = createMockD1();
    const env = createAuthEnv({ DB: db });
    const token = await createSessionForUser(env, db, {
      id: 'user-protected',
      email: 'protected@example.com',
      display_name: null,
      avatar_url: null,
      locale: 'en',
      created_at: '2026-07-26T00:00:00.000Z',
    });

    const unauthorized = await protectedApp.request('/protected', {}, env);
    expect(unauthorized.status).toBe(401);

    const authorized = await protectedApp.request(
      '/protected',
      { headers: { Cookie: `btai_session=${token}` } },
      env,
    );
    expect(authorized.status).toBe(200);
    expect(await authorized.json()).toEqual({ user_id: 'user-protected' });
  });
});

describe('POST /v1/auth/logout', () => {
  it('revokes the session and clears the cookie', async () => {
    const db = createMockD1();
    const env = createAuthEnv({ DB: db });
    const token = await createSessionForUser(env, db, {
      id: 'user-1',
      email: 'creator@example.com',
      display_name: 'Creator',
      avatar_url: null,
      locale: 'en',
      created_at: '2026-07-26T00:00:00.000Z',
    });

    const response = await app.request(
      '/v1/auth/logout',
      {
        method: 'POST',
        headers: { Cookie: `btai_session=${token}` },
      },
      env,
    );

    expect(response.status).toBe(204);
    expect(response.headers.get('Set-Cookie')).toContain('Max-Age=0');

    const sessions = getMockTableRows(db, 'sessions');
    expect(sessions[0].revoked_at).toBeTruthy();
  });
});
