import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { getAuthUser, requireAuth } from '../auth/middleware';
import { apiSuccess } from '../http/envelope';
import { maybeExpireUserBuckets } from '../billing/expiry-sweep';
import { getWallet } from '../ledger/service';

export const walletRoutes = new Hono<HonoEnv>();

walletRoutes.get('/wallet', requireAuth, async (c) => {
  const user = getAuthUser(c);
  await maybeExpireUserBuckets(c.env, user.id);
  const wallet = await getWallet(c.env.DB, user.id);
  return apiSuccess(c, wallet);
});

walletRoutes.get('/wallet/ledger', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const cursor = c.req.query('cursor');
  let sql = `SELECT
               le.id,
               le.entry_type,
               le.amount_credits,
               le.balance_after_credits,
               le.created_at,
               le.reference_type,
               le.reference_id,
               CASE WHEN le.reference_type = 'task' THEN le.reference_id ELSE NULL END AS task_id,
               t.source_id AS crew_id,
               c.title AS crew_title,
               c.title_en AS crew_title_en
             FROM ledger_entries le
             LEFT JOIN tasks t
               ON le.reference_type = 'task'
              AND t.id = le.reference_id
              AND t.user_id = le.user_id
             LEFT JOIN crews c
               ON c.id = t.source_id
             WHERE le.user_id = ?`;
  const params: unknown[] = [user.id];
  if (cursor) {
    sql += ' AND le.created_at < ?';
    params.push(cursor);
  }
  sql += ' ORDER BY le.created_at DESC LIMIT 50';

  const result = await c.env.DB.prepare(sql).bind(...params).all();
  const entries = (result.results ?? []).map((row) => {
    const entry = row as {
      id: string;
      entry_type: string;
      amount_credits: number;
      balance_after_credits: number | null;
      created_at: string;
      reference_type: string | null;
      reference_id: string | null;
      task_id: string | null;
      crew_id: string | null;
      crew_title: string | null;
      crew_title_en: string | null;
    };
    return {
      id: entry.id,
      entry_type: entry.entry_type,
      amount_credits: entry.amount_credits,
      balance_after_credits: entry.balance_after_credits,
      created_at: entry.created_at,
      reference_type: entry.reference_type ?? null,
      reference_id: entry.reference_id ?? null,
      task_id: entry.task_id ?? null,
      crew_id: entry.crew_id ?? null,
      crew_title: entry.crew_title ?? null,
      crew_title_en: entry.crew_title_en ?? null,
    };
  });
  const nextCursor =
    entries.length === 50
      ? entries.at(-1)?.created_at ?? null
      : null;

  return apiSuccess(c, {
    entries,
    next_cursor: nextCursor,
  });
});
