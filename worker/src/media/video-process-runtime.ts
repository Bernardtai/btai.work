/**
 * Runtime adapter for `tool.video_processor` / `skill.video.process`.
 * M2 Workers ffmpeg.wasm: FAILED (see m2-gate.md) → Container / HTTP ffmpeg.
 *
 * Not snow-specific — any Crew step that binds video_processor.utility.local uses this.
 */

export const PLATFORM_ASSET_SNOW_BGM = 'platform/snow/music.mp3';
/** @deprecated use PLATFORM_ASSET_SNOW_BGM */
export const SNOW_BGM_R2_KEY = PLATFORM_ASSET_SNOW_BGM;

export const DEFAULT_MUX_DURATION_SEC = 5;
/** Reject tiny placeholders (createArtifact historically used 1-byte stubs). */
export const MIN_MUXED_BYTES = 1024;

export interface VideoProcessProbe {
  has_video: boolean;
  has_audio: boolean;
  duration_sec?: number;
}

export interface VideoProcessMuxResult {
  bytes: Uint8Array;
  probe: VideoProcessProbe;
  backend: 'container' | 'http' | 'mock';
}

export interface VideoProcessMuxRequest {
  videoBytes: Uint8Array;
  audioBytes: Uint8Array;
  durationSec?: number;
}

/** First-class runtime for video_processor Worker (mux_audio today). */
export interface VideoProcessBackend {
  mux(req: VideoProcessMuxRequest): Promise<VideoProcessMuxResult>;
  /** Optional health probe — hard mux callers must use this (or inject probe). */
  health?: () => Promise<{ ok: boolean; detail?: string }>;
}

export class VideoProcessError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = 'VideoProcessError';
  }
}

/** Minimal MP4 brand / box sniff — not a full demuxer. */
export function sniffMp4HasAvTracks(bytes: Uint8Array): VideoProcessProbe {
  if (bytes.byteLength < 32) {
    return { has_video: false, has_audio: false };
  }
  const text = new TextDecoder('latin1').decode(
    bytes.subarray(0, Math.min(bytes.byteLength, 2_000_000)),
  );
  const hasFtyp = text.includes('ftyp');
  const hasMoov = text.includes('moov');
  const hasVide = /hdlr.{4}vide/s.test(text) || text.includes('vide');
  const hasSoun = /hdlr.{4}soun/s.test(text) || text.includes('soun');
  return {
    has_video: hasFtyp && (hasMoov || hasVide),
    has_audio: hasSoun,
  };
}

export function assertMuxComplete(result: VideoProcessMuxResult): void {
  if (result.bytes.byteLength < MIN_MUXED_BYTES) {
    throw new VideoProcessError('Mux output too small (placeholder rejected)', 'MUX_PLACEHOLDER');
  }
  if (!result.probe.has_video || !result.probe.has_audio) {
    throw new VideoProcessError(
      `Mux missing tracks video=${result.probe.has_video} audio=${result.probe.has_audio}`,
      'MUX_TRACKS_INCOMPLETE',
    );
  }
}

export async function readR2Bytes(obj: {
  arrayBuffer?: () => Promise<ArrayBuffer>;
  body?: ReadableStream | Uint8Array | ArrayBuffer;
}): Promise<Uint8Array> {
  if (typeof obj.arrayBuffer === 'function') {
    return new Uint8Array(await obj.arrayBuffer());
  }
  if (obj.body instanceof Uint8Array) return obj.body;
  if (obj.body instanceof ArrayBuffer) return new Uint8Array(obj.body);
  if (obj.body && typeof (obj.body as ReadableStream).getReader === 'function') {
    const reader = (obj.body as ReadableStream<Uint8Array>).getReader();
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }
    const total = chunks.reduce((n, c) => n + c.byteLength, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  }
  throw new VideoProcessError('R2 object body unreadable', 'R2_BODY_UNREADABLE');
}

export async function loadPlatformAsset(
  assets: R2Bucket,
  key: string,
): Promise<Uint8Array> {
  const obj = await assets.get(key);
  if (!obj) {
    throw new VideoProcessError(`Missing platform asset at R2 key ${key}`, 'PLATFORM_ASSET_MISSING');
  }
  return readR2Bytes(obj);
}

function parseProbeHeaders(res: Response, bytes: Uint8Array): VideoProcessProbe {
  const hv = res.headers.get('X-Mux-Has-Video');
  const ha = res.headers.get('X-Mux-Has-Audio');
  const dur = res.headers.get('X-Mux-Duration');
  if (hv !== null && ha !== null) {
    return {
      has_video: hv === '1' || hv === 'true',
      has_audio: ha === '1' || ha === 'true',
      duration_sec: dur ? Number(dur) : undefined,
    };
  }
  return sniffMp4HasAvTracks(bytes);
}

export function createHttpVideoProcessBackend(
  baseUrl: string,
  backend: 'container' | 'http' = 'http',
): VideoProcessBackend {
  const root = baseUrl.replace(/\/$/, '');
  return {
    async health() {
      try {
        const res = await fetch(`${root}/health`, { method: 'GET' });
        if (!res.ok) return { ok: false, detail: `health HTTP ${res.status}` };
        return { ok: true, detail: `health ok backend=${backend}` };
      } catch (e) {
        return {
          ok: false,
          detail: e instanceof Error ? e.message : 'health fetch failed',
        };
      }
    },
    async mux(req) {
      const durationSec = req.durationSec ?? DEFAULT_MUX_DURATION_SEC;
      const form = new FormData();
      form.append(
        'video',
        new Blob([req.videoBytes], { type: 'video/mp4' }),
        'video.mp4',
      );
      form.append(
        'audio',
        new Blob([req.audioBytes], { type: 'audio/mpeg' }),
        'audio.mp3',
      );
      form.append('duration_sec', String(durationSec));

      const res = await fetch(`${root}/mux`, { method: 'POST', body: form });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new VideoProcessError(
          `video_processor HTTP ${res.status}: ${detail.slice(0, 400)}`,
          'MUX_HTTP_FAILED',
        );
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      const probe = parseProbeHeaders(res, bytes);
      const result: VideoProcessMuxResult = { bytes, probe, backend };
      assertMuxComplete(result);
      return result;
    },
  };
}

/** Test-only: fabricates a minimal ftyp+moov-looking buffer with vide/soun markers. */
export function createMockVideoProcessBackend(
  opts: { fail?: boolean; bytes?: Uint8Array; healthy?: boolean } = {},
): VideoProcessBackend {
  const healthy = opts.healthy !== false;
  return {
    async health() {
      return healthy
        ? { ok: true, detail: 'mock healthy' }
        : { ok: false, detail: 'mock unhealthy' };
    },
    async mux(req) {
      if (opts.fail) {
        throw new VideoProcessError('mock mux failure', 'MUX_MOCK_FAIL');
      }
      if (opts.bytes) {
        const probe = sniffMp4HasAvTracks(opts.bytes);
        const result: VideoProcessMuxResult = { bytes: opts.bytes, probe, backend: 'mock' };
        assertMuxComplete(result);
        return result;
      }
      const label = new TextEncoder().encode('ftypisommoovhdlrvidehdlrsoun');
      const pad = new Uint8Array(Math.max(MIN_MUXED_BYTES, req.videoBytes.byteLength + 64));
      pad.set(label, 0);
      pad.set(
        req.videoBytes.subarray(0, Math.min(32, req.videoBytes.byteLength)),
        label.byteLength,
      );
      const result: VideoProcessMuxResult = {
        bytes: pad,
        probe: {
          has_video: true,
          has_audio: true,
          duration_sec: DEFAULT_MUX_DURATION_SEC,
        },
        backend: 'mock',
      };
      assertMuxComplete(result);
      return result;
    },
  };
}

export interface VideoProcessEnv {
  /** Local/dev: `http://127.0.0.1:8791` (`npm run video-processor:server`). */
  VIDEO_PROCESSOR_HTTP_URL?: string;
  /** @deprecated alias — prefer VIDEO_PROCESSOR_HTTP_URL */
  SNOW_MUX_HTTP_URL?: string;
  /** Cloudflare Container DO for ffmpeg (optional until wrangler containers enabled). */
  VIDEO_PROCESSOR?: {
    idFromName(name: string): DurableObjectId;
    get(id: DurableObjectId): {
      fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
    };
  };
  /** @deprecated alias — prefer VIDEO_PROCESSOR */
  SNOW_MUX?: VideoProcessEnv['VIDEO_PROCESSOR'];
}

export function resolveVideoProcessBackend(env: VideoProcessEnv): VideoProcessBackend {
  const container = env.VIDEO_PROCESSOR ?? env.SNOW_MUX;
  if (container) {
    const stub = container.get(container.idFromName('video-processor'));
    return {
      async health() {
        try {
          const res = await stub.fetch(
            new Request('http://video-processor/health', { method: 'GET' }),
          );
          if (!res.ok) return { ok: false, detail: `container health ${res.status}` };
          return { ok: true, detail: 'container health ok' };
        } catch (e) {
          return {
            ok: false,
            detail: e instanceof Error ? e.message : 'container health failed',
          };
        }
      },
      async mux(req) {
        const durationSec = req.durationSec ?? DEFAULT_MUX_DURATION_SEC;
        const form = new FormData();
        form.append(
          'video',
          new Blob([req.videoBytes], { type: 'video/mp4' }),
          'video.mp4',
        );
        form.append(
          'audio',
          new Blob([req.audioBytes], { type: 'audio/mpeg' }),
          'audio.mp3',
        );
        form.append('duration_sec', String(durationSec));
        const res = await stub.fetch(
          new Request('http://video-processor/mux', { method: 'POST', body: form }),
        );
        if (!res.ok) {
          const detail = await res.text().catch(() => '');
          throw new VideoProcessError(
            `video_processor container ${res.status}: ${detail.slice(0, 400)}`,
            'MUX_CONTAINER_FAILED',
          );
        }
        const bytes = new Uint8Array(await res.arrayBuffer());
        const probe = parseProbeHeaders(res, bytes);
        const result: VideoProcessMuxResult = { bytes, probe, backend: 'container' };
        assertMuxComplete(result);
        return result;
      },
    };
  }
  const httpUrl = env.VIDEO_PROCESSOR_HTTP_URL ?? env.SNOW_MUX_HTTP_URL;
  if (httpUrl) {
    return createHttpVideoProcessBackend(httpUrl, 'http');
  }
  throw new VideoProcessError(
    'No video_processor runtime: set VIDEO_PROCESSOR_HTTP_URL (dev) or bind VIDEO_PROCESSOR Container',
    'VIDEO_PROCESSOR_UNAVAILABLE',
  );
}
