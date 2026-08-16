import { describe, expect, it, beforeEach, vi } from 'vitest';
import { loadSeedCatalog } from '../catalog/seed';
import {
  creditsForTokenUsage,
  executeCatalogWorker,
  executeLaneC,
  orderBindingsByPriority,
  pickPreferredBinding,
  resolveWorkerStep,
} from './index';
import {
  clearProviderRegistryOverride,
  createLiveProviderRegistry,
  createMockProviderRegistry,
  resetProviderRegistry,
  setProviderRegistry,
} from '../providers/registry';

describe('execute glue · resolve', () => {
  const catalog = loadSeedCatalog();

  it('resolves researcher.junior as Lane B', () => {
    const resolved = resolveWorkerStep(
      catalog,
      'researcher.junior.deepseek-v4-flash',
    );
    expect(resolved.lane).toBe('B');
    expect(resolved.model_route).toBe('lm.deepseek-v4-flash');
    expect(resolved.bindings[0]?.provider).toBe('openrouter');
    expect(resolved.rate_card_ids).toContain('text.junior.input');
  });

  it('resolves researcher.senior as Lane B with senior rates', () => {
    const resolved = resolveWorkerStep(
      catalog,
      'researcher.senior.gemini-3.1-pro-preview',
    );
    expect(resolved.lane).toBe('B');
    expect(resolved.rate_card_ids).toContain('text.senior.output');
    expect(resolved.abilities?.thinking).toBe(true);
  });

  it('resolves text_normalizer as Lane A', () => {
    const resolved = resolveWorkerStep(catalog, 'text_normalizer.utility.local');
    expect(resolved.lane).toBe('A');
    expect(resolved.skill_id).toBe('skill.text.normalize');
  });

  it('pickPreferredBinding prefers workers-ai by priority (no OpenRouter privilege)', () => {
    const resolved = resolveWorkerStep(
      catalog,
      'researcher.junior.deepseek-v4-flash',
    );
    // Inject CF as priority 1 ahead of existing OR/RW.
    resolved.bindings = [
      {
        provider: 'workers-ai',
        provider_model_id: '@cf/zai-org/glm-4.7-flash',
        priority: 1,
        cost_basis_usd_per_m_prompt: 0.06,
        cost_basis_usd_per_m_completion: 0.4,
      },
      {
        provider: 'openrouter',
        provider_model_id: 'deepseek/deepseek-v4-flash-0731',
        priority: 2,
        cost_basis_usd_per_m_prompt: 0.14,
        cost_basis_usd_per_m_completion: 0.28,
      },
    ];
    const preferred = pickPreferredBinding(resolved);
    expect(preferred?.provider).toBe('workers-ai');
    expect(orderBindingsByPriority(resolved.bindings).map((b) => b.provider)).toEqual([
      'workers-ai',
      'openrouter',
    ]);
  });
});

describe('execute glue · credits', () => {
  const catalog = loadSeedCatalog();

  it('computes junior token credits without ceil on partial blocks', () => {
    const credits = creditsForTokenUsage(
      catalog.rate_cards,
      ['text.junior.input', 'text.junior.output'],
      500,
      500,
    );
    // 0.5 * 23.33 + 0.5 * 46.67 = 11.665 + 23.335 = 35
    expect(credits).toBeCloseTo(35, 1);
  });
});

describe('execute glue · Lane B dispatch', () => {
  const catalog = loadSeedCatalog();

  beforeEach(() => {
    resetProviderRegistry();
    setProviderRegistry(createMockProviderRegistry());
  });

  it('runs junior researcher via ProviderRegistry and returns markdown', async () => {
    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const value = this.storage.get(key);
        return value ? { body: value } : null;
      },
    };

    const result = await executeCatalogWorker({
      catalog,
      workerId: 'researcher.junior.deepseek-v4-flash',
      input: {
        text: 'Summarize in 3 bullets: why Cloudflare Workers suit AI glue layers.',
      },
      assets: assets as unknown as R2Bucket,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.lane).toBe('B');
    expect(result.artifact_text).toContain('Mock research brief');
    expect(result.usage.credits).toBeGreaterThan(0);
    expect(assets.storage.has(result.artifact_key)).toBe(true);
  });

  it('runs senior researcher on Lane B with higher-tier rate cards', async () => {
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'researcher.senior.gemini-3.1-pro-preview',
      input: { text: 'Give two caveats about Workers CPU limits for research jobs.' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.lane).toBe('B');
    expect(result.usage.credits).toBeGreaterThan(0);
    // Senior rates ≫ junior for similar token counts
    const junior = await executeCatalogWorker({
      catalog,
      workerId: 'researcher.junior.deepseek-v4-flash',
      input: { text: 'Give two caveats about Workers CPU limits for research jobs.' },
    });
    expect(junior.ok).toBe(true);
    if (!junior.ok) return;
    expect(result.usage.credits).toBeGreaterThan(junior.usage.credits);
  });

  it('returns mid-fail surface when input empty', async () => {
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'researcher.junior.deepseek-v4-flash',
      input: { text: '   ' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error_code).toBe('INPUT_REQUIRED');
    expect(result.rerun_hint).toBe('edit_input');
  });

  it('region-403 does NOT cross-logical-model fallback; returns WORKER_GEO_UNAVAILABLE', async () => {
    const attempted: string[] = [];
    const base = createMockProviderRegistry();
    setProviderRegistry({
      ...base,
      async executeText(req) {
        attempted.push(req.provider_model_id);
        if (req.provider_model_id.includes('gemini')) {
          throw new Error(
            'OpenRouter HTTP 403: {"error":{"message":"This model is not available in your region.","code":403}}',
          );
        }
        return {
          text: 'Should never reach cross-model fallback.',
          usage: {
            provider: 'openrouter',
            model_route: req.model_route,
            input_tokens: 40,
            output_tokens: 80,
          },
        };
      },
    });

    const result = await executeCatalogWorker({
      catalog,
      workerId: 'writer.mid.gemini-3.5-flash-lite',
      input: { text: 'Write a short cafe promo.' },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error_code).toBe('WORKER_GEO_UNAVAILABLE');
    expect(result.details?.failure_kind).toBe('NEEDS_REQUOTE');
    expect(attempted.every((id) => id.includes('gemini'))).toBe(true);
    expect(attempted).not.toContain('deepseek/deepseek-v4-flash-0731');
    expect(attempted).not.toContain('moonshotai/kimi-k2.6');
  });

  it('same-logical-model binding fallback still works after primary region-403', async () => {
    const attempted: string[] = [];
    const base = createMockProviderRegistry();
    // Mutate catalog copy: dual OpenRouter bindings, same logical gemini model.
    const dualCatalog = structuredClone(catalog);
    const worker = dualCatalog.workers.find((w) => w.id === 'writer.mid.gemini-3.5-flash-lite');
    expect(worker).toBeTruthy();
    worker!.bindings = [
      {
        provider: 'openrouter',
        provider_model_id: 'google/gemini-3.5-flash-lite',
        priority: 1,
      },
      {
        provider: 'openrouter',
        provider_model_id: 'google/gemini-3.5-flash-lite-alt',
        priority: 2,
      },
    ];

    setProviderRegistry({
      ...base,
      async executeText(req) {
        attempted.push(req.provider_model_id);
        if (req.provider_model_id === 'google/gemini-3.5-flash-lite') {
          throw new Error('OpenRouter HTTP 403: not available in your region');
        }
        return {
          text: 'Same-model alt binding brief.',
          usage: {
            provider: 'openrouter',
            model_route: req.model_route,
            input_tokens: 20,
            output_tokens: 40,
          },
        };
      },
    });

    const result = await executeCatalogWorker({
      catalog: dualCatalog,
      workerId: 'writer.mid.gemini-3.5-flash-lite',
      input: { text: 'Write a short cafe promo.' },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(attempted).toEqual([
      'google/gemini-3.5-flash-lite',
      'google/gemini-3.5-flash-lite-alt',
    ]);
    expect(result.artifact_text).toContain('Same-model alt binding');
  });

  it('single-OpenRouter-binding worker falls back to cross-provider (runware) on OpenRouter failure', async () => {
    const attempted: string[] = [];
    const base = createMockProviderRegistry();

    // Worker has only ONE OpenRouter binding — previously this had NO fallback path.
    // Now it should fall back to a runware binding added for the same logical model.
    const catalogWithFallback = structuredClone(catalog);
    const worker = catalogWithFallback.workers.find(
      (w) => w.id === 'researcher.junior.deepseek-v4-flash',
    );
    expect(worker).toBeTruthy();
    worker!.bindings = [
      {
        provider: 'openrouter',
        provider_model_id: 'deepseek/deepseek-v4-flash-0731',
        priority: 1,
      },
      // Cross-provider fallback binding for the same logical model.
      {
        provider: 'runware',
        provider_model_id: 'deepseek:v4@flash',
        priority: 2,
      },
    ];
    // Ensure logical_model_id is set so isSameLogicalModel gate passes.
    worker!.logical_model_id = 'deepseek-v4-flash';

    setProviderRegistry({
      ...base,
      async executeText(req) {
        attempted.push(`${req.provider}:${req.provider_model_id}`);
        // OpenRouter always fails — forces fallback to runware.
        if (req.provider === 'openrouter') {
          throw new Error('OpenRouter overloaded: HTTP 503');
        }
        return {
          text: 'Cross-provider fallback research brief from Runware.',
          usage: {
            provider: 'runware',
            model_route: req.model_route,
            input_tokens: 50,
            output_tokens: 100,
          },
        };
      },
    });

    const result = await executeCatalogWorker({
      catalog: catalogWithFallback,
      workerId: 'researcher.junior.deepseek-v4-flash',
      input: {
        text: 'Research: compare OpenRouter vs Runware for text inference.',
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // OpenRouter tried first, then runware fallback succeeded.
    expect(attempted).toEqual([
      'openrouter:deepseek/deepseek-v4-flash-0731',
      'runware:deepseek:v4@flash',
    ]);
    expect(result.artifact_text).toContain('Cross-provider fallback');
    expect(result.usage.provider).toBe('runware');
  });

  it('Lane B tries workers-ai p1 then openrouter p2 on CF capacity failure', async () => {
    const attempted: string[] = [];
    const catalogWithCf = structuredClone(catalog);
    const worker = catalogWithCf.workers.find(
      (w) => w.id === 'researcher.junior.deepseek-v4-flash',
    );
    expect(worker).toBeTruthy();
    worker!.bindings = [
      {
        provider: 'workers-ai',
        provider_model_id: '@cf/zai-org/glm-4.7-flash',
        priority: 1,
      },
      {
        provider: 'openrouter',
        provider_model_id: 'deepseek/deepseek-v4-flash-0731',
        priority: 2,
      },
    ];
    worker!.logical_model_id = 'deepseek-v4-flash';

    const base = createMockProviderRegistry();
    setProviderRegistry({
      ...base,
      async executeText(req) {
        attempted.push(`${req.provider}:${req.provider_model_id}`);
        if (req.provider === 'workers-ai') {
          throw new Error('Out of capacity 3040');
        }
        return {
          text: 'Recovered via OpenRouter after CF capacity.',
          usage: {
            provider: 'openrouter',
            model_route: req.model_route,
            input_tokens: 10,
            output_tokens: 20,
          },
        };
      },
    });

    const result = await executeCatalogWorker({
      catalog: catalogWithCf,
      workerId: 'researcher.junior.deepseek-v4-flash',
      input: { text: 'Brief: Cloudflare-first binding order.' },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(attempted).toEqual([
      'workers-ai:@cf/zai-org/glm-4.7-flash',
      'openrouter:deepseek/deepseek-v4-flash-0731',
    ]);
    expect(result.usage.provider).toBe('openrouter');
  });

  it('Lane B workers-ai missing binding does not mock when live keys present', async () => {
    const cat = structuredClone(catalog);
    const worker = cat.workers.find((w) => w.id === 'researcher.junior.deepseek-v4-flash')!;
    worker.bindings = [
      {
        provider: 'workers-ai',
        provider_model_id: '@cf/zai-org/glm-4.7-flash',
        priority: 1,
      },
    ];
    worker.logical_model_id = 'glm-4.7-flash';
    resetProviderRegistry();
    const result = await executeCatalogWorker({
      catalog: cat,
      workerId: 'researcher.junior.deepseek-v4-flash',
      openRouterApiKey: 'or-key',
      workersAiInferenceMode: 'enforce',
      // no workersAi binding
      input: { text: 'hello' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error_code).toBe('PROVIDER_EXECUTE_FAILED');
    expect(result.error_message).toMatch(/WORKERS_AI_BINDING_MISSING|WORKERS_AI_INFERENCE/);
  });

  it('REG: resolveRegistry wires runware key → Lane B runware fallback works through the task-pipeline path', async () => {
    // Regression guard for v1.11.2: resolveRegistry() (dispatch.ts) built the live
    // registry with ONLY openRouterApiKey, dropping runwareApiKey. In the real task
    // pipeline (which routes through resolveRegistry, NOT setProviderRegistry) the
    // same-logical-model cross-provider fallback then threw RUNWARE_API_KEY_MISSING,
    // so any first-provider hiccup (e.g. DeepSeek research gen > 35s) became a
    // deterministic PROVIDER_EXECUTE_FAILED. Assert the fallback now rescues.
    const attempted: string[] = [];
    const cat = structuredClone(catalog);
    const worker = cat.workers.find((w) => w.id === 'researcher.junior.deepseek-v4-flash')!;
    worker.bindings = [
      { provider: 'openrouter', provider_model_id: 'deepseek/deepseek-v4-flash-0731', priority: 1 },
      { provider: 'runware', provider_model_id: 'deepseek:v4@flash', priority: 2 },
    ];
    worker.logical_model_id = 'deepseek-v4-flash';

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('openrouter.ai')) {
        attempted.push('openrouter');
        return new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: 503 });
      }
      if (url.includes('api.runware.ai')) {
        attempted.push('runware');
        const body = JSON.parse(String(init?.body ?? '[]')) as Array<{ taskUUID: string }>;
        const task = body[0] ?? {};
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                text: 'Research brief from runware fallback via the task-pipeline path.',
                usage: { promptTokenCount: 5, completionTokenCount: 8 },
                cost: 0,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      resetProviderRegistry();
      const result = await executeCatalogWorker({
        catalog: cat,
        workerId: 'researcher.junior.deepseek-v4-flash',
        // The task pipeline passes BOTH keys (tasks/service.ts); resolveRegistry
        // must forward the runware key so the fallback can run.
        openRouterApiKey: 'test-or-key',
        runwareApiKey: 'test-rw-key',
        input: { text: 'Research: compare inference providers.' },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(attempted).toContain('runware');
      expect(result.usage.provider).toBe('runware');
      expect(result.artifact_text).toContain('runware fallback');
    } finally {
      vi.unstubAllGlobals();
      resetProviderRegistry();
    }
  });

  it('Lane A text_normalizer still works through glue', async () => {
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'text_normalizer.utility.local',
      input: { markdown: '#Hi\n\n\nworld\n' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.lane).toBe('A');
    expect(result.usage.credits).toBeGreaterThanOrEqual(1);
  });

  it('P0-A: Lane A needs_container does not succeed or Capture', async () => {
    let captured = 0;
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'audio_converter.utility.local',
      input: { asset_id: 'a1' },
      credits: {
        onCaptureStep: async (credits) => {
          captured += credits;
        },
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error_code).toBe('RUNTIME_UNAVAILABLE');
    expect(result.details?.runtime_status).toBe('needs_container');
    expect(captured).toBe(0);
  });

  it('P0-A: Lane A needs_stt_provider does not succeed or Capture', async () => {
    let captured = 0;
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'media_transcriber.utility.local',
      input: { asset_id: 'a1', duration_seconds: 30 },
      credits: {
        onCaptureStep: async (credits) => {
          captured += credits;
        },
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error_code).toBe('RUNTIME_UNAVAILABLE');
    expect(result.details?.runtime_status).toBe('needs_stt_provider');
    expect(captured).toBe(0);
  });

  it('P0-A: Lane A video_processor unbound needs_container does not Capture', async () => {
    let captured = 0;
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'video_processor.utility.local',
      input: {
        video_bytes: new Uint8Array([1, 2, 3, 4]),
        config: { operation: 'mux_audio' },
      },
      credits: {
        onCaptureStep: async (credits) => {
          captured += credits;
        },
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error_code).toBe('RUNTIME_UNAVAILABLE');
    expect(result.details?.runtime_status).toBe('needs_container');
    expect(captured).toBe(0);
  });

  it.skipIf(!(process.env.RUN_LIVE && process.env.OPENROUTER_API_KEY))(
    'Lane B live region: gemini writer fails closed without cross-model swap (or succeeds on primary)',
    async () => {
      clearProviderRegistryOverride();
      setProviderRegistry(
        createLiveProviderRegistry({
          openRouterApiKey: process.env.OPENROUTER_API_KEY,
          allowMockTextFallback: false,
          allowMockSnowFallback: false,
        }),
      );

      const result = await executeCatalogWorker({
        catalog,
        workerId: 'writer.mid.gemini-3.5-flash-lite',
        input: { text: 'Write one short sentence for a Taipei cafe promo.' },
      });

      // May succeed if geo allows Gemini, or fail closed with WORKER_GEO_UNAVAILABLE.
      if (result.ok) {
        expect((result.artifact_text ?? '').length).toBeGreaterThan(10);
      } else {
        expect(result.error_code).toBe('WORKER_GEO_UNAVAILABLE');
      }
    },
    60_000,
  );

  it('Lane A document_assembler persists PDF bytes (not text placeholder)', async () => {
    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const value = this.storage.get(key);
        return value ? { body: value } : null;
      },
    };

    const result = await executeCatalogWorker({
      catalog,
      workerId: 'document_assembler.utility.local',
      input: { markdown: '# Promo\n\nHello cafe.' },
      assets: assets as unknown as R2Bucket,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mime).toMatch(/pdf/i);
    expect(result.artifact_key).toMatch(/\.pdf$/);
    const stored = assets.storage.get(result.artifact_key);
    expect(stored).toBeTruthy();
    const head = String.fromCharCode(stored![0]!, stored![1]!, stored![2]!, stored![3]!);
    expect(head).toBe('%PDF');
  });

  it('Lane A document_assembler embeds R2 CJK font and does not ship title Document', async () => {
    const { CJK_FONT_R2_KEY, getBundledCjkFont } = await import(
      '../skills/handlers/pdf-font-loader'
    );
    const font = getBundledCjkFont();
    expect(font).toBeTruthy();

    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const value = this.storage.get(key);
        if (!value) return null;
        return {
          body: value,
          arrayBuffer: async () =>
            value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength),
        };
      },
    };
    assets.storage.set(CJK_FONT_R2_KEY, font!);

    const result = await executeCatalogWorker({
      catalog,
      workerId: 'document_assembler.utility.local',
      input: {
        markdown: '遠距工作的晨間儀式\n\n固定起床時間、十五分鐘伸展、一杯水再開電腦。',
        config: { locale: 'zh-TW', output_format: 'pdf' },
      },
      assets: assets as unknown as R2Bucket,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const stored = assets.storage.get(result.artifact_key);
    expect(stored).toBeTruthy();
    const latin = new TextDecoder('latin1').decode(stored);
    expect(latin).toContain('/FontFile2');
    expect(latin).toContain('/Encoding /Identity-H');
    expect(latin).not.toContain('/Title (Document)');
    expect(latin).toContain('/Title <FEFF');
  });

  it('Lane A assemble with stored PDF succeeds even if runtime_status is not ready', async () => {
    const { documentAssembleHandler } = await import('../skills/handlers/document-assemble');
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const spy = vi.spyOn(documentAssembleHandler, 'run').mockResolvedValue({
      ok: true,
      skill_id: 'skill.document.assemble',
      runtime_status: 'unsupported_config',
      artifact: { mime: 'application/pdf', bytes: pdf },
      usage: {
        credits: 10,
        unit: 'job',
        unit_count: 1,
        skill_id: 'skill.document.assemble',
      },
      warnings: ['font coverage warning'],
      config: { output_format: 'pdf' },
    });

    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const value = this.storage.get(key);
        return value ? { body: value } : null;
      },
    };

    try {
      const result = await executeCatalogWorker({
        catalog,
        workerId: 'document_assembler.utility.local',
        input: { markdown: '# 台北充電\n\n內容' },
        assets: assets as unknown as R2Bucket,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.mime).toMatch(/pdf/i);
      const stored = assets.storage.get(result.artifact_key);
      expect(stored).toEqual(pdf);
    } finally {
      spy.mockRestore();
    }
  });

  it('Lane A assemble ok:false still fails the step (no stored-PDF success)', async () => {
    const { documentAssembleHandler } = await import('../skills/handlers/document-assemble');
    const spy = vi.spyOn(documentAssembleHandler, 'run').mockResolvedValue({
      ok: false,
      skill_id: 'skill.document.assemble',
      code: 'runtime_unavailable',
      message: 'CJK font unavailable',
    });

    try {
      const result = await executeCatalogWorker({
        catalog,
        workerId: 'document_assembler.utility.local',
        input: { markdown: '# 台北充電\n\n內容' },
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error_code).toBe('RUNTIME_UNAVAILABLE');
      expect(result.error_message).toContain('CJK font');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('execute glue · thin I2V (animator)', () => {
  const catalog = loadSeedCatalog();

  it('routes animator through thin Runware I2V when image_bytes present', async () => {
    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const value = this.storage.get(key);
        return value ? { body: value } : null;
      },
    };

    const fakeMp4 = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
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
                  videoURL: 'https://cdn.example/test.mp4',
                  cost: 0.12,
                },
              ],
            }),
            { status: 200 },
          );
        }
      }
      if (url.includes('cdn.example/test.mp4')) {
        return new Response(fakeMp4, { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const result = await executeCatalogWorker({
      catalog,
      workerId: 'animator.mid.seedance-2.0-fast',
      input: {
        text: 'Shark attacks the boat; people happy to fear',
        image_bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
        image_mime: 'image/jpeg',
      },
      assets: assets as unknown as R2Bucket,
      runwareApiKey: 'test-runware-key',
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mime).toBe('video/mp4');
    expect(result.artifact_key).toMatch(/\.mp4$/);
    expect(assets.storage.has(result.artifact_key)).toBe(true);
  });

  it('fails thin I2V without image', async () => {
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'animator.mid.seedance-2.0-fast',
      input: { text: 'animate this' },
      runwareApiKey: 'test-runware-key',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error_code).toBe('INPUT_REQUIRED');
  });
});

describe('execute glue · thin T2I (graphic designer)', () => {
  const catalog = loadSeedCatalog();

  it('routes graphic_designer through thin Runware T2I', async () => {
    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const value = this.storage.get(key);
        return value ? { body: value } : null;
      },
    };

    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.runware.ai')) {
        const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
        const task = body[0] ?? {};
        expect(task.taskType).toBe('imageInference');
        expect(task.inputs).toBeUndefined();
        const width = Number(task.width);
        const height = Number(task.height);
        expect(width * height).toBeGreaterThanOrEqual(3_686_400);
        expect(width * height).toBeLessThanOrEqual(10_404_496);
        // 9:16 / wallpaper brief → portrait
        expect(height).toBeGreaterThan(width);
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                imageURL: 'https://cdn.example/test.png',
                cost: 0.024,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('cdn.example/test.png')) {
        return new Response(fakePng, { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const result = await executeCatalogWorker({
      catalog,
      workerId: 'graphic_designer.junior.seedream-5.0-lite',
      input: {
        text: '水墨武侠风关羽张飞打斗壁纸 9:16 手机wallpaper',
      },
      assets: assets as unknown as R2Bucket,
      runwareApiKey: 'test-runware-key',
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mime).toBe('image/png');
    expect(result.artifact_key).toMatch(/\.png$/);
    expect(assets.storage.has(result.artifact_key)).toBe(true);
  });

  it('size reject fails without silent paid recovery loop', async () => {
    let inferenceCalls = 0;
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.runware.ai')) {
        inferenceCalls += 1;
        return new Response(
          JSON.stringify({
            errors: [
              {
                code: 'invalidParameterValue',
                message: 'total pixels below 3686400 minimum band',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    };

    const result = await executeCatalogWorker({
      catalog,
      workerId: 'graphic_designer.junior.seedream-5.0-lite',
      input: { text: 'a red apple' },
      runwareApiKey: 'test-runware-key',
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error_code).toBe('PROVIDER_EXECUTE_FAILED');
    expect(result.details?.recovery_reason).toBe('size_reject');
    // HITL: one attempt only — no silent re-submit loop.
    expect(inferenceCalls).toBe(1);
  });

  it('routes flux-1-schnell through Workers AI and stores a real PNG', async () => {
    const jpeg = await import('jpeg-js');
    const data = Buffer.alloc(512 * 512 * 4);
    for (let i = 0; i < 512 * 512; i++) {
      data[i * 4] = (20 + (i * 11) % 200) & 255;
      data[i * 4 + 1] = (40 + (i * 5) % 180) & 255;
      data[i * 4 + 2] = (80 + (i * 3) % 160) & 255;
      data[i * 4 + 3] = 255;
    }
    const encode = jpeg.encode ?? jpeg.default.encode;
    const b64 = Buffer.from(encode({ data, width: 512, height: 512 }, 85).data).toString(
      'base64',
    );
    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const value = this.storage.get(key);
        return value ? { body: value } : null;
      },
    };
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'graphic_designer.junior.flux-1-schnell',
      input: { text: '藍色山脈靜幀' },
      assets: assets as unknown as R2Bucket,
      workersAi: {
        async run() {
          return { image: b64 };
        },
      },
      workersAiInferenceMode: 'enforce',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mime).toBe('image/png');
    expect(result.usage.provider).toBe('workers-ai');
    expect(result.usage.credits).toBeLessThan(4000);
    expect(result.usage.credits).toBe(108.67);
    const stored = assets.storage.get(result.artifact_key);
    expect(stored?.[0]).toBe(0x89);
    expect(stored?.[1]).toBe(0x50);
  });

  it('fails flux still when Workers AI returns an empty image', async () => {
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'graphic_designer.junior.flux-1-schnell',
      input: { text: 'a red apple' },
      workersAi: {
        async run() {
          return { image: '' };
        },
      },
      workersAiInferenceMode: 'enforce',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error_code).toBe('PROVIDER_EXECUTE_FAILED');
    expect(result.error_message).toMatch(/EMPTY|UNUSABLE/i);
  });

  it('keeps flux designer on the sequential N-loop (never one canvas)', async () => {
    const jpeg = await import('jpeg-js');
    const data = Buffer.alloc(512 * 512 * 4);
    for (let i = 0; i < 512 * 512; i++) {
      data[i * 4] = (20 + (i * 11) % 200) & 255;
      data[i * 4 + 1] = (40 + (i * 5) % 180) & 255;
      data[i * 4 + 2] = (80 + (i * 3) % 160) & 255;
      data[i * 4 + 3] = 255;
    }
    const encode = jpeg.encode ?? jpeg.default.encode;
    const stillB64 = Buffer.from(encode({ data, width: 512, height: 512 }, 85).data).toString(
      'base64',
    );
    let calls = 0;
    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
    };
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'graphic_designer.junior.flux-1-schnell',
      input: { text: '插圖 PDF 數量 2' },
      assets: assets as unknown as R2Bucket,
      workersAi: {
        async run() {
          calls += 1;
          return { image: stillB64 };
        },
      },
      workersAiInferenceMode: 'enforce',
    });
    expect(result.ok).toBe(true);
    expect(calls).toBe(2);
    if (!result.ok) return;
    expect(result.extra_artifacts).toHaveLength(1);
    expect(result.usage.provider_usage?.image_count).toBe(2);
  });
});

describe('execute glue · doc image assistant sheet', () => {
  const catalog = loadSeedCatalog();

  it('seeds 文件插圖助手 as runtime_ready sheet worker', () => {
    const worker = catalog.workers.find(
      (w) => w.id === 'doc_image_assistant.junior.flux-1-schnell-sheet',
    );
    expect(worker?.runtime_ready).toBe(true);
    expect(worker?.display_name).toBe('文件插圖助手');
    expect((worker?.abilities?.options as { sheet_pack?: string } | undefined)?.sheet_pack).toBe(
      '2x2',
    );
  });

  it('mock path: one billed image, four cropped artifacts', async () => {
    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
    };
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'doc_image_assistant.junior.flux-1-schnell-sheet',
      input: {
        text: '1. 封面市集\n2. 攤位特寫\n3. 手沖咖啡\n4. 夜燈\n數量 4',
      },
      mockAiProviders: true,
      assets: assets as unknown as R2Bucket,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.extra_artifacts).toHaveLength(3);
    expect(result.usage.unit_count).toBe(1);
    expect(result.usage.provider_usage?.image_count).toBe(1);
    expect(result.usage.credits).toBe(108.67);
    expect(assets.storage.size).toBe(4);
  });

  it('Workers AI path calls flux once then crops', async () => {
    const jpeg = await import('jpeg-js');
    const encode = jpeg.encode ?? jpeg.default.encode;
    const width = 1024;
    const height = 1024;
    const data = Buffer.alloc(width * height * 4);
    const cell = 512;
    const colors = [
      [220, 40, 40],
      [40, 180, 60],
      [40, 80, 220],
      [230, 160, 20],
    ];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y < cell ? 0 : 2) + (x < cell ? 0 : 1);
        const i = (y * width + x) * 4;
        data[i] = colors[idx]![0]!;
        data[i + 1] = colors[idx]![1]!;
        data[i + 2] = colors[idx]![2]!;
        data[i + 3] = 255;
      }
    }
    const b64Sheet = Buffer.from(encode({ data, width, height }, 85).data).toString('base64');
    let calls = 0;
    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
    };
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'doc_image_assistant.junior.flux-1-schnell-sheet',
      input: { text: '四格文件插圖 數量 4' },
      assets: assets as unknown as R2Bucket,
      workersAi: {
        async run() {
          calls += 1;
          return { image: b64Sheet };
        },
      },
      workersAiInferenceMode: 'enforce',
    });
    expect(calls).toBe(1);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.extra_artifacts).toHaveLength(3);
    expect(result.usage.provider).toBe('workers-ai');
    expect(result.mime).toBe('image/jpeg');
    expect(result.usage.provider_usage?.image_count).toBe(1);
    expect(result.usage.credits).toBe(108.67);
  });
});

describe('execute glue · thin I2I (image editor)', () => {
  const catalog = loadSeedCatalog();

  it('marks image_editor runtime_ready with io_contract', () => {
    const worker = catalog.workers.find((w) => w.id === 'image_editor.mid.riverflow-2.0-fast');
    expect(worker?.runtime_ready).toBe(true);
    expect(worker?.io_contract?.input_mimes).toContain('image/jpeg');
    expect(worker?.io_contract?.output_mimes?.some((m) => m.startsWith('image/'))).toBe(true);
  });

  it('routes image_editor through thin I2I with mock providers', async () => {
    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const value = this.storage.get(key);
        return value ? { body: value } : null;
      },
    };

    const result = await executeCatalogWorker({
      catalog,
      workerId: 'image_editor.mid.riverflow-2.0-fast',
      input: {
        text: '轉成水彩風格',
        image_bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
        image_mime: 'image/jpeg',
      },
      assets: assets as unknown as R2Bucket,
      mockAiProviders: true,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mime).toBe('image/png');
    expect(result.artifact_key).toMatch(/\.png$/);
    const stored = assets.storage.get(result.artifact_key);
    expect(stored).toBeTruthy();
    expect(stored![0]).toBe(0x89);
    expect(stored![1]).toBe(0x50);
    // Must not be the legacy solid-blue mockPngBytes placeholder
    const { isLegacySolidBlueMockPng } = await import('../providers/mock-ai');
    expect(isLegacySolidBlueMockPng(stored!)).toBe(false);
    expect(result.usage.credits).toBeGreaterThan(0);
  });

  it('fails I2I without image (never silent T2I)', async () => {
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'image_editor.mid.riverflow-2.0-fast',
      input: { text: '轉成水彩風格' },
      mockAiProviders: true,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error_code).toBe('INPUT_REQUIRED');
  });

  it('live I2I uses referenceImages contract (fetch mocked)', async () => {
    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const value = this.storage.get(key);
        return value ? { body: value } : null;
      },
    };

    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.runware.ai')) {
        const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
        const task = body[0] ?? {};
        expect(task.taskType).toBe('imageInference');
        expect((task.inputs as { referenceImages?: unknown[] })?.referenceImages?.length).toBe(1);
        return new Response(
          JSON.stringify({
            data: [{ taskUUID: task.taskUUID, imageURL: 'https://cdn.example/i2i.png', cost: 0.02 }],
          }),
          { status: 200 },
        );
      }
      if (url.includes('cdn.example/i2i.png')) {
        return new Response(fakePng, { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const result = await executeCatalogWorker({
      catalog,
      workerId: 'image_editor.mid.riverflow-2.0-fast',
      input: {
        text: 'anime style',
        image_bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
        image_mime: 'image/jpeg',
      },
      assets: assets as unknown as R2Bucket,
      runwareApiKey: 'test-runware-key',
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mime).toBe('image/png');
    expect(result.usage.credits).toBeGreaterThan(3000);
  });
});

describe('execute glue · thin outpaint (image extender)', () => {
  const catalog = loadSeedCatalog();

  it('routes image_extender through Runware FLUX outpaint (mocked)', async () => {
    const { encodePngRgba } = await import('../skills/handlers/png-fit');
    const rgba = new Uint8Array(64 * 64 * 4);
    rgba.fill(180);
    const seedPng = await encodePngRgba({ width: 64, height: 64, rgba });

    const assets = {
      storage: new Map<string, Uint8Array>(),
      async put(key: string, value: ArrayBuffer | Uint8Array) {
        this.storage.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      },
      async get(key: string) {
        const value = this.storage.get(key);
        return value ? { body: value } : null;
      },
    };

    const fakeOut = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.runware.ai')) {
        const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
        const task = body[0] ?? {};
        expect(task.taskType).toBe('imageInference');
        expect(task.model).toBe('bfl:flux@outpainting');
        expect(task.inputs).toBeTruthy();
        expect((task.inputs as { image?: string }).image).toMatch(/^data:image\//);
        expect(task.outpaint).toMatchObject({
          top: expect.any(Number),
          bottom: expect.any(Number),
          left: expect.any(Number),
          right: expect.any(Number),
        });
        expect(task.width).toBeUndefined();
        expect(task.positivePrompt).toBeUndefined();
        return new Response(
          JSON.stringify({
            data: [
              {
                taskUUID: task.taskUUID,
                imageURL: 'https://cdn.example/outpaint.png',
                cost: 0.2,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('cdn.example/outpaint.png')) {
        return new Response(fakeOut, { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const result = await executeCatalogWorker({
      catalog,
      workerId: 'image_extender.utility.runware',
      input: {
        image_bytes: seedPng,
        image_mime: 'image/png',
        config: { target_size: '256x512' },
      },
      assets: assets as unknown as R2Bucket,
      runwareApiKey: 'test-runware-key',
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mime).toBe('image/png');
    expect(result.artifact_key).toMatch(/outpaint/);
    expect(assets.storage.has(result.artifact_key)).toBe(true);
  });

  it('fails without API key (no crash)', async () => {
    const result = await executeCatalogWorker({
      catalog,
      workerId: 'image_extender.utility.runware',
      input: {
        image_bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
        config: { target_size: '256x512' },
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error_code).toBe('RUNWARE_API_KEY_MISSING');
  });
});
