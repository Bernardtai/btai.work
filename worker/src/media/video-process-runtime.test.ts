import { describe, expect, it } from 'vitest';
import {
  assertMuxComplete,
  createMockVideoProcessBackend,
  createHttpVideoProcessBackend,
  MIN_MUXED_BYTES,
  PLATFORM_ASSET_SNOW_BGM,
  resolveVideoProcessBackend,
  sniffMp4HasAvTracks,
  VideoProcessError,
} from './video-process-runtime';

describe('video_processor runtime contract', () => {
  it('exports stable platform snow BGM key (sample asset)', () => {
    expect(PLATFORM_ASSET_SNOW_BGM).toBe('platform/snow/music.mp3');
  });

  it('sniff detects vide/soun markers', () => {
    const bytes = new TextEncoder().encode('xxxxftypisommoovhdlrvideyyyhdlrsounzzz');
    const probe = sniffMp4HasAvTracks(bytes);
    expect(probe.has_video).toBe(true);
    expect(probe.has_audio).toBe(true);
  });

  it('assertMuxComplete rejects placeholders', () => {
    expect(() =>
      assertMuxComplete({
        bytes: new Uint8Array([0]),
        probe: { has_video: true, has_audio: true },
        backend: 'mock',
      }),
    ).toThrow(VideoProcessError);
  });

  it('mock backend produces verifiable mux payload', async () => {
    const backend = createMockVideoProcessBackend();
    const result = await backend.mux({
      videoBytes: new Uint8Array([1, 2, 3]),
      audioBytes: new Uint8Array([4, 5]),
      durationSec: 5,
    });
    expect(result.bytes.byteLength).toBeGreaterThanOrEqual(MIN_MUXED_BYTES);
    expect(result.probe.has_video).toBe(true);
    expect(result.probe.has_audio).toBe(true);
    expect(result.backend).toBe('mock');
  });

  it('resolveVideoProcessBackend fails closed when unbound', () => {
    expect(() => resolveVideoProcessBackend({})).toThrow(
      expect.objectContaining({ code: 'VIDEO_PROCESSOR_UNAVAILABLE' }),
    );
  });

  it('HTTP backend surfaces non-OK responses', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response('boom', { status: 500 })) as typeof fetch;
    try {
      const backend = createHttpVideoProcessBackend('http://vp.test');
      await expect(
        backend.mux({
          videoBytes: new Uint8Array(64),
          audioBytes: new Uint8Array(32),
        }),
      ).rejects.toMatchObject({ code: 'MUX_HTTP_FAILED' });
    } finally {
      globalThis.fetch = original;
    }
  });
});
