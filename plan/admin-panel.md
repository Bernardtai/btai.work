# Admin Panel（admin.btai.work）

> MVP **前期軌**：在 consumer 前端完整化之前，用營運台鎖定 Worker／Model／Credits。  
> 權威：ADR-0009、`CONTEXT.md`、`plan/worker-catalog.schema.md`、`plan/worker-roster.md`。

---

## 產品約束

| 約束 | 說明 |
|------|------|
| Host | `admin.btai.work` |
| 登入 | **完全獨立於 consumer**：username／password → `admin_users`；**非** Google OAuth；**非** `users.is_admin` |
| 首帳 | Bootstrap 自 **`ADMIN_LOGIN`**／**`ADMIN_PASS`**（env **名稱**；真值僅 secrets／本機 `.env`，勿進文件） |
| 版面 | **全螢幕桌面**；**不做** responsive |
| 語系 | **固定 zh-TW only**；**不做** i18n／Language switcher |
| 技術 | 建議 `apps/admin`（React + Vite）；呼叫 `api.btai.work/v1/admin/*` |
| 深度模組 | UI **薄**；行為集中在 **Catalog／Model Registry** 與 **AdminAuth** |

---

## AdminAuth（獨立身份面）

### 模型（已鎖定）

```
admin_users（營運帳）     ≠     users（創作者／Google OAuth）
admin_sessions            ≠     consumer sessions
```

| 項目 | 決策 |
|------|------|
| 表 | **`admin_users`**：`id`、`username`（unique）、`password_hash`、`status`、timestamps |
| 驗證 | `POST /v1/admin/session`：username + password → 核對 hash → 發 admin cookie／session（host 綁 `admin.btai.work`） |
| Bootstrap | Worker／migration 啟動時：若 `admin_users` **無任何列**，且 `ADMIN_LOGIN`＋`ADMIN_PASS` 皆有設 → 建立首帳（**hash 後寫入**，永不存 plaintext）。若 production 且庫空且 env 缺 → **fail closed** |
| 後續帳號 | 已登入 admin 可建立／停用其他 `admin_users`（MVP 可極簡）；**不**從 consumer `users` 提權 |
| 明確不做（MVP） | Google Admin OAuth、`users.is_admin`、共用 consumer cookie、用 `users.role = 'admin'` 當守衛 |

### 安全備註

- 密碼演算法：argon2id 或 bcrypt（實作時擇一鎖進 AdminAuth）
- 輪換：上線前輪換 bootstrap 密碼；勿長期把同一 plaintext 留在本機以外的共享處
- **勿**把 `ADMIN_PASS` 真值寫進 ADR／plan／commit；文件只寫 env **名稱**
- 既有 D1 skeleton 的 `users.role IN ('user','admin')` = **遺留**；Admin 軌 **忽略**，勿當 AdminAuth 來源

### Schema 筆記（GAP-30：`worker/migrations/0004_admin_catalog.sql`）

```sql
-- 已落地；欄位語意鎖定
CREATE TABLE admin_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'disabled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE admin_sessions (
  id TEXT PRIMARY KEY,
  admin_user_id TEXT NOT NULL REFERENCES admin_users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT
);

-- Catalog draft／published JSON documents + publish audit events
-- 見 0004_admin_catalog.sql
```
---

## Catalog 變更策略（已鎖定：draft → publish）

> Deep-module：Admin UI／多個 PATCH handler **不**各自改 published 列。  
> **唯一寫入 seam** = Catalog 模組；UI 只呼叫小接口。

### 為何不用「活改 published」

- 活改會讓 consumer 在半編輯狀態下 Quote／Execute（rate、binding、abilities 不一致）
- 已有 `catalog_version`＋Quote 快照語意；publish 一次 bump 最乾淨
- 單一 publish 路徑 = 測試面小、audit 也好記

### 運作方式

```
seed JSON（plan/worker-catalog.json）
  → migration／bootstrap 寫入 DB（初版 = published + 可複製為 draft）
Admin 編輯
  → 只改 **draft** 工作副本（Workers／model_routes／abilities／rate_cards／官方 Crew）
Admin 按「發布」
  → Catalog.publish()：驗證不變式 → 原子替換 published → bump catalog_version → audit
Consumer／Quote／Execute／GET /v1/workers
  → **只讀 published**（依 catalog_version）
```

| 層 | 誰擁有 | 說明 |
|----|--------|------|
| Seed JSON | Repo | 規格＋初次／空庫 bootstrap；**非**執行期熱路徑真相 |
| Draft（DB） | Catalog | Admin 編輯中；consumer **不可見** |
| Published（DB） | Catalog | 執行期真相；讀徑：`resolveRoute`／`quoteForCrew`／`listPublicWorkers` |
| Quote 快照 | Task／Quote | 建立時凍結當時 `catalog_version`；後續 publish 不改舊 Quote |

### Catalog 深模組小接口（建議）

| 接口 | 行為（藏細節） |
|------|----------------|
| `getPublishedCatalog()`／`resolveRoute`／`quoteForCrew`／`listPublicWorkers` | 讀 published only |
| `getDraft()`／`patchDraftWorker`／`patchDraftModelRoute`／`patchDraftRateCard`／`patchDraftCrew` | 改 draft；**不** bump version |
| `publishDraft({ adminId })` | 驗證 → 切換 published → bump `catalog_version` → audit |
| `discardDraft()` | 可選：draft 重置為現行 published |

Admin HTTP 路由是薄 adapter；**禁止** route handler 直接 `UPDATE` published rate／binding。

### Admin 各區如何改 Catalog

| 區 | Draft 可編 | Publish 時 |
|----|------------|------------|
| **Workers** | 角色卡（人名、職級、擅長、`enabled`） | 隨 catalog publish |
| **Model routes** | `logical_model`、abilities、bindings[] | 同上；須通過「fallback＝同 logical model」等不變式 |
| **Rate cards** | `credits_per_unit_block`／`unit_block_size`；實習生保持 0 | 同上；bump version 後新 Quote 用新價 |
| **官方 Crew** | 步驟、綁定 Worker、`executable`、展示文案 | 同上 |
| **Users** | **不**經 Catalog（consumer 用戶唯讀／排查） | n/a |
| **Usage** | MVP 空殼 | n/a |

Kill switch（`enabled = false`）：可允許 **緊急 published patch**（單一欄位）若實作成本低；預設仍走 draft→publish。若做緊急通道，必須經同一 Catalog 模組並寫 audit＋bump version。

### Seed vs DB（執行期）

| 階段 | 真相來源 |
|------|----------|
| 空庫／新環境 | Seed JSON → Catalog bootstrap → published |
| 日常營運 | **DB published**（Admin publish 之後） |
| 規格演進 | 改 repo seed＋migration／import 工具；**勿**假設 redeploy JSON 覆蓋 Admin 已發布內容（衝突策略：migration 文件化；預設不靜默覆蓋） |

---

## 資訊架構（四區）

### 1. Users（consumer）

- 檢視已註冊 **consumer** 用戶（id、email／顯示名、建立時間、Credits 餘額摘要）
- MVP：**不**在此區「設為 admin」（admin 只存在於 `admin_users`）
- 可另設極簡「營運帳號」子頁管理 `admin_users`（建立／停用）；與 consumer 列表分開
- **不**做完整客服工單；停用 consumer 帳號可後續

### 2. Workers（員工）

對齊領域分層（**勿**在 Admin 把 Worker 與 Model 混成同一實體）：

```
Base Worker（角色卡：人名、職級、擅長）
  └─ model_route → Logical model
        ├─ abilities（vision／thinking／options…）
        ├─ rate_cards（Credits 單位批次）
        └─ bindings[]（provider + provider_model_id）
```

**列表 UX（2026-07-28）**

| 項目 | 決策 |
|------|------|
| 導航／標題 | **員工**（Workers） |
| 主 CTA | **新增員工**（非「發布 Catalog」） |
| 發布 | 次要：draft≠published 時顯示「發布變更」；或之後可移至設定 |
| 欄位 | 人名（en·繁·簡）、角色、職級、**輸入／輸出模態分欄**、用戶面向 **Credits 範例**、狀態 |
| **不**顯示 | model route、provider、tags（tags 在詳情） |

Admin 可（皆對 **draft**，經「發布」生效）：

| 能力 | 說明 |
|------|------|
| 列表／詳情／編輯 | 每名員工可點進編輯：人名三語、職級、模態 in／out、description、tags、rate cards、provider＋cost basis、config／abilities |
| 新增員工 | `POST /v1/admin/workers` → draft、`status: draft`；Catalog 驗證 |
| 設價 | 編輯所綁 rate card（`credits_per_unit_block`／`unit_block_size`）；實習生保持 0 |
| 綁定 | 編輯／切換 provider binding（Runware／OpenRouter）；遵守 ADR-0008 fallback＝同 logical model |
| Abilities／Config | 經 model_route PATCH；見 schema |
| Dev auto-seed | `ENVIRONMENT=development|test` 且 D1 `catalog_version` base ≠ bundled seed → 自動覆寫 **draft + published**（見上文）；production 僅空庫 bootstrap |
| 啟停 | `status`／`enabled`／`executable` |

**身份模型（2026-07-28）**

- 每位員工 = **恰好一個**邏輯模型；`id` = `{role}.{tier}.{model-slug}`（例 `clerk.intern.deepseek-v4-flash`）
- 同職稱／職級可有多名員工（不同模型＋不同人名）
- 列表「模型」欄：顯示邏輯模型 display name + `provider: provider_model_id`
- 編輯頁醒目顯示單一 Model、輸入／輸出模態 badge、provider bindings CRUD＋成本

**本地工具產品族（2026-07-29 · `local-tool-config-mvp-v2`）**

- 退役 catch-all `*.utility.utility-local`；改為三族：`document_assembler`／`image_converter`／`video_processor`（id 結尾 `.utility.local`）
- `worker_kind: local_tool`；route `tool.document_assembler` 等；**無** `logical_model_id`／AI bindings；route 可含 `skill_id`／`runtime`
- Flat rate card：文件組裝 **10**／圖片轉檔 **2**／影片處理 **5** Credits／job（非 AI 2× 公式）
- `config_schema` MVP 旋鈕（比例／品質／locale／operation 等）見 `plan/tool-skills-platform.md` §2；catalog 已 additive 擴充
- 官方 Crew：PDF step 3 → 文件組裝員；stub `official.short-video-mux` → 影片處理員
- Admin 列表應顯示「local_tool · 無 provider binding」與上述 Credits；**execute runtime 仍為 gap**（SkillRunner planned；**非** WfP 動態腳本）
- 詳見 `plan/tool-skills-platform.md`、`plan/worker-roster.md`、`plan/worker-catalog.json` `pricing_research.local_tool_flat_fees`；P3+ 工具研究：`docs/research/skills-to-tools-possibilities.md`

**本地 catalog 自動同步（development）**

- Worker 在 `ENVIRONMENT=development|test` 時，若 D1 `catalog_documents` 的 `catalog_version` **base**（去掉 `+p…` 發布後綴）與 `plan/worker-catalog.json` 不符，會在 Admin 請求時**自動覆寫 draft + published**。
- Production 僅在資料庫完全沒有 published 時 bootstrap，**不會**靜默覆寫。
- Admin `/workers` 不再提供「重新載入／補齊 seed／從 seed 重載」按鈕；日常開發重啟 API 後刷新頁面即可看到完整欄位。

**Seed 更新後（定價／模型 enrich）**

1. `node docs/research/scripts/enrich-worker-catalog.mjs`（需要時）
2. `node docs/research/scripts/validate-worker-catalog.mjs`
3. 確認 `plan/worker-catalog.json` 的 `catalog_version` 已 bump（與舊 D1 不同）
4. 重啟 `wrangler`／Admin API → 下一筆 Admin 請求會 auto-refresh D1
5. 開啟 `http://localhost:5174/workers` 確認人名／模態／收費有值

（進階／測試仍保留 API：`POST /v1/admin/catalog/reload-draft-from-seed`、`sync-seed-overlays`；UI 不暴露。）

**用戶自建 Worker CRUD 仍不做**（Out of scope）；此區是 **官方 Base Worker／Model Registry** 營運。

### 3. Crew

- 管理 **官方 Crew**（雪景、PDF）：步驟、綁定的 Worker、`executable`、展示文案（draft→publish）
- 檢視 **使用量與排名**（執行次數、成功率、Credits 消耗彙總）— MVP 可用簡單聚合；細項可後補
- 用戶 My Crews：**唯讀列表／排查**即可；不在 Admin 當編輯器

### 4. Usage

- MVP：**空白佔位**（「即將推出」／Coming soon）
- 後期：全站用量、用戶購買 Credits vs provider USD 成本、整體營收

---

## 建議 API 表面（深模組接口）

小接口、多行為（Admin UI 與測試共用同一 seam）：

| Method | Path | 用途 |
|--------|------|------|
| POST | `/v1/admin/session` | username／password 登入 |
| GET/DELETE | `/v1/admin/session` | 登入狀態／logout |
| GET | `/v1/admin/users` | **consumer** 用戶列表 |
| GET/POST | `/v1/admin/admin-users` | 列表／建立營運帳（可 MVP 極簡） |
| PATCH | `/v1/admin/admin-users/{id}` | 停用等（**非** consumer user） |
| GET | `/v1/admin/catalog/draft` | 讀 draft 工作副本 |
| POST | `/v1/admin/workers` | draft：新增員工（預設 `status: draft`） |
| GET | `/v1/admin/workers/{key}` | draft：員工詳情＋所綁 rate／model_route |
| PATCH | `/v1/admin/workers/{key}` | draft：角色卡 |
| PATCH | `/v1/admin/model-routes/{id}` | draft：logical model、abilities、bindings、config_schema |
| PATCH | `/v1/admin/rate-cards/{id}` | draft：Credits 設價 |
| POST | `/v1/admin/catalog/sync-seed-overlays` | （進階／測試）補齊 draft 空欄；Admin UI 不暴露 |
| POST | `/v1/admin/catalog/reload-draft-from-seed` | （進階／測試）整份 draft＝seed（需 `confirm`）；日常改靠 dev auto-seed |
| GET/PATCH | `/v1/admin/crews/{id}` | draft：官方 Crew |
| POST | `/v1/admin/catalog/publish` | **發布**：驗證 → published → bump `catalog_version` → audit |
| POST | `/v1/admin/catalog/discard` | 可選：draft 重置為 published |
| GET | `/v1/admin/crews/{id}/stats` | 使用量／排名用聚合 |
| GET | `/v1/admin/usage` | MVP 可回 501 或空 payload |

建議寫 **audit log**（誰在何時 publish／改了哪些實體；GAP-31 實作細項）。

---

## 與 consumer 的 seam

| Consumer（`btai.work`） | Admin |
|------------------------|-------|
| Google OAuth session | `admin_users` password session |
| `GET /v1/workers` Role-forward 唯讀 published | 完整 model／provider／abilities（draft＋publish） |
| 職級選擇；永不 model ID | 可看／改 model ID |
| i18n（en／zh-TW／zh-CN）+ mobile-first | **zh-TW only**；桌面 only |
| 不可寫 catalog | 唯一執行期寫入路徑（經 Catalog.publish） |

---

## 驗收（Admin 軌）

- [x] 非 `admin_users` session 無法呼叫 `/v1/admin/*`（除 session 登入）
- [x] 空庫＋`ADMIN_LOGIN`／`ADMIN_PASS` 可 bootstrap 首帳；production 缺 env 且無 admin → fail closed
- [x] 密碼僅以 hash 存於 `admin_users`；文件／repo 無 plaintext
- [x] Admin 改 draft 後，**未 publish 前** published 不變；publish 後 bump `catalog_version`（測試覆蓋）
- [ ] Consumer `GET /v1/workers` 改讀 published JSON 且仍不暴露 model ID（現行仍讀正規化 seed 表）
- [~] Users／Workers／Crew 三區可用；Workers＝**員工**列表＋詳情編輯＋新增；Usage 為空殼
- [x] UI 固定 zh-TW、無語系切換、無手機版 layout 需求（`apps/admin`）
