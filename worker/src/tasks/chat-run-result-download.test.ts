/**
 * Multi-case: My Crew Quote → Task → artifact download
 * (Chat Start path end-to-end at API/service level.)
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../app';
import { opaqueWorkerRef } from '../catalog/projection';
import { createMyCrew } from '../crews/service';
import {
  createMockProviderRegistry,
  resetProviderRegistry,
  setProviderRegistry,
} from '../providers/registry';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { createQuote } from '../quotes/service';
import { createTaskFromQuote, getTask } from './service';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';

async function downloadArtifact(
  env: ReturnType<typeof createTestEnv>,
  authCookie: string,
  artifactId: string,
) {
  return app.request(
    `/v1/artifacts/${artifactId}/download`,
    { headers: { Cookie: authCookie } },
    env,
  );
}

async function waitTerminal(
  env: ReturnType<typeof createTestEnv>,
  userId: string,
  taskId: string,
  attempts = 40,
) {
  await getInlineTaskQueue().drain();
  for (let i = 0; i < attempts; i += 1) {
    const task = await getTask(env.DB, userId, taskId);
    if (!task) throw new Error('TASK_MISSING');
    if (task.status === 'succeeded' || task.status === 'failed' || task.status === 'cancelled') {
      return task;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('TASK_NOT_TERMINAL');
}

describe('Chat run → result → download (multi-case)', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;
  let authCookie: string;

  beforeEach(async () => {
    resetProviderRegistry();
    setProviderRegistry(createMockProviderRegistry());
    resetInlineTaskQueue();
    db = await createTestDatabase(true);
    env = createTestEnv(db, { RUNWARE_API_KEY: 'test-runware-key', MOCK_AI_PROVIDERS: '1' });
    // Inline consumer is auto-wired by resolveTaskQueuePublisher — no manual setHandler.
    const auth = await seedAuthSession(db, env);
    authCookie = auth.cookie;
  });

  it('T1 PDF promo: writer → document_assembler → downloadable application/pdf', async () => {
    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const assemblerRef = await opaqueWorkerRef('document_assembler.utility.local');

    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Promo PDF Crew',
      description: 'Writer → document assembler',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: writerRef,
          role_label: '作家',
          prompt: 'Draft a short promo one-pager in Markdown.',
          reads: ['user_input'],
          writes: ['draft_md'],
        },
        {
          id: 's2',
          step_order: 2,
          worker_ref: assemblerRef,
          role_label: '文件組裝',
          prompt: 'Assemble the Markdown into a PDF.',
          reads: ['draft_md'],
          writes: ['final_pdf'],
        },
      ],
    });

    const brief = 'Make a one-page cafe promo PDF for Taipei.';
    const quote = await createQuote(db, 'test-user-1', 'crew', crew.id, { text: brief }, 'test');
    const created = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: brief });
    const task = await waitTerminal(env, 'test-user-1', created.id);

    expect(task.status).toBe('succeeded');
    expect(task.output_artifact_ids.length).toBeGreaterThan(0);
    expect(task.steps.every((s) => s.status === 'succeeded' || s.status === 'skipped')).toBe(
      true,
    );

    const artifactId = task.output_artifact_ids[0]!;
    const dl = await downloadArtifact(env, authCookie, artifactId);
    expect(dl.status).toBe(200);
    expect(dl.headers.get('Content-Type')).toMatch(/application\/pdf/i);
    expect(dl.headers.get('Content-Disposition')).toMatch(/\.pdf"/i);
    const bytes = new Uint8Array(await dl.arrayBuffer());
    expect(bytes.byteLength).toBeGreaterThan(4);
    expect(String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!)).toBe('%PDF');
  });

  it('T2 Research doc: researcher → downloadable text/markdown', async () => {
    const juniorRef = await opaqueWorkerRef('researcher.junior.deepseek-v4-flash');
    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Frog research',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: juniorRef,
          role_label: '研究員',
          prompt: 'Research and write a short markdown brief.',
          reads: ['user_input'],
          writes: ['notes'],
        },
      ],
    });

    const brief = 'how to make frog grow in the dark';
    const quote = await createQuote(db, 'test-user-1', 'crew', crew.id, { text: brief }, 'test');
    const created = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: brief });
    const task = await waitTerminal(env, 'test-user-1', created.id);

    expect(task.status).toBe('succeeded');
    expect(task.output_artifact_ids.length).toBeGreaterThan(0);

    const dl = await downloadArtifact(env, authCookie, task.output_artifact_ids[0]!);
    expect(dl.status).toBe(200);
    const mime = dl.headers.get('Content-Type') ?? '';
    expect(mime.includes('markdown') || mime.includes('text')).toBe(true);
    const text = await dl.text();
    expect(text.length).toBeGreaterThan(20);
    expect(text.toLowerCase()).toContain('frog');
  });

  it('T3 Marketing plan: writer → assembler PDF downloadable', async () => {
    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const assemblerRef = await opaqueWorkerRef('document_assembler.utility.local');

    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Marketing plan PDF',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: writerRef,
          prompt: 'Write a marketing plan in Markdown.',
          reads: ['user_input'],
          writes: ['draft_md'],
        },
        {
          id: 's2',
          step_order: 2,
          worker_ref: assemblerRef,
          prompt: 'Assemble into PDF.',
          reads: ['draft_md'],
          writes: ['final_pdf'],
        },
      ],
    });

    const brief = 'Q3 marketing plan for a winter campaign product launch.';
    const quote = await createQuote(db, 'test-user-1', 'crew', crew.id, { text: brief }, 'test');
    const created = await createTaskFromQuote(env, 'test-user-1', quote.id, { text: brief });
    const task = await waitTerminal(env, 'test-user-1', created.id);

    expect(task.status).toBe('succeeded');
    const dl = await downloadArtifact(env, authCookie, task.output_artifact_ids[0]!);
    expect(dl.status).toBe(200);
    expect(dl.headers.get('Content-Type')).toMatch(/application\/pdf/i);
  });

  it('T4 Video I2V thin: animator with image → video/mp4 download (mocked Runware)', async () => {
    const animatorRef = await opaqueWorkerRef('animator.mid.seedance-2.0-fast');
    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Shark boat I2V',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: animatorRef,
          role_label: '動畫師',
          prompt: 'Animate shark boat scene ≤5s 480p',
          reads: ['user_input'],
          writes: ['final_video'],
        },
      ],
    });

    const now = new Date().toISOString();
    const assetId = crypto.randomUUID();
    const objectKey = `users/test-user-1/assets/${assetId}.jpg`;
    await db
      .prepare(
        `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
         VALUES (?, 'test-user-1', ?, 'image/jpeg', 4, 'ready', ?)`,
      )
      .bind(assetId, objectKey, now)
      .run();
    await env.ASSETS.put(objectKey, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));

    const fakeMp4 = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.runware.ai')) {
        const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
        const task = body[0] ?? {};
        if (task.taskType === 'videoInference') {
          return new Response(
            JSON.stringify({
              data: [
                {
                  taskUUID: task.taskUUID,
                  videoURL: 'https://cdn.example/shark.mp4',
                  cost: 0.12,
                },
              ],
            }),
            { status: 200 },
          );
        }
      }
      if (url.includes('cdn.example/shark.mp4')) {
        return new Response(fakeMp4, { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const brief = 'Shark attacks the boat; people happy to fear';
      const quote = await createQuote(
        db,
        'test-user-1',
        'crew',
        crew.id,
        { text: brief, asset_ids: [assetId] },
        'test',
      );
      const created = await createTaskFromQuote(env, 'test-user-1', quote.id, {
        text: brief,
        asset_ids: [assetId],
      });
      const task = await waitTerminal(env, 'test-user-1', created.id);

      expect(task.status).toBe('succeeded');
      expect(task.output_artifact_ids.length).toBeGreaterThan(0);

      const dl = await downloadArtifact(env, authCookie, task.output_artifact_ids[0]!);
      expect(dl.status).toBe(200);
      expect(dl.headers.get('Content-Type')).toMatch(/video\/mp4/i);
      const bytes = new Uint8Array(await dl.arrayBuffer());
      expect(bytes.byteLength).toBeGreaterThan(8);
      expect(String.fromCharCode(...bytes.slice(4, 8))).toBe('ftyp');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('T4b Video without Runware key: clear failure (not silent success)', async () => {
    env = createTestEnv(db, { RUNWARE_API_KEY: '' });
    const animatorRef = await opaqueWorkerRef('animator.mid.seedance-2.0-fast');
    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'I2V no key',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: animatorRef,
          prompt: 'Animate',
          reads: ['user_input'],
          writes: ['final_video'],
        },
      ],
    });

    const now = new Date().toISOString();
    const assetId = crypto.randomUUID();
    const objectKey = `users/test-user-1/assets/${assetId}.jpg`;
    await db
      .prepare(
        `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
         VALUES (?, 'test-user-1', ?, 'image/jpeg', 4, 'ready', ?)`,
      )
      .bind(assetId, objectKey, now)
      .run();
    await env.ASSETS.put(objectKey, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));

    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      crew.id,
      { text: 'animate', asset_ids: [assetId] },
      'test',
    );
    const created = await createTaskFromQuote(env, 'test-user-1', quote.id, {
      text: 'animate',
      asset_ids: [assetId],
    });
    const task = await waitTerminal(env, 'test-user-1', created.id);
    expect(task.status).toBe('failed');
    expect(task.output_artifact_ids.length).toBe(0);
  });
});
