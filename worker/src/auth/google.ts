import type { Env } from '../env';
import type { GoogleOAuthClient, GoogleUserInfo } from './types';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

export function buildGoogleAuthUrl(
  env: Env,
  state: string,
  redirectUri: string,
): string {
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    access_type: 'online',
    prompt: 'select_account',
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export function createGoogleOAuthClient(env: Env, fetchImpl: typeof fetch = fetch): GoogleOAuthClient {
  return {
    async exchangeCode(code: string, redirectUri: string) {
      const body = new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      });

      const response = await fetchImpl(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });

      if (!response.ok) {
        throw new Error('GOOGLE_TOKEN_EXCHANGE_FAILED');
      }

      const payload = (await response.json()) as { access_token?: string };
      if (!payload.access_token) {
        throw new Error('GOOGLE_TOKEN_MISSING');
      }

      return { access_token: payload.access_token };
    },

    async getUserInfo(accessToken: string) {
      const response = await fetchImpl(GOOGLE_USERINFO_URL, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!response.ok) {
        throw new Error('GOOGLE_USERINFO_FAILED');
      }

      const payload = (await response.json()) as GoogleUserInfo;
      if (!payload.sub || !payload.email) {
        throw new Error('GOOGLE_USERINFO_INCOMPLETE');
      }

      return payload;
    },
  };
}

/** Exact URI to register in Google Cloud Console for local `wrangler dev` (default port 8787). */
export const DEV_GOOGLE_OAUTH_CALLBACK_URI = 'http://localhost:8787/v1/auth/google/callback';

/** Google OAuth callback registered in Google Cloud Console (not the post-login app URL). */
export function resolveGoogleOAuthCallbackUri(env: Env): string {
  if (env.ENVIRONMENT === 'development') {
    // Always hit the worker — never the Vite port (5173) or production API host from .env leaks.
    return DEV_GOOGLE_OAUTH_CALLBACK_URI;
  }

  const configured = env.GOOGLE_REDIRECT_URI?.trim();
  if (!configured) {
    throw new Error('GOOGLE_REDIRECT_URI is required');
  }
  return configured.replace(/\/$/, '');
}

export function isAllowedRedirectUri(env: Env, redirectUri: string): boolean {
  try {
    const target = new URL(redirectUri);
    const appUrl = new URL(env.PUBLIC_APP_URL);
    if (target.origin === appUrl.origin) return true;
    if (target.hostname === 'localhost' && (target.protocol === 'http:' || target.protocol === 'https:')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function resolveOAuthRedirectUri(env: Env, requested?: string | null): string {
  if (requested && isAllowedRedirectUri(env, requested)) {
    return requested;
  }
  const appUrl = env.PUBLIC_APP_URL.replace(/\/$/, '');
  return `${appUrl}/app`;
}
