import { describe, expect, it } from 'vitest';
import app from '../app';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';

describe('GET /v1/wallet/ledger', () => {
  it('returns task/crew enrichment for capture entries', async () => {
    const db = await createTestDatabase(true);
    const env = createTestEnv(db);
    const auth = await seedAuthSession(db, env);
    const now = new Date().toISOString();

    db.sqlite.run(
      `INSERT INTO crews (id, owner_user_id, title, status, created_at, updated_at, title_en)
       VALUES ('crew_snow', 'test-user-1', '雪景短片', 'published', ?, ?, 'Snow Scene Short')`,
      [now, now],
    );
    db.sqlite.run(
      `INSERT INTO tasks (
         id, user_id, source_type, source_id, source_version, status, created_at, updated_at
       ) VALUES ('task_1', 'test-user-1', 'crew', 'crew_snow', 1, 'succeeded', ?, ?)`,
      [now, now],
    );
    db.sqlite.run(
      `INSERT INTO ledger_entries (
         id, user_id, entry_type, amount_credits, balance_after_credits,
         reference_type, reference_id, metadata_json, created_at
       ) VALUES (
         'led_capture_1', 'test-user-1', 'capture', -12000, 488000,
         'task', 'task_1', '{}', ?
       )`,
      [now],
    );
    db.sqlite.run(
      `INSERT INTO ledger_entries (
         id, user_id, entry_type, amount_credits, balance_after_credits,
         reference_type, reference_id, metadata_json, created_at
       ) VALUES (
         'led_topup_1', 'test-user-1', 'topup', 1000000, 500000,
         'payment', 'pay_1', '{}', ?
       )`,
      [now],
    );

    const response = await app.request('/v1/wallet/ledger', { headers: { Cookie: auth.cookie } }, env);
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: {
        entries: Array<{
          id: string;
          entry_type: string;
          amount_credits: number;
          reference_type: string | null;
          reference_id: string | null;
          task_id: string | null;
          crew_id: string | null;
          crew_title: string | null;
        }>;
      };
    };

    const capture = body.data.entries.find((entry) => entry.id === 'led_capture_1');
    expect(capture).toMatchObject({
      entry_type: 'capture',
      amount_credits: -12000,
      reference_type: 'task',
      reference_id: 'task_1',
      task_id: 'task_1',
      crew_id: 'crew_snow',
      crew_title: '雪景短片',
      crew_title_en: 'Snow Scene Short',
    });

    const topup = body.data.entries.find((entry) => entry.id === 'led_topup_1');
    expect(topup).toMatchObject({
      entry_type: 'topup',
      amount_credits: 1000000,
      reference_type: 'payment',
      task_id: null,
      crew_id: null,
      crew_title: null,
    });

    db.close();
  });
});
