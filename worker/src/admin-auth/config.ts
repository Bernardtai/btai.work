import type { Env } from '../env';
import { isProduction } from '../auth/config';

export const DEFAULT_ADMIN_COOKIE_NAME = 'btai_admin_session';
export const DEFAULT_ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 12;

export function getAdminCookieName(env: Env): string {
  return env.ADMIN_COOKIE_NAME?.trim() || DEFAULT_ADMIN_COOKIE_NAME;
}

export function getAdminSessionTtlSeconds(env: Env): number {
  const parsed = Number(env.ADMIN_SESSION_TTL_SECONDS);
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_ADMIN_SESSION_TTL_SECONDS;
}

export function getAdminOrigins(env: Env): string[] {
  const configured = env.PUBLIC_ADMIN_URL?.replace(/\/$/, '').trim();
  const origins = new Set<string>();
  if (configured) origins.add(configured);
  // Local admin Vite default
  origins.add('http://localhost:5174');
  origins.add('http://127.0.0.1:5174');
  return [...origins];
}

export function isAdminOriginAllowed(origin: string | undefined, env: Env): boolean {
  if (!origin) return false;
  if (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
    return true;
  }
  return getAdminOrigins(env).includes(origin.replace(/\/$/, ''));
}

export { isProduction };
