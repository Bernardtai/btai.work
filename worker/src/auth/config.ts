import type { Env } from '../env';

export const DEFAULT_SESSION_COOKIE_NAME = 'btai_session';
export const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
export const OAUTH_STATE_TTL_SECONDS = 600;

export function getSessionCookieName(env: Env): string {
  return env.AUTH_COOKIE_NAME?.trim() || DEFAULT_SESSION_COOKIE_NAME;
}

export function getSessionTtlSeconds(env: Env): number {
  const parsed = Number(env.AUTH_SESSION_TTL_SECONDS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SESSION_TTL_SECONDS;
}

export function isProduction(env: Env): boolean {
  return env.ENVIRONMENT === 'production';
}
