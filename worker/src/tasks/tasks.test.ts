import { beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import {
  clearProviderRegistryOverride,
  resetProviderRegistry,
} from '../providers/registry';
import {
  getDraftCatalog,
  publishDraft,
  replaceDraftCatalog,
} from '../catalog/store';
import { computeSnowQuote } from '../pricing/service';
import { createQuote, getQuoteExecutionRow } from '../quotes/service';
import { createTaskFromQuote, getTask, loadOwnedReadyImageAsset } from './service';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';

/** Snow is Markets-live; helper republishes draft for I2V seam coverage. */
async function enableSnowPipelineForTest(db: Awaited<ReturnType<typeof createTestDatabase>>) {
  const draft = await getDraftCatalog(db, { environment: 'test' });
  const snow = draft.payload.crews.find((c) => c.id === 'official.snow-scene-short');
  expect(snow).toBeDefined();
  expect(snow!.executable).toBe(true);
  await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
  await publishDraft(db, 'admin-1', 'test snow pipeline live');
}

describe('mvp http e2e seam', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;
  let authCookie: string;
  /** Valid ≥8-char asset id for HTTP ownership checks (normalizeAssetIds). */
  const snowAssetId = 'asset_snow_fixture_01';

  beforeEach(async () => {
    resetProviderRegistry();
    resetInlineTaskQueue();
    db = await createTestDatabase(true);
    env = createTestEnv(db);
    const queue = getInlineTaskQueue();
    queue.setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });
    const auth = await seedAuthSession(db, env);
    authCookie = auth.cookie;
    await enableSnowPipelineForTest(db);

    const objectKey = `users/test-user-1/assets/${snowAssetId}`;
    await db
      .prepare(
        `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
         VALUES (?, 'test-user-1', ?, 'image/jpeg', 4, 'ready', ?)`,
      )
      .bind(snowAssetId, objectKey, new Date().toISOString())
      .run();
    await env.ASSETS.put(objectKey, new Uint8Array([1, 2, 3, 4]));
  });

  it('createTask returns quickly while pipeline runs in background', async () => {
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      'official.snow-scene-short',
      { asset_ids: [snowAssetId] },
    );

    const started = Date.now();
    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
      asset_ids: [snowAssetId],
    });
    const elapsed = Date.now() - started;

    expect(elapsed).toBeLessThan(500);
    expect(task.id).toBeTruthy();
    expect(['queued', 'running']).toContain(task.status);

    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
  });

  it('runs quote -> task -> capture for snow crew', async () => {
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      'official.snow-scene-short',
      { asset_ids: [snowAssetId] },
    );
    const snowCredits = computeSnowQuote().max_reserved_credits;
    expect(quote.max_reserved_credits).toBe(snowCredits);

    const createResponse = await app.request(
      '/v1/tasks',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: authCookie,
          'Idempotency-Key': 'task-create-1',
        },
        body: JSON.stringify({ quote_id: quote.id, input: { asset_ids: [snowAssetId] } }),
      },
      env,
    );

    expect(createResponse.status).toBe(201);
    const created = (await createResponse.json()) as { data: { id: string; status: string } };
    expect(['queued', 'running']).toContain(created.data.status);

    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', created.data.id);
    expect(settled?.status).toBe('succeeded');

    const walletResponse = await app.request(
      '/v1/wallet',
      { headers: { Cookie: authCookie } },
      env,
    );
    const wallet = (await walletResponse.json()) as {
      data: { available_credits: number; reserved_credits: number };
    };
    expect(wallet.data.available_credits).toBe(500_000 - snowCredits);
    expect(wallet.data.reserved_credits).toBe(0);

    const retryResponse = await app.request(
      '/v1/tasks',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: authCookie,
          'Idempotency-Key': 'task-create-1',
        },
        body: JSON.stringify({ quote_id: quote.id, input: { asset_ids: [snowAssetId] } }),
      },
      env,
    );
    const retried = (await retryResponse.json()) as { data: { id: string } };
    expect(retried.data.id).toBe(created.data.id);
  });

  it('executes snow from frozen quote snapshot after live rate publish', async () => {
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      'official.snow-scene-short',
      { asset_ids: [snowAssetId] },
      'test',
    );
    const frozen = await getQuoteExecutionRow(db, 'test-user-1', quote.id);
    const frozenCeiling = frozen!.max_reserved_credits;

    const draft = await getDraftCatalog(db, { environment: 'test' });
    const videoCard = draft.payload.rate_cards!['video.mid.per_second']!;
    (videoCard as { credits_per_unit_block: number }).credits_per_unit_block =
      Number(videoCard.credits_per_unit_block) * 10;
    // Also mutate crew steps so live re-resolve would diverge if used.
    const snowCrew = draft.payload.crews.find((c) => c.id === 'official.snow-scene-short');
    if (snowCrew?.steps) {
      snowCrew.steps = [
        ...snowCrew.steps,
        {
          step_order: 99,
          worker_id: 'animator.mid.seedance-2.0-fast',
        },
      ];
    }
    await replaceDraftCatalog(db, draft.payload, 'admin-1', { environment: 'test' });
    await publishDraft(db, 'admin-1');

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
      asset_ids: [snowAssetId],
    });
    expect(['queued', 'running']).toContain(task.status);
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
    // Snapshot isolation: still one crew step from frozen quote, not live step_order 99.
    expect(settled!.steps.length).toBe(1);
    expect(settled!.steps[0]!.step_order).toBe(1);

    const loaded = await getTask(db, 'test-user-1', task.id);
    expect(loaded?.status).toBe('succeeded');

    const walletRow = await db
      .prepare(`SELECT balance_credits, reserved_credits FROM wallets WHERE user_id = ?`)
      .bind('test-user-1')
      .first<{ balance_credits: number; reserved_credits: number }>();
    expect(walletRow?.reserved_credits).toBe(0);
    expect(walletRow?.balance_credits).toBe(500_000 - frozenCeiling);
  });

  it('runs idea-to-video mock Quote→Task with four-step Artifact handoff', async () => {
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      'official.idea-to-video-concept',
      { text: 'A paper boat glowing at dusk' },
      'test',
    );
    expect(quote.max_reserved_credits).toBeGreaterThan(50_000);

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
      text: 'A paper boat glowing at dusk',
    });
    expect(['queued', 'running']).toContain(task.status);
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', task.id);
    expect(settled?.status).toBe('succeeded');
    expect(settled!.steps).toHaveLength(4);
    expect(settled!.steps.map((s) => s.step_order)).toEqual([1, 2, 3, 4]);
    expect(settled!.steps.every((s) => s.status === 'succeeded')).toBe(true);

    const artifacts = await db
      .prepare(`SELECT artifact_type FROM artifacts WHERE task_id = ? ORDER BY created_at ASC`)
      .bind(task.id)
      .all<{ artifact_type: string }>();
    const types = (artifacts.results ?? []).map((a) => a.artifact_type);
    expect(types).toEqual(
      expect.arrayContaining(['markdown', 'markdown', 'image_png', 'video_mp4']),
    );

    const succeeded = await db
      .prepare(
        `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.succeeded' LIMIT 1`,
      )
      .bind(task.id)
      .first<{ payload_json: string }>();
    expect(succeeded?.payload_json).toMatch(/creative-brief\.md/);
    expect(succeeded?.payload_json).toMatch(/style-frame\.png/);
    expect(succeeded?.payload_json).toMatch(/concept\.mp4/);
  });

  it('fail-closed without RUNWARE_API_KEY: task failed + reservation released', async () => {
    clearProviderRegistryOverride();
    expect(env.RUNWARE_API_KEY).toBeUndefined();

    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      'official.snow-scene-short',
      { asset_ids: ['asset_missing_xx'] },
      'test',
    );

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, {
      asset_ids: ['asset_missing_xx'],
    });
    expect(['queued', 'running']).toContain(task.status);
    await getInlineTaskQueue().drain();
    const failedTask = await getTask(db, 'test-user-1', task.id);
    expect(failedTask?.status).toBe('failed');

    const failed = await db
      .prepare(
        `SELECT id, status FROM tasks WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`,
      )
      .bind('test-user-1')
      .first<{ id: string; status: string }>();
    expect(failed?.status).toBe('failed');
    expect(failed?.id).toBe(task.id);

    const event = await db
      .prepare(
        `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.failed' LIMIT 1`,
      )
      .bind(failed!.id)
      .first<{ payload_json: string }>();
    expect(event?.payload_json).toContain('RUNWARE_API_KEY_MISSING');

    const walletRow = await db
      .prepare(`SELECT balance_credits, reserved_credits FROM wallets WHERE user_id = ?`)
      .bind('test-user-1')
      .first<{ balance_credits: number; reserved_credits: number }>();
    expect(walletRow?.reserved_credits).toBe(0);
    expect(walletRow?.balance_credits).toBe(500_000);

    const artifacts = await db
      .prepare(`SELECT COUNT(*) AS n FROM artifacts WHERE task_id = ?`)
      .bind(failed!.id)
      .first<{ n: number }>();
    expect(Number(artifacts?.n ?? 0)).toBe(0);
  });

  it('rejects foreign or non-ready assets for live image load', async () => {
    await expect(loadOwnedReadyImageAsset(env, 'test-user-1', 'nope')).rejects.toThrow(
      'ASSET_NOT_FOUND',
    );

    const assetId = crypto.randomUUID();
    const objectKey = `users/test-user-1/assets/${assetId}`;
    await db
      .prepare(
        `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
         VALUES (?, 'test-user-1', ?, 'image/jpeg', 4, 'uploading', ?)`,
      )
      .bind(assetId, objectKey, new Date().toISOString())
      .run();

    await expect(loadOwnedReadyImageAsset(env, 'test-user-1', assetId)).rejects.toThrow(
      'ASSET_NOT_READY',
    );

    await db
      .prepare(`UPDATE assets SET status = 'ready' WHERE id = ?`)
      .bind(assetId)
      .run();
    await expect(loadOwnedReadyImageAsset(env, 'test-user-1', assetId)).rejects.toThrow(
      'ASSET_OBJECT_MISSING',
    );

    await env.ASSETS.put(objectKey, new Uint8Array([1, 2, 3, 4]));
    const loaded = await loadOwnedReadyImageAsset(env, 'test-user-1', assetId);
    expect(loaded.bytes).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(loaded.mime_type).toBe('image/jpeg');
  });
});
