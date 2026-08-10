# jcode task — P0-F/G/H: progress k/N + specialist roles + human step log

Repo: /Users/bernard/Desktop/btai_v2 (React web app in apps/web). Fix UI + tests only. Do NOT commit/deploy/push. Run vitest (`env -u OPENROUTER_API_KEY npx vitest run <files>`) + `npm run build --prefix apps/web`.

## Goal (roadmap P0-F / P0-G / P0-H, pillar 3; Kimi UX steal S1/S2/S3 — NO Computer shell, NO WebSocket, NO model IDs)
Make an in-flight multi-step Task/chat Crew run show HONEST, Role-forward progress:
1. **`k/N`** — current step out of total (e.g. "2/6"), updated by focus-refresh (no WebSocket).
2. **Specialist roles** — a compact step/worker list with role name + one-line status (waiting | running | done | failed). Already largely present in the panel — confirm/keep, Role-forward.
3. **Human step log** — map machine `progress_phase`/step signals to a readable one-liner (e.g. 組裝文件 / 產生圖像 / 處理音訊 / assembling document / generating images / processing audio), NOT raw provider/model/shell dumps.

## Verified current state
- `apps/web/src/components/run/WorkerRunSequence.tsx` is an alias exporting `ChatWorkerSequence` from `apps/web/src/components/showcase/ChatWorkerSequence.tsx`.
- `ChatWorkerSequence.tsx` already renders per-worker rows (role + status waiting/running/done/failed) and a header like `'In progress: step {n} · {upNext}'` (labels at top, `formatWorkerHeading` dedupes "Name · Role"). It receives `workers` (array with {name, role, description, status}) and a `mode`.
- Progress data on the server/client: the task/session exposes `progress_percent`, per-step `steps[]` with status `pending|running|succeeded|failed|skipped`, and `progress_phase` / `generation.user_phase` (see `worker/src/tasks/service.ts`, and `apps/web/src/lib/api.ts`). On the web side, `ChatScreen.tsx` persists `workers[]` (per worker run) and `apps/web/src/pages/TaskPage.tsx` shows task progress. Look at how `WorkerRunSequence` is consumed in `TaskPage.tsx` and `ChatScreen.tsx` to see what props are actually passed today (roles + a `k/N` may or may not be derived).
- i18n: `apps/web/src/i18n.ts` per-locale objects.

## Implementation (keep it additive & Role-forward)
1. **`k/N` in the panel header**: in `ChatWorkerSequence` (or its consumers where the data lives), compute `current = index of first running step (or last completed) + 1` and `total = workers.length` (or steps length), and render `{current}/{total}` in the in-progress header (e.g. `In progress: 2/6 · {upNext}`). Reuse the existing label structure with a new interpolation or simply append `k/N`. If `total` is unknown, fall back to current behavior (no fake `/N`).
2. **Human step log (progress phase → readable label)**: add i18n keys for a small set of human-readable activity phrases in en/zh-TW/zh-CN (namespace your choice, e.g. `run.phase.*`): assemble_document 'Assembling document'/'組裝文件'/'组装文件'; generate_image 'Generating image'/'產生圖像'/'生成图像'; process_audio 'Processing audio'/'處理音訊'/'处理音频'; generate_video 'Generating video'/'產生影片'/'生成视频'; extract 'Extracting content'/'抽取內容'/'提取内容'. Where a `progress_phase`/`user_phase` value is available, render its human label as the current step's one-liner (Role-forward). If no mapping, show the role name only (do not dump raw).
3. **Confirm specialist roles list** stays Role-forward (no model IDs anywhere). If any raw model/provider string can leak into these rows, sanitize it out.
4. Keep honoring "no WebSocket" (progress updates via focus-refresh/poll as today).

## Tests
- Add focused tests for the `k/N` rendering and the phase→label mapping (pure functions preferred). Create/adjust `apps/web/src/components/showcase/ChatWorkerSequence.test.tsx` (or `WorkerRunSequence` test) using the SSR-markup pattern used in this repo: assert (a) header contains `k/N` when given a known current/total, (b) a running step at index 2 of 6 renders '3/6' (or your chosen semantics — assert consistently), (c) mapped phase label appears and unmapped phase does NOT leak a raw value/model id.
- If the mapping is a pure helper (e.g. `apps/web/src/lib/phaseLabels.ts`), test it directly and keep the component test light.
- Run: `env -u OPENROUTER_API_KEY npx vitest run apps/web/src/components/run apps/web/src/components/showcase apps/web/src/pages` green + `npm run build --prefix apps/web`.

## Rules
Role-forward; no Computer shell; no WebSocket; no model/provider leak; additive to existing panel. Do not commit/push/deploy. Report changed files + vitest results.