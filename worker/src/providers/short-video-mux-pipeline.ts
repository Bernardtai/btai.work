/**
 * Short Video Mux — user video + rights-clear audio → muxed MP4.
 * Local ffmpeg via video_processor backend only (no generative clip; not Idea-to-Video).
 */

import { createHash } from 'node:crypto';
import {
  PLATFORM_ASSET_SNOW_BGM,
  createMockVideoProcessBackend,
  type VideoProcessBackend,
  type VideoProcessProbe,
  VideoProcessError,
  loadPlatformAsset,
} from '../media/video-process-runtime';

export const SHORT_VIDEO_MUX_HONESTY = `## Honesty notice
This Crew **muxes** a user-provided short video with rights-clear audio (user upload or platform BGM).
It does **not** generate footage (not Idea-to-Video / Seedance). Output claims BGM only when the muxed MP4 has a real audio track.`;

const MP3_MAGIC = [
  [0xff, 0xfb],
  [0xff, 0xf3],
  [0xff, 0xf2],
  [0x49, 0x44, 0x33], // ID3
];

export interface ShortVideoMuxPipelineInput {
  video_bytes: Uint8Array;
  video_mime?: string;
  audio_bytes?: Uint8Array | null;
  audio_mime?: string;
  /** When audio_bytes omitted, load from R2 (default platform/snow/music.mp3). */
  audio_asset_ref?: string;
  assets?: { get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null> };
  videoProcess: VideoProcessBackend;
  /** Injectable health probe for deterministic tests (no network). */
  healthProbe?: () =>
    | import('../crew-lifecycle/types').CapabilityHealthSnapshot
    | Promise<import('../crew-lifecycle/types').CapabilityHealthSnapshot>;
  duration_sec?: number;
  taskId?: string;
  filename_video?: string;
  filename_audio?: string;
}

export interface ShortVideoMuxPipelineResult {
  artifact_key: string;
  artifact_bytes: Uint8Array;
  probe: VideoProcessProbe;
  backend: string;
  provider_cost_usd: number;
  actual_credits: number;
  usage: {
    provider: string;
    model_route: string;
    job_count: number;
    provider_cost_usd: number;
  };
  video_sha256: string;
  audio_sha256: string;
  audio_source: 'user_upload' | 'platform_bgm';
  audio_asset_ref: string | null;
  prompt_summary: string;
  rights_note: string;
  input_checks: {
    video_magic_ok: boolean;
    audio_magic_ok: boolean;
    video_mime?: string;
    audio_mime?: string;
  };
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function sniffMp4Magic(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 64));
  return head.includes('ftyp');
}

export function sniffAudioMagic(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  for (const mag of MP3_MAGIC) {
    if (mag.every((b, i) => bytes[i] === b)) return true;
  }
  // m4a / mp4 audio container
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 64));
  if (head.includes('ftyp') && (head.includes('M4A') || head.includes('mp4') || head.includes('isom'))) {
    return true;
  }
  return false;
}

async function resolveAudio(
  input: ShortVideoMuxPipelineInput,
): Promise<{ bytes: Uint8Array; source: 'user_upload' | 'platform_bgm'; ref: string | null }> {
  if (input.audio_bytes?.byteLength) {
    return { bytes: input.audio_bytes, source: 'user_upload', ref: null };
  }
  const ref = input.audio_asset_ref || PLATFORM_ASSET_SNOW_BGM;
  if (!input.assets) {
    throw new VideoProcessError(
      `mux requires audio_bytes or assets bucket for ${ref}`,
      'AUDIO_REQUIRED',
    );
  }
  const bytes = await loadPlatformAsset(input.assets as Parameters<typeof loadPlatformAsset>[0], ref);
  return { bytes, source: 'platform_bgm', ref };
}

export async function runShortVideoMuxPipeline(
  input: ShortVideoMuxPipelineInput,
): Promise<ShortVideoMuxPipelineResult> {
  if (!input.video_bytes?.byteLength) {
    throw new VideoProcessError('video_bytes required', 'VIDEO_REQUIRED');
  }
  if (!input.videoProcess) {
    throw new VideoProcessError(
      'video_processor backend required (VIDEO_PROCESSOR_HTTP_URL or Container)',
      'VIDEO_PROCESSOR_UNAVAILABLE',
    );
  }
  const {
    assertConstraintsOrThrow,
    resolveVideoProcessorHealthSnapshot,
  } = await import('../crew-lifecycle/capability-adapters');
  const healthSnap = await resolveVideoProcessorHealthSnapshot({
    probe: input.healthProbe,
    backend: input.videoProcess,
    bound: true,
  });
  assertConstraintsOrThrow(
    [
      {
        kind: 'video_processor_health',
        adapter_id: 'adapter.video_processor.health',
        notes: 'short video mux hard dependency',
      },
    ],
    {
      capability_health: {
        video_processor: healthSnap,
      },
    },
  );

  const videoMagicOk = sniffMp4Magic(input.video_bytes);
  if (!videoMagicOk) {
    throw new VideoProcessError('input video failed MP4 ftyp magic check', 'VIDEO_MAGIC_FAIL');
  }

  const audio = await resolveAudio(input);
  const audioMagicOk = sniffAudioMagic(audio.bytes);
  if (!audioMagicOk) {
    throw new VideoProcessError('input audio failed magic check (mp3/m4a)', 'AUDIO_MAGIC_FAIL');
  }

  const durationSec =
    typeof input.duration_sec === 'number' && input.duration_sec > 0
      ? input.duration_sec
      : 5;

  const muxed = await input.videoProcess.mux({
    videoBytes: input.video_bytes,
    audioBytes: audio.bytes,
    durationSec,
  });

  if (!muxed.probe.has_video || !muxed.probe.has_audio) {
    throw new VideoProcessError(
      `mux incomplete video=${muxed.probe.has_video} audio=${muxed.probe.has_audio}`,
      'MUX_TRACKS_INCOMPLETE',
    );
  }

  const taskSuffix = input.taskId ? input.taskId.slice(0, 8) : 'local';
  const rights =
    audio.source === 'platform_bgm'
      ? `Platform BGM ${audio.ref} (design/snow/music.mp3 — first-party sample asset). User video assumed rights-clear for this Task.`
      : 'User-uploaded video + audio assumed rights-clear for this Task.';

  return {
    artifact_key: `artifacts/short-video-mux-${taskSuffix}.mp4`,
    artifact_bytes: muxed.bytes,
    probe: muxed.probe,
    backend: muxed.backend,
    provider_cost_usd: 0,
    actual_credits: 5,
    usage: {
      provider: 'local',
      model_route: 'tool.video_processor',
      job_count: 1,
      provider_cost_usd: 0,
    },
    video_sha256: sha256(input.video_bytes),
    audio_sha256: sha256(audio.bytes),
    audio_source: audio.source,
    audio_asset_ref: audio.ref,
    prompt_summary: SHORT_VIDEO_MUX_HONESTY.split('\n')[1] ?? 'Mux user video + audio',
    rights_note: rights,
    input_checks: {
      video_magic_ok: videoMagicOk,
      audio_magic_ok: audioMagicOk,
      video_mime: input.video_mime,
      audio_mime: input.audio_mime,
    },
  };
}

/** Mock/matrix path: fabricates A/V-marked buffer when no HTTP ffmpeg (not for publish samples). */
export async function mockShortVideoMuxPipeline(
  input: Omit<ShortVideoMuxPipelineInput, 'videoProcess'> & {
    videoProcess?: VideoProcessBackend;
  },
): Promise<ShortVideoMuxPipelineResult> {
  return runShortVideoMuxPipeline({
    ...input,
    videoProcess: input.videoProcess ?? createMockVideoProcessBackend(),
  });
}
