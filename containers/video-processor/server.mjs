#!/usr/bin/env node
/**
 * HTTP runtime for skill.video.process / video_processor.utility.local:
 * - Local dev (`npm run video-processor:server`, host ffmpeg)
 * - Cloudflare Container image (`containers/video-processor/Dockerfile`)
 *
 * Contract:
 *   GET  /health → 200 ok
 *   POST /mux    multipart: video, audio, duration_sec?
 *                → video/mp4 + X-Mux-Has-Video / X-Mux-Has-Audio / X-Mux-Duration
 *
 * Security: no shell passthrough; fixed ffmpeg argv only.
 */
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.PORT || process.env.VIDEO_PROCESSOR_PORT || 8791);
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE = process.env.FFPROBE_PATH || 'ffprobe';

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = [];
    const stderr = [];
    child.stdout.on('data', (d) => stdout.push(d));
    child.stderr.on('data', (d) => stderr.push(d));
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(stdout),
        stderr: Buffer.concat(stderr).toString('utf8'),
      });
    });
  });
}

async function probeTracks(filePath) {
  const { code, stdout, stderr } = await run(FFPROBE, [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type',
    '-show_entries',
    'format=duration',
    '-of',
    'json',
    filePath,
  ]);
  if (code !== 0) {
    throw new Error(`ffprobe failed: ${stderr.slice(0, 400)}`);
  }
  const json = JSON.parse(stdout.toString('utf8') || '{}');
  const streams = Array.isArray(json.streams) ? json.streams : [];
  const has_video = streams.some((s) => s.codec_type === 'video');
  const has_audio = streams.some((s) => s.codec_type === 'audio');
  const duration_sec = json.format?.duration ? Number(json.format.duration) : undefined;
  return { has_video, has_audio, duration_sec };
}

/**
 * Parse multipart/form-data without external deps (boundary from Content-Type).
 */
function parseMultipart(buf, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!m) throw new Error('multipart boundary missing');
  const boundary = m[1] || m[2];
  const sep = Buffer.from(`--${boundary}`);
  const parts = [];
  let start = buf.indexOf(sep) + sep.length;
  while (start < buf.length) {
    if (buf[start] === 45 && buf[start + 1] === 45) break; // --
    if (buf[start] === 13 && buf[start + 1] === 10) start += 2;
    const next = buf.indexOf(sep, start);
    const chunk = buf.subarray(start, next < 0 ? buf.length : next - 2);
    const headerEnd = chunk.indexOf('\r\n\r\n');
    if (headerEnd >= 0) {
      const header = chunk.subarray(0, headerEnd).toString('utf8');
      const body = chunk.subarray(headerEnd + 4);
      const nameMatch = /name="([^"]+)"/i.exec(header);
      const filenameMatch = /filename="([^"]*)"/i.exec(header);
      if (nameMatch) {
        parts.push({
          name: nameMatch[1],
          filename: filenameMatch?.[1],
          body,
        });
      }
    }
    if (next < 0) break;
    start = next + sep.length;
  }
  return parts;
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

async function handleMux(req, res) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    res.writeHead(415, { 'content-type': 'text/plain' });
    res.end('expected multipart/form-data');
    return;
  }
  const raw = await readBody(req);
  const parts = parseMultipart(raw, contentType);
  const video = parts.find((p) => p.name === 'video');
  const audio = parts.find((p) => p.name === 'audio');
  const durationPart = parts.find((p) => p.name === 'duration_sec');
  if (!video?.body?.length || !audio?.body?.length) {
    res.writeHead(400, { 'content-type': 'text/plain' });
    res.end('video and audio parts required');
    return;
  }
  const durationSec = Math.min(
    30,
    Math.max(1, Number(durationPart?.body?.toString('utf8') || '5') || 5),
  );

  const dir = await mkdtemp(join(tmpdir(), 'video-processor-'));
  const videoPath = join(dir, 'in.mp4');
  const audioPath = join(dir, 'bgm.mp3');
  const outPath = join(dir, 'out.mp4');
  try {
    await writeFile(videoPath, video.body);
    await writeFile(audioPath, audio.body);

    // Map video only from input 0; BGM from input 1. Strip any model audio.
    const args = [
      '-y',
      '-i',
      videoPath,
      '-i',
      audioPath,
      '-t',
      String(durationSec),
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-shortest',
      '-movflags',
      '+faststart',
      outPath,
    ];
    const { code, stderr } = await run(FFMPEG, args);
    if (code !== 0) {
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end(`ffmpeg failed: ${stderr.slice(0, 800)}`);
      return;
    }

    const probe = await probeTracks(outPath);
    if (!probe.has_video || !probe.has_audio) {
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end(
        `mux incomplete tracks video=${probe.has_video} audio=${probe.has_audio}`,
      );
      return;
    }

    const out = await readFile(outPath);
    res.writeHead(200, {
      'content-type': 'video/mp4',
      'content-length': String(out.byteLength),
      'X-Mux-Has-Video': probe.has_video ? '1' : '0',
      'X-Mux-Has-Audio': probe.has_audio ? '1' : '0',
      'X-Mux-Duration': probe.duration_sec != null ? String(probe.duration_sec) : '',
      'X-Mux-Job-Id': randomUUID(),
    });
    res.end(out);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    if (req.method === 'GET' && url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, service: 'video-processor' }));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/mux') {
      await handleMux(req, res);
      return;
    }
    res.writeHead(404).end('not found');
  } catch (err) {
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end(String(err?.message || err));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[video-processor] listening on :${PORT}`);
});
