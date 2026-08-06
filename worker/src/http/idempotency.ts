import { createHash } from 'node:crypto';

export async function withIdempotency<T>(
  db: D1Database,
  userId: string,
  scope: string,
  idempotencyKey: string | null | undefined,
  requestBody: unknown,
  handler: () => Promise<T>,
): Promise<T> {
  if (!idempotencyKey) {
    return handler();
  }

  const requestHash = createHash('sha256')
    .update(JSON.stringify(requestBody))
    .digest('hex');

  const existing = await db
    .prepare(
      `SELECT status, response_json, request_hash
       FROM idempotency_keys
       WHERE user_id = ? AND scope = ? AND idempotency_key = ?
       LIMIT 1`,
    )
    .bind(userId, scope, idempotencyKey)
    .first<{ status: string; response_json: string | null; request_hash: string | null }>();

  if (existing?.status === 'completed' && existing.response_json) {
    if (existing.request_hash && existing.request_hash !== requestHash) {
      throw new Error('IDEMPOTENCY_CONFLICT');
    }
    return JSON.parse(existing.response_json) as T;
  }

  const result = await handler();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  await db
    .prepare(
      `INSERT INTO idempotency_keys (
         id, user_id, scope, idempotency_key, request_hash, response_json, status, created_at, expires_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'completed', ?, ?)
       ON CONFLICT(user_id, scope, idempotency_key)
       DO UPDATE SET response_json = excluded.response_json, status = 'completed'`,
    )
    .bind(
      crypto.randomUUID(),
      userId,
      scope,
      idempotencyKey,
      requestHash,
      JSON.stringify(result),
      now.toISOString(),
      expiresAt,
    )
    .run();

  return result;
}
