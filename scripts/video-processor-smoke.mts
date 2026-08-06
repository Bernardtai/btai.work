#!/usr/bin/env npx tsx
/**
 * Smoke: video_processor Worker mux (skill.video.process / mux_audio)
 * using fixture silent MP4 + design/snow/music.mp3 — no Runware.
 *
 * Prerequisites:
 *   Terminal A: npm run video-processor:server   # ffmpeg on PATH
 *   Terminal B: npm run video-processor:smoke
 * Optional SkillRunner path (same HTTP runtime):
 *   npm run video-processor:smoke -- --skill
 *
 * Platform BGM for live Worker Tasks (R2):
 *   npm run assets:seed:local
 */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  createHttpVideoProcessBackend,
  PLATFORM_ASSET_SNOW_BGM,
} from '../worker/src/media/video-process-runtime.ts';
import { defaultSkillRunner } from '../worker/src/skills/index.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const videoPath = join(root, '.scratch/video-smoke/seedance-mini-5s-1785259135331.mp4');
const audioPath = join(root, 'design/snow/music.mp3');
const outDir = join(root, '.scratch/video-smoke');
const outPath = join(outDir, 'video-processor-muxed-smoke.mp4');
const skillOutPath = join(outDir, 'video-processor-skill-muxed-smoke.mp4');
const baseUrl = (
  process.env.VIDEO_PROCESSOR_HTTP_URL ||
  process.env.SNOW_MUX_HTTP_URL ||
  'http://127.0.0.1:8791'
).replace(/\/$/, '');
const runSkillPath = process.argv.includes('--skill');

function assertProbe(outFile: string, hasVideo: string | null, hasAudio: string | null, bytes: number) {
  const probe = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name', '-of', 'csv=p=0', outFile],
    { encoding: 'utf8' },
  );
  const streams = probe.stdout.trim().split('\n').filter(Boolean);
  const hasVideoStream = streams.some((s) => s.includes('video'));
  const hasAudioStream = streams.some((s) => s.includes('audio'));
  const ok =
    hasVideo === '1' &&
    hasAudio === '1' &&
    bytes >= 1024 &&
    hasVideoStream &&
    hasAudioStream;
  return { ok, streams };
}

async function muxHttp(video: Buffer, audio: Buffer) {
  const form = new FormData();
  form.append('video', new Blob([video], { type: 'video/mp4' }), 'video.mp4');
  form.append('audio', new Blob([audio], { type: 'audio/mpeg' }), 'music.mp3');
  form.append('duration_sec', '5');

  const t0 = Date.now();
  const res = await fetch(`${baseUrl}/mux`, { method: 'POST', body: form });
  const elapsedMs = Date.now() - t0;
  if (!res.ok) {
    throw new Error(`HTTP mux failed: ${await res.text()}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  await mkdir(outDir, { recursive: true });
  await writeFile(outPath, bytes);

  const hasVideo = res.headers.get('X-Mux-Has-Video');
  const hasAudio = res.headers.get('X-Mux-Has-Audio');
  const duration = res.headers.get('X-Mux-Duration');
  const { ok, streams } = assertProbe(outPath, hasVideo, hasAudio, bytes.byteLength);

  return {
    path: 'http_runtime',
    ok,
    worker: 'video_processor.utility.local',
    skill_id: 'skill.video.process',
    outPath,
    bytes: bytes.byteLength,
    elapsed_ms: elapsedMs,
    headers: { hasVideo, hasAudio, duration },
    ffprobe_streams: streams,
  };
}

async function muxSkill(video: Buffer, audio: Buffer) {
  const backend = createHttpVideoProcessBackend(baseUrl, 'http');
  const assets = {
    async get(key: string) {
      if (key !== PLATFORM_ASSET_SNOW_BGM) return null;
      return {
        arrayBuffer: async () =>
          audio.buffer.slice(audio.byteOffset, audio.byteOffset + audio.byteLength),
      };
    },
  };

  const t0 = Date.now();
  const result = await defaultSkillRunner.run({
    skill_id: 'skill.video.process',
    input: {
      video_bytes: new Uint8Array(video),
      audio_asset_ref: PLATFORM_ASSET_SNOW_BGM,
    },
    config: {
      operation: 'mux_audio',
      output_container: 'mp4',
      target_duration_seconds: 5,
      audio_asset_ref: PLATFORM_ASSET_SNOW_BGM,
    },
    host: {
      videoProcess: backend,
      assets: assets as unknown as R2Bucket,
    },
  });
  const elapsedMs = Date.now() - t0;

  if (!result.ok) {
    throw new Error(`SkillRunner failed: ${result.code} ${result.message}`);
  }
  if (result.runtime_status !== 'ready' || !result.artifact.bytes) {
    throw new Error(`SkillRunner not ready: ${result.runtime_status}`);
  }

  const bytes = result.artifact.bytes;
  await mkdir(outDir, { recursive: true });
  await writeFile(skillOutPath, bytes);

  const hasVideo = result.artifact.meta?.has_video === true ? '1' : '0';
  const hasAudio = result.artifact.meta?.has_audio === true ? '1' : '0';
  const { ok, streams } = assertProbe(skillOutPath, hasVideo, hasAudio, bytes.byteLength);

  return {
    path: 'skill_runner',
    ok,
    worker: 'video_processor.utility.local',
    skill_id: 'skill.video.process',
    audio_asset_ref: PLATFORM_ASSET_SNOW_BGM,
    outPath: skillOutPath,
    bytes: bytes.byteLength,
    elapsed_ms: elapsedMs,
    meta: result.artifact.meta,
    ffprobe_streams: streams,
  };
}

async function main() {
  const health = await fetch(`${baseUrl}/health`).catch(() => null);
  if (!health?.ok) {
    console.error(
      `video_processor not reachable at ${baseUrl}/health — run: npm run video-processor:server`,
    );
    process.exit(1);
  }

  const video = await readFile(videoPath);
  const audio = await readFile(audioPath);

  const reports = [await muxHttp(video, audio)];
  if (runSkillPath) {
    reports.push(await muxSkill(video, audio));
  }

  console.log(JSON.stringify({ ok: reports.every((r) => r.ok), reports }, null, 2));

  if (!reports.every((r) => r.ok)) {
    process.exit(2);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
