# btai.work MVP 架構

> 現行拓撲摘要。產品範圍與術語見根目錄 `CONTEXT.md`；細節見 `plan/mvp-spec.md`、`docs/adr/`。

---

## 裁決摘要

| 領域 | MVP |
|------|-----|
| Cloudflare 全核心 | Workers API、Pages、D1、R2、KV、Queues、DNS；（local_tool 重媒體）Containers 見 `plan/tool-skills-platform.md`；skills→tools 研究見 `docs/research/skills-to-tools-possibilities.md` |
| 前端 | React + Vite；`apps/web` → Pages；同一 build → Tauri |
| Admin | `apps/admin` → `admin.btai.work`（ADR-0009）；**zh-TW only**／無 responsive；`admin_users` password auth |
| PWA | manifest + SW + install；mobile-first；無 upload outbox |
| Desktop | Tauri 2，**macOS only**（Windows Phase 2）；`btai://auth/callback` |
| i18n | en、zh-TW、zh-CN（ADR-0005）— **僅 consumer** |
| Sync | `bootstrap` + `/sync/*` + IndexedDB；無 WebSocket |
| AI | **Runware + OpenRouter**（ADR-0008）；SiliconFlow 棄用 |
| Phaser / Capacitor / Email OTP | 不做 |

---

## 部署拓撲

```
Cloudflare DNS
  btai.work       → Pages（apps/web）— consumer；i18n + mobile-first
  admin.btai.work → Pages（apps/admin）— 營運台；zh-TW only／無 responsive（ADR-0009）
  api.btai.work   → Worker（Hono /v1/* + /v1/admin/*）+ Queues consumer
                    ├─ D1 / R2 / KV
                    ├─ Catalog／Model Registry（深模組；draft→publish）
                    ├─ AdminAuth（admin_users；≠ consumer Auth）
                    ├─ ProviderRegistry
                         ├─ Runware adapter
                         └─ OpenRouter adapter
                    └─ SkillRunner（tool.* → skill_id；`worker/src/skills/`）
                         ├─ worker handlers（圖／md／輕 PDF）
                         └─ container adapter（ffmpeg 等）
Browser / PWA / Tauri WebView（consumer = 同一 React build）
Admin 桌面瀏覽器 → admin.btai.work（獨立 build）
```

Stripe webhook → `POST /v1/webhooks/stripe`。Secrets 用 `wrangler secret put`。Env：`RUNWARE_API_KEY`、`OPENROUTER_API_KEY`、bootstrap 用 **`ADMIN_LOGIN`／`ADMIN_PASS`**（hash 進 `admin_users`；真值勿 commit）。Admin session／cookie 綁 `admin.btai.work`（與 consumer session **完全**分離）。

---

## AI 路由（ADR-0008）

```
Worker（角色，用戶可見）
  → Model Registry（logical model + abilities + rate cards + bindings）
       ├─ Runware adapter
       └─ OpenRouter adapter
```

- 預設 binding：最快＋最便宜；fallback = **同模型、不同 provider**（從不比 rate basis 更貴）
- Catalog rate = 最貴 provider 成本 × 2（設價時 bake-in）
- 用戶不看模型／provider／model ID；Build 只選 **職級**；免費 → **實習生**、0 Credits；**無**底薪
- 官方：雪景 I2V／圖像 → Runware；PDF writer → OpenRouter（dual-bind OK）
- Capture：rate-card **單位批次**；不 ceil 未滿批次；數字過渡 = v0 seed
- **Admin** 經 `/v1/admin/*` 改 **draft**，再 `publish` → Catalog 寫入 published 並 bump `catalog_version`（見 `plan/admin-panel.md`）

---

## 產品路徑

```
Landing → Google 登入 → bootstrap
  → Markets（官方 Crew）或 My Crews（Edit Crew）
  → Run／Execute → Quote → Reserve → Queue → 輪詢 → Artifact
並行：PWA 安裝／Tauri／Wallet Top-up

營運：admin.btai.work → admin_users 登入 → Users／Workers／Crew／Usage
```

Wallet／Task／**My Crews 寫入** **不**經 `/sync/mutations`。My Crews = **專用 Crew CRUD** + bootstrap 列表。帳本：**Quote → Reserve → Capture → Release**（ADR-0004）；Capture 按 rate-card **單位批次**（不 ceil 未滿批次）。Catalog 執行期寫入 **僅** Admin → Catalog.**publish**（draft 不可見於 consumer）。

---

## Sync（MVP）

| Endpoint | 用途 |
|----------|------|
| `GET /v1/bootstrap` | 冷啟動：user、wallet、locale、active tasks、catalog version、**My Crews 列表** |
| `GET /v1/sync/changes` | 增量 pull |
| `POST /v1/sync/mutations` | outbox（MVP：locale 等低風險偏好；**不含** Crew） |
| Crew CRUD | `POST/PATCH/DELETE /v1/crews`（專用；非 sync） |
| Admin | `/v1/admin/*`（Users／Workers／Model routes／Crew／Usage；ADR-0009） |
| Task 進度 | 專用 API 輪詢 |
| Wallet | `GET /v1/wallet`／bootstrap；focus refresh |

衝突：偏好 LWW；財務／執行 server authoritative + Idempotency-Key。

---

## Monorepo

```
apps/web/       React + Vite + PWA + i18n（consumer）
apps/admin/     React + Vite；admin.btai.work（zh-TW only／無 responsive）
apps/desktop/   Tauri 2（macOS）
packages/sync/  IndexedDB、cursor、outbox
worker/         Cloudflare Worker + queue consumer（含 /v1/admin）
plan/           規格與 seed
```

---

## 深模組 seam（實作指引）

| Module | 小接口（呼叫端需知） | 藏在裡面 |
|--------|----------------------|----------|
| **Catalog／Model Registry** | `resolveRoute`、`quoteForCrew`、`listPublicWorkers`、`patchDraft*`、`publishDraft` | draft／published、bindings、abilities、rate cards、seed 載入、`catalog_version` bump、不變式 |
| **AdminAuth** | `login(username, password)`、`requireAdmin(session)`、`bootstrapFromEnv()` | `admin_users` hash、admin cookie、env `ADMIN_LOGIN`／`ADMIN_PASS`、fail closed |
| **ProviderRegistry** | `execute(binding, input)` | Runware／OpenRouter adapters、retry（**僅生成式 AI**） |
| **SkillRunner** | `run({ skill_id, input, config })` | Registry 分派、`config_schema` 驗證、first-party handlers（含 stub／ready）、flat usage；見 `plan/tool-skills-platform.md`、`worker/src/skills/` |
| **Admin UI** | 薄：表單 → admin API | 不做業務規則；固定 zh-TW |

刪除測試：若拿掉 Catalog 模組，Quote／Execute／Admin 設價複雜度應散回 N 處 — 故 Catalog 必須深、Admin UI 必須薄。AI 與 local_tool **分模組**（ProviderRegistry ≠ SkillRunner），避免把 ffmpeg 塞進 provider 適配器。

---

## Local tools／Skills（摘要）

- Catalog Worker（角色）≠ Skill 實作 ≠ AI Provider。
- MVP→v1：**單一 api Worker 內 Skill Registry**（`skill_id` 分派）；**不**用 Workers for Platforms 載入 first-party skills。
- 長任務：既有 Queue（可加 Workflows）；重媒體：Containers。
- 細節與新工具優先序：`plan/tool-skills-platform.md`；P3+ 可行性深潛：`docs/research/skills-to-tools-possibilities.md`。

---

## 相關 ADR

| ADR | 主題 |
|-----|------|
| 0001 | 不用 Phaser |
| 0002 | 不用 Email OTP |
| 0003 | PWA + Tauri macOS |
| 0004 | Credits 顯示／Wallet 帳本 |
| 0005 | i18n（**僅 consumer**） |
| 0006 | 第二官方 Crew（PDF） |
| 0007 | 雪景 BGM 後處理 |
| 0008 | 多 provider + rate cards |
| 0009 | admin.btai.work + Admin RBAC |