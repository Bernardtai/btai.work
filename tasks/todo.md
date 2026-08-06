# Snow consumer sprint checklist

> 狀態：`[x]` done · `[~]` in progress / partial · `[ ]` todo  
> 更新：2026-07-29（**Task 11** — automation green：live Runware + `GET /v1/artifacts/:id/download`；human UI 可選）

## Goal realignment（必須遵守）

1. **真目標：** `catalog → quote snapshot → execute → artifact → download` 的 **Worker／Crew 流程**可運轉。
2. **雪景／PDF = 樣本 only** — 用來證明流程，不是永遠特製產品線。
3. **缺能力 → 建／完成 Worker**，並改 flow 去呼叫它。**禁止**雪景專用隱形 mux hack 當終態。
4. **Mux = 一等公民** `video_processor.utility.local`／`tool.video_processor`／`skill.video.process`（Container 可當該 Worker runtime）。

## Locked decisions（必須遵守）

- [x] Track = MVP consumer web + API + Worker
- [x] Order：Catalog (5) → Pricing (4) → Snow S1 sample (1)；PDF／Edit Crew 後置
- [x] S1 snow sample = **P-full**：vision → Seedream → I2V → **video_processor mux**
- [x] Pricing = **R-card only**：禁止 hardcoded credits（尤其 `210_000`／`SNOW_CREDITS`）；sum model/tool rate cards；snow `internal_steps` 綁 cards + `max_units`
- [x] 有 `RUNWARE_API_KEY` 不得 mock snow；缺 key fail-closed
- [x] Mux：M2 Workers-light gate → **FAIL**；改 **video_processor Container／HTTP runtime**
- [x] Consumer：opaque `public_worker_id`；僅 published catalog
- [x] Web：dummy/design 對齊真實 API（有 API 處殺 mock）
- [x] Out of scope now：YT/GLB、Edit Crew deep CRUD、Chats API、full Admin polish

## Review amendments（驗收條件）

- [x] Consumer catalog allowlist projection、opaque refs、空白/毀損 → `CATALOG_UNAVAILABLE`／503（Task 1）
- [x] Quote 凍結完整 `execution_snapshot` + `snapshot_hash`；Snow Task／Capture 只讀 snapshot；consume→reserve 失敗補償 restore（Task 4–5）
- [x] Runware 逐 request 由 Env；artifact API 先於 UI（Task 6–9）
  - [x] Task 6：P-full adapters + Env wiring（無 key fail-closed；無 live mock registry）
  - [x] Task 7–8：`video_processor` SkillRunner + local HTTP runtime + seed／smoke（Container wrangler = production enable doc）
  - [x] Task 9a/9b：artifact download API + TaskPage 串接

---

## Phase 1 — Catalog（Tasks 1–3）

- [x] **Task 1–3**（published projection／bootstrap／OpenAPI）— DONE

### Checkpoint：published catalog

- [x] Consumer catalog／bootstrap／quote 讀 published（非 seed runtime truth）
- [ ] 手動 Admin publish → Markets refresh 仍建議做一次

---

## Phase 2 — Pricing snapshot + R-card sum

- [x] **Task 4–5**（Quote snapshot + Snow Capture isolation）— DONE
  - [ ] PDF／catalog Lane path 仍可能 live resolve（out of scope this slice）

### Checkpoint：Quote/Capture

- [x] 無獨立 `210_000` Capture truth
- [x] consume/reserve compensate + snow snapshot isolation

---

## Phase 3 — Sample Crew S1（Runware、video_processor、artifact、E2E）

- [x] **Task 6：P-full adapters + Env wiring**
- [x] **Task 7：`video_processor` Worker 可執行**（M2 FAIL recorded）
  - [x] M2 gate FAIL 文件（`worker/src/media/m2-gate.md`）
  - [x] `skill.video.process` mux_audio via SkillRunner + host runtime
  - [x] snow sample pipeline 呼叫 SkillRunner（非隱形 snow-mux helper）
  - [x] unit tests（skills／runtime／pipeline）
  - [x] live smoke：fixture silent mp4 + BGM → muxed（`npm run video-processor:smoke [-- --skill]`）
  - [x] catalog `audio_asset_ref` = `platform/snow/music.mp3`（frozen into snapshot）
- [x] **Task 8：video_processor Container runtime**（local HTTP done；CF Container bind documented）
  - [x] `containers/video-processor/`（Dockerfile + `/mux` server + README）
  - [x] `VIDEO_PROCESSOR_HTTP_URL`／`resolveVideoProcessBackend`
  - [x] `VideoProcessorContainer` class + `@cloudflare/containers`（wrangler bind **not** on by default — avoid Docker for `npm run dev`）
  - [x] R2 seed：`npm run assets:seed:local` → `platform/snow/music.mp3`
  - [ ] Production：uncomment／add wrangler `containers` + export class + deploy image（when shipping Container）
- [x] **Task 9a：artifact persistence + download API**
- [x] **Task 9b：TaskPage／Tasks 下載串接**
- [x] **Task 10：更新 ADR-0007**（SiliconFlow outdated → Runware silent + video_processor Worker）
- [x] **Task 11：S1 E2E release gate** — **automation green**
  - [x] `npm run snow:e2e:smoke`（prereq + fail-closed；缺 key soft-fail，不造 mock success）
  - [x] Env docs：`.dev.vars.example` / `.env.example` 列 `RUNWARE_API_KEY`、`VIDEO_PROCESSOR_HTTP_URL`
  - [x] Queue message 傳遞 `input.asset_ids`（型別修正）
  - [x] Fail-closed verified：`RUNWARE_API_KEY_MISSING` → task failed、reservation Release、無 artifact
  - [x] Live Quote→Runware→mux：**passed** 2026-07-29（`input-480.jpg`，~267s，muxed MP4 ~1.1MB；phases vision→seedream→i2v→mux）
  - [x] Download path：**passed** 2026-07-29 — `GET /v1/artifacts/:id/download` + session cookie（`seedAuthSession`／`btai_session`）；HTTP 200、bytes=1137458（>1KB）；來源 last live `snow-c518e8f2.mp4`（auth 同 smoke／unit tests；smoke ephemeral R2 已關，故用 `--download-check` 重灌真實 muxed bytes，**未**重跑 Runware）
  - [x] Smoke 已擴充：`--live` 成功後亦 assert download；`npm run snow:e2e:smoke -- --download-check` 可重跑下載 gate
  - [ ] （可選）Human UI：TaskPage 下載播放 — 見下方 5-line checklist

---

## Phase 4 — Web kill-mock／design align

- [x] **Markets**／**Download**
- [ ] **Execute／Run**、**Tasks** list mock、**Wallet**、**Shell**

---

## Status summary（給下一位 agent）

| Area | Status | Notes |
|------|--------|--------|
| Goal | **RE-AIMED** | Worker／Crew flow；samples only；mux = video_processor |
| Task 1–10 | **DONE**（Task 8 prod Container bind optional） | catalog → snapshot → Runware → video_processor mux → artifact |
| Task 7–8 | **DONE for local** | HTTP runtime + seed + smoke；CF Container = enable when deploy |
| Task 11 | **DONE**（automation） | live + artifact download HTTP green；human UI 可選 |
| Phase 4 Web | **partial** | Markets + Download done |

### Human UI checklist（可選 — 5 lines）

1. Google login（web `:5173`）
2. Markets → 開啟 snow Crew
3. 上傳 `design/snow/*.jpg` → Execute／開始製作
4. 等到 TaskPage `succeeded`
5. Download MP4 → 播放確認（~5s + BGM）

### Automated gates

```bash
# Secrets in `.dev.vars` (Wrangler ignores `.env` when `.dev.vars` exists):
#    RUNWARE_API_KEY=...
#    VIDEO_PROCESSOR_HTTP_URL=http://127.0.0.1:8791

npm run assets:seed:local                 # platform/snow/music.mp3 → local R2
npm run video-processor:server            # :8791（--live 需要）
npm run snow:e2e:smoke                    # prereq + fail-closed
npm run snow:e2e:smoke -- --live          # real Runware（costs $）
npm run snow:e2e:smoke -- --download-check  # GET /v1/artifacts/:id/download（用 last live MP4；不花 Runware）
# optional: SNOW_SMOKE_JPG=.scratch/video-smoke/input-480.jpg npm run snow:e2e:smoke -- --live
```

Manifests（無 secrets）：`.scratch/snow-e2e/`（gitignored）

**Task 11 automation：** live ~267s OK；download HTTP 200 / 1.1MB OK（`--download-check`）。Human UI checklist 可選。

---

## Phase 5 — Assistant + My Crew（MVP-expand）

> 詳細：[`tasks/plan-assistant-crew.md`](./plan-assistant-crew.md)  
> 產品確認：真 Chat @ `/app/chats`；Home=`/app`；B-draft；C-hybrid；A-server Planner；平台成本不扣用戶 Credits  
> **Planner lock：** primary `deepseek/deepseek-v4-flash-0731` · fallback `google/gemini-3.5-flash-lite`  
> 與上方雪景 Phase 1–4 **並行／接續**；不刪 snow sample 工作

### Dependency order

- [x] **A0 Spec lock** — CONTEXT／mvp-spec：Chats API in-scope；Assistant platform-billed；public crew 定義
- [x] **A1 My Crew CRUD + public flag** — `POST/PATCH/DELETE /v1/crews`＋`/v1/my-crews`；D1 `visibility`／`steps_json`；bootstrap `my_crews`；web hydrate／create 走 API
- [x] **A2 Public crew search** — official published ∪ user `visibility=public`；private 排除；Role-forward DTO（`GET /v1/public-crews` + planner index）
- [x] **A3 Chats API + C-hybrid** — sessions／messages；local cache + focus sync；無 WebSocket；planner stub JSON shape
- [x] **A4 Planner (A-server)** — OpenRouter primary `deepseek/deepseek-v4-flash-0731` → fallback `google/gemini-3.5-flash-lite`；catalog context；JSON validate；platform-billed；UI match cards + Build CTA
- [x] **A5 B-draft** — 「Build crew」一鍵 → ordered steps + worker_ref（role+abilities）+ prompts → My Crews
- [~] **A6 UI wire** — `/app/chats` match 列表 + Build CTA（A4/A5 已接；polish 在 Ready 後）
  - Local D1：**`0006_chat_sessions.sql`** 必跑 `npm run db:migrate:local`（缺表 → list 空／寫入 `CHAT_SCHEMA_MISSING`）
  - Home `/app` prompt → `POST /v1/chats`（首則 message + planner）→ `/app/chats/:id`；title = prompt truncate（不用 matched crew 名如「雪景短片」）
  - 勿對 `chat-local-*` 做 server GET（僅 API 失敗時的離線 fallback）

### Ready before UI polish

- [x] A0–A5 全綠（見 plan Ready verdict）
- [ ] 演示路徑：clarify → match **或** build → My Crew → Quote 仍可用
- [ ] Snow e2e smoke 無回歸
