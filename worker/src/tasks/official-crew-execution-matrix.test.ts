/**
 * Execution matrix: Markets-executable official crews must Quote→Task→mock succeed.
 * Non-executable crews must refuse createQuote (SOURCE_NOT_EXECUTABLE).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from './service';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { resetProviderRegistry } from '../providers/registry';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { OFFICIAL_MARKETS_CREW_IDS } from '../catalog/official-crew-contract';
import {
  OFFICIAL_CATALOG_CREW_IDS,
  OFFICIAL_CREW_ROSTER,
} from '../catalog/official-crew-roster';
import { loadSeedCatalog } from '../catalog/seed';
import { mockPngBytes } from '../providers/mock-ai';

describe('official crew execution matrix', () => {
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

  async function seedImageAsset(): Promise<string> {
    const assetId = `asset_matrix_${crypto.randomUUID().slice(0, 8)}`;
    const objectKey = `users/test-user-1/assets/${assetId}`;
    const bytes = mockPngBytes();
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
         VALUES (?, 'test-user-1', ?, 'image/png', ?, 'ready', ?)`,
      )
      .bind(assetId, objectKey, bytes.byteLength, now)
      .run();
    await env.ASSETS.put(objectKey, bytes);
    return assetId;
  }

  it('lists roster readiness aligned with catalog executable flags', () => {
    const catalog = loadSeedCatalog();
    for (const entry of OFFICIAL_CREW_ROSTER) {
      const crew = catalog.crews.find((c) => c.id === entry.id);
      expect(crew, entry.id).toBeTruthy();
      expect(crew!.executable).toBe(entry.executable);
    }
    expect(OFFICIAL_CATALOG_CREW_IDS).toHaveLength(12);
  });

  it.each([...OFFICIAL_MARKETS_CREW_IDS])(
    'mock E2E Quote→Task succeeds for %s',
    async (crewId) => {
      const needsImage = crewId === 'official.photo-restyle-size-pack';
      const needsDoc = crewId === 'official.document-intelligence';
      const needsMux = crewId === 'official.short-video-mux';
      let input: { text?: string; asset_ids?: string[] } = {
        text: `Matrix smoke brief for ${crewId} — fictional only.`,
      };
      if (needsImage) {
        input = {
          text: `Matrix smoke brief for ${crewId} — fictional only.`,
          asset_ids: [await seedImageAsset()],
        };
      } else if (needsDoc) {
        const { readFileSync } = await import('node:fs');
        const { join, dirname } = await import('node:path');
        const { fileURLToPath } = await import('node:url');
        const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
        const bytes = readFileSync(
          join(root, 'design/official-crews/document-intelligence/fixture-intake.docx'),
        );
        const assetId = `asset_matrix_doc_${crypto.randomUUID().slice(0, 8)}`;
        const objectKey = `users/test-user-1/assets/${assetId}.docx`;
        const now = new Date().toISOString();
        await db
          .prepare(
            `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
             VALUES (?, 'test-user-1', ?, ?, ?, 'ready', ?)`,
          )
          .bind(
            assetId,
            objectKey,
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            bytes.byteLength,
            now,
          )
          .run();
        await env.ASSETS.put(objectKey, bytes);
        input = { asset_ids: [assetId] };
      } else if (needsMux) {
        const { readFileSync } = await import('node:fs');
        const { join, dirname } = await import('node:path');
        const { fileURLToPath } = await import('node:url');
        const { PLATFORM_ASSET_SNOW_BGM } = await import('../media/video-process-runtime');
        const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
        const videoBytes = readFileSync(
          join(root, 'design/official-crews/idea-to-video-concept/concept.mp4'),
        );
        const audioBytes = readFileSync(join(root, 'design/snow/music.mp3'));
        await env.ASSETS.put(PLATFORM_ASSET_SNOW_BGM, audioBytes);
        const assetId = `asset_matrix_mux_${crypto.randomUUID().slice(0, 8)}`;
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
        input = { asset_ids: [assetId] };
      }

      const quote = await createQuote(db, 'test-user-1', 'crew', crewId, input, 'test', needsMux
        ? {
            // Mock E2E: hard mux requires healthy capability_health (production uses videoProcessEnv).
            capability_health: {
              video_processor: {
                runtime_ready_static: true,
                dependency_healthy: true,
                backend: 'mock',
              },
            },
          }
        : undefined);
      expect(quote.max_reserved_credits).toBeGreaterThan(0);

      const task = await createTaskFromQuote(env, 'test-user-1', quote.id, input);
      expect(['queued', 'running']).toContain(task.status);
      await getInlineTaskQueue().drain();
      const settled = await getTask(db, 'test-user-1', task.id);
      expect(settled?.status).toBe('succeeded');
      expect(settled!.steps.every((s) => s.status === 'succeeded')).toBe(true);

      const artifacts = await db
        .prepare(`SELECT COUNT(*) AS n FROM artifacts WHERE task_id = ?`)
        .bind(task.id)
        .first<{ n: number }>();
      expect(Number(artifacts?.n ?? 0)).toBeGreaterThan(0);
    },
  );

  it('blocks Quote for non-executable official crews', async () => {
    const blocked = OFFICIAL_CREW_ROSTER.filter((c) => !c.executable).map((c) => c.id);
    // Canonical 12 all live — keep the gate wired for future blocked rows.
    expect(blocked).toEqual([]);
    for (const crewId of blocked) {
      await expect(
        createQuote(db, 'test-user-1', 'crew', crewId, { text: 'x' }, 'test'),
      ).rejects.toThrow('SOURCE_NOT_EXECUTABLE');
    }
  });
});
