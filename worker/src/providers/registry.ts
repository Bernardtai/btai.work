import type { ExecutionSnapshot } from '../pricing/service';
import type { CatalogTextBinding } from './text/catalog-text';
import {
  createHttpVideoProcessBackend,
  createMockVideoProcessBackend,
  resolveVideoProcessBackend,
  type VideoProcessBackend,
  type VideoProcessEnv,
} from '../media/video-process-runtime';
import { createOpenRouterTextProvider } from './text/openrouter';
import { createRunwareTextProvider } from './text/runware';
import { createWorkersAiTextProvider } from './text/workers-ai';
import type { WorkersAiBinding } from './ai-binding';
import {
  resolveWorkersAiInferenceMode,
  type WorkersAiInferenceMode,
  workersAiInferenceEnabled,
} from './workers-ai-mode';
import { runSnowPfullPipeline } from './snow-pipeline';
import { runProposalLivePipeline } from './proposal-pipeline';
import { runIdeaToVideoLivePipeline } from './idea-to-video-pipeline';
import {
  mockSocialPostPipeline,
  runSocialPostPipeline,
  type SocialPostPipelineResult,
} from './social-post-pipeline';
import {
  mockPhotoRestylePipeline,
  runPhotoRestylePipeline,
  type PhotoRestylePipelineResult,
} from './photo-restyle-pipeline';
import {
  mockIllustratedPdfPipelineAsync,
  runIllustratedPdfPipeline,
  type IllustratedPdfPipelineResult,
} from './illustrated-pdf-pipeline';
import {
  mockWallpaperOutpaintPipeline,
  runWallpaperOutpaintPipeline,
  type WallpaperOutpaintPipelineResult,
} from './wallpaper-outpaint-pipeline';
import {
  mockQaBriefPipeline,
  runQaBriefPipeline,
  type QaBriefPipelineResult,
} from './qa-brief-pipeline';
import {
  mockBrandVisualPipeline,
  runBrandVisualPipeline,
  type BrandVisualPipelineResult,
} from './brand-visual-pipeline';
import {
  mockKnowledgeBriefPipeline,
  runKnowledgeBriefPipeline,
  type KnowledgeBriefPipelineResult,
} from './knowledge-brief-pipeline';
import {
  mockDocumentIntelligencePipeline,
  runDocumentIntelligencePipeline,
  type DocumentIntelligencePipelineResult,
  DOCX_MIME,
} from './document-intelligence-pipeline';
import {
  mockShortVideoMuxPipeline,
  runShortVideoMuxPipeline,
  type ShortVideoMuxPipelineResult,
} from './short-video-mux-pipeline';
import { assembleMarkdownToDocx } from '../skills/handlers/docx-from-markdown';
import { manifestFromMarkdown } from '../skills/document-manifest';

export interface ProviderUsage {
  provider: string;
  model_route: string;
  input_tokens?: number;
  output_tokens?: number;
  duration_seconds?: number;
  image_count?: number;
  job_count?: number;
  provider_cost_usd?: number;
}

export interface SnowSceneInput {
  asset_id: string;
  user_id?: string;
  task_id?: string;
  execution_snapshot?: ExecutionSnapshot;
  image?: { bytes: Uint8Array; mime_type: string };
  assets?: R2Bucket;
  /** Injected in tests; live path resolves video_processor runtime from Env. */
  videoProcess?: VideoProcessBackend;
  fetchImpl?: typeof fetch;
  onProgress?: (phase: string, detail?: Record<string, unknown>) => void | Promise<void>;
}

export interface SnowSceneResult {
  artifact_key: string;
  artifact_bytes?: Uint8Array;
  usage: ProviderUsage;
  mux_deferred?: boolean;
}

export interface PdfStudioInput {
  text?: string;
  asset_ids?: string[];
  preserve_mode?: boolean;
  /** Optional live context (sample / Task wiring). */
  task_id?: string;
  max_provider_usd?: number;
  spent_provider_usd?: number;
  textBindings?: CatalogTextBinding[];
  writerBindings?: CatalogTextBinding[];
}

export interface IdeaToVideoInput {
  text?: string;
  task_id?: string;
  user_id?: string;
  max_provider_usd?: number;
  spent_provider_usd?: number;
  textBindings?: CatalogTextBinding[];
  writerBindings?: CatalogTextBinding[];
  researcherBindings?: CatalogTextBinding[];
}

export interface SocialPostInput {
  text?: string;
  task_id?: string;
  max_provider_usd?: number;
  spent_provider_usd?: number;
  textBindings?: CatalogTextBinding[];
  writerBindings?: CatalogTextBinding[];
}

export interface IllustratedPdfInput {
  text?: string;
  task_id?: string;
  max_provider_usd?: number;
  spent_provider_usd?: number;
  image_count?: number;
  textBindings?: CatalogTextBinding[];
  writerBindings?: CatalogTextBinding[];
}

export interface PhotoRestyleInput {
  image_bytes: Uint8Array;
  mime_type: string;
  text?: string;
  task_id?: string;
  max_provider_usd?: number;
  spent_provider_usd?: number;
}

export interface WallpaperOutpaintInput {
  text?: string;
  task_id?: string;
  max_provider_usd?: number;
  spent_provider_usd?: number;
}

export interface QaBriefInput {
  text?: string;
  task_id?: string;
  max_provider_usd?: number;
  spent_provider_usd?: number;
  textBindings?: CatalogTextBinding[];
  writerBindings?: CatalogTextBinding[];
  qiBindings?: CatalogTextBinding[];
}

export interface BrandVisualInput {
  text?: string;
  task_id?: string;
  max_provider_usd?: number;
  spent_provider_usd?: number;
  textBindings?: CatalogTextBinding[];
  writerBindings?: CatalogTextBinding[];
}

export interface KnowledgeBriefInput {
  text?: string;
  task_id?: string;
  max_provider_usd?: number;
  spent_provider_usd?: number;
  textBindings?: CatalogTextBinding[];
  writerBindings?: CatalogTextBinding[];
  researcherBindings?: CatalogTextBinding[];
}

export interface DocumentIntelligenceInput {
  file_bytes: Uint8Array;
  mime_type?: string;
  filename?: string;
  text?: string;
  task_id?: string;
}

export interface ShortVideoMuxInput {
  video_bytes: Uint8Array;
  video_mime?: string;
  audio_bytes?: Uint8Array | null;
  audio_mime?: string;
  audio_asset_ref?: string;
  assets?: { get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null> };
  videoProcess?: VideoProcessBackend;
  duration_sec?: number;
  task_id?: string;
  filename_video?: string;
  filename_audio?: string;
}

export type IdeaToVideoIntermediate = {
  step_order: number;
  artifact_type: 'markdown' | 'image_png' | 'video_mp4';
  artifact_key: string;
  artifact_bytes: Uint8Array;
  write_id: string;
};

/** Lane B generative text (Research / writers). */
export interface TextExecuteRequest {
  provider: string;
  provider_model_id: string;
  model_route: string;
  system_prompt?: string;
  user_text: string;
  max_output_tokens?: number;
  temperature?: number;
}

export interface TextExecuteResult {
  text: string;
  usage: ProviderUsage;
}

export interface ProviderRegistry {
  runSnowScene(input: SnowSceneInput): Promise<SnowSceneResult>;
  /**
   * Editable Business Proposal Studio (compatible id official.structured-pdf-studio).
   * Primary artifact is editable DOCX; PDF reference is optional metadata only.
   */
  runPdfStudio(input: PdfStudioInput): Promise<{
    artifact_key: string;
    artifact_bytes?: Uint8Array;
    artifact_type: 'docx' | 'pdf';
    usage: ProviderUsage;
    actual_credits: number;
    sections: number;
  }>;
  runIdeaToVideoConcept(input: IdeaToVideoInput): Promise<{
    artifact_key: string;
    artifact_bytes?: Uint8Array;
    usage: ProviderUsage;
    actual_credits: number;
    brief_chars: number;
    /** Ordered handoff artifacts (brief → shot plan → style frame → MP4). */
    intermediates: IdeaToVideoIntermediate[];
  }>;
  runSocialPostPack(input: SocialPostInput): Promise<SocialPostPipelineResult & { actual_credits: number }>;
  runPhotoRestyleSizePack(
    input: PhotoRestyleInput,
  ): Promise<PhotoRestylePipelineResult & { actual_credits: number }>;
  runIllustratedPdfStudio(
    input: IllustratedPdfInput,
  ): Promise<IllustratedPdfPipelineResult & { actual_credits: number }>;
  runWallpaperOutpaintSet(
    input: WallpaperOutpaintInput,
  ): Promise<WallpaperOutpaintPipelineResult & { actual_credits: number }>;
  runQaBriefPack(
    input: QaBriefInput,
  ): Promise<QaBriefPipelineResult & { actual_credits: number }>;
  runBrandVisualDraft(
    input: BrandVisualInput,
  ): Promise<BrandVisualPipelineResult & { actual_credits: number }>;
  runKnowledgeBrief(
    input: KnowledgeBriefInput,
  ): Promise<KnowledgeBriefPipelineResult & { actual_credits: number }>;
  runDocumentIntelligence(
    input: DocumentIntelligenceInput,
  ): Promise<DocumentIntelligencePipelineResult & { actual_credits: number }>;
  runShortVideoMux(
    input: ShortVideoMuxInput,
  ): Promise<ShortVideoMuxPipelineResult & { actual_credits: number }>;
  executeText(req: TextExecuteRequest): Promise<TextExecuteResult>;
}

export function createMockProviderRegistry(): ProviderRegistry {
  return {
    async runSnowScene() {
      return {
        artifact_key: 'artifacts/mock-snow.mp4',
        // Minimal bytes so createArtifact persists real R2 objects (no placeholders).
        artifact_bytes: new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]),
        usage: {
          provider: 'runware',
          model_route: 'video.mid',
          duration_seconds: 5,
          provider_cost_usd: 0.29,
          // Omit token/image/job counts so Capture falls back to frozen max_units (ceiling).
        },
      };
    },
    async runPdfStudio(input) {
      const sections = input.preserve_mode ? 2 : 3;
      const brief = (input.text ?? 'Business proposal brief').slice(0, 4000);
      const markdown = [
        '# Business Proposal',
        '',
        '## Executive summary',
        brief || 'Mock proposal summary for Editable Business Proposal Studio.',
        '',
        '## Scope',
        '- Deliverable: editable DOCX (native OOXML text and headings)',
        '- Reference: PDF preview optional',
        '',
        '## Next steps',
        '1. Review pricing',
        '2. Confirm timeline',
      ].join('\n');
      const bytes = assembleMarkdownToDocx(
        manifestFromMarkdown(markdown, { title: 'Business Proposal', locale: 'en' }),
      );
      return {
        artifact_key: 'artifacts/mock-proposal.docx',
        artifact_bytes: bytes,
        artifact_type: 'docx' as const,
        usage: {
          provider: 'runware',
          model_route: 'text.mid',
          input_tokens: 1200,
          output_tokens: 800,
          image_count: sections,
        },
        actual_credits: (input.preserve_mode ? 0 : 2500) + sections * 15_000,
        sections,
      };
    },
    async runIdeaToVideoConcept(input) {
      const idea = (input.text ?? 'A glowing paper boat crossing a quiet harbor at dusk').slice(
        0,
        2000,
      );
      const brief = [
        '# Creative brief',
        '',
        `Idea: ${idea}`,
        '',
        '## Beat',
        'Single-shot dusk harbor concept; style-frame then I2V (not pure T2V).',
      ].join('\n');
      const shotPlan = [
        '# Shot plan (single shot)',
        '',
        '- Camera: slow push-in',
        '- Subject: paper boat with soft glow',
        `- Motion: ${idea.slice(0, 120)}`,
        '- Continuity: first frame = style frame',
      ].join('\n');
      // Minimal valid 1×1 PNG (not a blueprint placeholder string).
      const styleFrame = Uint8Array.from(
        atob(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        ),
        (c) => c.charCodeAt(0),
      );
      const mp4 = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
      const briefBytes = new TextEncoder().encode(brief);
      const shotBytes = new TextEncoder().encode(shotPlan);
      const intermediates: IdeaToVideoIntermediate[] = [
        {
          step_order: 1,
          artifact_type: 'markdown',
          artifact_key: 'artifacts/mock-idea-brief.md',
          artifact_bytes: briefBytes,
          write_id: 'creative-brief.md',
        },
        {
          step_order: 2,
          artifact_type: 'markdown',
          artifact_key: 'artifacts/mock-idea-shot-plan.md',
          artifact_bytes: shotBytes,
          write_id: 'shot-plan.md',
        },
        {
          step_order: 3,
          artifact_type: 'image_png',
          artifact_key: 'artifacts/mock-idea-style-frame.png',
          artifact_bytes: styleFrame,
          write_id: 'style-frame.png',
        },
        {
          step_order: 4,
          artifact_type: 'video_mp4',
          artifact_key: 'artifacts/mock-idea-concept.mp4',
          artifact_bytes: mp4,
          write_id: 'concept.mp4',
        },
      ];
      return {
        artifact_key: 'artifacts/mock-idea-concept.mp4',
        artifact_bytes: mp4,
        usage: {
          provider: 'mock',
          model_route: 'video.mid',
          duration_seconds: 5,
          image_count: 1,
          input_tokens: Math.max(80, Math.ceil(idea.length / 4)),
          output_tokens: 400,
        },
        actual_credits: 95_000,
        brief_chars: idea.length,
        intermediates,
      };
    },
    async runSocialPostPack(input) {
      const brief = (input.text ?? 'Fictional cafe autumn latte IG pack').slice(0, 2000);
      const result = mockSocialPostPipeline(brief);
      return { ...result, actual_credits: 12_500 };
    },
    async runPhotoRestyleSizePack(input) {
      const result = await mockPhotoRestylePipeline(
        input.image_bytes,
        input.text ?? 'Mock flat illustration restyle',
      );
      return { ...result, actual_credits: 3_339 };
    },
    async runIllustratedPdfStudio(input) {
      const brief = (input.text ?? 'Fictional community cafe weekend illustrated PDF').slice(0, 2000);
      const result = await mockIllustratedPdfPipelineAsync(brief);
      return { ...result, actual_credits: 8_510 };
    },
    async runWallpaperOutpaintSet(input) {
      const brief = (input.text ?? 'Fictional aurora phone wallpaper').slice(0, 2000);
      const result = await mockWallpaperOutpaintPipeline(brief);
      return { ...result, actual_credits: 37_337 };
    },
    async runQaBriefPack(input) {
      const brief = (input.text ?? 'Fictional cafe autumn brief draft').slice(0, 4000);
      const result = mockQaBriefPipeline(brief);
      return { ...result, actual_credits: 810 };
    },
    async runBrandVisualDraft(input) {
      const brief = (input.text ?? 'Fictional Harbor Loom brand visual draft').slice(0, 2000);
      const result = mockBrandVisualPipeline(brief);
      return { ...result, actual_credits: 4_506 };
    },
    async runKnowledgeBrief(input) {
      const brief = (input.text ?? 'Honest knowledge brief topic').slice(0, 4000);
      const result = mockKnowledgeBriefPipeline(brief);
      return { ...result, actual_credits: 1_000 };
    },
    async runDocumentIntelligence(input) {
      const bytes =
        input.file_bytes?.byteLength > 0
          ? input.file_bytes
          : assembleMarkdownToDocx(
              manifestFromMarkdown(
                [
                  '# Mock Harbor Loom intake',
                  '',
                  'Client: Harbor Loom',
                  'Date: 2026-08-01',
                  '',
                  '## Scope',
                  'Fictional woven-goods intake form for Document Intelligence tests.',
                ].join('\n'),
                { title: 'Mock Harbor Loom intake', locale: 'en' },
              ),
            );
      const result = mockDocumentIntelligencePipeline(bytes, input.mime_type ?? DOCX_MIME);
      return { ...result, actual_credits: result.actual_credits };
    },
    async runShortVideoMux(input) {
      const httpUrl =
        process.env.VIDEO_PROCESSOR_HTTP_URL || process.env.SNOW_MUX_HTTP_URL || '';
      const videoProcess =
        input.videoProcess ??
        (httpUrl
          ? createHttpVideoProcessBackend(httpUrl, 'http')
          : createMockVideoProcessBackend());
      const result = await mockShortVideoMuxPipeline({
        video_bytes: input.video_bytes,
        video_mime: input.video_mime,
        audio_bytes: input.audio_bytes,
        audio_mime: input.audio_mime,
        audio_asset_ref: input.audio_asset_ref,
        assets: input.assets,
        videoProcess,
        duration_sec: input.duration_sec,
        taskId: input.task_id,
        filename_video: input.filename_video,
        filename_audio: input.filename_audio,
      });
      return { ...result, actual_credits: result.actual_credits };
    },
    async executeText(req) {
      const brief = [
        '# Mock research brief',
        '',
        `Model route: ${req.model_route}`,
        `Provider model: ${req.provider_model_id}`,
        '',
        '## Key findings',
        '- This is a mock ProviderRegistry response (no live API).',
        '- Wire OPENROUTER_API_KEY for live Lane B research.',
        '',
        '## Ask',
        req.user_text.slice(0, 500),
      ].join('\n');
      return {
        text: brief,
        usage: {
          provider: req.provider || 'mock',
          model_route: req.model_route,
          input_tokens: Math.max(50, Math.ceil(req.user_text.length / 4)),
          output_tokens: Math.ceil(brief.length / 4),
        },
      };
    },
  };
}

export interface LiveProviderRegistryOptions {
  openRouterApiKey?: string;
  runwareApiKey?: string;
  /** Workers AI binding for provider=workers-ai. */
  workersAi?: WorkersAiBinding;
  /** WORKERS_AI_INFERENCE mode; default off. */
  workersAiInferenceMode?: WorkersAiInferenceMode | string;
  /** video_processor runtime env (VIDEO_PROCESSOR / VIDEO_PROCESSOR_HTTP_URL). */
  videoProcessEnv?: VideoProcessEnv;
  /** Override video_processor runtime for tests. */
  videoProcess?: VideoProcessBackend;
  /** Fallback to mock text when no API key (default true for tests). */
  allowMockTextFallback?: boolean;
  /**
   * When true, snow without RUNWARE_API_KEY uses mock (tests only).
   * Live/dev must leave this false — missing key → RUNWARE_API_KEY_MISSING.
   */
  allowMockSnowFallback?: boolean;
  referer?: string;
  fetchImpl?: typeof fetch;
}

export function createLiveProviderRegistry(
  opts: LiveProviderRegistryOptions = {},
): ProviderRegistry {
  const mock = createMockProviderRegistry();
  const allowTextFallback = opts.allowMockTextFallback !== false;
  const allowSnowFallback = opts.allowMockSnowFallback === true;
  const workersAiMode = resolveWorkersAiInferenceMode(
    typeof opts.workersAiInferenceMode === 'string'
      ? opts.workersAiInferenceMode
      : undefined,
  );

  return {
    async runSnowScene(input) {
      const apiKey = opts.runwareApiKey;
      if (!apiKey) {
        if (allowSnowFallback) return mock.runSnowScene(input);
        throw new Error('RUNWARE_API_KEY_MISSING');
      }
      if (!input.user_id || !input.task_id || !input.execution_snapshot || !input.image || !input.assets) {
        throw new Error('SNOW_LIVE_INPUT_INCOMPLETE');
      }

      // Unbound video_processor → leave undefined so SkillRunner returns needs_container
      // and snow pipeline can honestly mux_deferred (silent MP4). Do not throw pre-I2V.
      let videoProcess = input.videoProcess ?? opts.videoProcess;
      if (!videoProcess) {
        try {
          videoProcess = resolveVideoProcessBackend(opts.videoProcessEnv ?? {});
        } catch {
          videoProcess = undefined;
        }
      }

      const result = await runSnowPfullPipeline({
        userId: input.user_id,
        taskId: input.task_id,
        assetId: input.asset_id,
        imageBytes: input.image.bytes,
        mimeType: input.image.mime_type,
        snapshot: input.execution_snapshot,
        apiKey,
        assets: input.assets,
        videoProcess,
        fetchImpl: opts.fetchImpl ?? input.fetchImpl,
        onProgress: input.onProgress,
      });

      return {
        artifact_key: result.artifact_key,
        artifact_bytes: result.artifact_bytes,
        usage: result.usage,
        mux_deferred: result.mux_deferred === true,
      };
    },
    async runPdfStudio(input) {
      const hasKeys =
        Boolean(opts.runwareApiKey) ||
        Boolean(opts.openRouterApiKey) ||
        Boolean(opts.workersAi) ||
        input.preserve_mode ||
        Boolean(input.textBindings?.length || input.writerBindings?.length);
      if (!hasKeys) {
        if (allowTextFallback) return mock.runPdfStudio(input);
        throw new Error('TEXT_PROVIDER_KEY_MISSING');
      }
      try {
        return await runProposalLivePipeline({
          text: input.text,
          preserve_mode: input.preserve_mode,
          openRouterApiKey: opts.openRouterApiKey,
          runwareApiKey: opts.runwareApiKey,
          workersAi: opts.workersAi,
          workersAiInferenceMode: workersAiMode,
          textBindings: input.textBindings,
          writerBindings: input.writerBindings,
          taskId: input.task_id,
          fetchImpl: opts.fetchImpl,
          maxProviderUsd: input.max_provider_usd,
          spentProviderUsd: input.spent_provider_usd,
        });
      } catch (err) {
        if (allowTextFallback) return mock.runPdfStudio(input);
        throw err;
      }
    },
    async runIdeaToVideoConcept(input) {
      if (!opts.runwareApiKey) {
        if (allowTextFallback) return mock.runIdeaToVideoConcept(input);
        throw new Error('RUNWARE_API_KEY_MISSING');
      }
      try {
        return await runIdeaToVideoLivePipeline({
          text: input.text,
          openRouterApiKey: opts.openRouterApiKey,
          runwareApiKey: opts.runwareApiKey,
          workersAi: opts.workersAi,
          workersAiInferenceMode: workersAiMode,
          textBindings: input.textBindings,
          writerBindings: input.writerBindings,
          researcherBindings: input.researcherBindings,
          taskId: input.task_id,
          userId: input.user_id,
          fetchImpl: opts.fetchImpl,
          maxProviderUsd: input.max_provider_usd,
          spentProviderUsd: input.spent_provider_usd,
        });
      } catch (err) {
        if (allowTextFallback) return mock.runIdeaToVideoConcept(input);
        throw err;
      }
    },
    async runSocialPostPack(input) {
      if (!opts.runwareApiKey) {
        if (allowTextFallback) return mock.runSocialPostPack(input);
        throw new Error('RUNWARE_API_KEY_MISSING');
      }
      try {
        const result = await runSocialPostPipeline({
          text: input.text,
          openRouterApiKey: opts.openRouterApiKey,
          runwareApiKey: opts.runwareApiKey,
          workersAi: opts.workersAi,
          workersAiInferenceMode: workersAiMode,
          textBindings: input.textBindings,
          writerBindings: input.writerBindings,
          taskId: input.task_id,
          fetchImpl: opts.fetchImpl,
          maxProviderUsd: input.max_provider_usd ?? 0.25,
          spentProviderUsd: input.spent_provider_usd,
        });
        return { ...result, actual_credits: 12_500 };
      } catch (err) {
        if (allowTextFallback) return mock.runSocialPostPack(input);
        throw err;
      }
    },
    async runPhotoRestyleSizePack(input) {
      if (!opts.runwareApiKey) {
        if (allowTextFallback) return mock.runPhotoRestyleSizePack(input);
        throw new Error('RUNWARE_API_KEY_MISSING');
      }
      try {
        const result = await runPhotoRestylePipeline({
          imageBytes: input.image_bytes,
          mimeType: input.mime_type,
          text: input.text,
          runwareApiKey: opts.runwareApiKey,
          taskId: input.task_id,
          fetchImpl: opts.fetchImpl,
          maxProviderUsd: input.max_provider_usd ?? 0.15,
          spentProviderUsd: input.spent_provider_usd,
        });
        return { ...result, actual_credits: 3_339 };
      } catch (err) {
        if (allowTextFallback) return mock.runPhotoRestyleSizePack(input);
        throw err;
      }
    },
    async runIllustratedPdfStudio(input) {
      if (!opts.runwareApiKey) {
        if (allowTextFallback) return mock.runIllustratedPdfStudio(input);
        throw new Error('RUNWARE_API_KEY_MISSING');
      }
      try {
        const result = await runIllustratedPdfPipeline({
          text: input.text,
          openRouterApiKey: opts.openRouterApiKey,
          runwareApiKey: opts.runwareApiKey,
          workersAi: opts.workersAi,
          workersAiInferenceMode: workersAiMode,
          textBindings: input.textBindings,
          writerBindings: input.writerBindings,
          taskId: input.task_id,
          fetchImpl: opts.fetchImpl,
          maxProviderUsd: input.max_provider_usd ?? 0.2,
          spentProviderUsd: input.spent_provider_usd,
          image_count: input.image_count,
        });
        return { ...result, actual_credits: 8_510 };
      } catch (err) {
        if (allowTextFallback) return mock.runIllustratedPdfStudio(input);
        throw err;
      }
    },
    async runWallpaperOutpaintSet(input) {
      if (!opts.runwareApiKey) {
        if (allowTextFallback) return mock.runWallpaperOutpaintSet(input);
        throw new Error('RUNWARE_API_KEY_MISSING');
      }
      try {
        const result = await runWallpaperOutpaintPipeline({
          text: input.text,
          runwareApiKey: opts.runwareApiKey,
          taskId: input.task_id,
          fetchImpl: opts.fetchImpl,
          maxProviderUsd: input.max_provider_usd ?? 0.35,
          spentProviderUsd: input.spent_provider_usd,
        });
        return { ...result, actual_credits: 37_337 };
      } catch (err) {
        if (allowTextFallback) return mock.runWallpaperOutpaintSet(input);
        throw err;
      }
    },
    async runQaBriefPack(input) {
      if (
        !opts.runwareApiKey &&
        !opts.openRouterApiKey &&
        !opts.workersAi &&
        !(input.textBindings?.length || input.writerBindings?.length || input.qiBindings?.length)
      ) {
        if (allowTextFallback) return mock.runQaBriefPack(input);
        throw new Error('QA_BRIEF_TEXT_KEY_MISSING');
      }
      try {
        const result = await runQaBriefPipeline({
          text: input.text,
          openRouterApiKey: opts.openRouterApiKey,
          runwareApiKey: opts.runwareApiKey,
          workersAi: opts.workersAi,
          workersAiInferenceMode: workersAiMode,
          textBindings: input.textBindings,
          writerBindings: input.writerBindings,
          qiBindings: input.qiBindings,
          taskId: input.task_id,
          fetchImpl: opts.fetchImpl,
          maxProviderUsd: input.max_provider_usd ?? 0.05,
          spentProviderUsd: input.spent_provider_usd,
        });
        return { ...result, actual_credits: 810 };
      } catch (err) {
        if (allowTextFallback) return mock.runQaBriefPack(input);
        throw err;
      }
    },
    async runBrandVisualDraft(input) {
      if (!opts.runwareApiKey) {
        if (allowTextFallback) return mock.runBrandVisualDraft(input);
        throw new Error('RUNWARE_API_KEY_MISSING');
      }
      try {
        const result = await runBrandVisualPipeline({
          text: input.text,
          openRouterApiKey: opts.openRouterApiKey,
          runwareApiKey: opts.runwareApiKey,
          workersAi: opts.workersAi,
          workersAiInferenceMode: workersAiMode,
          textBindings: input.textBindings,
          writerBindings: input.writerBindings,
          taskId: input.task_id,
          fetchImpl: opts.fetchImpl,
          maxProviderUsd: input.max_provider_usd ?? 0.12,
          spentProviderUsd: input.spent_provider_usd,
        });
        return { ...result, actual_credits: 4_506 };
      } catch (err) {
        if (allowTextFallback) return mock.runBrandVisualDraft(input);
        throw err;
      }
    },
    async runKnowledgeBrief(input) {
      if (
        !opts.runwareApiKey &&
        !opts.openRouterApiKey &&
        !opts.workersAi &&
        !(
          input.textBindings?.length ||
          input.writerBindings?.length ||
          input.researcherBindings?.length
        )
      ) {
        if (allowTextFallback) return mock.runKnowledgeBrief(input);
        throw new Error('KNOWLEDGE_BRIEF_TEXT_KEY_MISSING');
      }
      try {
        const result = await runKnowledgeBriefPipeline({
          text: input.text,
          openRouterApiKey: opts.openRouterApiKey,
          runwareApiKey: opts.runwareApiKey,
          workersAi: opts.workersAi,
          workersAiInferenceMode: workersAiMode,
          textBindings: input.textBindings,
          writerBindings: input.writerBindings,
          researcherBindings: input.researcherBindings,
          taskId: input.task_id,
          fetchImpl: opts.fetchImpl,
          maxProviderUsd: input.max_provider_usd ?? 0.05,
          spentProviderUsd: input.spent_provider_usd,
        });
        return { ...result, actual_credits: 1_000 };
      } catch (err) {
        if (allowTextFallback) return mock.runKnowledgeBrief(input);
        throw err;
      }
    },
    async runDocumentIntelligence(input) {
      // Always local — no paid provider path.
      const result = runDocumentIntelligencePipeline({
        file_bytes: input.file_bytes,
        mime_type: input.mime_type,
        filename: input.filename,
        text: input.text,
        taskId: input.task_id,
      });
      return { ...result, actual_credits: result.actual_credits };
    },
    async runShortVideoMux(input) {
      const videoProcess =
        input.videoProcess ??
        opts.videoProcess ??
        resolveVideoProcessBackend(opts.videoProcessEnv ?? {});
      const result = await runShortVideoMuxPipeline({
        video_bytes: input.video_bytes,
        video_mime: input.video_mime,
        audio_bytes: input.audio_bytes,
        audio_mime: input.audio_mime,
        audio_asset_ref: input.audio_asset_ref,
        assets: input.assets,
        videoProcess,
        duration_sec: input.duration_sec,
        taskId: input.task_id,
        filename_video: input.filename_video,
        filename_audio: input.filename_audio,
      });
      return { ...result, actual_credits: result.actual_credits };
    },
    async executeText(req) {
      const provider = (req.provider || 'openrouter').toLowerCase();

      if (provider === 'mock') {
        return mock.executeText(req);
      }

      if (provider === 'workers-ai') {
        if (!workersAiInferenceEnabled(workersAiMode)) {
          throw new Error('WORKERS_AI_INFERENCE_OFF');
        }
        if (!opts.workersAi) {
          if (allowTextFallback) return mock.executeText(req);
          throw new Error('WORKERS_AI_BINDING_MISSING');
        }
        const adapter = createWorkersAiTextProvider({ ai: opts.workersAi });
        const result = await adapter.complete({
          model: req.provider_model_id,
          systemPrompt: req.system_prompt,
          messages: [{ role: 'user', content: req.user_text }],
          maxOutputTokens: req.max_output_tokens,
          temperature: req.temperature,
        });
        return {
          text: result.text,
          usage: {
            provider: 'workers-ai',
            model_route: req.model_route,
            input_tokens: result.inputTokens,
            output_tokens: result.outputTokens,
            provider_cost_usd: result.costUsd,
          },
        };
      }

      if (provider === 'runware') {
        const apiKey = opts.runwareApiKey;
        if (!apiKey) {
          if (allowTextFallback) return mock.executeText(req);
          throw new Error('RUNWARE_API_KEY_MISSING');
        }
        const adapter = createRunwareTextProvider({
          apiKey,
          fetchImpl: opts.fetchImpl,
        });
        const result = await adapter.complete({
          model: req.provider_model_id,
          systemPrompt: req.system_prompt,
          messages: [{ role: 'user', content: req.user_text }],
          maxOutputTokens: req.max_output_tokens,
          temperature: req.temperature,
        });
        return {
          text: result.text,
          usage: {
            provider: 'runware',
            model_route: req.model_route,
            input_tokens: result.inputTokens,
            output_tokens: result.outputTokens,
            provider_cost_usd: result.costUsd,
          },
        };
      }

      if (provider === 'openrouter') {
        const apiKey = opts.openRouterApiKey;
        if (!apiKey) {
          if (allowTextFallback) return mock.executeText(req);
          throw new Error('OPENROUTER_API_KEY_MISSING');
        }
        const adapter = createOpenRouterTextProvider({
          apiKey,
          referer: opts.referer,
          fetchImpl: opts.fetchImpl,
        });
        const result = await adapter.complete({
          model: req.provider_model_id,
          systemPrompt: req.system_prompt,
          messages: [{ role: 'user', content: req.user_text }],
          maxOutputTokens: req.max_output_tokens,
          temperature: req.temperature,
        });
        return {
          text: result.text,
          usage: {
            provider: 'openrouter',
            model_route: req.model_route,
            input_tokens: result.inputTokens,
            output_tokens: result.outputTokens,
            provider_cost_usd: result.costUsd,
          },
        };
      }

      if (allowTextFallback) return mock.executeText(req);
      throw new Error(`PROVIDER_UNSUPPORTED:${req.provider}`);
    },
  };
}

/**
 * Test injection. Live task execution uses createLiveProviderRegistry(env) unless overridden.
 */
let injectedRegistry: ProviderRegistry | null = null;
let registryOverridden = false;

export function hasProviderRegistryOverride(): boolean {
  return registryOverridden;
}

export function getProviderRegistry(): ProviderRegistry {
  return injectedRegistry ?? createMockProviderRegistry();
}

export function setProviderRegistry(next: ProviderRegistry): void {
  injectedRegistry = next;
  registryOverridden = true;
}

/** Reset to mock and mark overridden so existing unit tests keep using mock. */
export function resetProviderRegistry(): void {
  injectedRegistry = createMockProviderRegistry();
  registryOverridden = true;
}

/** Clear override — next resolve uses per-request live registry from env. */
export function clearProviderRegistryOverride(): void {
  injectedRegistry = null;
  registryOverridden = false;
}
