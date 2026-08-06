# btai.work 商業計劃書 v1.1
## Business Tools AI on Work — 虛擬 AI 工作室（MVP 對齊版）

> 本文件為 **grilling 決策後的精簡商業計劃**，與 `CONTEXT.md`、`plan/mvp-spec.md` 一致。  
> 完整願景與歷史背景見 `docs/btai_work_business_plan_v1.md`（已標記過時）。

---

## 一、執行摘要

**btai.work** 是以遊戲化語彙呈現的虛擬 AI 工作室。MVP 不追求完整遊戲世界，而是先驗證一條可付費、可重複的核心創作路徑。

| 項目 | MVP 決策 |
|------|----------|
| 目標用戶 | **個人內容創作者**（YouTuber、自媒體、社群經營者） |
| 核心輸出 | **2 個可執行官方 Crew**：雪景短片（照片→5s MP4）；結構化 PDF 工作室（文字／.md→插圖 PDF） |
| 變現 | 免費試用（約 2 次）+ **Credits** 按次消耗 + **Stripe Top-up** |
| Crew 來源 | **僅平台官方**，累積約 10 個官方 Crew 後再開放創作者 |
| 介面 | 功能型 Studio + CSS 像素風；**Web + PWA 可安裝 + Tauri 2 桌面（MVP 先 macOS）**；**不用 Phaser** |
| 語言 | **en、zh-TW、zh-CN**；`Accept-Language` 偵測，fallback `en` |
| AI | **100% SiliconFlow** 生產路徑 |
| 付款幣種 | Stripe Top-up **僅 USD** |
| 平台部署 | **Cloudflare 全核心**（Workers、Pages、D1、R2、KV、Queues、DNS） |
| 認證 | **僅 Google OAuth** |

**核心價值主張**：讓個人創作者用最少步驟產出可發佈作品——雪景短影片或結構化插圖 PDF；在手機、瀏覽器或 macOS 桌面都能**極易使用**；計價以 **Credits** 透明呈現。

---

## 二、問題與機會

### 2.1 目標用戶痛點

個人內容創作者想為社群貼文增加季節氛圍或視覺變化，但現況是：

| 痛點 | 現狀 |
|------|------|
| 工具分散 | 需在多個 AI 視頻平台間切換，流程不連貫 |
| 計價不透明 | 模型成本、按秒計費難以預估，容易超支 |
| 品質不穩 | 同樣輸入每次結果差異大，難以規模化產出 |
| 技術門檻 | 工作流工具（n8n、Make）對非技術創作者門檻過高 |

### 2.2 MVP 聚焦理由

先不做「全能 AI 工作室」，而做**兩條端到端可驗證的創作路徑**：

- **雪景短片**：輸入簡單（一張照片）→ 5 秒 MP4
- **結構化 PDF 工作室**：輸入文字／.md → 多 step 插圖 PDF

兩者皆定價透明、財務可審計（Quote → Reserve → Capture / Release），並證明單步與多步 Crew 均可執行。

驗證通過後，再擴展更多官方 Crew 與長期願景中的 Virtual Studio。

---

## 三、MVP 產品

### 3.1 可執行官方 Crew（2）

#### Crew 1：雪景短片（Snow Scene Short）

```
Landing → Google 登入 → 選「雪景短片」→ 上傳照片 → 確認 Quote
  → Reserve Credits → Queue 執行 I2V → 輪詢進度 → 預覽／下載 MP4
```

| 項目 | 規格 |
|------|------|
| 輸入 | 1 張 JPG／PNG 照片 |
| 輸出 | 5 秒雪景氛圍 MP4 |
| Worker | `animator.standard`（Image → Video） |
| 計價 | 210,000 Credits／次（`video_5s` profile） |

#### Crew 2：結構化 PDF 工作室（Structured PDF Studio）

```
Landing → 登入 → 選「結構化 PDF 工作室」→ 貼上文字／上傳 .md → Quote
  → writer（結構化 MD）→ graphic_designer（各節插圖）→ format_converter（鎖定模板 PDF）
```

| 項目 | 規格 |
|------|------|
| 輸入 | 文字貼上 + 可選 `.md`（MVP 不做 PDF/Word 上傳） |
| 輸出 | 鎖定現代模板的插圖 PDF |
| Workers | `writer.standard` → `graphic_designer.standard` → `format_converter.utility` |
| 計價 | 依字數 + 插圖張數（`text_fast` + `image_generate`）；utility 0 Credits |

詳見 `plan/mvp-spec.md` §結構化 PDF 工作室、ADR-0006。

### 3.2 MVP 頁面與平台（6 頁 + 跨平台）

1. **Landing** — 產品介紹、語言切換、登入／PWA 安裝提示
2. **Login** — Google OAuth（Web）；Desktop 經系統瀏覽器
3. **Crew catalog** — 官方 Crew（MVP 執行：**雪景短片**、**結構化 PDF 工作室**）；展示其餘 Worker 能力
4. **Execute** — 上傳、Quote、開始製作
5. **Task progress** — 輪詢、預覽、下載
6. **Wallet** — Credits 餘額、加值、記錄（**不顯示 Token**）

**平台**：同一 React build 部署至 Cloudflare Pages（PWA）；Tauri 2 包裝供 **macOS**（Windows Phase 2）。

### 3.3 MVP 明確不做

- Phaser 遊戲層、工作室地圖、Worker sprite 動畫
- 指揮官自然語言建 Crew
- 用戶自建／編輯 Crew
- Email OTP 登入
- Stripe 訂閱（Starter／Pro／Expert）
- Marketplace、創作者分成
- WebSocket 即時進度
- 多於 2 個用戶可執行 Crew（MVP 固定 2 個）
- PDF／Word 上傳作為 PDF Crew 輸入
- Capacitor 原生 App（以 PWA 代替行動安裝）
- Stripe 多幣種（MVP USD only）

---

## 四、商業模式

### 4.1 Credits 經濟（對外）與內部用量（不展示）

平台內**用戶唯一**計價與顯示單位為 **Credits**。Stripe、Wallet、Quote 皆用 Credits。

**內部**（Admin／對帳）：provider model tokens、秒數、張數、USD cost — 寫入 `task_steps`，**不進 UI**（ADR-0004）。

| 項目 | 內容 |
|------|------|
| 試用 | 新用戶註冊贈 **420,000 promotional Credits**（約 2 次雪景執行） |
| 單次消耗 | 雪景短片 **210,000 Credits** |
| 加值 | MVP **僅 Stripe Top-up**（`topup_1m`：USD 12 → 1,000,000 Credits） |
| 訂閱 | Phase 2+（Starter／Pro／Expert） |

### 4.2 財務護欄

- 執行前 **Quote** 顯示預計與最高預留 Credits
- 確認後 **Reserve**，成功 **Capture**，失敗 **Release**
- **Idempotency-Key** 防重複扣款
- UI 不暴露模型名稱、provider 成本

### 4.3 MVP 收入模型

MVP 階段收入來源單一：**Credits Top-up**。  
試用 Credits 為獲客成本；轉化指標為試用用盡後的首次加值率。

| 指標 | MVP 目標方向 |
|------|-------------|
| 試用 → 加值轉化 | > 5% |
| 單次 I2V 毛利率 | 覆蓋 provider + 基礎設施（見定價文件 3× 底線） |
| 重複使用 | 完成 1 次後 7 日內再次執行 |

---

## 五、用戶旅程

### 5.1 首次使用

```
1. 在 Landing 了解「一張照片變雪景短片」
2. Google 一鍵登入
3. Wallet 顯示試用 Credits（≥420,000）
4. 選「雪景短片」→ 上傳照片 → 確認 Quote
5. 等待進度 → 預覽／下載 MP4
6. 試用用盡 → 引導 Wallet Top-up
```

### 5.2 日常使用

```
登入 → Catalog 選 Crew → Execute → 下載 → （餘額不足時）Top-up
```

MVP 不設每日簽到、邀請獎勵或 Marketplace 交易；專注於「完成一次創作」的核心循環。

---

## 六、Crew 策略

### 6.1 MVP：官方 Crew Only

- 所有可見 Crew 由平台建立、發布、維護
- 用戶只能**選擇與執行**，不能編輯或上架
- 確保品質、定價與支援成本可控

### 6.2 擴展節奏

| 階段 | Crew 數量 | 開放程度 |
|------|----------|----------|
| MVP | **2**（雪景 + 結構化 PDF） | 僅官方 |
| Phase 2–4 | 3–9 | 僅官方，逐步增加場景／風格 |
| Phase 5+ | ≥10 | 評估開放創作者自建與 Marketplace |

---

## 七、技術概要

對齊 `docs/btai_work_tech_stack_architecture.md` **v2**，並以 grilling 決策覆寫 MVP 子集。

| 層面 | MVP 決策 |
|------|----------|
| 前端 | React + Vite + PWA + i18next（en／zh-TW／zh-CN） |
| 桌面 | Tauri 2（**MVP macOS only**） |
| 樣式 | Tailwind + CSS 像素風 |
| 後端 | Cloudflare Workers + Hono |
| 靜態 | Cloudflare Pages |
| 資料 | D1、R2、KV |
| 非同步 | Cloudflare Queues |
| 同步 | bootstrap + `/sync/*` + IndexedDB |
| 進度 | 輪詢 2–3s |
| AI | SiliconFlow **100% 生產路徑**（8 Worker seed；2 Crew 可執行） |
| 認證 | Google OAuth + Desktop flow |
| 付款 | Stripe Top-up（USD） |

**MVP 與 v2 完整願景差異**：無 Phaser、無 Email OTP、無訂閱、無 Marketplace。

詳細：`plan/mvp-spec.md`、`plan/architecture.md`、`docs/adr/0003`–`0008`。

---

## 八、里程碑

| 階段 | 時間 | 目標 |
|------|------|------|
| **MVP** | **12–16 週（3–4 個月）** | 2 官方 Crew + Credits + Web/PWA/macOS Tauri + 三語系 + sync |
| **Beta** | 4–6 個月 | 3–5 個官方 Crew + 訂閱方案 |
| **正式版** | 7–9 個月 | ~10 官方 Crew + Virtual Studio（Phaser） |
| **生態** | 12 個月+ | Marketplace、創作者分成 |

### MVP 驗收標準（摘要 — grilling Q10）

- [ ] 新用戶 Google 登入後獲試用 Credits
- [ ] Catalog 可執行「雪景短片」**與**「結構化 PDF 工作室」
- [ ] 雪景：上傳 → Quote → Task → 下載 MP4
- [ ] PDF：文字／.md → Quote → 三 step Task → 下載 PDF
- [ ] **PWA 可安裝**；**Tauri macOS** 可完成雙 Crew 流程
- [ ] **en／zh-TW／zh-CN** 各跑一次
- [ ] **跨裝置** bootstrap 可見同一 Task
- [ ] Stripe test mode Top-up（USD）後餘額更新
- [ ] UI 全程不出現 Token、model 名稱
- [ ] **內部 QA + beta 用戶**（macOS）驗收

---

## 九、長期願景（簡述）

MVP 驗證「付費創作循環」後，逐步邁向完整 **Virtual Studio**：

| 方向 | 說明 |
|------|------|
| **Virtual Studio** | Phaser 遊戲層呈現 Worker 工作狀態；CSS 功能 UI 與遊戲場景並存 |
| **更多官方 Crew** | 文案、簡報、多步視頻等，累積至 ~10 個再開放生態 |
| **Marketplace** | ≥10 官方 Crew 後，開放創作者上架 Crew、平台抽成、創作者分成 |
| **指揮官** | 自然語言理解需求，自動推薦或組建 Crew |
| **訂閱** | Stripe 訂閱方案 |
| **Virtual Studio** | Phaser 遊戲層（Phase 2+） |

完整願景與 Worker 目錄見 v1 商業計劃；實作以 `CONTEXT.md` 當下階段決策為準。

---

## 十、風險與應對

| 風險 | 等級 | 應對 |
|------|------|------|
| I2V 輸出品質不穩 | 高 | 固定 Model Route + 失敗 Release + 用戶重試 |
| AI API 成本波動 | 高 | Price Profile ceiling + 3× 定價底線 |
| 試用後轉化低 | 中 | 優化首作體驗、明確 Quote、Landing 展示樣片 |
| 範圍蔓延 | 中 | ADR 鎖定；**12–16 週已接受**；2 Crew 已納入 |
| PDF 三 step 品質 | 中 | 鎖定模板 + prototype spike |
| 競品追趕 | 低 | 先建立官方 Crew 品質與 Credits 信任 |

---

## 十一、參考文件

| 文件 | 用途 |
|------|------|
| `CONTEXT.md` | MVP 決策與術語 |
| `plan/mvp-spec.md` | 現行功能規格 |
| `plan/architecture.md` | 技術拓撲 |
| `docs/btai_work_credit_pricing_and_worker_rates.md` | Credit 定價（過渡；ADR-0008 優先） |
| `docs/btai_work_tech_stack_architecture.md` | 完整架構 v2 |
| `docs/adr/` | PWA/Desktop、Credits、i18n、multi-provider |

---

*商業計劃書版本：v1.1（2026-07-25 修訂：2 Crew、grilling 決策、macOS-only Tauri）*
