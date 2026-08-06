#!/usr/bin/env node
/**
 * PROTOTYPE — Snow Scene crew v5 (3 API calls)
 *
 *   1. Gemini 2.5 Flash Vision → transition-concept.txt + end-scene-prompt.txt
 *   2. Seedream 5.0 Pro → end-scene.png (single snowy end frame)
 *   3. Seedance 2.0 Fast → output_final.mp4 (first=source, last=end-scene)
 *
 * Usage:
 *   node prototype/i2v-snow/run-v5.mjs --provider=runware --image=IMG20260626160103.jpg
 *   node prototype/i2v-snow/run-v5.mjs --dry-run
 *   node prototype/i2v-snow/run-v5.mjs --image-only
 *   node prototype/i2v-snow/run-v5.mjs --video-only
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, REPO_ROOT } from '../shared/load-env.mjs';
import { getImageDimensions, prepareImageDataUrl } from '../shared/image-utils.mjs';
import * as gemini from '../shared/gemini.mjs';
import * as runware from '../shared/runware.mjs';

loadEnv();

const args = process.argv.slice(2);
const provider = args.find((a) => a.startsWith('--provider='))?.split('=')[1] || 'runware';
if (provider !== 'runware') {
  throw new Error('v5 workflow currently supports --provider=runware only');
}

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const SNOW_DIR = resolve(REPO_ROOT, 'design/snow');
const OUT_DIR = resolve(__dirname, 'output');
const TMP_DIR = resolve(__dirname, '.tmp');

const dryRun = args.includes('--dry-run');
const imageOnly = args.includes('--image-only');
const videoOnly = args.includes('--video-only');
const imageFile =
  args.find((a) => a.startsWith('--image='))?.split('=')[1] || 'IMG20260626160103.jpg';

const KEEP_OUTPUTS = new Set([
  'transition-concept.txt',
  'end-scene-prompt.txt',
  'end-scene.png',
  'output_final.mp4',
  'manifest.json',
]);

const VISION_PROMPT = `Act as a creative video transition director. Analyze the attached image and create a concept for a smooth < 3-second transition that turns the scene snowy. The person's face only must stay exactly as in the reference photo, all others can change. The final frame should match the original photo's style and quality but snowy. Provide: (1) the transition concept, and (2) a prompt for image generation on end scene.`;

const END_SCENE_SIZE = '1024x1024';
const RUNWARE_MAX_PROMPT = 3000;
const VIDEO_MODEL = process.env.RUNWARE_MODEL_I2V || 'bytedance:seedance@2.0-fast';
const IMAGE_MODEL = process.env.RUNWARE_MODEL_SEEDREAM || 'bytedance:seedream@5.0-pro';
const VIDEO_DURATION_SEC = 4;
const VIDEO_RESOLUTION = '480p';

const apiCalls = { vision: 0, image: 0, video: 0 };

function log(...parts) {
  console.log('[i2v-snow-v5:runware]', ...parts);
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

function buildVideoPrompt(transitionConcept) {
  return `${transitionConcept}

Motion: smooth sub-3-second transition from the original scene into heavy snowfall. Gentle camera movement allowed. Preserve the main subject's facial identity exactly as in the first frame throughout. Natural snowfall accumulation, winter atmosphere, cinematic lighting. Single full-frame video only — no split screen, no text overlays.`;
}

function buildVideoNegativePrompt() {
  return (
    'face swap, different people, morphing faces, cartoon, anime, body shape change, ' +
    'split screen, dual panel, text overlay, watermark, blurry face, flicker, abrupt cuts'
  );
}

function buildEndSceneNegativePrompt() {
  return (
    'face swap, different people, different faces, morphing faces, cartoon, anime, ' +
    'dual panel, storyboard, split image, text overlay, watermark, deformed face'
  );
}

function verifyVideoFrames(videoPath, sourcePath, endScenePath, tmpDir) {
  const firstFrame = join(tmpDir, 'video-first.png');
  const lastFrame = join(tmpDir, 'video-last.png');
  execSync(`ffmpeg -y -i "${videoPath}" -frames:v 1 "${firstFrame}"`, { stdio: 'pipe' });
  execSync(`ffmpeg -y -sseof -0.1 -i "${videoPath}" -update 1 -frames:v 1 "${lastFrame}"`, {
    stdio: 'pipe',
  });
  const startPsnr = framePsnr(sourcePath, firstFrame);
  const endPsnr = framePsnr(endScenePath, lastFrame);
  return {
    startPsnr,
    endPsnr,
    firstFrame,
    lastFrame,
    pass: startPsnr != null && endPsnr != null && startPsnr > 15 && endPsnr > 12,
  };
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

async function step1GeminiVision(sourcePath, runDir) {
  log('Step 1 — Gemini vision (transition concept + end scene prompt)');
  const conceptPath = join(runDir, 'transition-concept.txt');
  const endPromptPath = join(runDir, 'end-scene-prompt.txt');

  if (dryRun) {
    return {
      conceptPath,
      endPromptPath,
      transitionConcept: '(dry-run transition concept)',
      endScenePrompt: '(dry-run end scene prompt)',
      model: gemini.resolveVisionModel(),
      dryRun: true,
    };
  }

  apiCalls.vision += 1;
  const vision = await gemini.visionChat({
    prompt: VISION_PROMPT,
    imagePath: sourcePath,
    onModelAttempt: (m) => log(`  gemini model: ${m}`),
  });
  const parsed = gemini.parseTransitionResponse(vision.text);

  writeFileSync(conceptPath, parsed.transitionConcept, 'utf8');
  writeFileSync(endPromptPath, parsed.endScenePrompt, 'utf8');
  log(`  parsed transition concept (${parsed.transitionConcept.length} chars)`);
  log(`  parsed end scene prompt (${parsed.endScenePrompt.length} chars)`);

  return {
    conceptPath,
    endPromptPath,
    transitionConcept: parsed.transitionConcept,
    endScenePrompt: parsed.endScenePrompt,
    model: vision.modelUsed,
    probed: vision.probed,
    rawText: parsed.rawText,
  };
}

function clampRunwarePrompt(text, max = RUNWARE_MAX_PROMPT) {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

async function step2EndScene(sourcePath, sourceDataUrl, endScenePrompt, runDir) {
  log('Step 2 — Seedream end scene (1× image API, single reference)');
  const endScenePath = join(runDir, 'end-scene.png');
  const rawPath = join(TMP_DIR, 'end-scene-raw.png');
  const negativePrompt = buildEndSceneNegativePrompt();
  const prompt = clampRunwarePrompt(
    `${endScenePrompt}\n\nLOCK facial identity of the main person exactly as in the reference photo. Photorealistic snowy end frame matching original style and quality. Single full image only — not a storyboard or dual panel.`,
  );

  if (dryRun) {
    return {
      endScenePath,
      prompt,
      negativePrompt,
      model: IMAGE_MODEL,
      dryRun: true,
    };
  }

  apiCalls.image += 1;
  const gen = await runware.generateEndScene({
    prompt: clampRunwarePrompt(`${prompt}\n\nAVOID: ${negativePrompt}`),
    imageDataUrl: sourceDataUrl,
    referenceImageDataUrls: [sourceDataUrl],
    imageSize: END_SCENE_SIZE,
    model: IMAGE_MODEL,
    onModelAttempt: (m) => log(`  image model: ${m}`),
  });

  await runware.downloadToFile(gen.url, rawPath);
  execSync(`magick "${rawPath}" -resize ${END_SCENE_SIZE}! "${endScenePath}"`, { stdio: 'pipe' });
  const { width, height } = getImageDimensions(endScenePath);
  log(`  end scene output: ${width}x${height} (model: ${gen.modelUsed})`);

  return {
    endScenePath,
    prompt,
    negativePrompt,
    model: gen.modelUsed,
    dimensions: { width, height },
    probed: gen.probed,
  };
}

async function step3Video(sourcePath, endScenePath, transitionConcept, runDir) {
  log('Step 3 — Seedance video (first=source, last=end-scene)');
  const finalPath = join(runDir, 'output_final.mp4');
  const videoPrompt = buildVideoPrompt(transitionConcept);
  const videoNegativePrompt = buildVideoNegativePrompt();

  if (dryRun) {
    return {
      finalPath,
      videoPrompt,
      videoNegativePrompt,
      modelUsed: VIDEO_MODEL,
      dryRun: true,
      verification: null,
    };
  }

  const startImg = prepareImageDataUrl(sourcePath, join(TMP_DIR, 'i2v-v5-start'));
  const endImg = prepareImageDataUrl(endScenePath, join(TMP_DIR, 'i2v-v5-end'));
  log(
    `  frameImages: first=source (${startImg.width}x${startImg.height}), ` +
      `last=end-scene (${endImg.width}x${endImg.height}), resolution ${VIDEO_RESOLUTION}`,
  );

  apiCalls.video += 1;
  const submit = await runware.submitI2V({
    imageDataUrl: startImg.dataUrl,
    endImageDataUrl: endImg.dataUrl,
    prompt: `${videoPrompt}\n\nAVOID: ${videoNegativePrompt}`,
    model: VIDEO_MODEL,
    duration: VIDEO_DURATION_SEC,
    resolution: VIDEO_RESOLUTION,
    imageSize: END_SCENE_SIZE,
  });
  const done = await runware.pollVideo(submit.requestId, {
    intervalMs: 10_000,
    maxAttempts: 90,
    onTick: (i, s) => log(`  I2V poll ${i}: ${s.status}`),
  });
  const videoUrl = done.results?.videos?.[0]?.url;
  if (!videoUrl) throw new Error('No video URL in Runware response');

  await runware.downloadToFile(videoUrl, finalPath);
  const durationSec = ffprobeDuration(finalPath);
  const verification = verifyVideoFrames(finalPath, sourcePath, endScenePath, TMP_DIR);
  log(
    `  frame verify: source vs first PSNR=${verification.startPsnr?.toFixed(1) ?? '?'}, ` +
      `end-scene vs last PSNR=${verification.endPsnr?.toFixed(1) ?? '?'}, pass=${verification.pass}`,
  );

  return {
    finalPath,
    videoPrompt,
    videoNegativePrompt,
    modelUsed: submit.model,
    requestId: submit.requestId,
    apiPayload: submit.apiPayload,
    frameImages: submit.frameImages,
    referenceImages: submit.referenceImages,
    durationSec,
    verification,
    ffprobe: ffprobeStreams(finalPath),
  };
}

async function main() {
  const imagePath = join(SNOW_DIR, imageFile);
  if (!existsSync(imagePath)) throw new Error(`Missing image: ${imagePath}`);

  const runId = `${basename(imageFile).replace(/\.[^.]+$/, '')}-v5`;
  const runDir = join(OUT_DIR, runId);
  mkdirSync(runDir, { recursive: true });
  mkdirSync(TMP_DIR, { recursive: true });

  log(`Crew workflow v5 — 3 API calls: ${imageFile}`);

  let vision;
  let endScene;
  let video;

  if (videoOnly) {
    const conceptPath = join(runDir, 'transition-concept.txt');
    const endPromptPath = join(runDir, 'end-scene-prompt.txt');
    const endScenePath = join(runDir, 'end-scene.png');
    if (!existsSync(conceptPath) || !existsSync(endPromptPath) || !existsSync(endScenePath)) {
      throw new Error('--video-only requires transition-concept.txt, end-scene-prompt.txt, end-scene.png');
    }
    vision = {
      conceptPath,
      endPromptPath,
      transitionConcept: readFileSync(conceptPath, 'utf8'),
      endScenePrompt: readFileSync(endPromptPath, 'utf8'),
      model: '(skipped)',
      skipped: true,
    };
    endScene = { endScenePath, model: '(skipped)', skipped: true };
    video = await step3Video(imagePath, endScene.endScenePath, vision.transitionConcept, runDir);
  } else {
    vision = await step1GeminiVision(imagePath, runDir);
    if (imageOnly) {
      const source = prepareImageDataUrl(imagePath, TMP_DIR);
      endScene = await step2EndScene(imagePath, source.dataUrl, vision.endScenePrompt, runDir);
      video = {
        finalPath: join(runDir, 'output_final.mp4'),
        modelUsed: VIDEO_MODEL,
        skipped: true,
        dryRun,
      };
    } else {
      const source = prepareImageDataUrl(imagePath, TMP_DIR);
      endScene = await step2EndScene(imagePath, source.dataUrl, vision.endScenePrompt, runDir);
      video = await step3Video(imagePath, endScene.endScenePath, vision.transitionConcept, runDir);
    }
  }

  const totalCalls = apiCalls.vision + apiCalls.image + apiCalls.video;
  const manifest = {
    runId,
    sourceImage: imageFile,
    provider,
    apiBase: runware.getApiBase(),
    workflowVersion: 5,
    dryRun,
    imageOnly,
    videoOnly,
    apiCallCount: totalCalls,
    apiCalls: { ...apiCalls },
    models: {
      visionModel: vision.model,
      imageModel: endScene.model,
      videoModel: video.modelUsed,
    },
    steps: {
      vision: {
        model: vision.model,
        outputs: {
          transitionConcept: vision.conceptPath,
          endScenePrompt: vision.endPromptPath,
        },
        probed: vision.probed ?? null,
        skipped: vision.skipped ?? false,
      },
      endScene: {
        model: endScene.model,
        imageSize: END_SCENE_SIZE,
        output: endScene.endScenePath,
        dimensions: endScene.dimensions ?? null,
        probed: endScene.probed ?? null,
        skipped: endScene.skipped ?? false,
      },
      video: {
        model: video.modelUsed,
        durationSec: video.durationSec ?? null,
        resolution: VIDEO_RESOLUTION,
        frameImages: video.frameImages ?? { first: 'source', last: 'end-scene' },
        referenceImages: video.referenceImages ?? false,
        apiPayload: video.apiPayload ?? null,
        ffprobe: video.ffprobe ?? null,
        output: video.finalPath,
        requestId: video.requestId ?? null,
        verification: video.verification
          ? {
              sourceVsFirstPsnr: video.verification.startPsnr,
              endSceneVsLastPsnr: video.verification.endPsnr,
              pass: video.verification.pass,
            }
          : null,
        skipped: video.skipped ?? false,
      },
    },
    prompts: {
      vision: VISION_PROMPT,
      endScene: endScene.prompt ?? null,
      endSceneNegative: endScene.negativePrompt ?? null,
      video: video.videoPrompt ?? null,
      videoNegative: video.videoNegativePrompt ?? null,
    },
    outputs: {
      transitionConcept: vision.conceptPath,
      endScenePrompt: vision.endPromptPath,
      endScene: endScene.endScenePath,
      video: video.finalPath,
    },
    acceptance: {
      status: dryRun ? 'dry-run' : 'pending-human-review',
      notes: [
        '3 API calls: Gemini vision + Seedream end scene + Seedance video.',
        'Compare: source photo vs end-scene.png vs video first/last frames.',
        `apiCallCount=${totalCalls} (target: 3)`,
      ],
    },
  };

  writeFileSync(join(runDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  pruneRunDir(runDir);

  console.log('\n=== SNOW CREW v5 SUMMARY ===');
  console.log(JSON.stringify(manifest, null, 2));

  if (!dryRun) {
    log(
      `API calls: vision=${apiCalls.vision}, image=${apiCalls.image}, video=${apiCalls.video}, total=${totalCalls}`,
    );
    if (!video.skipped) {
      log(`Video: ${video.finalPath} (${video.durationSec ?? '?'}s)`);
      const dur = video.durationSec;
      if (dur != null && (dur < 2.5 || dur > 6)) {
        console.error(`[i2v-snow-v5] WARNING: video duration ${dur}s outside ~3-5s range`);
      }
    }
    const expectedCalls = videoOnly ? 1 : imageOnly ? 2 : 3;
    if (totalCalls !== expectedCalls) {
      console.error(`[i2v-snow-v5] WARNING: expected exactly ${expectedCalls} API calls`);
      process.exit(1);
    }
  }
}

main().catch((err) => {
  console.error('[i2v-snow-v5] FATAL:', err.message);
  if (err.statusBody) console.error(JSON.stringify(err.statusBody, null, 2));
  if (err.body) console.error(JSON.stringify(err.body, null, 2));
  process.exit(1);
});
