/**
 * Snow P-full sample pipeline: vision → Seedream → Seedance I2V →
 * **video_processor** (`skill.video.process` / mux_audio).
 *
 * Snow is a sample Crew only — mux is not a private snow helper; it runs the
 * same first-party Worker/skill any Crew would bind for tool.video_processor.
 */

import type { ExecutionSnapshot, SnowBillableStep } from '../pricing/service';
import {
  DEFAULT_MUX_DURATION_SEC,
  PLATFORM_ASSET_SNOW_BGM,
  type VideoProcessBackend,
} from '../media/video-process-runtime';
import { getSkillRunner } from '../skills/index';
import {
  bytesToDataUrl,
  createRunwareClient,
  toRunwareModelId,
  uuidFromSeed,
  type RunwareClient,
} from './runware';
import type { ProviderUsage } from './registry';

export const SNOW_VISION_PROMPT = `Act as a creative video transition director. Analyze the attached image and create a concept for a smooth < 3-second transition that turns the scene snowy. The person's face only must stay exactly as in the reference photo, all others can change. The final frame should match the original photo's style and quality but snowy. Provide: (1) the transition concept, and (2) a prompt for image generation on end scene.`;

const RUNWARE_MAX_PROMPT = 3000;
const END_SCENE_SIZE = '1024x1024';
const VIDEO_DURATION_SEC = DEFAULT_MUX_DURATION_SEC;
const VIDEO_RESOLUTION = '480p';

export interface SnowPipelineInput {
  userId: string;
  taskId: string;
  assetId: string;
  imageBytes: Uint8Array;
  mimeType: string;
  snapshot: ExecutionSnapshot;
  apiKey: string;
  assets: R2Bucket;
  /**
   * Runtime for video_processor Worker (Container / HTTP ffmpeg).
   * Optional: unbound → SkillRunner needs_container → honest mux_deferred (silent MP4).
   */
  videoProcess?: VideoProcessBackend;
  fetchImpl?: typeof fetch;
  onProgress?: (phase: string, detail?: Record<string, unknown>) => void | Promise<void>;
}

export interface SnowPipelineResult {
  artifact_key: string;
  artifact_bytes: Uint8Array;
  usage: ProviderUsage & {
    input_tokens?: number;
    output_tokens?: number;
    image_count?: number;
    duration_seconds?: number;
    job_count?: number;
  };
  /**
   * True when I2V succeeded but video_processor could not mux BGM
   * (needs_container / unbound). Silent MP4 is still returned.
   */
  mux_deferred: boolean;
  diagnostics: {
    vision_model: string;
    end_scene_model: string;
    i2v_model: string;
    steps: string[];
    video_processor_backend: string;
  };
}

function clampPrompt(text: string, max = RUNWARE_MAX_PROMPT): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

export function parseTransitionResponse(text: string): {
  transitionConcept: string;
  endScenePrompt: string;
} {
  const normalized = text.replace(/\r\n/g, '\n').trim();

  const endPatterns = [
    /(?:\(2\)|#{1,3}\s*2[\).:]?)\s*(?:a\s+)?(?:prompt\s+for\s+)?end\s+scene[^\n]*\n+([\s\S]+?)(?=\n#{1,3}\s|\n\(\d\)|$)/i,
    /end[- ]scene\s+prompt\s*:?\s*\n+([\s\S]+?)(?=\n#{1,3}|\n\(\d\)|$)/i,
    /(?:\(2\)|2[\).:])\s*([\s\S]+)$/i,
  ];
  const conceptPatterns = [
    /(?:\(1\)|#{1,3}\s*1[\).:]?)\s*(?:the\s+)?transition\s+concept[^\n]*\n+([\s\S]+?)(?=\n(?:\(2\)|#{1,3}\s*2|\*\*2|End[- ]scene))/i,
    /transition\s+concept\s*:?\s*\n+([\s\S]+?)(?=\n(?:\(2\)|end[- ]scene|#{1,3}\s*2))/i,
    /^([\s\S]+?)(?=\n(?:\(2\)|end[- ]scene|#{1,3}\s*2))/i,
  ];

  let transitionConcept: string | null = null;
  let endScenePrompt: string | null = null;

  for (const pattern of endPatterns) {
    const m = normalized.match(pattern);
    if (m?.[1]?.trim()) {
      endScenePrompt = m[1].trim();
      break;
    }
  }
  for (const pattern of conceptPatterns) {
    const m = normalized.match(pattern);
    if (m?.[1]?.trim()) {
      transitionConcept = m[1].trim();
      break;
    }
  }

  if (!transitionConcept || !endScenePrompt) {
    const blocks = normalized
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);
    if (!transitionConcept && blocks[0]) transitionConcept = blocks[0];
    if (!endScenePrompt && blocks[1]) endScenePrompt = blocks[1];
  }

  if (!transitionConcept || !endScenePrompt) {
    throw new Error('VISION_PARSE_FAILED');
  }
  return { transitionConcept, endScenePrompt };
}

function buildVideoPrompt(transitionConcept: string): string {
  return `${transitionConcept}

Motion: smooth sub-3-second transition from the original scene into heavy snowfall. Gentle camera movement allowed. Preserve the main subject's facial identity exactly as in the first frame throughout. Natural snowfall accumulation, winter atmosphere, cinematic lighting. Single full-frame video only — no split screen, no text overlays.`;
}

function buildVideoNegativePrompt(): string {
  return (
    'face swap, different people, morphing faces, cartoon, anime, body shape change, ' +
    'split screen, dual panel, text overlay, watermark, blurry face, flicker, abrupt cuts'
  );
}

function buildEndSceneNegativePrompt(): string {
  return (
    'face swap, different people, different faces, morphing faces, cartoon, anime, ' +
    'dual panel, storyboard, split image, text overlay, watermark, deformed face'
  );
}

function requireStep(snapshot: ExecutionSnapshot, stepKey: string): SnowBillableStep {
  const step = snapshot.snow_billable_steps.find((s) => s.step_key === stepKey);
  if (!step) throw new Error(`SNAPSHOT_STEP_MISSING:${stepKey}`);
  return step;
}

/**
 * Resolve Runware model id from frozen step bindings (prefer runware; map OR→AIR).
 */
export function resolveRunwareModelFromStep(step: SnowBillableStep): string {
  const bindings = [...step.allowed_bindings].sort(
    (a, b) => (a.priority ?? 99) - (b.priority ?? 99),
  );
  const runware = bindings.find((b) => b.provider === 'runware');
  if (runware) return runware.provider_model_id;

  const openrouter = bindings.find((b) => b.provider === 'openrouter');
  if (openrouter) return toRunwareModelId(openrouter.provider_model_id);

  if (step.model_route.includes('kimi')) return 'moonshotai:kimi@k2.6';
  if (step.model_route.includes('seedream')) return 'bytedance:seedream@5.0-pro';
  if (step.model_route.includes('seedance')) return 'bytedance:seedance@2.0-fast';
  throw new Error(`BINDING_MISSING:${step.step_key}`);
}

export async function runSnowPfullPipeline(
  input: SnowPipelineInput,
  client?: RunwareClient,
): Promise<SnowPipelineResult> {
  const rw =
    client ??
    createRunwareClient({
      apiKey: input.apiKey,
      fetchImpl: input.fetchImpl,
    });

  const visionStep = requireStep(input.snapshot, 'vision_analyze');
  const endStep = requireStep(input.snapshot, 'end_scene_image');
  const i2vStep = requireStep(input.snapshot, 'i2v_render');
  const muxStep = requireStep(input.snapshot, 'audio_mux'); // frozen R-card step must exist
  const audioAssetRef =
    (typeof muxStep.audio_asset_ref === 'string' && muxStep.audio_asset_ref) ||
    PLATFORM_ASSET_SNOW_BGM;

  const visionModel = resolveRunwareModelFromStep(visionStep);
  const endModel = resolveRunwareModelFromStep(endStep);
  const i2vModel = resolveRunwareModelFromStep(i2vStep);

  const sourceDataUrl = bytesToDataUrl(input.imageBytes, input.mimeType);
  const stepsDone: string[] = [];

  await input.onProgress?.('vision_started', { model: visionModel });
  const visionUUID = await uuidFromSeed(`${input.taskId}:vision_analyze`);
  const vision = await rw.textInferenceVision({
    model: visionModel,
    prompt: SNOW_VISION_PROMPT,
    imageDataUrl: sourceDataUrl,
    taskUUID: visionUUID,
    maxTokens: 2048,
  });
  const parsed = parseTransitionResponse(vision.text);
  stepsDone.push('vision_analyze');
  await input.onProgress?.('vision_complete', {
    model: visionModel,
    input_tokens: vision.input_tokens,
    output_tokens: vision.output_tokens,
  });

  await input.onProgress?.('end_scene_started', { model: endModel });
  const endUUID = await uuidFromSeed(`${input.taskId}:end_scene_image`);
  const endPrompt = clampPrompt(
    `${parsed.endScenePrompt}\n\nLOCK facial identity of the main person exactly as in the reference photo. Photorealistic snowy end frame matching original style and quality. Single full image only — not a storyboard or dual panel.\n\nAVOID: ${buildEndSceneNegativePrompt()}`,
  );
  const endScene = await rw.generateEndScene({
    model: endModel,
    prompt: endPrompt,
    imageDataUrl: sourceDataUrl,
    taskUUID: endUUID,
    imageSize: END_SCENE_SIZE,
  });
  stepsDone.push('end_scene_image');
  await input.onProgress?.('end_scene_ready', { model: endModel });
  // Persist end-scene for offline PSNR / provenance (QA gate last-frame vs end-scene).
  const endSceneKey = `users/${input.userId}/artifacts/${input.taskId}/end-scene.png`;
  await input.assets.put(endSceneKey, endScene.bytes, {
    httpMetadata: { contentType: 'image/png' },
  });

  const endDataUrl = bytesToDataUrl(endScene.bytes, 'image/png');
  await input.onProgress?.('i2v_rendering', { model: i2vModel });
  const i2vUUID = await uuidFromSeed(`${input.taskId}:i2v_render`);
  const videoPrompt = clampPrompt(
    `${buildVideoPrompt(parsed.transitionConcept)}\n\nAVOID: ${buildVideoNegativePrompt()}`,
  );
  const video = await rw.submitAndPollI2V({
    model: i2vModel,
    prompt: videoPrompt,
    imageDataUrl: sourceDataUrl,
    endImageDataUrl: endDataUrl,
    taskUUID: i2vUUID,
    duration: VIDEO_DURATION_SEC,
    resolution: VIDEO_RESOLUTION,
  });
  stepsDone.push('i2v_render');
  await input.onProgress?.('i2v_complete', {
    model: i2vModel,
    duration_seconds: video.duration_seconds,
  });

  const silentKey = `users/${input.userId}/artifacts/${input.taskId}/snow-silent.mp4`;
  await input.assets.put(silentKey, video.bytes, {
    httpMetadata: { contentType: 'video/mp4' },
  });

  // First-class video_processor Worker via SkillRunner (same path Edit Crew would use).
  const {
    preflightVideoProcessorHealth,
    resolveVideoProcessorHealthSnapshot,
  } = await import('../crew-lifecycle/capability-adapters');
  const healthSnap = await resolveVideoProcessorHealthSnapshot({
    backend: input.videoProcess ?? null,
    bound: Boolean(input.videoProcess),
  });
  const muxPre = preflightVideoProcessorHealth(
    { capability_health: { video_processor: healthSnap } },
    { dependency: 'optional' },
  );
  if (!muxPre.ok) {
    throw new Error(`PREFLIGHT_FAIL:${muxPre.adapter_id}:${muxPre.detail}`);
  }
  await input.onProgress?.('audio_mux_started', {
    worker: 'video_processor.utility.local',
    skill_id: 'skill.video.process',
    duration_sec: VIDEO_DURATION_SEC,
    ...(muxPre.defer ? { preflight_warning: muxPre.warning ?? muxPre.detail } : {}),
  });
  const skillOutcome = await getSkillRunner().run({
    skill_id: 'skill.video.process',
    input: {
      video_bytes: video.bytes,
      audio_asset_ref: audioAssetRef,
    },
    config: {
      operation: 'mux_audio',
      output_container: 'mp4',
      video_codec: 'copy',
      audio_codec: 'aac',
      target_duration_seconds: VIDEO_DURATION_SEC,
      audio_asset_ref: audioAssetRef,
    },
    host: {
      videoProcess: input.videoProcess,
      assets: input.assets,
    },
  });
  if (!skillOutcome.ok) {
    throw new Error(
      `VIDEO_PROCESSOR_FAILED:${skillOutcome.code}:${skillOutcome.message}`,
    );
  }
  if (skillOutcome.runtime_status !== 'ready' || !skillOutcome.artifact.bytes) {
    // Honest defer: unbound / needs_container → silent I2V (CONTEXT / ADR-0010).
    const artifactKey = `users/${input.userId}/artifacts/${input.taskId}/snow.mp4`;
    stepsDone.push('audio_mux_deferred');
    await input.onProgress?.('audio_mux_deferred', {
      worker: 'video_processor.utility.local',
      skill_id: 'skill.video.process',
      runtime_status: skillOutcome.runtime_status,
    });
    await input.assets.put(artifactKey, video.bytes, {
      httpMetadata: { contentType: 'video/mp4' },
    });
    const costSum = (vision.cost ?? 0) + (endScene.cost ?? 0) + (video.cost ?? 0);
    return {
      artifact_key: artifactKey,
      artifact_bytes: video.bytes,
      mux_deferred: true,
      usage: {
        provider: 'runware',
        model_route: i2vStep.model_route,
        input_tokens: vision.input_tokens,
        output_tokens: vision.output_tokens,
        image_count: 1,
        duration_seconds: video.duration_seconds,
        job_count: 0,
        provider_cost_usd: costSum > 0 ? costSum : undefined,
      },
      diagnostics: {
        vision_model: visionModel,
        end_scene_model: endModel,
        i2v_model: i2vModel,
        steps: stepsDone,
        video_processor_backend: String(skillOutcome.runtime_status ?? 'unbound'),
      },
    };
  }
  const muxedBytes = skillOutcome.artifact.bytes;
  const meta = skillOutcome.artifact.meta ?? {};
  if (meta.has_video !== true || meta.has_audio !== true) {
    throw new Error('MUX_TRACKS_INCOMPLETE');
  }
  stepsDone.push('audio_mux');
  await input.onProgress?.('audio_mux_complete', {
    worker: 'video_processor.utility.local',
    skill_id: 'skill.video.process',
    backend: meta.backend,
    has_video: meta.has_video,
    has_audio: meta.has_audio,
    duration_sec: meta.duration_sec,
    bytes: muxedBytes.byteLength,
  });

  const artifactKey = `users/${input.userId}/artifacts/${input.taskId}/snow.mp4`;
  await input.assets.put(artifactKey, muxedBytes, {
    httpMetadata: { contentType: 'video/mp4' },
  });

  const costSum = (vision.cost ?? 0) + (endScene.cost ?? 0) + (video.cost ?? 0);
  const providerCost = costSum > 0 ? costSum : undefined;

  return {
    artifact_key: artifactKey,
    artifact_bytes: muxedBytes,
    mux_deferred: false,
    usage: {
      provider: 'runware',
      model_route: i2vStep.model_route,
      input_tokens: vision.input_tokens,
      output_tokens: vision.output_tokens,
      image_count: 1,
      duration_seconds: video.duration_seconds,
      // Bill frozen tool.video_process.per_job via job_count (audio_mux / video_processor).
      job_count: 1,
      provider_cost_usd: providerCost,
    },
    diagnostics: {
      vision_model: visionModel,
      end_scene_model: endModel,
      i2v_model: i2vModel,
      steps: stepsDone,
      video_processor_backend: String(meta.backend ?? 'unknown'),
    },
  };
}
