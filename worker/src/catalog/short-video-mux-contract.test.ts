import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import {
  SHORT_VIDEO_MUX_CONTRACT,
  OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
  assertShortVideoMuxRuntimeReady,
  assertShortVideoMuxPublished,
} from './short-video-mux-contract';
import { loadSeedCatalog } from './seed';
import {
  runShortVideoMuxPipeline,
  sniffMp4Magic,
  sniffAudioMagic,
} from '../providers/short-video-mux-pipeline';
import { createMockVideoProcessBackend } from '../media/video-process-runtime';
import { computeShortVideoMuxQuote } from '../pricing/service';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const VIDEO = join(root, 'design/official-crews/idea-to-video-concept/concept.mp4');
const AUDIO = join(root, 'design/snow/music.mp3');

describe('short-video-mux contract', () => {
  it('contract is mux-only (not Idea-to-Video generative)', () => {
    expect(SHORT_VIDEO_MUX_CONTRACT.id).toBe(OFFICIAL_SHORT_VIDEO_MUX_CREW_ID);
    expect(SHORT_VIDEO_MUX_CONTRACT.honesty.not_idea_to_video).toBe(true);
    expect(SHORT_VIDEO_MUX_CONTRACT.honesty.mux_only).toBe(true);
    expect(SHORT_VIDEO_MUX_CONTRACT.steps[0]?.worker_id).toBe('video_processor.utility.local');
    expect(SHORT_VIDEO_MUX_CONTRACT.steps).toHaveLength(1);
  });

  it('seed executable + video_processor runtime_ready after Launch Standard', () => {
    assertShortVideoMuxRuntimeReady();
    assertShortVideoMuxPublished();
    const seed = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_SHORT_VIDEO_MUX_CREW_ID)!;
    expect(seed.executable).toBe(true);
    expect(seed.steps?.[0]?.worker_id).toBe('video_processor.utility.local');
    expect(seed.poster?.is_scaffold).toBe(false);
  });

  it('quote is flat tool.video_process.per_job (5 Credits)', () => {
    const q = computeShortVideoMuxQuote({});
    expect(q.estimated_credits).toBe(5);
    expect(q.max_reserved_credits).toBe(5);
  });

  it('pipeline muxes fixture video+audio via mock backend', async () => {
    expect(existsSync(VIDEO)).toBe(true);
    expect(existsSync(AUDIO)).toBe(true);
    const video = new Uint8Array(readFileSync(VIDEO));
    const audio = new Uint8Array(readFileSync(AUDIO));
    expect(sniffMp4Magic(video)).toBe(true);
    expect(sniffAudioMagic(audio)).toBe(true);
    const result = await runShortVideoMuxPipeline({
      video_bytes: video,
      audio_bytes: audio,
      videoProcess: createMockVideoProcessBackend(),
    });
    expect(result.probe.has_video).toBe(true);
    expect(result.probe.has_audio).toBe(true);
    expect(result.provider_cost_usd).toBe(0);
    expect(result.actual_credits).toBe(5);
  });
});
