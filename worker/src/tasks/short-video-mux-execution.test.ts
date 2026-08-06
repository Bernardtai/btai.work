/**
 * Short Video Mux execution: upload-shaped assets → Quote → Task → local processor → artifact.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from './service';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { resetProviderRegistry } from '../providers/registry';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { PLATFORM_ASSET_SNOW_BGM } from '../media/video-process-runtime';
import { OFFICIAL_SHORT_VIDEO_MUX_CREW_ID } from '../catalog/short-video-mux-contract';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const VIDEO = join(root, 'design/official-crews/idea-to-video-concept/concept.mp4');
const AUDIO = join(root, 'design/snow/music.mp3');

describe('short-video-mux execution', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;

  beforeEach(async () => {
    resetProviderRegistry();
    resetInlineTaskQueue();
    db = await createTestDatabase(true);
    env = createTestEnv(db, { MOCK_AI_PROVIDERS: '1' });
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });
  });

  it('Quote→Task→mock mux produces downloadable video_mp4 with audio claim', async () => {
    const videoBytes = readFileSync(VIDEO);
    const audioBytes = readFileSync(AUDIO);
    await env.ASSETS.put(PLATFORM_ASSET_SNOW_BGM, audioBytes);

    const assetId = `asset_mux_${crypto.randomUUID().slice(0, 8)}`;
    const objectKey = `users/test-user-1/assets/${assetId}.mp4`;
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
         VALUES (?, 'test-user-1', ?, 'video/mp4', ?, 'ready', ?)`,
      )
      .bind(assetId, objectKey, videoBytes.byteLength, now)
      .run();
    await env.ASSETS.put(objectKey, videoBytes);

    const input = { asset_ids: [assetId] };
    // Mock E2E: declare hard video_processor healthy (production resolves via videoProcessEnv).
    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
      input,
      'test',
      {
        capability_health: {
          video_processor: {
            runtime_ready_static: true,
            dependency_healthy: true,
            backend: 'mock',
          },
        },
      },
    );
    expect(quote.max_reserved_credits).toBe(5);

    const task = await createTaskFromQuote(env, 'test-user-1', quote.id, input);
    await getInlineTaskQueue().drain();
    const finalTask = (await getTask(db, 'test-user-1', task.id)) ?? task;
    expect(finalTask.status).toBe('succeeded');

    const arts = await db
      .prepare(
        `SELECT a.artifact_type, v.object_key
         FROM artifacts a
         INNER JOIN artifact_versions v ON v.artifact_id = a.id
         WHERE a.task_id = ?`,
      )
      .bind(finalTask.id)
      .all<{ artifact_type: string; object_key: string }>();
    expect(arts.results?.some((r) => r.artifact_type === 'video_mp4')).toBe(true);

    const succeeded = await db
      .prepare(
        `SELECT payload_json FROM task_events WHERE task_id = ? AND event_type = 'task.succeeded' LIMIT 1`,
      )
      .bind(finalTask.id)
      .first<{ payload_json: string }>();
    const payload = JSON.parse(succeeded!.payload_json) as {
      has_audio?: boolean;
      mux_only?: boolean;
      not_idea_to_video?: boolean;
    };
    expect(payload.has_audio).toBe(true);
    expect(payload.mux_only).toBe(true);
    expect(payload.not_idea_to_video).toBe(true);
  });
});
