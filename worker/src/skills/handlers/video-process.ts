/**
 * skill.video.process — first-party handler for Worker `video_processor.utility.local`
 * (Catalog route `tool.video_processor`).
 *
 * Runtime: Container / VIDEO_PROCESSOR_HTTP_URL (Workers have no native ffmpeg).
 * Snow sample Crew calls this skill for internal_step `audio_mux` — not a private snow helper.
 */

import {
  DEFAULT_MUX_DURATION_SEC,
  loadPlatformAsset,
  PLATFORM_ASSET_SNOW_BGM,
  VideoProcessError,
  type VideoProcessBackend,
} from '../../media/video-process-runtime';
import type { SkillHandler, SkillRunOutcome } from '../types';

const VIDEO_PROCESS_SCHEMA_OPS = new Set([
  'mux_audio',
  'mute',
  'transcode',
  'trim',
  'concat',
]);

function asUint8Array(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (typeof value === 'string' && value.length > 0) {
    try {
      const bin = atob(value);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    } catch {
      return null;
    }
  }
  return null;
}

async function resolveAudioBytes(
  input: Record<string, unknown>,
  assets: R2Bucket | undefined,
): Promise<Uint8Array | null> {
  const direct = asUint8Array(input.audio_bytes);
  if (direct) return direct;
  const ref =
    (typeof input.audio_asset_ref === 'string' && input.audio_asset_ref) ||
    (typeof input.audio_asset_id === 'string' && input.audio_asset_id) ||
    null;
  if (!ref || !assets) return null;
  // Platform keys (e.g. snow sample BGM) and future user asset ids both go through R2.
  return loadPlatformAsset(assets, ref);
}

export const videoProcessHandler: SkillHandler = {
  skill_id: 'skill.video.process',
  runtime: 'container',
  default_credits: 5,
  async run(ctx): Promise<SkillRunOutcome> {
    const credits = ctx.flat_credits ?? this.default_credits;
    const operation = String(ctx.config.operation ?? 'mux_audio');

    if (!VIDEO_PROCESS_SCHEMA_OPS.has(operation)) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_config',
        message: `unsupported operation: ${operation}`,
      };
    }

    if (operation !== 'mux_audio') {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'unsupported_config',
        message: `operation=${operation} not implemented yet; mux_audio is available`,
        details: { operation },
      };
    }

    const videoBytes = asUint8Array(ctx.input.video_bytes);
    if (!videoBytes?.byteLength) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_input',
        message: 'mux_audio requires input.video_bytes (Uint8Array or base64)',
      };
    }

    const backend = ctx.host?.videoProcess as VideoProcessBackend | undefined;
    if (!backend) {
      return {
        ok: true,
        skill_id: this.skill_id,
        runtime_status: 'needs_container',
        artifact: {
          mime: 'application/json',
          meta: {
            stub: true,
            runtime: 'container',
            worker: 'video_processor.utility.local',
            operation,
          },
        },
        usage: {
          credits,
          unit: 'job',
          unit_count: 1,
          skill_id: this.skill_id,
        },
        warnings: [
          'skill.video.process: video_processor runtime unbound (VIDEO_PROCESSOR / VIDEO_PROCESSOR_HTTP_URL). No fake video produced.',
        ],
        config: ctx.config,
      };
    }

    let audioBytes: Uint8Array | null;
    try {
      audioBytes = await resolveAudioBytes(ctx.input, ctx.host?.assets);
    } catch (err) {
      const code = err instanceof VideoProcessError ? err.code : 'invalid_input';
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_input',
        message: err instanceof Error ? err.message : String(err),
        details: { code },
      };
    }
    if (!audioBytes?.byteLength) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_input',
        message:
          'mux_audio requires audio_bytes or audio_asset_ref (e.g. platform/snow/music.mp3 for snow sample)',
        details: { default_platform_bgm: PLATFORM_ASSET_SNOW_BGM },
      };
    }

    const durationRaw = ctx.config.target_duration_seconds;
    const durationSec =
      typeof durationRaw === 'number' && durationRaw > 0
        ? durationRaw
        : DEFAULT_MUX_DURATION_SEC;

    try {
      const muxed = await backend.mux({
        videoBytes,
        audioBytes,
        durationSec,
      });
      return {
        ok: true,
        skill_id: this.skill_id,
        runtime_status: 'ready',
        artifact: {
          mime: 'video/mp4',
          bytes: muxed.bytes,
          meta: {
            worker: 'video_processor.utility.local',
            operation: 'mux_audio',
            backend: muxed.backend,
            has_video: muxed.probe.has_video,
            has_audio: muxed.probe.has_audio,
            duration_sec: muxed.probe.duration_sec ?? durationSec,
            byte_length: muxed.bytes.byteLength,
          },
        },
        usage: {
          credits,
          unit: 'job',
          unit_count: 1,
          skill_id: this.skill_id,
        },
        warnings: [],
        config: { ...ctx.config, operation: 'mux_audio', target_duration_seconds: durationSec },
      };
    } catch (err) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'runtime_unavailable',
        message: err instanceof Error ? err.message : String(err),
        details: {
          code: err instanceof VideoProcessError ? err.code : 'MUX_FAILED',
        },
      };
    }
  },
};
