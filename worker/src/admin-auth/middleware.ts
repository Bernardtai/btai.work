import { createMiddleware } from 'hono/factory';
import type { HonoEnv } from '../env';
import { apiError } from '../http/envelope';
import { bootstrapAdminFromEnv } from './service';
import { ensureCatalogBootstrapped } from '../catalog/store';
import {
  findActiveAdminSessionByToken,
  readAdminSessionTokenFromRequest,
} from './session';
import type { AdminSessionRecord, AdminUserRecord } from './types';

export const requireAdmin = createMiddleware<HonoEnv>(async (c, next) => {
  const bootstrap = await bootstrapAdminFromEnv(c.env.DB, c.env);
  if (bootstrap.status === 'fail_closed') {
    return apiError(
      c,
      503,
      'ADMIN_BOOTSTRAP_REQUIRED',
      'No admin users exist and ADMIN_LOGIN/ADMIN_PASS are not configured.',
    );
  }

  // Dev/test: refresh catalog_documents when bundled seed version is ahead of local D1.
  await ensureCatalogBootstrapped(c.env.DB, { environment: c.env.ENVIRONMENT });

  const token = readAdminSessionTokenFromRequest(c, c.env);
  if (!token) {
    return apiError(c, 401, 'UNAUTHORIZED', 'Admin authentication required.');
  }

  const active = await findActiveAdminSessionByToken(c.env.DB, token);
  if (!active) {
    return apiError(c, 401, 'UNAUTHORIZED', 'Admin authentication required.');
  }

  c.set('admin', active.admin);
  c.set('adminSession', active.session);
  await next();
});

export function getAdminUser(c: {
  get: (key: 'admin') => AdminUserRecord;
}): AdminUserRecord {
  return c.get('admin');
}

export function getAdminSession(c: {
  get: (key: 'adminSession') => AdminSessionRecord;
}): AdminSessionRecord {
  return c.get('adminSession');
}
