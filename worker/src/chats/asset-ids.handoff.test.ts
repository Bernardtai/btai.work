/**
 * First-class chat asset_ids handoff — ownership + persistence (no asset: scrape write path).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createPlannerStub } from '../planner';
import { createTestDatabase } from '../test/sqlite-db';
import {
  ChatValidationError,
  createChatSession,
  getChatSessionDetail,
  postChatMessage,
} from './service';

async function seedReadyAsset(
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  userId: string,
  id: string,
  mime = 'image/jpeg',
) {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at, ready_at)
       VALUES (?, ?, ?, ?, 12, 'ready', ?, ?)`,
    )
    .bind(id, userId, `uploads/${id}.jpg`, mime, now, now)
    .run();
}

describe('chat asset_ids handoff', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeEach(async () => {
    db = await createTestDatabase(true);
  });

  it('persists typed asset_ids on session + message; rejects foreign asset', async () => {
    const assetId = 'asset_owner_01';
    await seedReadyAsset(db, 'test-user-1', assetId);
    await seedReadyAsset(db, 'other-user', 'asset_other_99');

    await expect(
      createChatSession(
        db,
        'test-user-1',
        { title: 'x', message: '做一個 PDF', asset_ids: ['asset_other_99'] },
        createPlannerStub(),
        { environment: 'test' },
      ),
    ).rejects.toBeInstanceOf(ChatValidationError);

    const session = await createChatSession(
      db,
      'test-user-1',
      {
        title: 'typed assets',
        message: '做一個 PDF',
        asset_ids: [assetId],
      },
      createPlannerStub(),
      { environment: 'test' },
    );

    expect(session.asset_ids).toEqual([assetId]);
    const detail = await getChatSessionDetail(db, 'test-user-1', session.id);
    expect(detail?.asset_ids).toEqual([assetId]);
    const userMsg = detail?.messages.find((m) => m.role === 'user');
    expect(userMsg?.asset_ids).toEqual([assetId]);
    // Prompt must not require asset: scrape for ownership.
    expect(userMsg?.content.includes(`asset:${assetId}`)).toBe(false);
  });

  it('dual-reads legacy asset: scrape only when typed list empty', async () => {
    const legacyId = 'legacyid01';
    await seedReadyAsset(db, 'test-user-1', legacyId);

    const session = await createChatSession(
      db,
      'test-user-1',
      { title: 'legacy' },
      createPlannerStub(),
      { environment: 'test' },
    );

    const turn = await postChatMessage(
      db,
      'test-user-1',
      session.id,
      { content: `做一個 PDF 參考 asset:${legacyId}` },
      createPlannerStub(),
      { environment: 'test' },
    );
    expect(turn?.session.asset_ids).toEqual([legacyId]);
  });
});
