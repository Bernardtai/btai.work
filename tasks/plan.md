# 實作計畫：Consumer Published Catalog 與 Snow 真實 E2E

## MVP-expand pointer（2026-07-29）

**Assistant Chat + My Crew** 已確認為產品擴張（`/app/chats` 真 assistant；Home 仍 `/app`）。完整計畫與模型鎖定見 **[`tasks/plan-assistant-crew.md`](./plan-assistant-crew.md)**；checklist 見 `tasks/todo.md` → **Phase 5 — Assistant + My Crew**。  
本檔（雪景 sample E2E）**保留不刪**；Assistant 軌依賴既有 catalog／OpenRouter／bootstrap，不取代本 sprint 的 Worker／Crew 執行證明。

## Overview

本 sprint 僅交付 Track A（consumer MVP）的順序 **5 → 4 → 1**：先讓 Markets／bootstrap 僅讀取 Admin 已發布的 Catalog，再以同一份發布快照完成 Quote→Reserve→Capture，最後以 **雪景樣本 Crew** 證明完整垂直切片（Runware I2V、**video_processor** mux、R2 artifact、Task polling 與下載）。Admin 建立的 published catalog 是唯一執行真相；既有正規化 D1 catalog 與 seed JSON 只能作 migration/開發 bootstrap，不得再成為 consumer 執行時來源。

## Goal realignment（2026-07-29）

**真正目標不是「把雪景修好」**，而是 **Worker／Crew 流程可運轉**：

`published catalog → Quote snapshot → Reserve → Execute（Worker／Skill）→ Artifact → Download`

| 角色 | 意義 |
|------|------|
| 雪景短片、PDF 工作室 | **樣本 Crew only** — 證明流程；非產品終點 |
| 缺能力（如 ffmpeg mux） | **建立／完成對應 Worker**（`video_processor.utility.local` + `skill.video.process`），並讓 Crew step **正常呼叫它** |
| 禁止 | 永久雪景專用 mux hack、繞過 Catalog／SkillRunner 的隱形 helper |

Task 7–8 DoD（重寫）：**`video_processor` Worker 在 Crew／SkillRunner 路徑可執行**（Container runtime OK）；雪景樣本僅作為呼叫方，與 `official.short-video-mux`／未來 Edit Crew 綁定同一 Worker。

目前的讀徑仍分裂：`worker/src/catalog/service.ts` 查詢 `workers`／`worker_versions`／`price_profiles`，但 `worker/src/catalog/store.ts` 已有可版本化的 `getPublishedCatalog`。**Snow pricing 已改採 R-card**：`worker/src/pricing/service.ts` 以 published（fallback seed）internal_steps 的 `max_units × rate` 加總，不再使用 `SNOW_CREDITS`／`210_000`；Capture 自 Quote `execution_snapshot.snow_billable_steps` × usage（≤ ceiling）。**Task 4–5 Snow snapshot isolation 已完成**（完整 `execution_snapshot`／`snapshot_hash`；Task 禁 live crew re-resolve；consume/reserve 補償）。**Task 6 Runware P-full 已完成**（per-request live registry；silent MP4；mux → Task 7 via video_processor）。**Task 9a/9b artifact download 已完成**。

對齊說明：此順序延續 `CONTEXT.md` 的 Admin→consumer 前提，並把 `plan/mvp-spec-gaps.md` 的 GAP-30 剩餘 consumer published read path 於 Phase 1 收斂、GAP-28 只為 Snow 完成最小 rate-card snapshot/capture 垂直切片、GAP-02 只為 Snow 實作 Runware binding；不在本 sprint 改寫該兩份規劃文件。

## Architecture Decisions

- Consumer catalog：`getPublishedCatalog(env.DB, { environment: env.ENVIRONMENT })` 是 Markets 與 Quote 的唯一 published 來源；consumer API 先經 allowlist projection，僅投影 role-forward 欄位與穩定、不透明的 `public_worker_id`／`worker_ref`。不得暴露 canonical worker ID（例如 `animator.mid.seedance-2.0-fast`）、`logical_model_id`、bindings、abilities、`config_schema`、`base_prompt`、`rate_card_ids` 或任何 provider 欄位。
- Published availability：published document 空白、毀損或無法通過 projection validation 時一律 fail-closed 回 `CATALOG_UNAVAILABLE`／HTTP 503；不得以空的 200 回應掩蓋 catalog 故障。`ensureCatalogBootstrapped` 必須接收 `ENVIRONMENT`，且 bootstrap 的 `catalog_version` 必須取自 published row。
- Version consistency：單一次 bootstrap 的 Markets/crew 資料只能來自同一份 published document/version；不得把 bootstrap projection 與後續 `getCrews` 的不同 publish version 混入同一個 response。
- Quote snapshot：建立 Quote 時凍結完整 server-side `execution_snapshot`：`catalog_version`、Crew/Worker steps、允許的 bindings、rate card 的 unit/block/credits/max_units、計費上限與 `snapshot_hash`。建立 Task、TaskStep 與執行 Snow 均只讀此 snapshot，絕不重新解析 live `crew_versions`、`getPublishedCatalog` 或 route；後續 Admin publish 只影響新 Quote。
- Pricing：Snow 採 **R-card**：Quote／Reserve ceiling／success Capture 皆由 published catalog 的 rate-card sums 計算，即每個 billable step 的 `max_units × rate`，並凍結於 `execution_snapshot`；Capture 依實際 provider usage 對應 rate-card block，且不得超過 Quote reserve。legacy `210_000` 不得作為 Capture truth。provisional rate card 可用，2× 正式重算維持 release 前工作。
- Provider 與 pipeline：雪景**樣本**採 **P-full** catalog/v5：vision → Seedream end-scene → Seedance I2V → **`tool.video_processor`（`skill.video.process`）**。全部 provider／tool binding 皆從 published catalog 的 frozen snapshot 取得；每個 live request 由 `env.RUNWARE_API_KEY` 建立 registry；不得用 module-global mock/registry。`Env` 與 `setup-secrets.sh` 必須接線（不用 `wrangler vars`）；缺 key 必須以 `RUNWARE_API_KEY_MISSING` fail-closed 並 Release reservation。測試注入 mock 仍可保留。
- Media／local_tool：缺 ffmpeg → 完成 **`video_processor.utility.local` Worker**（runtime=Container／`VIDEO_PROCESSOR_HTTP_URL`），經 SkillRunner 執行；**禁止**雪景專用隱形 mux。M2 Workers ffmpeg.wasm gate 已 FAIL（見 `worker/src/media/m2-gate.md`）。
- Artifact：R2 object key 只保留 server-side；使用者以需驗證、所有權檢查的 artifact download endpoint 取得下載回應/短效 URL。Task 成功前不得暴露 download。
- GAP-26：只補上 published catalog、Quote snapshot、artifact download、既有 Admin catalog route 所需 contract；consumer Worker/Crew/Bootstrap DTO 與 examples 必須相互對齊，並移除 `animator.standard`、`price_profile_key` 及所有要求 consumer 提供的價格／模型內部欄位。不進行 OpenAPI 全面重寫，也不加入 Chats API。

## Review amendments (2026-07-29)

三份 adversarial review 均為 **READY WITH FIXES**；以下修訂已鎖定為本 sprint 的工程驗收條件：

- 公開 catalog 改採嚴格 allowlist DTO 與 opaque worker reference，catalog 不可用時明確 503，並禁止跨 publish version 組裝 bootstrap/Markets。
- Quote 是唯一 execution authority：保存可驗證的完整 snapshot，公開 Quote 只回傳 role-forward `line_items`；`execution_snapshot` 僅 server-side。`Math.max(1, …)` 不得把合法 Intern 的 0 Credits 變成 1，無效 rate 一律 fail-closed。Reserve 流程須處理 consume-quote-before-reserve race（原子化或補償）。
- Runware 必須逐 request 由 Env 建立；先完成 artifact persistence/download，再串 UI。M2 仍是優先路徑，但以可量測 gate 決定；同時預備 Container 交付備援。不得以不存在的 R2 placeholder 宣告 Snow artifact 成功。
- 本 sprint 排程更新過時的 ADR-0007（SiliconFlow／`animator.standard`／210k），對齊已鎖定的 P-full catalog/v5 pipeline 與 R-card snapshot pricing。

## Reality check amendment (2026-07-29, replan)

對照 repo 後的誠實狀態（細節見 `tasks/todo.md`）：

- **Task 1–3 DONE：** published projection、bootstrap/Markets 單源、OpenAPI consumer DTO 已對齊（opaque refs、無 `price_profile_key`／`animator.standard` example）。
- **Task 4：** `computeSnowQuote` R-card；quotes published-only；完整 `execution_snapshot` + `snapshot_hash`；CAS consume + reserve 失敗 restore。
- **Task 5（Snow）：** Capture／TaskSteps 只讀 frozen snapshot；publish-after-quote isolation tests；PDF／Lane path 仍可能 live resolve（後置）。
- **Phase 3 partial：** Task 6 Runware live path done；mux／artifact download 仍待 Task 7+。
- Locked：P-full + R-card only；無 mock snow when key present；M2→Container；Phase 4 web kill-mock 在 API 就緒後進行。


## Task List

### Phase 1：Slice 5 — published Catalog 成為 consumer read truth

#### Task 1：發布 Catalog 的安全 consumer projection（M）

**說明：** 將 catalog routes 從 `worker/src/catalog/service.ts` 的 normalized D1 查詢改為以 `worker/src/catalog/store.ts` 的 published document 建立嚴格 allowlist consumer projection。每個公開 Worker 使用穩定、不透明的 `public_worker_id`／`worker_ref`，不是 `role.tier`，也不是 canonical catalog ID；published document 無法使用時明確 fail-closed。

**Acceptance criteria：**
- [ ] `/v1/workers`、`/v1/crews` 與 detail routes 僅回傳 published catalog 的 enabled/published/executable 項目和 published row 的真實 `catalog_version`。
- [ ] DTO 僅含 allowlist 的 role-forward 欄位與 `public_worker_id`／`worker_ref`；不含 model-slug/canonical worker ID、`logical_model_id`、bindings、abilities、`config_schema`、`base_prompt`、`rate_card_ids`、provider model ID 或任何 provider 欄位。
- [ ] published document 為空、毀損或 projection validation 失敗時回 `CATALOG_UNAVAILABLE`／503，絕不回傳空 200。
- [ ] Admin publish 後，新讀取立即反映版本與顯示/可執行狀態變更。

**Verification：**
- [ ] 新增 catalog route unit/integration tests：draft 改動不外洩、publish 後版本/投影改變、opaque reference 穩定、敏感欄位不存在、空白/毀損 published document 為 503。
- [ ] 執行 `npm test -- --run worker/src/catalog`。
- [ ] 以 Admin publish 一個非敏感 Worker 顯示欄位後，手動呼叫 consumer routes 比對版本。

**Dependencies：** None  
**Files likely touched：** `worker/src/catalog/service.ts`、`worker/src/catalog/routes.ts`、`worker/src/catalog/types.ts`、`worker/src/catalog/catalog.test.ts`  
**Estimated scope：** M

#### Task 2：bootstrap 與 Markets 改接 published Catalog（M）

**說明：** 將 consumer bootstrap/Markets API client 收斂到 Task 1 的單一 published projection，消除 UI 對 legacy seed/mock catalog 的依賴；`ensureCatalogBootstrapped` 接收 `ENVIRONMENT`，bootstrap 直接攜帶 published row 的版本，且不得在一個 response 內混用 bootstrap 與另一次 `getCrews` 的 publish version。

**Acceptance criteria：**
- [ ] `ensureCatalogBootstrapped(env, env.ENVIRONMENT)` 與 bootstrap/Markets 使用同一份 published document 的 crew/worker 資料，`catalog_version` 完全取自該 published row。
- [ ] 單一 bootstrap response 不得以不同版本的 `getCrews`／projection 補資料；Markets refresh 亦必須為單一 published version。
- [ ] Admin publish 後重新 bootstrap/refresh 可見新 published 資料；draft 永不顯示。
- [ ] UI 不顯示 model/provider identifiers。

**Verification：**
- [ ] 新增/調整 bootstrap 與 Markets 資料轉換測試。
- [ ] 執行 `npm test -- --run worker/src/sync apps/web/src` 與 `npm run build --prefix apps/web`（若 app 提供 build script）。
- [ ] 手動以已登入 consumer session refresh Markets，確認版本與 API 回應一致。

**Dependencies：** Task 1  
**Files likely touched：** `worker/src/sync/service.ts`、`worker/src/sync/routes.ts`、`apps/web/src/lib/api.ts`、`apps/web/src/hooks/useBootstrap.ts`、`apps/web/src/pages/MarketsPage.tsx`  
**Estimated scope：** M

#### Task 3：GAP-26 最小 published catalog 契約補丁（S）

**說明：** 將已實作的 Admin catalog surface 和 Task 1 consumer projections 文件化；明確對齊 Worker、Crew、Bootstrap DTO 的 published-only/versioned 表面與 server-only 邊界，避免前後端再次依賴 legacy normalized contract。

**Acceptance criteria：**
- [ ] `plan/openapi.yaml` 描述 consumer catalog 的 published-only/versioned Worker、Crew、Bootstrap DTO 與既有必要 Admin catalog routes。
- [ ] 移除 OpenAPI examples 的 `animator.standard`，移除 consumer required `price_profile_key` 與所有價格/模型內部 required 欄位；三種 DTO examples 和 Task 1 實際 projection 一致。
- [ ] 無 provider model ID、Chats API 或未排期的全面契約搬遷。
- [ ] 契約 examples 與 Task 1 實際回應一致。

**Verification：**
- [ ] 對照 route tests 的實際 envelope 檢閱 schema/examples。
- [ ] 執行 repository 現有 OpenAPI lint/validation command；若不存在，記錄以 route tests 為契約驗證。
- [ ] 人工檢查 ADR-0008/0009 與 `CONTEXT.md` 關鍵詞沒有衝突。

**Dependencies：** Task 1  
**Files likely touched：** `plan/openapi.yaml`、`worker/src/catalog/routes.ts`、`worker/src/admin/routes.ts`  
**Estimated scope：** S

### Checkpoint：published catalog

- [ ] `npm test` 通過，且 consumer catalog 不再讀 normalized tables/seed 作 runtime truth。
- [ ] Admin publish → Markets/bootstrap refresh 的版本與資料一致。
- [ ] 人工 review Task 1–3 的公開欄位，確認無 model/binding 洩漏。

### Phase 2：Slice 4 — Catalog Quote snapshot 與 Snow R-card pricing

#### Task 4：以 published Catalog 建立可持久化的 Quote snapshot（M）

**說明：** 重寫 Quote computation，使它接收 published catalog 而不是 import seed JSON；以 **R-card** 加總每個 billable step 的 `max_units × rate`，並持久化可雜湊驗證的 server-only 完整 `execution_snapshot`：catalog version、P-full Crew/Worker steps、允許 bindings、每張 rate card 的 unit/block/credits/max_units、reserve ceiling 與 `snapshot_hash`。Consumer response 僅回傳 role-forward `line_items`，不回傳 snapshot 或 provider 路由資料。

**Acceptance criteria：**
- [x] Snow Quote 的 estimated/max reserve、line items 和 route snapshot 的 billable steps 依 R-card（每個 billable step 的 `max_units × rate`）來自 catalog rate cards；沒有 `SNOW_CREDITS` 或另一條 `210_000` Capture truth。
- [x] quote row 可讀回完整 `execution_snapshot` 和 `snapshot_hash`；它含 `catalog_version`、steps、allowed bindings、rate-card unit/block/credits/max_units 與 ceiling；新 publish 僅影響新 Quote。
- [x] 合法 Intern／zero rate 0 Credits 保持 0（不可用 `Math.max(1, …)` 改寫 snow／zero）；缺 Snow binding/rate card／max_units 時 Quote fail-closed。
- [x] Quote consume 與 Reserve 的競態以 CAS consume + Reserve 失敗時補償/撤銷 consume；測試不得出現已 consume、未 reserve 且不可重試的 Quote。

**Verification：**
- [x] 新增 golden tests：provisional Snow rate card、catalog version/snapshot freeze、Intern 0、無效 rate/binding fail-closed、consume-before-reserve race。
- [x] 執行 `npm test -- --run worker/src/pricing worker/src/quotes`。
- [x] publish 兩個不同 provisional rate 後建立兩張 Quote，確認各自 snapshot/reserve 不變。

**Dependencies：** Tasks 1、3  
**Files likely touched：** `worker/src/pricing/service.ts`、`worker/src/quotes/service.ts`、`worker/src/quotes/routes.ts`、`worker/src/catalog/document-types.ts`、`worker/src/pricing/pricing.test.ts`  
**Estimated scope：** M

#### Task 5：Task 僅執行與 Capture 自己的 Quote snapshot（M）

**說明：** Task 建立時複製/連結 Quote 的完整 execution snapshot 至可執行 Task/TaskStep；Snow P-full execution、usage 計費與 Capture/Release 只由 frozen snapshot 取得設定。執行路徑不得再解析 live `crew_versions`、呼叫 `getPublishedCatalog` 取 route，或使用固定 Snow 金額。

**Acceptance criteria：**
- [x] Reserve 金額等於 Quote 的 frozen R-card maximum；Snow 成功 Capture 由 snapshot rate-card unit/block/credits/max_units 與 usage 計算且 `capture ≤ reserve`；quote/capture 不再有任何獨立 `210_000`。
- [x] Quote 後 Admin 發布新的 Snow binding/rate，既有 Task 仍用原 snapshot；新 Quote 才採新設定。
- [ ] provider/mux/usage 任一步失敗會將 Task 標為 failed 並完整 Release 未 Capture 的 reservation。（既有 catch→release；真實 provider 失敗路徑待 Task 6）

**Verification：**
- [x] 新增 task-service tests：snapshot isolation、禁止 live catalog/crew re-resolution、Capture ceiling、failure Release（compensate path）。
- [x] 執行 `npm test -- --run worker/src/tasks worker/src/ledger`。
- [x] 以測試 catalog 建 Quote、publish 新版本、執行舊 Quote，檢查 task/ledger rows。

**Dependencies：** Task 4  
**Files likely touched：** `worker/src/tasks/service.ts`、`worker/src/tasks/types.ts`、`worker/src/ledger/service.ts`、`worker/migrations/`、`worker/src/tasks/tasks.test.ts`  
**Estimated scope：** M

### Checkpoint：Quote/Capture snapshot

- [x] Snow 的 pricing/task code 不含獨立 `210_000` Capture/estimate（改 R-card sum）；seed 僅作 published fallback。
- [x] Quote freezes catalog version、steps、allowed bindings、rate-card unit/block/credits/max_units 與 snapshot hash；舊 Quote 不受後續 publish 影響，Snow Task/TaskStep 不重新解析 live catalog/crew。
- [x] Intern 0 Credits 維持 0，無效 rate fail-closed，consume/reserve race 以補償測試證明可重試。
- [x] 成功路徑證明 Capture 不超過 Reserve；失敗 Release 待真實 provider（Task 6）。

### Phase 3：Slice 1（S1）— 真實 Snow、BGM mux、R2 與下載

#### Task 6：P-full Snow adapters 與 fail-closed Env wiring（M）

**說明：** 實作 P-full server-side adapters，依 Task 5 的 frozen steps/bindings 依序執行 vision → Seedream end-scene → Seedance I2V；以經所有權驗證的 Asset R2 bytes 作輸入，使用 bounded poll 和 idempotency 控制取得每個 billable step 可計費 usage。每次 live request 均由 `env.RUNWARE_API_KEY` 建構 registry；將 key 加入 `Env` 與 `setup-secrets.sh`（不使用 `wrangler vars`），移除 live path 的 module-global mock/registry。

**Acceptance criteria：**
- [x] 每個 Snow live/dev request 都依 frozen P-full steps/bindings 由 `env.RUNWARE_API_KEY` 建構 provider registry；無 key 回 `RUNWARE_API_KEY_MISSING`、Task failed/Release，絕不產出 mock artifact。
- [x] vision、Seedream end-scene 與 Seedance I2V adapters 均使用 snapshot 的 provider model/binding，而非 legacy `animator.standard`、單一-I2V shortcut 或 `.env` model fallback。
- [x] 只接受屬於 Task owner 的 Asset；從受控 R2 讀取 bytes 作為 Runware input，不可接受任意 client URL/object key。
- [x] poll 有明確上限/timeout，provider submission 與 retry 使用 idempotency key，provider usage 至少包含 Snow rate-card 所需的 duration/單位資料，且 diagnostics 不回傳 secret。

**Verification：**
- [x] P-full adapter request/response unit tests（step 順序、成功、無 key、asset ownership、R2 bytes、bounded timeout/idempotent retry、provider error）。
- [x] 執行 `npm test -- --run worker/src/providers worker/src/tasks`。
- [ ] 在隔離 dev credential 下，以一張 `design/snow/` 測試 JPG 確認 Runware 真實 request 與非 mock provider usage。

**Dependencies：** Task 5  
**Files likely touched：** `worker/src/providers/registry.ts`、`worker/src/providers/runware.ts`、`worker/src/env.ts`、`worker/src/tasks/service.ts`、`wrangler.jsonc`  
**Estimated scope：** M  
**Status：** DONE 2026-07-29（mux deferred Task 7 — silent MP4 to R2）

#### Task 7：M2 gate + `video_processor` Worker 可執行（M）— **re-aimed**

**說明：** M2 Workers ffmpeg.wasm gate（記錄於 `worker/src/media/m2-gate.md`）— **FAIL**。交付目標改為：讓 Catalog Worker **`video_processor.utility.local`**（route `tool.video_processor`／skill `skill.video.process`）在 SkillRunner 路徑可執行 `operation=mux_audio`；雪景樣本的 `audio_mux` internal step **只呼叫此 Worker／skill**，不得另建雪景專用 mux 模組當終態。

**Acceptance criteria：**
- [x] `skill.video.process` 在 host 綁定 runtime 時可產出真實 muxed MP4（video+audio tracks）；未綁定時誠實 `needs_container`（不假成功）。
- [x] 雪景樣本經 SkillRunner 呼叫 video_processor；frozen snapshot `audio_mux`／`tool.video_process.per_job` 計費（`job_count`）。
- [x] M2 gate 文件記錄 FAIL 理由與 Container／HTTP runtime 備援。
- [x] mux／runtime 失敗可識別並走 Task 5 Release 路徑。

**Verification：**
- [x] `npm test -- --run worker/src/media worker/src/skills worker/src/providers/runware`
- [x] `npm run video-processor:server` + `npm run video-processor:smoke`（ffprobe video+audio）；`--skill` = SkillRunner path

**Dependencies：** Task 6  
**Files likely touched：** `worker/src/skills/handlers/video-process.ts`、`worker/src/media/video-process-runtime.ts`、`worker/src/providers/snow-pipeline.ts`、`containers/video-processor/`  
**Estimated scope：** M  
**Status：** DONE 2026-07-29（local HTTP + SkillRunner；CF Container wrangler bind = Task 8 production enable）

#### Task 8：`video_processor` Container runtime 上線（M，條件式 — M2 FAIL 後必做）

**說明：** 將 ffmpeg 置於 `containers/video-processor`（Cloudflare Container 或同等 HTTP runtime）。Worker／SkillRunner 只傳受控 bytes／R2 refs；**同一** `skill.video.process` 契約服務雪景樣本與任何綁定 `video_processor` 的 Crew。

**Acceptance criteria：**
- [x] Container／HTTP runtime 只接受固定 `/mux` 契約，不接受任意 shell。
- [x] `resolveVideoProcessBackend(env)` 優先 `VIDEO_PROCESSOR` DO，其次 `VIDEO_PROCESSOR_HTTP_URL`。
- [x] consumer／Crew 無需知道執行位置；結果符合 Task 7 artifact contract。
- [x] R2 seed `platform/snow/music.mp3`（`npm run assets:seed:local`）；catalog `audio_mux.audio_asset_ref` 凍結同鍵。

**Verification：**
- [x] smoke + unit tests；deployment／rollback 記錄於 `containers/video-processor/README.md`
- [ ] Production wrangler `containers` + DO bind + image deploy（optional until shipping Container；local uses HTTP）

**Dependencies：** Task 7（M2 FAIL → 必做）  
**Files likely touched：** `containers/video-processor/`、`wrangler.jsonc`、`worker/src/env.ts`、`scripts/seed-platform-assets.mts`  
**Estimated scope：** M  
**Status：** DONE local／HTTP 2026-07-29；production Container bind = documented enable（not default in wrangler）

#### Task 9a：Snow artifact persistence 與受權下載 API（M）

**說明：** 在 mux 成功後才將真實 MP4 寫入 `ASSETS`、建立 artifact/version metadata，並新增 `GET /v1/artifacts/:id/download`。endpoint 必須驗證身分與 ownership、串流 R2 bytes，並將不存在與無權存取統一為 404；不可接受 client supplied object key。缺少 R2 object/metadata 時，`createArtifact` 不得成功或以 placeholder 宣告 Snow 成功。

**Acceptance criteria：**
- [ ] 成功 Snow Task 在 R2 有 muxed MP4、task artifact metadata 完整，且只有建立者可下載；不存在 R2 object 的 placeholder 不得建立成功 artifact。
- [ ] `GET /v1/artifacts/:id/download` 要求 auth、驗證 owner、串流 R2，且不存在/他人 artifact 均回 404。

**Verification：**
- [ ] 新增 artifact persistence/download route/service tests（ownership、stream、missing R2、404 unification）。
- [ ] 執行 `npm test -- --run worker/src/tasks worker/src/artifacts`。
- [ ] 內部 dev E2E 至 artifact download：上傳 JPG → Quote → Reserve → Runware → mux → R2 → 下載 MP4，以 `ffprobe` 驗證 video+audio。

**Dependencies：** Task 7，或 Task 8  
**Files likely touched：** `worker/src/tasks/routes.ts`、`worker/src/tasks/service.ts`、`worker/src/artifacts/`、`worker/migrations/`  
**Estimated scope：** M

#### Task 9b：TaskPage 與任務結果下載串接（S）

**說明：** 僅在 Task 9a 的 artifact contract 已測試後，將真實 `/tasks/:id` polling 成功狀態及 `/app/tasks`／`WorkerResultsPanel` 連至同一個受權下載 API，移除 Snow mock download 入口。

**Acceptance criteria：**
- [ ] 成功 Task 以 artifact ID 呼叫 Task 9a 的下載 API；pending/failed 不提供可用連結。
- [ ] `/tasks/:id` 與 `/app/tasks` 使用相同 API contract，UI 不顯示 R2 key、provider 或 model identifier。

**Verification：**
- [ ] 新增 web download behavior tests，並執行 `npm test -- --run apps/web/src` 與 `npm run build --prefix apps/web`。
- [ ] 手動 polling 至 succeeded 後下載並播放 Task 9a 寫入的 MP4。

**Dependencies：** Task 9a  
**Files likely touched：** `apps/web/src/lib/api.ts`、`apps/web/src/pages/TaskPage.tsx`、`apps/web/src/pages/TasksPage.tsx`、`apps/web/src/components/WorkerResultsPanel.tsx`  
**Estimated scope：** S

#### Task 10：更新 ADR-0007 的實作前提（S）

**說明：** 在本 sprint 內將 ADR-0007 對 SiliconFlow、`animator.standard` 與固定 210k 的過時描述標為已棄用並指向本計畫的 P-full published snapshot/R-card/M2 決策。

**Acceptance criteria：**
- [x] ADR-0007 不再把 SiliconFlow、`animator.standard` 或 210k 當成現行執行契約。
- [x] 文件明確連回 P-full published snapshot、R-card、artifact/download 與 M2/Container gate。

**Verification：**
- [x] 人工對照 `CONTEXT.md`、ADR-0008 與本計畫，確認無相互矛盾的現行描述。

**Dependencies：** Tasks 4、6、7  
**Files likely touched：** `docs/adr/0007-snow-scene-audio-postprocess.md`  
**Estimated scope：** S  
**Status：** DONE 2026-07-29（SiliconFlow → Runware silent + video_processor Worker；R-card not 210k）

#### Task 11：S1 release reservation 與真實 E2E gate（S）

**說明：** 將 Snow live execution 的 smoke/E2E 收斂成可重跑的 internal/beta release gate，驗證 publish→consumer→snapshot→Runware→mux→download 的完整垂直切片；此任務不做 PDF、Edit Crew、YT/GLB 或全面 GAP-28 改造。

**Status：** DONE（automation）2026-07-29 — fail-closed + live `--live` + `GET /v1/artifacts/:id/download`（`--download-check`／`--live` post-success assert）；human UI checklist optional in `tasks/todo.md`.

**Acceptance criteria：**
- [x] published catalog Snow Crew 依 P-full 執行 vision → Seedream end-scene → Seedance I2V，且 live run 無 mock artifact/legacy seed execution。
- [x] 成功 E2E 同時證明 Catalog version snapshot、R-card Reserve/Capture/Release 規則、R2 downloadable muxed MP4（automated smoke）。
- [x] 缺 `RUNWARE_API_KEY` 的 release smoke 明確 fail-closed，無 AI call、無 artifact、reservation 已 Release。
- [x] Authenticated artifact download HTTP 200、bytes > 1KB（session cookie；endpoint `/v1/artifacts/:id/download`）。

**Verification：**
- [x] 新增 `npm run snow:e2e:smoke`（`--check` / default fail-closed / `--live` / `--download-check`）；queue `input.asset_ids` 型別修正。
- [x] 保存 E2E metadata 於 `.scratch/snow-e2e/`（無 API key）；live artifact `snow-c518e8f2.mp4`；`download-check.json` HTTP 200 / 1137458 bytes。
- [ ] （可選）beta operator UI：login → Markets → snow → TaskPage download（見 `tasks/todo.md` 5-line checklist）。

**Dependencies：** Tasks 9a、9b、10  
**Files likely touched：** `scripts/snow-e2e-smoke.mts`、`package.json`、`.dev.vars.example`、`.env.example`、`tasks/todo.md`、`worker/src/queue/message.ts`  
**Estimated scope：** S

### Checkpoint：S1 Snow end-to-end

- [x] Admin publish → Markets/bootstrap → Quote snapshot → P-full Task 的 version/binding/rate card 可追溯且一致（automated live smoke）。
- [x] 真實 Runware I2V 結果經 Worker mux 存入 R2，smoke 下載 muxed MP4（video+BGM）；human UI play 仍建議。
- [x] `RUNWARE_API_KEY` 缺失 fail-closed 並釋放 reservation（`snow:e2e:smoke`）；無 mock live registry。
- [x] Task 9a 的 owner-checked R2 stream 先於 Task 9b UI 完成；不以遺失 R2 bytes 的 placeholder 宣告 artifact 成功。
- [x] M2 measurable gate 已記錄；Container／HTTP path 已按 Task 8 交付。
- [x] PDF E2E 與 Edit Crew CRUD 未被納入本 sprint。


## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| published JSON 與 legacy normalized D1 同時被讀取 | High | Task 1 先切公開 consumer read path，Task 4/5 再移除 pricing/execution 的 seed/legacy truth；以 publish-version tests 防回歸。 |
| rate-card schema 無法完整表達 Snow duration/usage | High | Task 4 先定義 Snow 所需 unit、ceiling 和 snapshot schema，加入 golden tests；不以 210k 常數暫時繞過。 |
| Quote 與執行間 Admin publish 造成改價/改模型漂移 | High | Task 4 持久化完整 snapshot，Task 5 只讀 snapshot；測試 publish-after-quote。 |
| Quote consume 與 Reserve 間的競態遺失可執行 Quote | High | Task 4 將 consume/reserve 原子化，或失敗後補償/撤銷 consume；加入 concurrency test。 |
| Runware API key 未被 Worker Env 正確注入 | High | Task 6 在 `Env`、`setup-secrets.sh` 和 release smoke 同時驗證；缺 key 一律以 `RUNWARE_API_KEY_MISSING` fail-closed/Release。 |
| Workers 無法在 CPU、memory 或 bundle 限制內 mux | High | Task 7 以預先定義的可量測 M2 gate 實測真實 MP4/BGM，並平行準備 Container；未達標即執行 Task 8，而非交付 silent video。 |
| mux/retry 或遺失 R2 object 導致假成功、重複 artifact/Capture | High | 以 task/artifact idempotency、R2 existence check、既有 Quote/ledger state 和 queue retry test 保證只 Capture 一次且不建立 placeholder artifact。 |
| download endpoint 泄漏 R2 key 或跨使用者 artifact | High | Task 9a 使用 artifact metadata + authenticated owner check、R2 stream，且不存在/未授權統一 404；不接受 client supplied object key。 |
| `apps/web` 存在兩條 Tasks UI（真實 TaskPage 與 mock `/app/tasks`） | Medium | Task 9b 在 Task 9a artifact contract 完成後以同一 API 整合或移除 Snow mock action，並於 checkpoint 手動驗證兩入口。 |
| ADR-0007 仍引用 legacy 前提 | Medium | Task 10 於 sprint 中更新 SiliconFlow／`animator.standard`／210k 描述並連回現行決策。 |

## Locked decisions

1. **S1 Snow pipeline = P-full：** 採完整 catalog/v5 internal steps：vision → Seedream end-scene → Seedance I2V → BGM mux。此結構決定 execution snapshot step schema、rate cards、TaskStep 數量與 E2E fixture。
2. **Snow pricing = R-card：** Quote/Capture 以 published catalog rate-card sums 為準：每個 billable step 的 `max_units × rate`，並凍結於 `execution_snapshot`。legacy `210_000` 不是 Capture truth。

M2 gate 維持 Workers M2 優先；量測 gate 未達標即執行已定義的 Container fallback。
