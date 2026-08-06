#!/usr/bin/env node
/**
 * PROTOTYPE — Snow Scene crew workflow (single image → storyboard panel → QA → I2V → final MP4)
 *
 * Usage:
 *   node prototype/i2v-snow/run.mjs
 *   node prototype/i2v-snow/run.mjs --image=IMG20260717181426.jpg
 *   node prototype/i2v-snow/run.mjs --dry-run
 *   node prototype/i2v-snow/run.mjs --debug   # keep intermediate video before mux
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, REPO_ROOT } from '../shared/load-env.mjs';
import { prepareImageDataUrl } from '../shared/image-utils.mjs';
import {
  chatCompletion,
  downloadToFile,
  editImage,
  pickImageSize,
  resolveSnowI2VModelCandidates,
  submitI2VWithRetry,
  visionAnalyze,
} from '../shared/siliconflow.mjs';

loadEnv();

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const SNOW_DIR = resolve(REPO_ROOT, 'design/snow');
const MUSIC = resolve(SNOW_DIR, 'music.mp3');
const OUT_DIR = resolve(__dirname, 'output');
const TMP_DIR = resolve(__dirname, '.tmp');
const ROLE_BASE = readFileSync(resolve(__dirname, 'role-prompt.txt'), 'utf8').trim();

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const debug = args.includes('--debug');
const imageFile =
  args.find((a) => a.startsWith('--image='))?.split('=')[1] ||
  'IMG_20260717_192037.jpg';

const TEXT_MODEL =
  process.env.SILICONFLOW_MODEL_TEXT_TO_TEXT || 'deepseek-ai/DeepSeek-V4-Flash';

function log(...parts) {
  console.log('[i2v-snow]', ...parts);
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

function hasAudioTrack(path) {
  try {
    return execSync(
      `ffprobe -v error -select_streams a -show_entries stream=codec_type -of csv=p=0 "${path}"`,
      { encoding: 'utf8' },
    )
      .trim()
      .includes('audio');
  } catch {
    return false;
  }
}

/** Mux music directly — no intermediate silent/raw copies unless --debug */
function muxFinalVideo(mutedPath, finalPath) {
  execSync(
    `ffmpeg -y -i "${mutedPath}" -i "${MUSIC}" -t 5 -c:v copy -c:a aac -shortest "${finalPath}"`,
    { stdio: 'pipe' },
  );
  return {
    finalPath,
    muxOk: hasAudioTrack(finalPath),
    durationSec: ffprobeDuration(finalPath),
  };
}

function stripAudioInPlace(srcPath) {
  const tmp = srcPath.replace(/\.mp4$/, '.mute-tmp.mp4');
  execSync(`ffmpeg -y -i "${srcPath}" -an -c:v copy "${tmp}"`, { stdio: 'pipe' });
  execSync(`mv "${tmp}" "${srcPath}"`, { stdio: 'pipe' });
}

function mergeStoryboardPanels(startPath, endPath, destPath) {
  try {
    execSync(
      `ffmpeg -y -i "${startPath}" -i "${endPath}" -filter_complex "[0:v][1:v]scale2ref[lv][rv];[lv][rv]hstack,pad=iw+40:ih+80:20:40:color=0xF5F0E8" -frames:v 1 "${destPath}"`,
      { stdio: 'pipe' },
    );
    return existsSync(destPath);
  } catch {
    return false;
  }
}

const STORYBOARD_FONT =
  process.env.STORYBOARD_FONT || '/System/Library/Fonts/Supplemental/Arial.ttf';

/** Burn START/END labels + short animation direction into storyboard panel (ImageMagick). */
function annotateStoryboard(panelPath, { startCaption, endCaption, animDirection }, destPath) {
  const start = (startCaption || 'START').replace(/'/g, "'\\''");
  const end = (endCaption || 'END').replace(/'/g, "'\\''");
  const dir = (animDirection || 'Snow falls; animate left→right').slice(0, 120).replace(/'/g, "'\\''");
  try {
    execSync(
      `magick "${panelPath}" -font "${STORYBOARD_FONT}" -pointsize 22 -fill '#333333' ` +
        `-annotate +30+12 '${start}' ` +
        `-annotate +50%+12 '${end}' ` +
        `-gravity South -pointsize 14 -fill '#666666' -annotate +0+12 '${dir}' ` +
        `"${destPath}"`,
      { stdio: 'pipe' },
    );
    return existsSync(destPath);
  } catch {
    return false;
  }
}

function extractLastFrame(videoPath, destPath) {
  execSync(`ffmpeg -y -i "${videoPath}" -vf reverse -frames:v 1 "${destPath}"`, {
    stdio: 'pipe',
  });
  return existsSync(destPath) ? destPath : null;
}

/** PSNR between two PNGs (scaled to common size) — higher = more similar. */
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

const VISION_PROMPT = `Analyze this photograph for a snow-scene video generation pipeline.
Return ONLY valid JSON (no markdown fences) with this schema:
{
  "environment": { "indoor_outdoor": "indoor|outdoor|mixed", "scene_elements": ["..."], "location_hint": "..." },
  "people": { "present": true|false, "count": 0, "poses": ["..."], "face_visible": true|false },
  "lighting": { "time_of_day": "...", "mood": "...", "direction": "..." },
  "season_clues": ["..."],
  "snow_already_present": true|false,
  "composition": { "subject": "...", "camera_angle": "...", "usable_for_i2v": true|false }
}`;

async function step1VisionRead(imageDataUrl, runDir) {
  log('Step 1 — Vision Read');
  if (dryRun) {
    const mock = {
      environment: { indoor_outdoor: 'outdoor', scene_elements: ['pool', 'beach'], location_hint: 'resort' },
      people: { present: true, count: 1, poses: ['standing'], face_visible: true },
      lighting: { time_of_day: 'day', mood: 'bright', direction: 'soft' },
      season_clues: ['tropical', 'summer'],
      snow_already_present: false,
      composition: { subject: 'person near water', camera_angle: 'medium', usable_for_i2v: true },
    };
    writeFileSync(join(runDir, 'vision.json'), JSON.stringify(mock, null, 2));
    return mock;
  }

  const { raw, model } = await visionAnalyze({ imageDataUrl, prompt: VISION_PROMPT });
  let parsed;
  try {
    const jsonStr = raw.replace(/```json\n?|\n?```/g, '').trim();
    parsed = JSON.parse(jsonStr);
  } catch {
    parsed = { raw_analysis: raw, parse_error: true };
  }
  parsed._vision_model = model;
  writeFileSync(join(runDir, 'vision.json'), JSON.stringify(parsed, null, 2));
  return parsed;
}

async function generateStoryboardPrompts(vision, imageFile) {
  if (dryRun) {
    return {
      start_prompt:
        'Add gentle snowfall to the scene while preserving face and composition. Winter atmosphere.',
      end_prompt:
        'Same person reacts to snow: slight smile, looking up. Face unchanged.',
    };
  }
  const prompt = await chatCompletion({
    model: TEXT_MODEL,
    messages: [
      {
        role: 'system',
        content: `You write image-edit prompts for a 2-frame snow storyboard (left START / right END).
Output ONLY JSON: {"start_prompt":"...","end_prompt":"..."}
Rules: preserve face identity, keep composition, add realistic snow atmosphere, no text in image.`,
      },
      {
        role: 'user',
        content: `Source photo: ${imageFile}
Vision analysis:
${JSON.stringify(vision, null, 2)}

Start frame (left panel): faithful to original composition and face, environment adjusted to believable winter snowfall.
End frame (right panel): same face, a few seconds later — natural reaction to snow (look up, smile, brush snow, etc.).`,
      },
    ],
    maxTokens: 600,
    temperature: 0.5,
  });
  try {
    return JSON.parse(prompt.replace(/```json\n?|\n?```/g, '').trim());
  } catch {
    return {
      start_prompt: `Transform to winter snowfall scene. Preserve face and composition of ${imageFile}. Natural falling snow, cool winter light. No text.`,
      end_prompt: `Same person, same face, reacting to snow with gentle smile or looking up. Winter snowfall continues. No text.`,
    };
  }
}

/** Step 2 — generate start/end panels, merge into single storyboard.png (cream border, no text yet). */
async function step2SingleStoryboard(sourceDataUrl, vision, imageFile, runDir) {
  log('Step 2 — Single Storyboard Image (2-scene panel)');
  const prompts = await generateStoryboardPrompts(vision, imageFile);
  writeFileSync(join(runDir, 'storyboard-prompts.json'), JSON.stringify(prompts, null, 2));

  const startPath = join(runDir, 'storyboard-start.png');
  const endPath = join(runDir, 'storyboard-end.png');
  const panelRawPath = join(runDir, 'storyboard-raw.png');
  const panelPath = join(runDir, 'storyboard.png');

  if (dryRun) {
    writeFileSync(startPath, '');
    writeFileSync(endPath, '');
    return { startPath, endPath, panelPath, panelRawPath, prompts, dryRun: true };
  }

  const startPrompt =
    prompts.start_prompt ||
    prompts.start ||
    'Add realistic winter snowfall to this photo. Preserve face identity and composition. Cool winter atmosphere. No text.';
  const endPrompt =
    prompts.end_prompt ||
    prompts.end ||
    'Same person and face, now reacting naturally to snowfall — gentle smile or looking up. Winter snow continues. No text.';

  writeFileSync(join(runDir, 'storyboard-start-prompt.txt'), startPrompt);
  writeFileSync(join(runDir, 'storyboard-end-prompt.txt'), endPrompt);

  log('  generating start panel (Qwen-Image-Edit)…');
  const startUrl = await editImage({ prompt: startPrompt, image: sourceDataUrl });
  await downloadToFile(startUrl, startPath);

  const startImg = prepareImageDataUrl(startPath, join(TMP_DIR, 'storyboard'));
  log('  generating end panel (Qwen-Image-Edit)…');
  const endUrl = await editImage({ prompt: endPrompt, image: startImg.dataUrl });
  await downloadToFile(endUrl, endPath);

  const merged = mergeStoryboardPanels(startPath, endPath, panelRawPath);
  if (!merged) throw new Error('Failed to merge storyboard panels');

  return { startPath, endPath, panelPath, panelRawPath, prompts };
}

/** Step 3 — motion prompt + burn animation direction into storyboard.png */
async function step3AnimationPrompt(vision, prompts, panelRawPath, panelPath, runDir) {
  log('Step 3 — Animation Prompt');
  let motionPrompt;
  let animDirection;

  if (dryRun) {
    motionPrompt =
      'Over 5 seconds animate from left START panel to right END panel. Continuous dynamic snowfall.';
    animDirection = 'L→R: snow falls, subject reacts';
  } else {
    const raw = await chatCompletion({
      model: TEXT_MODEL,
      messages: [
        {
          role: 'system',
          content: `Write prompts for a 2-panel snow storyboard I2V clip.
Output ONLY JSON:
{"motion_prompt":"~80 word English I2V motion paragraph","anim_direction":"≤15 word caption for on-image label"}
Motion must describe transitioning from LEFT (start) to RIGHT (end) over ~5s with continuous snowfall.`,
        },
        {
          role: 'user',
          content: `Vision: ${JSON.stringify(vision)}
Start prompt: ${prompts.start_prompt || prompts.start}
End prompt: ${prompts.end_prompt || prompts.end}`,
        },
      ],
      maxTokens: 400,
      temperature: 0.5,
    });
    try {
      const parsed = JSON.parse(raw.replace(/```json\n?|\n?```/g, '').trim());
      motionPrompt = parsed.motion_prompt;
      animDirection = parsed.anim_direction || parsed.direction;
    } catch {
      motionPrompt = raw.trim();
      animDirection = '5s: START→END, snowfall + reaction';
    }
  }

  const apiVideoPrompt = `${ROLE_BASE}\n\nStoryboard: This image is a 2-panel storyboard. LEFT = START frame, RIGHT = END frame. Animate smoothly from left composition to right composition over ~5 seconds.\n\nMotion: ${motionPrompt.trim()}`;
  writeFileSync(join(runDir, 'video-prompt.txt'), apiVideoPrompt);
  writeFileSync(join(runDir, 'animation-direction.txt'), animDirection);

  if (!dryRun) {
    const ok = annotateStoryboard(
      panelRawPath,
      {
        startCaption: 'START',
        endCaption: 'END',
        animDirection,
      },
      panelPath,
    );
    if (!ok) {
      execSync(`cp "${panelRawPath}" "${panelPath}"`, { stdio: 'pipe' });
    }
  }

  return { motionPrompt: motionPrompt.trim(), animDirection, apiVideoPrompt };
}

const QA_PROMPT = `You are a storyboard QA gate for btai.work Snow Scene Short — a product that INTENTIONALLY transforms summer/tropical photos into magical winter snowfall scenes.
Compare ORIGINAL photo with a 2-panel STORYBOARD (LEFT=START, RIGHT=END).
Snow in a formerly tropical scene is EXPECTED and should NOT fail QA by itself.
Return ONLY valid JSON:
{
  "pass": true|false,
  "face_consistent": true|false,
  "snow_reasonable": true|false,
  "composition_usable": true|false,
  "panel_layout_clear": true|false,
  "issues": ["..."],
  "confidence": 0.0-1.0
}
PASS if: faces match across panels, both panels are visually coherent, layout is clear for I2V, and snow rendering is acceptable (even if fantastical).
FAIL only for: face drift/morphing, broken panel layout, unreadable panels, or severe artifacts.`;

async function step4StoryboardQA(sourceDataUrl, panelPath, runDir, { retry = false } = {}) {
  log('Step 4 — Storyboard QA' + (retry ? ' (retry)' : ''));
  if (dryRun) {
    const mock = {
      pass: true,
      face_consistent: true,
      snow_reasonable: true,
      composition_usable: true,
      panel_layout_clear: true,
      issues: [],
      confidence: 0.9,
    };
    writeFileSync(join(runDir, 'storyboard-qa.json'), JSON.stringify(mock, null, 2));
    return mock;
  }

  const panelImg = prepareImageDataUrl(panelPath, join(TMP_DIR, 'qa-panel'));

  const compareRaw = await chatCompletion({
    model: process.env.SILICONFLOW_MODEL_VISION || 'Qwen/Qwen3-VL-8B-Instruct',
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'ORIGINAL photo:' },
          { type: 'image_url', image_url: { url: sourceDataUrl } },
          { type: 'text', text: '2-PANEL STORYBOARD (left=START, right=END):' },
          { type: 'image_url', image_url: { url: panelImg.dataUrl } },
          { type: 'text', text: QA_PROMPT },
        ],
      },
    ],
    maxTokens: 600,
    temperature: 0.1,
  });

  let qa;
  try {
    qa = JSON.parse(compareRaw.replace(/```json\n?|\n?```/g, '').trim());
  } catch {
    qa = { pass: false, issues: ['QA JSON parse failed'], raw: compareRaw };
  }
  qa._qa_model = process.env.SILICONFLOW_MODEL_VISION || 'Qwen/Qwen3-VL-8B-Instruct';
  qa._retry = retry;
  writeFileSync(join(runDir, 'storyboard-qa.json'), JSON.stringify(qa, null, 2));
  return qa;
}

async function step5Video(
  panelPath,
  endPath,
  apiVideoPrompt,
  motionPrompt,
  runDir,
  imageFile,
  imageSize,
  { i2vProbe } = {},
) {
  log('Step 5 — Video Generation (storyboard-driven I2V)');
  const panelImg = prepareImageDataUrl(panelPath, join(TMP_DIR, 'i2v-panel'));
  const endImg = endPath ? prepareImageDataUrl(endPath, join(TMP_DIR, 'i2v-end')) : null;

  const finalPath = join(runDir, 'output_final.mp4');
  if (dryRun) {
    return { finalPath, motionPrompt, dryRun: true, i2vProbe };
  }

  // Strategy: API docs show single `image` only. Use merged storyboard + strong prompt.
  // If probe ever succeeds, also pass end_image for Wan2.2 (best-effort).
  const useEndImage = i2vProbe?.end_image === true;
  const useImage2 = i2vProbe?.image2 === true;

  let modelUsed = null;
  let requestId = null;
  let apiParams = null;

  const i2v = await submitI2VWithRetry(
    {
      imageDataUrl: panelImg.dataUrl,
      prompt: apiVideoPrompt,
      imageSize,
      ...(useEndImage && endImg ? { endImageDataUrl: endImg.dataUrl } : {}),
      ...(useImage2 && endImg ? { image2DataUrl: endImg.dataUrl } : {}),
      pollOptions: {
        intervalMs: 10_000,
        maxAttempts: 90,
        onTick: (i, s) => log(`  I2V poll ${i}: ${s.status}`),
      },
    },
    {
      maxAttempts: 3,
      useModelFallback: true,
      modelCandidates: resolveSnowI2VModelCandidates(),
      onAttempt: (n, model) => {
        if (model) {
          modelUsed = model;
          log(`  I2V model try: ${model} (attempt ${n})`);
        } else {
          log(`  I2V attempt ${n}/3`);
        }
      },
    },
  );
  modelUsed = i2v.modelUsed || modelUsed;
  requestId = i2v.requestId;
  apiParams = {
    ...i2v.apiParams,
    strategy: useEndImage
      ? 'storyboard+end_image'
      : useImage2
        ? 'storyboard+image2'
        : 'single_storyboard_image',
    input_file: basename(panelPath),
  };

  const workPath = debug
    ? join(runDir, 'video_debug.mp4')
    : join(TMP_DIR, `${basename(imageFile, '.jpg')}-work.mp4`);
  await downloadToFile(i2v.videoUrl, workPath);
  stripAudioInPlace(workPath);

  const post = muxFinalVideo(workPath, finalPath);
  if (!debug) {
    try {
      unlinkSync(workPath);
    } catch {
      /* ignore */
    }
  }

  const lastFramePath = join(runDir, 'video-last-frame.png');
  let endFrameMatch = null;
  if (endPath && existsSync(endPath)) {
    extractLastFrame(finalPath, lastFramePath);
    const psnr = framePsnr(endPath, lastFramePath);
    endFrameMatch = {
      lastFramePath,
      referenceEndPath: endPath,
      psnr,
      note: psnr == null ? 'psnr unavailable' : psnr > 20 ? 'moderate similarity' : 'low similarity',
    };
    writeFileSync(join(runDir, 'end-frame-match.json'), JSON.stringify(endFrameMatch, null, 2));
  }

  return {
    finalPath,
    requestId,
    modelUsed,
    motionPrompt,
    apiParams,
    i2vProbe,
    endFrameMatch,
    ...post,
  };
}

async function main() {
  const imagePath = join(SNOW_DIR, imageFile);
  if (!existsSync(imagePath)) throw new Error(`Missing image: ${imagePath}`);
  if (!existsSync(MUSIC)) throw new Error(`Missing ${MUSIC}`);

  const runId = basename(imageFile).replace(/\.[^.]+$/, '');
  const runDir = join(OUT_DIR, runId);
  mkdirSync(runDir, { recursive: true });
  mkdirSync(TMP_DIR, { recursive: true });

  log(`Crew workflow v2 — single storyboard image: ${imageFile}`);

  const source = prepareImageDataUrl(imagePath, TMP_DIR);
  const imageSize = pickImageSize(source.width, source.height);

  const manifest = {
    runId,
    image: imageFile,
    dryRun,
    debug,
    imageSize,
    workflow: ['vision', 'storyboard', 'animationPrompt', 'qa', 'video'],
    workflowVersion: 2,
    steps: {},
    finalPath: null,
    modelUsed: null,
    qaPass: null,
    i2vApiNotes: {
      documentedParams: ['model', 'prompt', 'image_size', 'image', 'negative_prompt', 'seed'],
      endFrameSupport: 'none documented — using single merged storyboard + motion prompt',
    },
  };

  const vision = await step1VisionRead(source.dataUrl, runDir);
  manifest.steps.vision = { status: 'ok', path: join(runDir, 'vision.json') };

  let storyboard = await step2SingleStoryboard(source.dataUrl, vision, imageFile, runDir);
  manifest.steps.storyboard = {
    status: dryRun ? 'dry-run' : 'ok',
    startPath: storyboard.startPath,
    endPath: storyboard.endPath,
    panelRawPath: storyboard.panelRawPath,
    panelPath: storyboard.panelPath,
    model: process.env.SILICONFLOW_MODEL_IMAGE_TO_IMAGE || 'Qwen/Qwen-Image-Edit-2509',
  };

  const animation = await step3AnimationPrompt(
    vision,
    storyboard.prompts,
    storyboard.panelRawPath,
    storyboard.panelPath,
    runDir,
  );
  manifest.steps.animationPrompt = {
    status: dryRun ? 'dry-run' : 'ok',
    motionPrompt: animation.motionPrompt,
    animDirection: animation.animDirection,
    promptPath: join(runDir, 'video-prompt.txt'),
    panelPath: storyboard.panelPath,
  };

  let i2vProbe = {
    source: 'SiliconFlow OpenAPI /video/submit I2V schema (2026-07)',
    image2: false,
    end_image: false,
    last_frame: false,
    documentedParams: ['model', 'prompt', 'image_size', 'image', 'negative_prompt', 'seed'],
    note: 'No image2/end_image/last_frame in schema; live probe skipped to avoid billable jobs',
  };
  writeFileSync(join(runDir, 'i2v-api-probe.json'), JSON.stringify(i2vProbe, null, 2));
  manifest.i2vApiNotes.probe = i2vProbe;

  let qa = await step4StoryboardQA(source.dataUrl, storyboard.panelPath, runDir);
  if (!qa.pass && !dryRun) {
    log('QA FAIL — retrying storyboard once:', qa.issues?.join('; '));
    storyboard = await step2SingleStoryboard(source.dataUrl, vision, imageFile, runDir);
    const animationRetry = await step3AnimationPrompt(
      vision,
      storyboard.prompts,
      storyboard.panelRawPath,
      storyboard.panelPath,
      runDir,
    );
    manifest.steps.storyboardRetry = {
      status: 'ok',
      startPath: storyboard.startPath,
      endPath: storyboard.endPath,
      panelPath: storyboard.panelPath,
      reason: qa.issues,
    };
    manifest.steps.animationPromptRetry = {
      motionPrompt: animationRetry.motionPrompt,
      animDirection: animationRetry.animDirection,
    };
    animation.motionPrompt = animationRetry.motionPrompt;
    animation.apiVideoPrompt = animationRetry.apiVideoPrompt;
    qa = await step4StoryboardQA(source.dataUrl, storyboard.panelPath, runDir, { retry: true });
  }
  manifest.steps.qa = {
    status: qa.pass ? 'pass' : 'fail',
    pass: qa.pass,
    face_consistent: qa.face_consistent,
    snow_reasonable: qa.snow_reasonable,
    composition_usable: qa.composition_usable,
    panel_layout_clear: qa.panel_layout_clear,
    issues: qa.issues || [],
    path: join(runDir, 'storyboard-qa.json'),
  };
  manifest.qaPass = qa.pass;

  if (!qa.pass && !dryRun) {
    manifest.acceptance = { status: 'failed', reason: 'Storyboard QA gate failed', issues: qa.issues };
    writeFileSync(join(runDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log('\n=== SNOW CREW SUMMARY (QA BLOCKED) ===');
    console.log(JSON.stringify(manifest, null, 2));
    process.exit(1);
  }

  const video = await step5Video(
    storyboard.panelPath,
    storyboard.endPath,
    animation.apiVideoPrompt,
    animation.motionPrompt,
    runDir,
    imageFile,
    imageSize,
    { i2vProbe },
  );
  manifest.steps.video = {
    status: dryRun ? 'dry-run' : video.muxOk ? 'ok' : 'failed',
    finalPath: video.finalPath,
    modelUsed: video.modelUsed,
    requestId: video.requestId,
    durationSec: video.durationSec,
    muxOk: video.muxOk,
    motionPrompt: video.motionPrompt,
    promptPath: join(runDir, 'video-prompt.txt'),
    apiParams: video.apiParams,
    endFrameMatch: video.endFrameMatch,
  };
  manifest.finalPath = video.finalPath;
  manifest.modelUsed = video.modelUsed;

  manifest.acceptance = {
    status: dryRun ? 'dry-run' : video.muxOk ? 'pending-human-review' : 'failed',
    notes: [
      'Single output_final.mp4 only (no raw/silent copies unless --debug).',
      'I2V input: merged storyboard.png (2-panel) as sole image param unless probe enables end_image.',
    ],
  };

  writeFileSync(join(runDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('\n=== SNOW CREW SUMMARY ===');
  console.log(JSON.stringify(manifest, null, 2));
  if (!dryRun && !manifest.finalPath) process.exit(1);
}

main().catch((err) => {
  console.error('[i2v-snow] FATAL:', err.message);
  if (err.statusBody) console.error(JSON.stringify(err.statusBody, null, 2));
  if (err.body) console.error(JSON.stringify(err.body, null, 2));
  process.exit(1);
});
