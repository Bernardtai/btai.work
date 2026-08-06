import type { Context } from 'hono';
import type { HonoEnv } from '../env';

export function apiSuccess<T>(c: Context<HonoEnv>, data: T, status: 200 | 201 = 200) {
  return c.json(
    {
      data,
      request_id: c.get('requestId'),
    },
    status,
  );
}

export function apiError(
  c: Context<HonoEnv>,
  status: 400 | 401 | 402 | 403 | 404 | 409 | 422 | 501 | 502 | 503,
  code: string,
  message: string,
  details: unknown = null,
) {
  return c.json(
    {
      code,
      message,
      details,
      request_id: c.get('requestId'),
      retryable: status === 502 || status === 503,
    },
    status,
  );
}
