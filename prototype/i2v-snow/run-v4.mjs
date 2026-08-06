#!/usr/bin/env node
/**
 * PROTOTYPE — Snow Scene crew v4 (2 API calls only)
 *
 *   1. Seedream 5.0 Pro (or Qwen/Qwen-Image I2I fallback) → dual-panel storyboard.png
 *   2. I2V from START panel crop → output_final.mp4 (Seedance 2.0 flash; Wan2.2 fallback)
 *
 * Usage:
 *   node prototype/i2v-snow/run-v4.mjs
 *   node prototype/i2v-snow/run-v4.mjs --image=IMG20260717181426.jpg
 *   node prototype/i2v-snow/run-v4.mjs --video-only
 *   node prototype/i2v-snow/run-v4.mjs --dry-run
 *   node prototype/i2v-snow/run-v4.mjs --provider=runware
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, REPO_ROOT } from '../shared/load-env.mjs';
import { getImageDimensions, prepareImageDataUrl } from '../shared/image-utils.mjs';
import * as siliconflow from '../shared/siliconflow.mjs';
import * as runware from '../shared/runware.mjs';

loadEnv();

const args = process.argv.slice(2);
const provider =
  args.find((a) => a.startsWith('--provider='))?.split('=')[1] || 'siliconflow';
const api =
  provider === 'runware'
    ? runware
    : siliconflow;

const {
  downloadToFile,
  generateStoryboardSeedream,
  pickImageSize,
  pollVideo,
  resolveI2VFallbackModel,
  submitI2V,
} = api;

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const SNOW_DIR = resolve(REPO_ROOT, 'design/snow');
const OUT_DIR = resolve(__dirname, 'output');
const TMP_DIR = resolve(__dirname, '.tmp');

const dryRun = args.includes('--dry-run');
const videoOnly = args.includes('--video-only');
const imageFile =
  args.find((a) => a.startsWith('--image='))?.split('=')[1] || 'IMG20260621135651.jpg';

const KEEP_OUTPUTS = new Set(['storyboard.png', 'output_final.mp4', 'manifest.json']);

/** I2V candidates per provider. */
function resolveV4I2VCandidates() {
  if (provider === 'runware') {
    return api.resolveSnowI2VModelCandidates?.() || [
      process.env.RUNWARE_MODEL_I2V,
      'bytedance:seedance@2.0',
      'bytedance:seedance@1.5-pro',
      'klingai:kling-video@3-standard',
      'klingai:kling-video@3.0-turbo',
      'bytedance:seedance@2.0-fast',
    ].filter(Boolean);
  }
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

const STORYBOARD_SIZE = '1280x720';
const STORYBOARD_GEN_SIZE = '1664x928'; // Qwen-Image 16:9; resized to STORYBOARD_SIZE after gen
const [STORYBOARD_W, STORYBOARD_H] = STORYBOARD_SIZE.split('x').map(Number);

const apiCalls = { image: 0, video: 0 };

function log(...parts) {
  console.log(`[i2v-snow-v4:${provider}]`, ...parts);
}

function defaultImageModel() {
  return provider === 'runware'
    ? process.env.RUNWARE_MODEL_SEEDREAM || 'bytedance:seedream@5.0-pro'
    : 'Seedream/Seedream-5.0-Pro';
}

function defaultVideoModel() {
  return provider === 'runware'
    ? process.env.RUNWARE_MODEL_I2V || 'bytedance:seedance@2.0'
    : 'Seedance/seedance-2.0-fast-480p';
}

/** Runware video resolution preset — 720p avoids square panel-crop compression. */
function resolveRunwareVideoResolution() {
  return '720p';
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
  return `Create ONE dual-panel winter snow storyboard image, landscape 16:9.

Photorealistic edit of EXACT reference photo "${imageFile}". LOCK facial identity: same eyes, nose, mouth, skin tone, hair, age for every person. Do NOT morph, swap, or reinterpret any face.

Reference weight: treat the input photo as the ground truth — match faces, bodies, poses, clothing, and camera angle as closely as possible.

Layout (single merged image):
- LEFT half: label "START" at top. START = reference photo + snowfall and winter atmosphere ONLY. Same people, faces, bodies, poses, outfits — no identity drift.
- RIGHT half: label "END" at top. END = same locked faces and identities as reference and START. Warm emotional reaction to snow (look up, smile, wonder). Subtle gentle push-in feeling. Preserve every facial detail from input.
- Cream/beige border and clear vertical divider between panels.
- Bottom center motion text: "5s L→R: snowfall START→END, preserve faces"

Transform tropical/summer into magical winter snow. ONE merged dual-panel storyboard only — not two separate images.`;
}

function buildStoryboardNegativePrompt() {
  return (
    'face swap, different people, different faces, morphing faces, cartoon, anime, ' +
    'body shape change, altered proportions, wrong identity, deformed face, ' +
    'extra limbs, duplicate people, blurry face, plastic skin, watermark, text overlay'
  );
}

function buildEndStateDescription() {
  return (
    'Same exact people and facial features as START. Warm emotional reaction to snow — ' +
    'looking up at falling snowflakes, smiling with wonder, brushing snow from hair or shoulders. ' +
    'Subtle gentle camera push-in toward subjects. Ongoing gentle snowfall. ' +
    'Preserve all face details, body proportions, clothing, and identities throughout.'
  );
}

function buildVideoPrompt(endStateDescription) {
  return `Strict identity preservation. Face must match first frame exactly throughout. Interpolate pose and expression only — do NOT change facial features, skin tone, hair, or age.

Interpolate smoothly from the FIRST frame to the LAST frame over ~5 seconds.
The first frame is the START panel; the last frame is the END panel from the storyboard.
Preserve identity, exact facial features, and body proportions throughout the entire video.
Do NOT show both panels side-by-side. Do NOT recreate or reimagine — INTERPOLATE between the two guided frames.
Motion: gentle snowfall throughout, natural transition from calm START to warm emotional END state:
${endStateDescription}
No text overlays, watermarks, or split-screen. Single full-frame cinematic video only.`;
}

function buildVideoNegativePrompt() {
  return (
    'face swap, different people, morphing faces, cartoon, body shape change, ' +
    'split screen, dual panel, text overlay, watermark, blurry face, flicker, abrupt cuts'
  );
}

/** Crop LEFT (START) and RIGHT (END) panels from dual-panel storyboard. */
function cropStoryboardPanels(storyboardPath, tmpDir) {
  mkdirSync(tmpDir, { recursive: true });
  const { width, height } = getImageDimensions(storyboardPath);
  const halfW = Math.floor(width / 2);
  const startCrop = join(tmpDir, 'start-crop.png');
  const endCrop = join(tmpDir, 'end-crop.png');

  execSync(
    `magick "${storyboardPath}" -crop ${halfW}x${height}+0+0 +repage "${startCrop}"`,
    { stdio: 'pipe' },
  );
  execSync(
    `magick "${storyboardPath}" -crop ${halfW}x${height}+${halfW}+0 +repage "${endCrop}"`,
    { stdio: 'pipe' },
  );

  return { startCrop, endCrop, panelWidth: halfW, panelHeight: height, storyboardWidth: width };
}

function resizeImage(src, dest, size) {
  execSync(`magick "${src}" -resize ${size}! "${dest}"`, { stdio: 'pipe' });
}

/** PSNR between two images (scaled to 512×512) — higher = more similar. */
function framePsnr(refPath, cmpPath) {
  try {
    const out = execSync(
      `ffmpeg -i "${refPath}" -i "${cmpPath}" -lavfi "[0:v]scale=512:512[ref];[1:v]scale=512:512[cmp];[ref][cmp]psnr" -f null - 2>&1`,
      { encoding: 'utf8' },
    );
    const m = out.match(/average:([\d.]+)/);
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

function verifyVideoFrames(videoPath, startCrop, endCrop, tmpDir) {
  const firstFrame = join(tmpDir, 'video-first.png');
  const lastFrame = join(tmpDir, 'video-last.png');
  execSync(`ffmpeg -y -i "${videoPath}" -frames:v 1 "${firstFrame}"`, { stdio: 'pipe' });
  execSync(`ffmpeg -y -sseof -0.1 -i "${videoPath}" -update 1 -frames:v 1 "${lastFrame}"`, {
    stdio: 'pipe',
  });
  const startPsnr = framePsnr(startCrop, firstFrame);
  const endPsnr = framePsnr(endCrop, lastFrame);
  return {
    startPsnr,
    endPsnr,
    firstFrame,
    lastFrame,
    pass:
      startPsnr != null &&
      endPsnr != null &&
      startPsnr > 18 &&
      endPsnr > 15,
  };
}

async function submitI2VOnce({
  imageDataUrl,
  endImageDataUrl,
  referenceImageDataUrls,
  prompt,
  negativePrompt,
  imageSize,
  videoResolution,
  pollOptions,
}) {
  const candidates = resolveV4I2VCandidates();
  let lastErr;
  let seedanceProbed = [];

  for (const model of candidates) {
    const isSeedance = /seedance/i.test(model);
    const isKling = /kling/i.test(model);
    try {
      log(
        `  I2V submit: ${model}${endImageDataUrl ? ' (START+END frameImages)' : ''}` +
          `${referenceImageDataUrls?.length ? ` + ${referenceImageDataUrls.length} ref` : ''}`,
      );
      const submit = await submitI2V({
        imageDataUrl,
        endImageDataUrl,
        referenceImageDataUrls,
        prompt,
        negativePrompt,
        imageSize,
        resolution: videoResolution,
        model,
      });
      const done = await pollVideo(submit.requestId, pollOptions);
      const videoUrl = done.results?.videos?.[0]?.url;
      if (!videoUrl) throw new Error('No video URL in Succeed response');
      return { videoUrl, requestId: submit.requestId, modelUsed: model, seedanceProbed };
    } catch (err) {
      lastErr = err;
      const probeEntry = { model, status: 'failed', error: err.message, code: err.code };
      if (err.code === 20012 || /does not exist|not found|invalid model/i.test(err.message || '')) {
        probeEntry.status = 'not_available';
        if (isSeedance || isKling) seedanceProbed.push(probeEntry);
        continue;
      }
      if (isSeedance || isKling) seedanceProbed.push(probeEntry);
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

async function step1Storyboard(sourcePath, sourceDataUrl, runDir) {
  log('Step 1 — Seedream storyboard (1× image API, single reference)');
  const storyboardPath = join(runDir, 'storyboard.png');
  const rawPath = join(TMP_DIR, 'storyboard-raw.png');
  const prompt = buildStoryboardPrompt(imageFile);
  const negativePrompt = buildStoryboardNegativePrompt();

  if (dryRun) {
    return {
      storyboardPath,
      prompt,
      negativePrompt,
      model: defaultImageModel(),
      dryRun: true,
      seedreamUsed: true,
      probed: [],
    };
  }

  apiCalls.image += 1;
  const gen = await generateStoryboardSeedream({
    prompt: `${prompt}\n\nAVOID: ${negativePrompt}`,
    imageDataUrl: sourceDataUrl,
    referenceImageDataUrls: [sourceDataUrl, sourceDataUrl],
    imageSize: STORYBOARD_GEN_SIZE,
    onModelAttempt: (m) => log(`  image model: ${m}`),
  });

  await downloadToFile(gen.url, rawPath);
  resizeImage(rawPath, storyboardPath, STORYBOARD_SIZE);

  const { width, height } = getImageDimensions(storyboardPath);
  log(`  storyboard output: ${width}x${height} (model: ${gen.modelUsed})`);

  return {
    storyboardPath,
    prompt,
    negativePrompt,
    model: gen.modelUsed,
    seedreamUsed: gen.seedreamUsed,
    probed: gen.probed,
    dimensions: { width, height },
    faceControl: {
      referenceImages: 2,
      referenceWeightNote: 'duplicate source photo in inputs.referenceImages (Runware has no strength param)',
    },
  };
}

/** PSNR: source photo vs START panel crop (identity preservation check). */
function verifyStoryboardIdentity(sourcePath, startCrop) {
  const sourceScaled = join(TMP_DIR, 'source-scaled.png');
  execSync(`magick "${sourcePath}" -resize 512x512! "${sourceScaled}"`, { stdio: 'pipe' });
  const sourceVsStartPsnr = framePsnr(sourceScaled, startCrop);
  return { sourceVsStartPsnr };
}

async function step2Video(storyboardPath, runDir, sourcePath) {
  log('Step 2 — Video from START+END panel crops (1× I2V API)');
  const finalPath = join(runDir, 'output_final.mp4');
  const endStateDescription = buildEndStateDescription();
  const videoPrompt = buildVideoPrompt(endStateDescription);
  const videoNegativePrompt = buildVideoNegativePrompt();
  const cropStrategy = 'start-end-panel-crops';

  if (dryRun) {
    return {
      finalPath,
      videoPrompt,
      videoNegativePrompt,
      endStateDescription,
      cropStrategy,
      crops: null,
      modelUsed: defaultVideoModel(),
      dryRun: true,
      hasAudio: false,
      audioSource: 'dry-run',
      seedanceProbed: [],
      verification: null,
      storyboardVerification: null,
    };
  }

  if (!existsSync(storyboardPath)) {
    throw new Error(`Missing storyboard: ${storyboardPath}`);
  }

  const crops = cropStoryboardPanels(storyboardPath, TMP_DIR);
  const storyboardVerification = verifyStoryboardIdentity(sourcePath, crops.startCrop);
  log(
    `  storyboard identity: source vs START PSNR=${storyboardVerification.sourceVsStartPsnr?.toFixed(1) ?? '?'}`,
  );
  log(`  crops: START ${crops.startCrop}, END ${crops.endCrop} (${crops.panelWidth}x${crops.panelHeight})`);

  const startImg = prepareImageDataUrl(crops.startCrop, join(TMP_DIR, 'i2v-v4-start'));
  const endImg = prepareImageDataUrl(crops.endCrop, join(TMP_DIR, 'i2v-v4-end'));
  const sourceRef = prepareImageDataUrl(sourcePath, join(TMP_DIR, 'i2v-v4-source-ref'));
  const imageSize =
    provider === 'runware'
      ? '1280x720'
      : pickImageSize(crops.panelWidth, crops.panelHeight);
  const videoResolution = provider === 'runware' ? resolveRunwareVideoResolution() : null;
  log(
    `  frameImages: first=START crop, last=END crop → image_size ${imageSize}` +
      `${videoResolution ? `, resolution ${videoResolution}` : ''}`,
  );
  log(
    `  referenceImages: ${provider === 'runware' ? 'skipped (Seedance 2.0 + dual frameImages conflict)' : 'none'}`,
  );

  apiCalls.video += 1;
  const i2v = await submitI2VOnce({
    imageDataUrl: startImg.dataUrl,
    endImageDataUrl: endImg.dataUrl,
    referenceImageDataUrls: provider === 'runware' ? [sourceRef.dataUrl] : undefined,
    prompt: `${videoPrompt}\n\nAVOID: ${videoNegativePrompt}`,
    imageSize,
    videoResolution,
    pollOptions: {
      intervalMs: 10_000,
      maxAttempts: 90,
      onTick: (i, s) => log(`  I2V poll ${i}: ${s.status}`),
    },
  });

  await downloadToFile(i2v.videoUrl, finalPath);

  const hasAudio = hasAudioTrack(finalPath);
  const durationSec = ffprobeDuration(finalPath);
  const isSeedance = /seedance/i.test(i2v.modelUsed || '');
  const verification = verifyVideoFrames(finalPath, crops.startCrop, crops.endCrop, TMP_DIR);

  log(
    `  frame verify: start PSNR=${verification.startPsnr?.toFixed(1) ?? '?'}, ` +
      `end PSNR=${verification.endPsnr?.toFixed(1) ?? '?'}, pass=${verification.pass}`,
  );

  return {
    finalPath,
    videoPrompt,
    videoNegativePrompt,
    endStateDescription,
    cropStrategy,
    crops,
    modelUsed: i2v.modelUsed,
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
    verification,
    storyboardVerification,
    faceControl: {
      frameImages: 'first=START, last=END',
      referenceImages: provider === 'runware' ? 1 : 0,
      videoResolution: videoResolution ?? imageSize,
      cameraFixed: provider === 'runware' && /seedance/i.test(i2v.modelUsed || ''),
      modelCandidates: resolveV4I2VCandidates(),
    },
  };
}

async function main() {
  const imagePath = join(SNOW_DIR, imageFile);
  if (!existsSync(imagePath)) throw new Error(`Missing image: ${imagePath}`);

  const runId = basename(imageFile).replace(/\.[^.]+$/, '');
  const runDir = join(OUT_DIR, runId);
  mkdirSync(runDir, { recursive: true });
  mkdirSync(TMP_DIR, { recursive: true });

  log(`Crew workflow v4 — provider=${provider}, 2 API calls: ${imageFile}${videoOnly ? ' (video-only)' : ''}`);

  const storyboardPath = join(runDir, 'storyboard.png');
  let storyboard;

  if (videoOnly) {
    if (!existsSync(storyboardPath)) throw new Error(`--video-only requires ${storyboardPath}`);
    storyboard = { storyboardPath, prompt: '(skipped)', negativePrompt: '(skipped)', model: '(skipped)', skipped: true };
  } else {
    const source = prepareImageDataUrl(imagePath, TMP_DIR);
    storyboard = await step1Storyboard(imagePath, source.dataUrl, runDir);
  }

  const video = await step2Video(storyboard.storyboardPath, runDir, imagePath);

  const totalCalls = apiCalls.image + apiCalls.video;
  const manifest = {
    runId,
    sourceImage: imageFile,
    provider,
    apiBase: provider === 'runware' ? runware.getApiBase() : siliconflow.getApiBase(),
    workflowVersion: 4,
    dryRun,
    videoOnly,
    imageSize: video.imageSize ?? null,
    apiCallCount: totalCalls,
    apiCalls: { ...apiCalls },
    models: {
      imageModel: storyboard.model,
      videoModel: video.modelUsed,
      videoModelCandidates: provider === 'runware' ? resolveV4I2VCandidates() : undefined,
      runwareFrameModels: provider === 'runware' ? runware.RUNWARE_I2V_FRAME_MODELS : undefined,
    },
    faceControl: {
      storyboard: storyboard.faceControl ?? null,
      video: video.faceControl ?? null,
    },
    prompts: {
      storyboard: storyboard.prompt,
      storyboardNegative: storyboard.negativePrompt ?? null,
      video: video.videoPrompt,
      videoNegative: video.videoNegativePrompt ?? null,
      endStateDescription: video.endStateDescription,
    },
    cropStrategy: {
      method: video.cropStrategy,
      i2vInput: 'inputs.frameImages: first=START crop, last=END crop',
      note: 'START and END panel crops sent as guided first/last frames; video interpolates between them',
    },
    imageGeneration: {
      seedreamRequested: true,
      seedreamUsed: storyboard.seedreamUsed ?? false,
      probed: storyboard.probed ?? [],
      dimensions: storyboard.dimensions ?? null,
      identityVerification: video.storyboardVerification
        ? { sourceVsStartPsnr: video.storyboardVerification.sourceVsStartPsnr }
        : null,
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
      resolution: video.faceControl?.videoResolution ?? video.imageSize ?? null,
      verification: video.verification
        ? {
            startPsnr: video.verification.startPsnr,
            endPsnr: video.verification.endPsnr,
            pass: video.verification.pass,
          }
        : null,
    },
    seedance: {
      requested: true,
      modelUsed: video.modelUsed,
      available: video.seedanceUsed ?? false,
      audioGenerated: video.hasAudio && video.seedanceUsed,
      probed: video.seedanceProbed ?? [],
      fallbackNote: video.seedanceUsed
        ? null
        : provider === 'runware'
          ? 'Seedance fast unavailable on Runware — fell back to seedance@2.0'
          : 'Seedance not available on SiliconFlow CN — fell back to Wan2.2-I2V',
    },
    acceptance: {
      status: dryRun ? 'dry-run' : 'pending-human-review',
      baselineRunId: 'IMG20260621135651',
      notes: [
        'Only storyboard.png + output_final.mp4 + manifest.json in run folder.',
        'I2V input = START+END panel crops via inputs.frameImages (first/last).',
        'Runware: source photo also sent as inputs.referenceImages for identity anchor.',
        'Video model priority: seedance@2.0 → 1.5-pro → Kling → fast fallback.',
        'Storyboard prompts emphasize LOCK facial identity; negative prompts block face swap/morphing.',
        'Compare: source photo vs START panel vs video first frame for identity alignment.',
        `apiCallCount=${totalCalls} (target: 2)`,
      ],
    },
  };

  writeFileSync(join(runDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  pruneRunDir(runDir);

  console.log('\n=== SNOW CREW v4 SUMMARY ===');
  console.log(JSON.stringify(manifest, null, 2));

  if (!dryRun) {
    log(`API calls: image=${apiCalls.image}, video=${apiCalls.video}, total=${totalCalls}`);
    log(`Storyboard: ${storyboard.storyboardPath}`);
    log(`Video: ${video.finalPath} (${video.durationSec ?? '?'}s, audio=${video.hasAudio})`);
    const expectedCalls = videoOnly ? 1 : 2;
    if (totalCalls !== expectedCalls) {
      console.error(`[i2v-snow-v4] WARNING: expected exactly ${expectedCalls} API calls`);
      process.exit(1);
    }
  }
}

main().catch((err) => {
  console.error('[i2v-snow-v4] FATAL:', err.message);
  if (err.statusBody) console.error(JSON.stringify(err.statusBody, null, 2));
  if (err.body) console.error(JSON.stringify(err.body, null, 2));
  process.exit(1);
});
