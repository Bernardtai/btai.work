#!/usr/bin/env node
/**
 * PROTOTYPE — Snow Scene crew v3 (2 API calls only)
 *
 *   1. Image edit  → single dual-panel storyboard.png (motion text embedded)
 *   2. I2V video   → output_final.mp4 (Seedance 2.0 flash; model BGM, no local mux)
 *
 * Usage:
 *   node prototype/i2v-snow/run-v3.mjs
 *   node prototype/i2v-snow/run-v3.mjs --image=IMG20260717181426.jpg
 *   node prototype/i2v-snow/run-v3.mjs --dry-run
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, REPO_ROOT } from '../shared/load-env.mjs';
import { getImageDimensions, prepareImageDataUrl } from '../shared/image-utils.mjs';
import {
  downloadToFile,
  editImage,
  pickImageSize,
  pollVideo,
  resolveI2VFallbackModel,
  submitI2V,
} from '../shared/siliconflow.mjs';

loadEnv();

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const SNOW_DIR = resolve(REPO_ROOT, 'design/snow');
const OUT_DIR = resolve(__dirname, 'output');
const TMP_DIR = resolve(__dirname, '.tmp');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const videoOnly = args.includes('--video-only');
const imageFile =
  args.find((a) => a.startsWith('--image='))?.split('=')[1] || 'IMG20260717181426.jpg';

const KEEP_OUTPUTS = new Set(['storyboard.png', 'output_final.mp4', 'manifest.json']);

/** I2V-only candidates: Seedance 2.0 flash first, then Wan2.2 I2V (no T2V). */
function resolveV3I2VCandidates() {
  const envModel = process.env.SILICONFLOW_MODEL_I2V || process.env.SILICONFLOW_MODEL_SEEDANCE;
  return [
    ...(envModel ? [envModel] : []),
    'Seedance/seedance-2.0-fast-480p',
    'Seedance/seedance-2.0-480p',
    'Seedance/seedance-2.0-fast',
    'Seedance/seedance-2.0',
    resolveI2VFallbackModel(),
    process.env.SILICONFLOW_MODEL_TEXT_TO_VIDEO,
  ]
    .filter(Boolean)
    .filter((m) => !/T2V/i.test(m))
    .filter((m, i, a) => a.indexOf(m) === i);
}

const IMAGE_MODEL =
  process.env.SILICONFLOW_MODEL_IMAGE_TO_IMAGE || 'Qwen/Qwen-Image-Edit-2509';
const ROLE_BASE = readFileSync(resolve(__dirname, 'role-prompt.txt'), 'utf8').trim();
const STORYBOARD_SIZE = '1280x720';
const [STORYBOARD_W, STORYBOARD_H] = STORYBOARD_SIZE.split('x').map(Number);

/** Tracks billable SiliconFlow calls in this run. */
const apiCalls = { image: 0, video: 0 };

function log(...parts) {
  console.log('[i2v-snow-v3]', ...parts);
}

function ffprobeDuration(path) {
  try {
    return Number(
      execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${path}"`, {
        encoding: 'utf8',
      }).trim(),
    );
  } catch {
    return null;
  }
}

function ffprobeStreams(path) {
  try {
    const out = execSync(
      `ffprobe -v error -show_entries stream=codec_type,codec_name -of json "${path}"`,
      { encoding: 'utf8' },
    );
    return JSON.parse(out);
  } catch {
    return null;
  }
}

function hasAudioTrack(path) {
  const probe = ffprobeStreams(path);
  return probe?.streams?.some((s) => s.codec_type === 'audio') ?? false;
}

function buildStoryboardPrompt(imageFile) {
  return `Storyboard designer for btai.work Snow Scene Short.

INPUT: landscape template (${STORYBOARD_SIZE}) with the same source photo on LEFT and RIGHT halves.

Transform into ONE dual-panel snow storyboard:
- LEFT half: label "START" at top. Winter snowfall version — same people, faces, pose, camera angle.
- RIGHT half: label "END" at top. Same identities, natural reaction to snow (look up, smile, brush snow).
- Keep cream border and vertical divider. Bottom center text: "5s L→R: snowfall START→END, preserve faces"

Analyze the photo internally. Transform tropical/summer into magical winter snow. Photorealistic. ONE merged image. Source: ${imageFile}`;
}

function buildVideoPrompt() {
  const audioOverride = `## Audio (v3 override)
MUTE any source/original audio. Generate gentle winter ambient background music (soft piano or pads, no vocals) matching the snowy scene. If audio generation is unsupported, output silent video.`;
  const roleWithoutAudio = ROLE_BASE.replace(
    /## Audio[\s\S]*?(?=## Technical|$)/,
    '',
  );
  return `${roleWithoutAudio}\n\n${audioOverride}\n\nStoryboard input: 2-panel image. LEFT=START, RIGHT=END. Animate smoothly left→right over ~5 seconds from START composition to END composition.`;
}

/** Exactly one billable /video/submit — probe Seedance IDs, then one I2V job. */
async function submitI2VOnce({ imageDataUrl, prompt, imageSize, pollOptions }) {
  const candidates = resolveV3I2VCandidates();
  let lastErr;
  let seedanceProbed = [];

  for (const model of candidates) {
    const isSeedance = /seedance/i.test(model);
    try {
      log(`  I2V submit: ${model}`);
      const submit = await submitI2V({ imageDataUrl, prompt, imageSize, model });
      const done = await pollVideo(submit.requestId, pollOptions);
      const videoUrl = done.results?.videos?.[0]?.url;
      if (!videoUrl) throw new Error('No video URL in Succeed response');
      return {
        videoUrl,
        requestId: submit.requestId,
        modelUsed: model,
        seedanceProbed,
      };
    } catch (err) {
      lastErr = err;
      if (err.code === 20012 || /does not exist/i.test(err.message || '')) {
        if (isSeedance) seedanceProbed.push({ model, status: 'not_available', error: err.message });
        continue;
      }
      if (isSeedance) seedanceProbed.push({ model, status: 'submit_or_job_failed', error: err.message });
      throw err;
    }
  }
  throw lastErr || new Error('No I2V model available');
}

function pruneRunDir(runDir) {
  for (const name of readdirSync(runDir)) {
    if (!KEEP_OUTPUTS.has(name)) {
      try {
        unlinkSync(join(runDir, name));
      } catch {
        /* ignore */
      }
    }
  }
}

/** Local prep (no API): landscape 2-up template so edit model outputs dual-panel storyboard. */
function buildStoryboardTemplate(sourcePath, destPath) {
  const halfW = Math.floor(STORYBOARD_W / 2);
  execSync(
    `magick -size ${STORYBOARD_W}x${STORYBOARD_H} xc:'#F5F0E8' ` +
      `\\( "${sourcePath}" -resize ${halfW}x${STORYBOARD_H}^ -gravity center -extent ${halfW}x${STORYBOARD_H} \\) -geometry +0+0 -composite ` +
      `\\( "${sourcePath}" -resize ${halfW}x${STORYBOARD_H}^ -gravity center -extent ${halfW}x${STORYBOARD_H} \\) -geometry +${halfW}+0 -composite ` +
      `"${destPath}"`,
    { stdio: 'pipe' },
  );
  return destPath;
}

async function step1Storyboard(sourcePath, sourceDataUrl, runDir) {
  log('Step 1 — Single storyboard image (1× image API)');
  const storyboardPath = join(runDir, 'storyboard.png');
  const templatePath = join(TMP_DIR, 'storyboard-template.jpg');
  const prompt = buildStoryboardPrompt(imageFile);

  if (dryRun) {
    writeFileSync(storyboardPath, '');
    return { storyboardPath, prompt, model: IMAGE_MODEL, dryRun: true };
  }

  buildStoryboardTemplate(sourcePath, templatePath);
  const templateImg = prepareImageDataUrl(templatePath, join(TMP_DIR, 'sb-tpl'));

  apiCalls.image += 1;
  const url = await editImage({
    prompt,
    image: templateImg.dataUrl,
    imageSize: STORYBOARD_SIZE,
    numInferenceSteps: 28,
    cfg: 4.5,
  });
  await downloadToFile(url, storyboardPath);

  const { width, height } = getImageDimensions(storyboardPath);
  log(`  storyboard output: ${width}x${height}`);

  return { storyboardPath, prompt, model: IMAGE_MODEL, dimensions: { width, height } };
}

async function step2Video(storyboardPath, runDir) {
  log('Step 2 — Video generation (1× I2V API, Seedance 2.0 flash first)');
  const finalPath = join(runDir, 'output_final.mp4');
  const videoPrompt = buildVideoPrompt();

  if (dryRun) {
    return {
      finalPath,
      videoPrompt,
      modelUsed: 'Seedance/seedance-2.0-fast-480p',
      dryRun: true,
      hasAudio: false,
      audioSource: 'dry-run',
      seedanceProbed: [],
    };
  }

  const panelImg = prepareImageDataUrl(storyboardPath, join(TMP_DIR, 'i2v-v3'));
  const { width, height } = getImageDimensions(storyboardPath);
  const imageSize = pickImageSize(width, height);
  log(`  storyboard ${width}x${height} → image_size ${imageSize}`);

  apiCalls.video += 1;
  const i2v = await submitI2VOnce({
    imageDataUrl: panelImg.dataUrl,
    prompt: videoPrompt,
    imageSize,
    pollOptions: {
      intervalMs: 10_000,
      maxAttempts: 90,
      onTick: (i, s) => log(`  I2V poll ${i}: ${s.status}`),
    },
  });
  const modelUsed = i2v.modelUsed;

  await downloadToFile(i2v.videoUrl, finalPath);

  const hasAudio = hasAudioTrack(finalPath);
  const durationSec = ffprobeDuration(finalPath);
  const isSeedance = /seedance/i.test(modelUsed || '');

  return {
    finalPath,
    videoPrompt,
    modelUsed,
    requestId: i2v.requestId,
    imageSize,
    durationSec,
    hasAudio,
    audioSource: hasAudio
      ? isSeedance
        ? 'seedance-model-generated'
        : 'model-generated'
      : 'none-silent-output',
    seedanceUsed: isSeedance,
    seedanceProbed: i2v.seedanceProbed,
    ffprobe: ffprobeStreams(finalPath),
  };
}

async function main() {
  const imagePath = join(SNOW_DIR, imageFile);
  if (!existsSync(imagePath)) throw new Error(`Missing image: ${imagePath}`);

  const runId = basename(imageFile).replace(/\.[^.]+$/, '');
  const runDir = join(OUT_DIR, runId);
  mkdirSync(runDir, { recursive: true });
  mkdirSync(TMP_DIR, { recursive: true });

  log(`Crew workflow v3 — 2 API calls: ${imageFile}${videoOnly ? ' (video-only)' : ''}`);

  const storyboardPath = join(runDir, 'storyboard.png');
  let storyboard;

  if (videoOnly) {
    if (!existsSync(storyboardPath)) throw new Error(`--video-only requires ${storyboardPath}`);
    storyboard = { storyboardPath, prompt: '(skipped)', model: IMAGE_MODEL, skipped: true };
  } else {
    const source = prepareImageDataUrl(imagePath, TMP_DIR);
    storyboard = await step1Storyboard(imagePath, source.dataUrl, runDir);
  }

  const video = await step2Video(storyboard.storyboardPath, runDir);

  const totalCalls = apiCalls.image + apiCalls.video;
  const manifest = {
    runId,
    image: imageFile,
    workflowVersion: 3,
    dryRun,
    videoOnly,
    imageSize: video.imageSize ?? null,
    apiCallCount: totalCalls,
    apiCalls: { ...apiCalls },
    models: {
      image: storyboard.model,
      video: video.modelUsed,
    },
    outputs: {
      storyboard: storyboard.storyboardPath,
      video: video.finalPath,
    },
    video: {
      durationSec: video.durationSec ?? null,
      hasAudio: video.hasAudio ?? false,
      audioSource: video.audioSource,
      seedanceUsed: video.seedanceUsed ?? false,
      requestId: video.requestId ?? null,
    },
    seedance: {
      requested: true,
      modelUsed: video.modelUsed,
      available: video.seedanceUsed ?? false,
      audioGenerated: video.hasAudio && video.seedanceUsed,
      probed: video.seedanceProbed ?? [],
      fallbackNote: video.seedanceUsed
        ? null
        : 'Seedance not available on SiliconFlow CN — fell back to Wan2.2-I2V',
    },
    acceptance: {
      status: dryRun ? 'dry-run' : video.hasAudio ? 'pending-human-review' : 'pending-human-review',
      notes: [
        'Only storyboard.png + output_final.mp4 + manifest.json in run folder.',
        'No local music.mp3 mux; audio from I2V model if supported.',
        `apiCallCount=${totalCalls} (target: 2)`,
      ],
    },
  };

  writeFileSync(join(runDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  pruneRunDir(runDir);

  console.log('\n=== SNOW CREW v3 SUMMARY ===');
  console.log(JSON.stringify(manifest, null, 2));

  if (!dryRun) {
    log(`API calls: image=${apiCalls.image}, video=${apiCalls.video}, total=${totalCalls}`);
    log(`Storyboard: ${storyboard.storyboardPath}`);
    log(`Video: ${video.finalPath} (${video.durationSec ?? '?'}s, audio=${video.hasAudio})`);
    const expectedCalls = videoOnly ? 1 : 2;
    if (totalCalls !== expectedCalls) {
      console.error(`[i2v-snow-v3] WARNING: expected exactly ${expectedCalls} API calls`);
      process.exit(1);
    }
  }
}

main().catch((err) => {
  console.error('[i2v-snow-v3] FATAL:', err.message);
  if (err.statusBody) console.error(JSON.stringify(err.statusBody, null, 2));
  if (err.body) console.error(JSON.stringify(err.body, null, 2));
  process.exit(1);
});
