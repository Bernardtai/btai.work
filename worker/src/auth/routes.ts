import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { apiError, apiSuccess } from '../http/envelope';
import { OAUTH_STATE_TTL_SECONDS } from './config';
import {
  buildGoogleAuthUrl,
  createGoogleOAuthClient,
  resolveGoogleOAuthCallbackUri,
  resolveOAuthRedirectUri,
} from './google';
import { normalizeLocale, parseLocaleFromAcceptLanguage } from './locale';
import { requireAuth, getAuthSession, getAuthUser } from './middleware';
import { findOrCreateGoogleUser } from './register';
import {
  buildClearedSessionCookie,
  buildSessionCookie,
  createSession,
  revokeSession,
} from './session';
import type { GoogleOAuthClient, Locale, OAuthStatePayload } from './types';
import {
  desktopOAuthStateKey,
  generateCodeChallenge,
  generateCodeVerifier,
  type DesktopAuthStatePayload,
} from './desktop';
import {
  evaluateTestSessionEligibility,
  issueTestSession,
  normalizeTestSessionEmail,
  providedTestSessionSecret,
  timingSafeEqualString,
} from './test-session';

function oauthStateKey(state: string): string {
  return `oauth:state:${state}`;
}

async function storeOAuthState(
  kv: KVNamespace,
  state: string,
  payload: OAuthStatePayload,
): Promise<void> {
  await kv.put(oauthStateKey(state), JSON.stringify(payload), {
    expirationTtl: OAUTH_STATE_TTL_SECONDS,
  });
}

async function consumeOAuthState(
  kv: KVNamespace,
  state: string,
): Promise<OAuthStatePayload | null> {
  const key = oauthStateKey(state);
  const raw = await kv.get(key);
  if (!raw) return null;
  await kv.delete(key);
  try {
    return JSON.parse(raw) as OAuthStatePayload;
  } catch {
    return null;
  }
}

function resolveStartLocale(
  localeQuery: string | undefined,
  acceptLanguage: string | null,
): Locale {
  return normalizeLocale(localeQuery) ?? parseLocaleFromAcceptLanguage(acceptLanguage);
}

export function createAuthRoutes(googleClient?: GoogleOAuthClient) {
  const auth = new Hono<HonoEnv>();

  auth.get('/google/start', async (c) => {
    if (!c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET) {
      return apiError(c, 503, 'AUTH_NOT_CONFIGURED', 'Google OAuth is not configured.');
    }

    const redirectUri = resolveOAuthRedirectUri(c.env, c.req.query('redirect_uri'));
    const locale = resolveStartLocale(
      c.req.query('locale'),
      c.req.header('Accept-Language') ?? null,
    );
    const state = crypto.randomUUID();

    await storeOAuthState(c.env.KV, state, {
      redirect_uri: redirectUri,
      locale,
      created_at: new Date().toISOString(),
    });

    const googleRedirectUri = resolveGoogleOAuthCallbackUri(c.env);
    if (c.env.ENVIRONMENT === 'development') {
      console.log('[auth] Google OAuth redirect_uri (register in Google Console):', googleRedirectUri);
    }
    const authUrl = buildGoogleAuthUrl(c.env, state, googleRedirectUri);
    return c.redirect(authUrl, 302);
  });

  auth.get('/google/callback', async (c) => {
    const oauthError = c.req.query('error');
    if (oauthError) {
      return apiError(
        c,
        400,
        'AUTH_OAUTH_DENIED',
        'Google sign-in was cancelled or denied.',
        { provider_error: oauthError },
      );
    }

    const code = c.req.query('code');
    const state = c.req.query('state');
    if (!code || !state) {
      return apiError(c, 400, 'AUTH_OAUTH_INVALID_REQUEST', 'Missing OAuth code or state.');
    }

    const oauthState = await consumeOAuthState(c.env.KV, state);
    if (!oauthState) {
      return apiError(c, 400, 'AUTH_OAUTH_STATE_INVALID', 'OAuth state is invalid or expired.');
    }

    const client = googleClient ?? createGoogleOAuthClient(c.env);
    let googleUser;
    try {
      const token = await client.exchangeCode(code, resolveGoogleOAuthCallbackUri(c.env));
      googleUser = await client.getUserInfo(token.access_token);
    } catch {
      return apiError(c, 400, 'AUTH_OAUTH_EXCHANGE_FAILED', 'Failed to complete Google sign-in.');
    }

    const { user } = await findOrCreateGoogleUser(c.env.DB, googleUser, oauthState.locale);
    const { token: sessionToken, session } = await createSession(c.env.DB, user.id, c.env);

    const response = c.redirect(oauthState.redirect_uri, 302);
    response.headers.set(
      'Set-Cookie',
      buildSessionCookie(c.env, sessionToken, new Date(session.expires_at)),
    );
    return response;
  });

  auth.post('/desktop/start', async (c) => {
    const body = await c.req.json<{
      device_label: string;
      platform: 'desktop';
      locale?: Locale;
    }>();

    const state = crypto.randomUUID();
    const codeVerifier = generateCodeVerifier();
    const locale = resolveStartLocale(body.locale, c.req.header('Accept-Language') ?? null);
    const expiresAt = new Date(Date.now() + OAUTH_STATE_TTL_SECONDS * 1000).toISOString();

    const payload: DesktopAuthStatePayload = {
      code_verifier: codeVerifier,
      device_label: body.device_label,
      locale,
      created_at: new Date().toISOString(),
    };

    await c.env.KV.put(desktopOAuthStateKey(state), JSON.stringify(payload), {
      expirationTtl: OAUTH_STATE_TTL_SECONDS,
    });

    const challenge = generateCodeChallenge(codeVerifier);
    const redirectUri = 'btai://auth/callback';
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', c.env.GOOGLE_CLIENT_ID);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', challenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');

    return apiSuccess(c, {
      auth_url: authUrl.toString(),
      state,
      expires_at: expiresAt,
    });
  });

  auth.post('/desktop/exchange', async (c) => {
    const body = await c.req.json<{
      code: string;
      state: string;
      code_verifier: string;
    }>();

    const raw = await c.env.KV.get(desktopOAuthStateKey(body.state));
    if (!raw) {
      return apiError(c, 400, 'AUTH_OAUTH_STATE_INVALID', 'OAuth state is invalid or expired.');
    }
    await c.env.KV.delete(desktopOAuthStateKey(body.state));

    const payload = JSON.parse(raw) as DesktopAuthStatePayload;
    if (payload.code_verifier !== body.code_verifier) {
      return apiError(c, 400, 'AUTH_PKCE_INVALID', 'PKCE verifier mismatch.');
    }

    const client = googleClient ?? createGoogleOAuthClient(c.env);
    let googleUser;
    try {
      const token = await client.exchangeCode(body.code, 'btai://auth/callback');
      googleUser = await client.getUserInfo(token.access_token);
    } catch {
      return apiError(c, 400, 'AUTH_OAUTH_EXCHANGE_FAILED', 'Failed to complete Google sign-in.');
    }

    const { user } = await findOrCreateGoogleUser(
      c.env.DB,
      googleUser,
      payload.locale as Locale,
    );
    const { token: sessionToken, session } = await createSession(c.env.DB, user.id, c.env);

    const response = apiSuccess(c, {
      user,
      expires_at: session.expires_at,
    });
    response.headers.set(
      'Set-Cookie',
      buildSessionCookie(c.env, sessionToken, new Date(session.expires_at)),
    );
    return response;
  });

  auth.get('/session', requireAuth, (c) => {
    const user = getAuthUser(c);
    const session = getAuthSession(c);
    return apiSuccess(c, {
      user,
      expires_at: session.expires_at,
    });
  });

  /**
   * Dev/test-only: issue a real HttpOnly session cookie for Playwright E2E.
   * Fail-closed in production (404). Requires TEST_SESSION_SECRET via header
   * `X-Test-Session-Secret` (or JSON body.secret) — never hardcode in clients.
   */
  auth.post('/test-session', async (c) => {
    const eligibility = evaluateTestSessionEligibility(c.env);
    if (!eligibility.ok) {
      return apiError(c, eligibility.status, eligibility.code, eligibility.message);
    }

    const configured = c.env.TEST_SESSION_SECRET!.trim();
    let body: {
      secret?: string;
      locale?: Locale;
      credits?: number;
      /** Dev/test only: reuse or create session for this email (no Google password). */
      email?: string;
    } | null = null;
    try {
      body = (await c.req.json()) as {
        secret?: string;
        locale?: Locale;
        credits?: number;
        email?: string;
      };
    } catch {
      body = null;
    }

    const provided = providedTestSessionSecret(
      c.req.header('X-Test-Session-Secret') ?? undefined,
      body?.secret,
    );
    if (!provided || !timingSafeEqualString(provided, configured)) {
      return apiError(c, 403, 'TEST_SESSION_FORBIDDEN', 'Invalid test session secret.');
    }

    const credits =
      typeof body?.credits === 'number' && Number.isFinite(body.credits) && body.credits >= 0
        ? Math.floor(body.credits)
        : undefined;

    let email: string | undefined;
    if (typeof body?.email === 'string' && body.email.trim()) {
      try {
        email = normalizeTestSessionEmail(body.email) ?? undefined;
      } catch {
        return apiError(c, 400, 'TEST_SESSION_EMAIL_INVALID', 'Invalid email for test session.');
      }
    }

    const { user, token, expires_at } = await issueTestSession(c.env, {
      locale: normalizeLocale(body?.locale) ?? 'zh-TW',
      ...(credits != null ? { credits } : {}),
      ...(email ? { email } : {}),
    });

    const response = apiSuccess(c, {
      user,
      expires_at,
    });
    response.headers.set(
      'Set-Cookie',
      buildSessionCookie(c.env, token, new Date(expires_at)),
    );
    return response;
  });

  auth.post('/logout', requireAuth, async (c) => {
    const session = getAuthSession(c);
    await revokeSession(c.env.DB, session.id);

    const response = c.body(null, 204);
    response.headers.set('Set-Cookie', buildClearedSessionCookie(c.env));
    return response;
  });

  return auth;
}

export const authRoutes = createAuthRoutes();
