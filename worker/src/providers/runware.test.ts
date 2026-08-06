import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bytesToDataUrl,
  createRunwareClient,
  isRunwareCompletedResult,
  toRunwareModelId,
  uuidFromSeed,
  RUNWARE_API_BASE,
} from './runware';
import {
  parseTransitionResponse,
  resolveRunwareModelFromStep,
} from './snow-pipeline';
import type { SnowBillableStep } from '../pricing/service';
import {
  clearProviderRegistryOverride,
  createLiveProviderRegistry,
  createMockProviderRegistry,
  hasProviderRegistryOverride,
  resetProviderRegistry,
  setProviderRegistry,
} from './registry';
import { computeSnowQuote } from '../pricing/service';

describe('runware helpers', () => {
  it('maps OpenRouter kimi id to Runware AIR', () => {
    expect(toRunwareModelId('moonshotai/kimi-k2.6')).toBe('moonshotai:kimi@k2.6');
    expect(toRunwareModelId('bytedance:seedance@2.0-fast')).toBe(
      'bytedance:seedance@2.0-fast',
    );
  });

  it('builds deterministic idempotency UUIDs', async () => {
    const a = await uuidFromSeed('task-1:vision_analyze');
    const b = await uuidFromSeed('task-1:vision_analyze');
    const c = await uuidFromSeed('task-1:i2v_render');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('encodes bytes as data URL', () => {
    const url = bytesToDataUrl(new Uint8Array([1, 2, 3]), 'image/jpeg');
    expect(url.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  it('treats docs-shaped payloads without status as completed', () => {
    expect(
      isRunwareCompletedResult({
        taskUUID: 't1',
        text: 'hello',
        finishReason: 'stop',
      }),
    ).toBe(true);
    expect(
      isRunwareCompletedResult({
        taskUUID: 't1',
        imageURL: 'https://cdn.example.com/a.png',
      }),
    ).toBe(true);
    expect(
      isRunwareCompletedResult({ taskUUID: 't1', status: 'processing' }),
    ).toBe(false);
    expect(
      isRunwareCompletedResult({
        taskUUID: 't1',
        status: 'success',
        videoURL: 'https://cdn.example.com/a.mp4',
      }),
    ).toBe(true);
  });
});

describe('parseTransitionResponse', () => {
  it('parses numbered sections', () => {
    const parsed = parseTransitionResponse(
      `(1) the transition concept\nSnow begins gently.\n\n(2) a prompt for end scene\nA snowy park at dusk.`,
    );
    expect(parsed.transitionConcept).toContain('Snow begins');
    expect(parsed.endScenePrompt).toContain('snowy park');
  });
});

describe('resolveRunwareModelFromStep', () => {
  it('prefers runware binding over openrouter', () => {
    const step: SnowBillableStep = {
      step_key: 'end_scene_image',
      label: '終場景圖',
      model_route: 'lm.seedream-5.0-pro',
      ceiling_credits: 1,
      rate_cards: [],
      allowed_bindings: [
        { provider: 'openrouter', provider_model_id: 'ignored', priority: 1 },
        {
          provider: 'runware',
          provider_model_id: 'bytedance:seedream@5.0-pro',
          priority: 2,
        },
      ],
    };
    expect(resolveRunwareModelFromStep(step)).toBe('bytedance:seedream@5.0-pro');
  });

  it('maps frozen openrouter vision binding to Runware AIR', () => {
    const step: SnowBillableStep = {
      step_key: 'vision_analyze',
      label: '視覺分析',
      model_route: 'lm.kimi-k2.6',
      ceiling_credits: 1,
      rate_cards: [],
      allowed_bindings: [
        {
          provider: 'openrouter',
          provider_model_id: 'moonshotai/kimi-k2.6',
          priority: 1,
        },
      ],
    };
    expect(resolveRunwareModelFromStep(step)).toBe('moonshotai:kimi@k2.6');
  });
});

describe('createLiveProviderRegistry snow', () => {
  afterEach(() => {
    resetProviderRegistry();
  });

  it('fail-closed without RUNWARE_API_KEY', async () => {
    const live = createLiveProviderRegistry({ allowMockSnowFallback: false });
    await expect(live.runSnowScene({ asset_id: 'a1' })).rejects.toThrow(
      'RUNWARE_API_KEY_MISSING',
    );
  });

  it('does not use mock when key present but input incomplete', async () => {
    const live = createLiveProviderRegistry({
      runwareApiKey: 'test-key',
      allowMockSnowFallback: false,
    });
    await expect(live.runSnowScene({ asset_id: 'a1' })).rejects.toThrow(
      'SNOW_LIVE_INPUT_INCOMPLETE',
    );
  });

  it('mock fallback only when explicitly allowed', async () => {
    const live = createLiveProviderRegistry({ allowMockSnowFallback: true });
    const result = await live.runSnowScene({ asset_id: 'a1' });
    expect(result.artifact_key).toContain('mock-snow');
  });

  it('soft-resolves unbound video_processor: I2V continues; mux_deferred (no pre-I2V throw)', async () => {
    const quote = computeSnowQuote();
    const snapshot = quote.execution_snapshot!;
    const storage = new Map<string, Uint8Array>();
    const assets = {
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const v = storage.get(key);
        return v ? { body: v } : null;
      },
    };

    let i2vCalls = 0;
    const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('cdn.example.com')) {
        if (href.endsWith('.mp4')) {
          return new Response(new Uint8Array(1024).fill(9), { status: 200 });
        }
        return new Response(new Uint8Array([7, 7]), { status: 200 });
      }
      const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
      const task = body[0] ?? {};
      if (task.taskType === 'textInference') {
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                text: '(1) transition concept\nSoft snowfall.\n\n(2) end scene prompt\nAurora under snow.',
                usage: { inputTokens: 10, outputTokens: 20 },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (task.taskType === 'imageInference') {
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                imageURL: 'https://cdn.example.com/end.png',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (task.taskType === 'videoInference') {
        i2vCalls += 1;
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                videoURL: 'https://cdn.example.com/out.mp4',
              },
            ],
          }),
          { status: 200 },
        );
      }
      throw new Error(`unexpected task ${JSON.stringify(task)}`);
    }) as unknown as typeof fetch;

    const live = createLiveProviderRegistry({
      runwareApiKey: 'test-key',
      videoProcessEnv: {},
      allowMockSnowFallback: false,
      fetchImpl,
    });

    await expect(
      live.runSnowScene({
        asset_id: 'a1',
        user_id: 'u1',
        task_id: 't-soft-resolve',
        execution_snapshot: snapshot,
        image: { bytes: new Uint8Array([10, 20]), mime_type: 'image/jpeg' },
        assets: assets as unknown as R2Bucket,
      }),
    ).resolves.toMatchObject({
      mux_deferred: true,
      artifact_key: expect.stringContaining('snow.mp4'),
    });
    expect(i2vCalls).toBe(1);
    expect(storage.has('users/u1/artifacts/t-soft-resolve/snow.mp4')).toBe(true);
  });
});

describe('registry override flag', () => {
  afterEach(() => {
    resetProviderRegistry();
  });

  it('tracks injection for live vs test paths', () => {
    clearProviderRegistryOverride();
    expect(hasProviderRegistryOverride()).toBe(false);
    setProviderRegistry(createMockProviderRegistry());
    expect(hasProviderRegistryOverride()).toBe(true);
    resetProviderRegistry();
    expect(hasProviderRegistryOverride()).toBe(true);
  });
});

describe('createRunwareClient (mocked fetch)', () => {
  it('submits textInference and returns text', async () => {
    const taskUUID = await uuidFromSeed('unit:vision');
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
      expect(body[0]?.taskType).toBe('textInference');
      expect(body[0]?.taskUUID).toBe(taskUUID);
      expect(String(init?.headers && (init.headers as Record<string, string>).Authorization)).toContain(
        'Bearer test-key',
      );
      return new Response(
        JSON.stringify({
          data: [
            {
              taskUUID,
              status: 'success',
              text: '(1) transition concept\nFlakes fall.\n\n(2) end scene prompt\nSnowy street.',
              usage: { inputTokens: 100, outputTokens: 50 },
              cost: 0.01,
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createRunwareClient({ apiKey: 'test-key', fetchImpl });
    const result = await client.textInferenceVision({
      model: 'moonshotai:kimi@k2.6',
      prompt: 'analyze',
      imageDataUrl: 'data:image/jpeg;base64,abc',
      taskUUID,
    });
    expect(result.text).toContain('Flakes fall');
    expect(result.input_tokens).toBe(100);
    expect(fetchImpl).toHaveBeenCalledWith(
      RUNWARE_API_BASE,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('imageInference success returns downloaded bytes', async () => {
    const taskUUID = await uuidFromSeed('unit:end');
    const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('cdn.example.com')) {
        return new Response(new Uint8Array([9, 9, 9]), { status: 200 });
      }
      const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
      expect(body[0]?.taskType).toBe('imageInference');
      return new Response(
        JSON.stringify({
          data: [
            {
              taskUUID,
              status: 'success',
              imageURL: 'https://cdn.example.com/end.png',
              cost: 0.02,
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createRunwareClient({ apiKey: 'test-key', fetchImpl });
    const result = await client.generateEndScene({
      model: 'bytedance:seedream@5.0-pro',
      prompt: 'snow',
      imageDataUrl: 'data:image/jpeg;base64,abc',
      taskUUID,
    });
    expect(result.bytes).toEqual(new Uint8Array([9, 9, 9]));
    expect(result.cost).toBe(0.02);
  });

  it('bounded poll throws POLL_TIMEOUT with last status + stage', async () => {
    const taskUUID = await uuidFromSeed('unit:timeout');
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: [{ taskUUID, status: 'processing', progress: 0.4 }],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createRunwareClient({ apiKey: 'test-key', fetchImpl });
    await expect(
      client.pollAsyncTask(taskUUID, { intervalMs: 1, maxAttempts: 3 }, { stage: 'vision_analyze' }),
    ).rejects.toMatchObject({
      code: 'POLL_TIMEOUT',
      message: expect.stringMatching(/stage=vision_analyze.*last_status=processing/),
    });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('accepts textInference completion without status field (docs shape)', async () => {
    const taskUUID = await uuidFromSeed('unit:vision-nostatus');
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
      expect(body[0]?.taskType).toBe('textInference');
      return new Response(
        JSON.stringify({
          data: [
            {
              taskType: 'textInference',
              taskUUID,
              text: '(1) concept\nSnow.\n\n(2) end scene\nSnowy park.',
              finishReason: 'stop',
              cost: 0.001,
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createRunwareClient({ apiKey: 'test-key', fetchImpl });
    const result = await client.textInferenceVision({
      model: 'moonshotai:kimi@k2.6',
      prompt: 'analyze',
      imageDataUrl: 'data:image/jpeg;base64,abc',
      taskUUID,
    });
    expect(result.text).toContain('Snow');
    expect(result.cost).toBe(0.001);
    // Must not fall into getResponse poll.
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('snow pipeline with mocked fetch (full P-full)', () => {
  it('runs vision → seedream → i2v and writes MP4 bytes', async () => {
    const quote = computeSnowQuote();
    const snapshot = quote.execution_snapshot!;
    const storage = new Map<string, Uint8Array>();
    const assets = {
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const v = storage.get(key);
        return v ? { body: v } : null;
      },
    };

    const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('cdn.example.com')) {
        if (href.endsWith('.mp4')) {
          return new Response(new Uint8Array([1, 2, 3, 4, 5]), { status: 200 });
        }
        return new Response(new Uint8Array([7, 7]), { status: 200 });
      }
      const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
      const task = body[0] ?? {};
      if (task.taskType === 'textInference') {
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                text: '(1) transition concept\nSoft snowfall.\n\n(2) end scene prompt\nPark under snow.',
                usage: { inputTokens: 120, outputTokens: 80 },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (task.taskType === 'imageInference') {
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                imageURL: 'https://cdn.example.com/end.png',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (task.taskType === 'videoInference') {
        expect(task.model).toBe('bytedance:seedance@2.0-fast');
        expect(task.settings).toEqual({ audio: false });
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                videoURL: 'https://cdn.example.com/out.mp4',
              },
            ],
          }),
          { status: 200 },
        );
      }
      throw new Error(`unexpected task ${JSON.stringify(task)}`);
    }) as unknown as typeof fetch;

    const { runSnowPfullPipeline } = await import('./snow-pipeline');
    const { createMockVideoProcessBackend, PLATFORM_ASSET_SNOW_BGM } = await import(
      '../media/video-process-runtime',
    );
    const phases: string[] = [];
    // Platform BGM required by video_processor audio_asset_ref (snow sample).
    storage.set(PLATFORM_ASSET_SNOW_BGM, new Uint8Array([0xff, 0xfb, 0x90, 0x00]));
    const result = await runSnowPfullPipeline({
      userId: 'u1',
      taskId: 't1',
      assetId: 'a1',
      imageBytes: new Uint8Array([10, 20]),
      mimeType: 'image/jpeg',
      snapshot,
      apiKey: 'test-key',
      assets: assets as unknown as R2Bucket,
      videoProcess: createMockVideoProcessBackend(),
      fetchImpl,
      onProgress: (phase) => {
        phases.push(phase);
      },
    });

    expect(result.mux_deferred).toBe(false);
    expect(result.usage.job_count).toBe(1);
    expect(result.usage.duration_seconds).toBe(5);
    expect(result.usage.image_count).toBe(1);
    expect(result.artifact_key).toContain('snow.mp4');
    expect(result.artifact_bytes.byteLength).toBeGreaterThanOrEqual(1024);
    expect(storage.get(result.artifact_key)?.byteLength).toBeGreaterThanOrEqual(1024);
    expect(storage.has(`users/u1/artifacts/t1/snow-silent.mp4`)).toBe(true);
    expect(phases).toContain('vision_complete');
    expect(phases).toContain('end_scene_ready');
    expect(phases).toContain('i2v_complete');
    expect(phases).toContain('audio_mux_started');
    expect(phases).toContain('audio_mux_complete');
    expect(phases).not.toContain('audio_mux_deferred');
    expect(result.diagnostics.vision_model).toBe('moonshotai:kimi@k2.6');
    expect(result.diagnostics.end_scene_model).toBe('bytedance:seedream@5.0-pro');
    expect(result.diagnostics.i2v_model).toBe('bytedance:seedance@2.0-fast');
    expect(result.diagnostics.video_processor_backend).toBe('mock');
  });

  it('defers mux (silent) when videoProcess unbound after successful I2V', async () => {
    const quote = computeSnowQuote();
    const snapshot = quote.execution_snapshot!;
    const storage = new Map<string, Uint8Array>();
    const assets = {
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const v = storage.get(key);
        return v ? { body: v } : null;
      },
    };

    let i2vCalls = 0;
    const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('cdn.example.com')) {
        if (href.endsWith('.mp4')) {
          return new Response(new Uint8Array(2048).fill(3), { status: 200 });
        }
        return new Response(new Uint8Array([8, 8]), { status: 200 });
      }
      const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
      const task = body[0] ?? {};
      if (task.taskType === 'textInference') {
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                text: '(1) transition concept\nSoft snowfall.\n\n(2) end scene prompt\nPark under snow.',
                usage: { inputTokens: 120, outputTokens: 80 },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (task.taskType === 'imageInference') {
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                imageURL: 'https://cdn.example.com/end.png',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (task.taskType === 'videoInference') {
        i2vCalls += 1;
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                videoURL: 'https://cdn.example.com/out.mp4',
              },
            ],
          }),
          { status: 200 },
        );
      }
      throw new Error(`unexpected task ${JSON.stringify(task)}`);
    }) as unknown as typeof fetch;

    const { runSnowPfullPipeline } = await import('./snow-pipeline');
    const phases: string[] = [];
    const result = await runSnowPfullPipeline({
      userId: 'u1',
      taskId: 't-deferred',
      assetId: 'a1',
      imageBytes: new Uint8Array([10, 20]),
      mimeType: 'image/jpeg',
      snapshot,
      apiKey: 'test-key',
      assets: assets as unknown as R2Bucket,
      // videoProcess intentionally omitted → SkillRunner needs_container
      fetchImpl,
      onProgress: (phase) => {
        phases.push(phase);
      },
    });

    expect(i2vCalls).toBe(1);
    expect(result.mux_deferred).toBe(true);
    expect(result.usage.job_count).toBe(0);
    expect(result.artifact_bytes.byteLength).toBeGreaterThanOrEqual(1024);
    expect(phases).toContain('i2v_complete');
    expect(phases).toContain('audio_mux_deferred');
    expect(phases).not.toContain('audio_mux_complete');
    expect(result.diagnostics.video_processor_backend).toMatch(/needs_container|unbound/);
  });

  it('fails closed when platform BGM missing for video_processor', async () => {
    const quote = computeSnowQuote();
    const snapshot = quote.execution_snapshot!;
    const storage = new Map<string, Uint8Array>();
    const assets = {
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const v = storage.get(key);
        return v ? { body: v } : null;
      },
    };

    const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('cdn.example.com')) {
        if (href.endsWith('.mp4')) {
          return new Response(new Uint8Array([1, 2, 3, 4, 5]), { status: 200 });
        }
        return new Response(new Uint8Array([7, 7]), { status: 200 });
      }
      const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
      const task = body[0] ?? {};
      if (task.taskType === 'textInference') {
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                text: '(1) transition concept\nSoft snowfall.\n\n(2) end scene prompt\nPark under snow.',
                usage: { inputTokens: 120, outputTokens: 80 },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (task.taskType === 'imageInference') {
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                imageURL: 'https://cdn.example.com/end.png',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (task.taskType === 'videoInference') {
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                status: 'success',
                videoURL: 'https://cdn.example.com/out.mp4',
              },
            ],
          }),
          { status: 200 },
        );
      }
      throw new Error(`unexpected task ${JSON.stringify(task)}`);
    }) as unknown as typeof fetch;

    const { runSnowPfullPipeline } = await import('./snow-pipeline');
    const { createMockVideoProcessBackend } = await import('../media/video-process-runtime');
    await expect(
      runSnowPfullPipeline({
        userId: 'u1',
        taskId: 't-fail-bgm',
        assetId: 'a1',
        imageBytes: new Uint8Array([10, 20]),
        mimeType: 'image/jpeg',
        snapshot,
        apiKey: 'test-key',
        assets: assets as unknown as R2Bucket,
        videoProcess: createMockVideoProcessBackend(),
        fetchImpl,
      }),
    ).rejects.toThrow(/VIDEO_PROCESSOR_FAILED|PLATFORM_ASSET_MISSING|Missing platform asset/);
  });
});
