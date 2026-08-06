# I2V Snow Scene Prototype (crew workflow)

Throwaway spike — **one input image at a time**.

## Pipeline (v2 — single storyboard image)

```
Step 1 — Vision Read        → vision.json (Qwen3-VL)
Step 2 — Storyboard Panel   → storyboard-start/end.png → storyboard.png (2-scene hstack)
Step 3 — Animation Prompt   → video-prompt.txt + labels burned into storyboard.png
Step 4 — Storyboard QA      → storyboard-qa.json (gate; 1 retry on fail)
Step 5 — Video              → output_final.mp4 (mute + mux music.mp3)
```

- I2V receives **single merged `storyboard.png`** (+ motion prompt). SiliconFlow `/video/submit` has no documented `image2`/`end_image` — see `i2v-api-probe.json` in run output.

- **No** raw / silent / final triple outputs — only `output_final.mp4` (+ storyboard PNGs)
- Use `--debug` to keep `video_debug.mp4` in the run folder

## Run

```bash
npm run prototype:i2v
# or
node prototype/i2v-snow/run-crew.mjs
node prototype/i2v-snow/run.mjs --image=IMG_20260717_192037.jpg
node prototype/i2v-snow/run.mjs --dry-run
```

Default input: `design/snow/IMG_20260717_192037.jpg`

## Outputs

`prototype/i2v-snow/output/{image-stem}/`

| File | Step |
|------|------|
| `vision.json` | 1 — Vision Read |
| `storyboard-start.png`, `storyboard-end.png`, `storyboard.png`, `storyboard-raw.png` | 2 — Storyboard |
| `video-prompt.txt`, `animation-direction.txt` | 3 — Animation Prompt |
| `storyboard-qa.json` | 4 — QA gate |
| `output_final.mp4`, `video-last-frame.png`, `end-frame-match.json` | 5 — Video |
| `i2v-api-probe.json` | I2V end-frame param probe |
| `manifest.json` | all steps (`vision` → `storyboard` → `animationPrompt` → `qa` → `video`) |

## I2V model

Snow crew probes **Seedance 2.0 fast 480p** IDs first (product spec). As of 2026-07, SiliconFlow CN only hosts **Wan-AI/Wan2.2-I2V-A14B** for I2V — the script auto-falls back when Seedance returns `20012 Model does not exist`.

Override via `.env`:

- `SILICONFLOW_MODEL_I2V` or `SILICONFLOW_MODEL_SEEDANCE`
- `SILICONFLOW_MODEL_VISION` (default `Qwen/Qwen3-VL-8B-Instruct`)

## API

- Base: `https://api.siliconflow.cn/v1`
- Resize images to max 1280px before base64
- I2V may need 2–3 retries (transient `Failed`)
