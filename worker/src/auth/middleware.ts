import { createMiddleware } from 'hono/factory';
import type { HonoEnv } from '../env';
import { apiError } from '../http/envelope';
import { readSessionTokenFromRequest, findActiveSessionByToken } from './session';
import type { SessionRecord, SessionUser } from './types';

export const requireAuth = createMiddleware<HonoEnv>(async (c, next) => {
  const token = readSessionTokenFromRequest(c, c.env);
  if (!token) {
    return apiError(c, 401, 'UNAUTHORIZED', 'Authentication required.');
  }

  const activeSession = await findActiveSessionByToken(c.env.DB, token);
  if (!activeSession) {
    return apiError(c, 401, 'UNAUTHORIZED', 'Authentication required.');
  }

  c.set('session', activeSession.session);
  c.set('user', activeSession.user);
  await next();
});

export function getAuthUser(c: { get: (key: 'user') => SessionUser }): SessionUser {
  return c.get('user');
}

export function getAuthSession(c: { get: (key: 'session') => SessionRecord }): SessionRecord {
  return c.get('session');
}
