# btai.work 技術棧、跨平台同步與遊戲化架構

## 版本與決策狀態

- 文件版本：v2.0
- 更新日期：2026-07-24
- 狀態：可作 MVP 開發基線
- 產品定位：以遊戲方式呈現的虛擬 AI 工作室，不是純遊戲，也不是傳統工作流工具
- 核心平台：Web 優先；macOS／Windows 桌面版使用 Tauri 2 包裝同一個 Web App
- 遊戲介面：Phaser 4
- 首要工程目標：資料正確同步、Token 不出現負毛利、三種畫面可用

---

## 一、重新檢視後的結論

### 1.1 最重要的產品決定

btai.work 應只有一個「工作室 App」，而不是 Web、桌面和手機三套產品。

- `btai.work` 未登入時是 Landing Page。
- Landing Page 提供 Web 登入及 macOS／Windows Desktop App 下載。
- 用戶登入後進入 `/studio`。
- Browser 與 Desktop App 顯示同一個工作室、同一批 Crew、Worker、任務、作品和 Credit 餘額。
- 手機及 iPad 直接使用響應式 Web App；MVP 不製作 iOS／Android 原生 App。
- Desktop App 只增加系統通知、原生儲存檔案、自動更新和桌面快捷鍵，不另建一套業務邏輯。

「一模一樣」應理解為：

- 品牌、場景、功能、資料及操作結果一致；
- 不同畫面使用相同設計系統；
- 排版會因螢幕改變，不能把桌面畫面等比例縮小到手機。

### 1.2 技術方案應主動減少的複雜度

MVP 不採用以下項目：

- 不使用 Next.js SSR；工作室本身不需要 SSR，亦不適合 Tauri 靜態包裝。
- 不同時使用 Pages、另一個 Node API Server 和 Workers。
- 不使用 Socket.io 或 Colyseus。
- 不使用 React Flow；第一版 Crew 編輯器使用簡單的步驟列或卡片順序。
- 不以 KV 儲存 Token 權威餘額。
- 不在 Desktop 另建業務用 SQLite 資料庫。
- 不做完整離線 AI 執行。
- 不在 MVP 加入多人即時協作。
- 不因為需要顯示任務進度而立即加入 Durable Objects。
- 不把整個 UI 放入 Phaser Canvas。

### 1.3 最小而完整的技術棧

| 層 | 決定 | 用途 |
|---|---|---|
| Landing + Studio | React + TypeScript + Vite | 一套前端，可部署到 Web 亦可打包進 Tauri |
| 路由 | React Router | `/` Landing、`/studio` 工作室及其他 App 畫面 |
| 遊戲畫面 | Phaser 4.2+ | 工作室地圖、Worker、動畫、相機、粒子及音效 |
| 一般 UI | React DOM | 對話、表單、Crew 編輯、作品預覽、帳務及設定 |
| 樣式 | Tailwind CSS + CSS variables | 響應式佈局及統一遊戲視覺語言 |
| 客戶端狀態 | Zustand | 只管理當前 UI 和短期狀態 |
| 遠端資料 | TanStack Query | API cache、重新抓取、失效及背景同步 |
| 本地資料 | IndexedDB | Web 與 Tauri 共用的草稿、快取及同步 outbox |
| Desktop | Tauri 2 | macOS／Windows 包裝、通知、儲存檔案、自動更新 |
| Web + API Hosting | Cloudflare Workers + Static Assets | 同一部署提供前端靜態資源及 `/api/*` |
| 主資料庫 | Cloudflare D1 | 用戶、Crew、任務、版本、Credit 帳本及購買記錄 |
| 檔案 | Cloudflare R2 | 上載檔案、生成作品、圖片、音訊及影片 |
| 非同步任務 | Cloudflare Queues | AI 任務、重試及失敗佇列 |
| AI 路由 | Cloudflare AI Gateway | SiliconFlow／OpenRouter 路由、記錄、限額及觀測 |
| 主要 AI | SiliconFlow | 文字、圖片、影片、語音及 OCR |
| 後備 AI | OpenRouter | 只有在價目表及成本上限已設定時才可自動切換 |
| 認證 | Google OAuth + Email OTP | Web 及 Desktop 共用帳戶 |
| 付款 | Stripe | 訂閱、Token／Credit 購買及 Webhook |
| Email | Cloudflare Email | OTP 及交易通知 |

Cloudflare 於 2026 年已支援 Workers Static Assets 的 SPA fallback。對本項目而言，直接以 Workers 同時提供 Vite 靜態檔和 API，比「Pages + Functions + 獨立 API」更簡單。

---

## 二、產品與畫面結構

### 2.1 用戶旅程

1. 用戶進入 `btai.work` Landing Page。
2. 用戶可瀏覽產品、價格、範例及下載 Desktop App。
3. 用戶按「進入工作室」並登入。
4. Web 導向 `/studio`；Desktop 登入後亦進入相同工作室路由。
5. 指揮官在工作室中央提供唯一主入口：「今日想完成甚麼？」
6. 用戶選擇官方 Crew 或以自然語言建立任務。
7. 系統先顯示輸出內容、時間範圍及「最高扣款」。
8. 用戶確認後，系統預留 Credit，再開始工作。
9. Phaser 角色按真實任務狀態演出工作、等待、檢查、完成或失敗。
10. 成果進入作品櫃，可預覽、下載或再次編輯。

### 2.2 MVP 只需要六個主要畫面

1. Landing Page
2. 登入／OTP
3. 主工作室
4. 建立或編輯 Crew
5. 任務進度
6. 作品櫃

Token 購買、帳戶設定及交易記錄使用 Drawer／Modal 或設定區，不需要各自變成遊戲場景。

### 2.3 遊戲感應來自「工作狀態可視化」

真正有價值的遊戲化：

- Worker 是有角色、職能及狀態的 AI 員工。
- Crew 是工作隊伍，不只是流程節點。
- AI 真正開始執行時，角色才開始工作。
- 任務交棒時，角色移動或傳遞物件。
- 驗證時進入檢查動畫。
- 成功、失敗、等待和需要用戶決定都有清楚動畫。
- 任務完成、首次建立 Crew、連續完成任務可有成就。
- 作品成為工作室內可見的物件。

不應製造的假遊戲化：

- 無意義每日簽到送大量 Credit。
- 要用戶控制角色走路才能開啟基本功能。
- 以長動畫阻礙工作。
- 把餘額消耗包裝成賭博或抽卡。
- 為了「像遊戲」而把表單、文字編輯及帳務放入 Canvas。

### 2.4 Phaser 與 React 的責任邊界

Phaser 負責：

- 工作室世界、背景及地圖；
- Worker sprite、移動、工作與慶祝動畫；
- 相機、縮放、粒子、環境音效；
- 可點擊的工作區、角色和作品物件；
- 將任務狀態轉成視覺演出。

React 負責：

- 指揮官對話；
- 表單、Prompt、檔案上載；
- Crew 步驟編輯；
- 任務詳情及錯誤處理；
- Token 報價、確認及交易記錄；
- 作品預覽、設定、無障礙及鍵盤操作。

Phaser 不直接呼叫 API，也不持有權威任務狀態。React 應先取得伺服器狀態，再把最小的視覺事件傳給 Phaser。這可避免出現兩套狀態管理。

---

## 三、三種畫面的自適應設計

### 3.1 不按裝置名稱寫三套畫面

以容器寬度及輸入方式作決定：

| 模式 | 參考寬度 | 主要佈局 |
|---|---:|---|
| Compact | 320–767 px | 手機直向；單欄、底部操作列、Bottom Sheet |
| Medium | 768–1199 px | iPad／小型 Laptop；工作室 + 可收合側欄 |
| Wide | 1200 px 以上 | Desktop；工作室 + 固定資訊面板 |

以上只是設計基線，不以 user-agent 判斷功能。所有斷點應使用容器查詢及可用空間。

### 3.2 同一個世界，不同相機

Phaser 保持一套工作室世界座標及一套資產：

- Wide：顯示完整主工作區，右側可同時顯示任務面板。
- Medium：相機略為放大，只顯示核心工作區，側欄可收合。
- Compact：相機聚焦目前 Worker 或工作區；其他區域透過 Tab／快捷入口前往。
- 手機不顯示「縮小版完整辦公室」，否則文字和點擊區會無法使用。
- 關鍵互動必須位於 safe zone，不能依賴螢幕邊緣。

Phaser 4 使用響應式 Scale Manager，但畫布仍需設定最大渲染尺寸。超高 DPI 裝置不應無上限提高內部像素，以免手機 GPU fill-rate 過高。

### 3.3 觸控、鍵盤及無障礙

- 所有核心功能都要有 React DOM 替代入口，不能只靠點擊 Phaser sprite。
- 觸控目標最少 44 × 44 CSS px。
- Hover 只能是額外提示，不能是唯一操作方式。
- 手機主要操作放在拇指可達範圍。
- 支援鍵盤 Tab、Enter、Escape 及常用 Desktop 快捷鍵。
- 支援 `prefers-reduced-motion`，關閉粒子、鏡頭移動及非必要動畫。
- 音樂預設關閉或低音量，並記住用戶設定。
- App 進入背景時暫停 Phaser 更新及音效。

### 3.4 效能預算

- Landing Page 不載入 Phaser。
- 進入 `/studio` 才動態載入 Phaser 和工作室資產。
- 首次工作室核心下載目標小於 5 MB；其他場景及音效按需載入。
- 手機同屏活動 Worker 設上限，遠端角色停止動畫。
- 低效能模式關閉陰影、粒子、環境動畫及高 DPI。
- 工作室可在 Phaser 載入失敗時退化為 React 工作列表，不能阻止用戶取回作品。

---

## 四、Web 與 Desktop 如何保持一致

### 4.1 單一 App Shell

Browser 與 Tauri 使用同一個 React build、路由、組件、Phaser scenes、資料存取層及設計 tokens。

Desktop 不載入線上 `btai.work` 頁面作為主程式；應打包已簽署版本的前端資源，再連接 `api.btai.work`。這樣可離線啟動、控制版本及減少遠端內容改變 Desktop 權限邊界的風險。

### 4.2 Native Adapter

業務 UI 只呼叫統一能力介面：

| 能力 | Browser | Tauri Desktop |
|---|---|---|
| 儲存作品 | Browser download／File System API | 原生 Save Dialog |
| 任務完成通知 | Web Notification | OS Notification |
| 開啟外部連結 | 新分頁 | 系統瀏覽器 |
| 自動更新 | Service Worker 更新 | Tauri Updater |
| 快捷鍵 | Browser 範圍 | Global／Window shortcut |
| 本地快取 | IndexedDB | 同一 IndexedDB |

MVP 不需要為 Tauri 再建立一個 SQLite 同步層。IndexedDB 已足夠支援草稿和近期資料快取，亦令 Web 與 Desktop 行為一致。

### 4.3 Desktop 登入例外

Google 不允許在嵌入式 WebView 完成 OAuth。Desktop App 必須：

1. 以系統預設瀏覽器開啟 Google 登入；
2. 使用 Desktop OAuth loopback callback 或安全的一次性登入交換；
3. 回到 Tauri App 建立本機 session；
4. 不把 Google Client Secret 或任何供應商 API Key 打包入 Desktop。

這是唯一需要與 Browser 明顯不同的登入流程，但登入後帳戶和畫面完全相同。

### 4.4 發佈策略

- Web 可持續部署。
- Desktop 使用獨立版本號、簽署安裝包和更新 channel。
- API 必須至少向後兼容目前及上一個 Desktop minor version。
- 客戶端啟動時檢查最低支援版本。
- 過舊 Desktop 只顯示更新要求，不嘗試使用不兼容 API。

---

## 五、資料同步：Server-Authoritative

### 5.1 唯一真相來源

| 資料 | 權威來源 |
|---|---|
| 用戶及權限 | D1 |
| Crew／Worker 設定及版本 | D1 |
| 任務及任務步驟 | D1 |
| Token／Credit 餘額 | D1 不可變帳本 |
| 購買、退款及 creator reward | D1 不可變帳本 |
| 作品 metadata | D1 |
| 作品 binary | R2 |
| UI、相機位置、音量 | 本機，可選同步 |
| 未提交草稿 | IndexedDB，登入後同步到 D1 |

KV 只能用於非財務快取、公開設定或短期 rate-limit 輔助資料。KV 絕不能是餘額、扣款或任務完成狀態的權威來源。

### 5.2 同步流程

1. App 啟動後讀取 IndexedDB，立即顯示最近一次資料。
2. App 向 API 傳送最後同步游標。
3. API 回傳該游標之後的變更及新游標。
4. 本地 outbox 逐項提交，每項均有唯一 operation ID。
5. Server 成功處理後回傳正式版本號。
6. IndexedDB 更新為 Server 版本。
7. App 重新取得進行中任務及 Credit 餘額。

每次 mutation 必須包含：

- operation ID；
- user ID；
- device ID；
- entity ID；
- base version；
- client timestamp；
- mutation type。

Server 以 operation ID 去重。重送同一操作只回傳原結果，不能再扣 Token、重建任務或再發 creator reward。

### 5.3 衝突規則

| 資料類型 | 規則 |
|---|---|
| Credit／付款／任務執行 | Server only；客戶端永不合併 |
| Crew 結構 | Optimistic concurrency；base version 不同則拒絕覆蓋 |
| Prompt／長文字 | 保留兩個版本，讓用戶比較、複製或合併 |
| 名稱、標籤、偏好 | Last-write-wins，可保留 audit history |
| 作品 | Immutable；修改會建立新版本 |
| 刪除 | Soft delete + tombstone，避免另一裝置復活資料 |

第一版不做 CRDT。btai.work 並非多人即時文件編輯器，採用 version check 會更容易維護和理解。

### 5.4 離線範圍

離線可做：

- 開啟最近工作室資料；
- 瀏覽已快取作品 metadata；
- 編輯 Crew 草稿；
- 建立尚未執行的任務草稿；
- 修改本機偏好。

離線不可做：

- 購買或扣除 Credit；
- 執行雲端 AI；
- 發布 Marketplace Crew；
- 宣稱任務已完成；
- 修改帳戶安全資料。

重新上線後，App 先同步資料及驗證價格，再讓用戶確認執行。不能把離線建立的任務自動變成付費執行。

### 5.5 D1 一致性

- 所有寫入經 D1 primary。
- 同一邏輯 session 使用 D1 Sessions API bookmark，確保 read-your-own-writes。
- Credit ledger 的預留、結算、釋放及退款必須是原子操作。
- 顯示餘額應由帳本或交易內維護的 materialized balance 產生。
- 不依賴跨地區 replica 的即時最終一致來決定可否扣款。

### 5.6 任務進度同步

MVP 使用簡單可靠的方式：

- Cloudflare Queue 執行非同步任務；
- 任務每個步驟寫入 D1 event；
- 前景畫面以短輪詢取得變更；
- 視窗重新聚焦、網絡恢復或 Desktop 喚醒時立即 refresh；
- 完成後發 Web／Desktop 通知。

Queues 是 at-least-once delivery，因此 consumer 必須以 task step idempotency key 去重。任何 AI 呼叫、R2 儲存、帳本結算和通知都要能安全重放。

只有在出現以下需求時才加入 Durable Objects WebSocket：

- 多人同時編輯同一 Crew；
- 低於一秒的多人 presence；
- 大量任務需要高頻即時事件；
- 輪詢成本或體驗已被實測證明不足。

---

## 六、Credit 定價系統邊界

Credit 套餐、動態 Worker 標準價、模型路由、成本 ceiling、Quote 計算、工作台互動及管理控制已移到獨立規格：

- `docs/btai_work_credit_pricing_and_worker_rates.md`
- `docs/btai_work_base_worker_catalog_and_credit_standard.md`

本架構只保留以下不可違反的邊界：

1. Base／Custom Worker version 及 Crew step 只引用 `price_profile_key` 與 `route_tier`，不直接保存模型售價或 model ID。
2. 用戶購買角色能力與品質級別；實際模型只屬於 server-side Model Route。
3. 更換模型不得修改既有 Worker／Crew／UI 價格；新模型成本高於 Profile ceiling 時必須停用。
4. Quote、Reserve、Capture、Release 及 Refund 只可經 Pricing／Ledger service。
5. Credit ledger 由 D1 作唯一權威來源，KV 及客戶端不可決定餘額。
6. 普通用戶只看到預計 Credits、最高預留、實際消耗、釋放 Credits 及產出，不看到 token 或 provider 成本。
7. Stripe 產品、Price Profile、Model Route 或 rounding rule 的變更必須建立新 Price Book version。
8. 所有價格變更先通過 Expert plan 3× margin test 及 Golden Tests。

---

## 七、後端與資料結構

### 7.1 API 是否足夠開始 Build？

舊版只有模組名稱，未定義 endpoint、狀態機、idempotency、版本衝突及 webhook 行為，未足以讓前後端並行開發。以下規格補齊後，可作 MVP API build contract。

開始實作前仍需把本章轉成 version-controlled OpenAPI 文件及 D1 migrations；本章是產品及架構單一真相，OpenAPI 是機器可讀執行規格。

### 7.2 API 全域規則

| 項目 | 正式決定 |
|---|---|
| Base URL | `https://api.btai.work/v1` |
| 格式 | JSON；檔案使用 signed upload／download URL |
| 時間 | UTC ISO 8601 |
| ID | Server 產生 UUID／ULID；客戶端不可決定 user／ledger ID |
| 認證 | Browser／Tauri session cookie；不把 access token 放 localStorage |
| Mutation 去重 | 所有 POST／PATCH／DELETE 必須帶 `Idempotency-Key` |
| 版本衝突 | Crew／草稿 PATCH 必須帶 `If-Match` 或 base version |
| 分頁 | Cursor pagination，不使用大 offset |
| Trace | 每個回應都有 request ID；task step 保存 provider request ID |
| Cache | 帳戶、Wallet、Quote、Task 一律 no-store；公開 Worker catalog 可短暫 cache |
| API 相容 | `/v1` 內 additive change；破壞性改動開 `/v2` |
| Desktop 支援 | API 至少支援目前及上一個 Desktop minor version |

成功回應應固定包含：

- `data`；
- `request_id`；
- 需要同步時的 `server_revision`／`sync_cursor`。

錯誤回應應固定包含：

- 穩定的 `code`；
- 可顯示的 `message`；
- 欄位級 `details`；
- `request_id`；
- 可否重試及建議等待時間。

### 7.3 Auth API

| Method | Endpoint | 用途 | 重要規則 |
|---|---|---|---|
| POST | `/auth/otp/request` | 發 Email OTP | 不透露 email 是否已註冊；rate limit |
| POST | `/auth/otp/verify` | 驗證 OTP 並建立 session | OTP 單次使用；嘗試上限 |
| GET | `/auth/google/start` | 開始 Web Google OAuth | state + PKCE |
| GET | `/auth/google/callback` | Web OAuth callback | 驗證 state，建立 HttpOnly cookie |
| POST | `/auth/desktop/start` | 建立 Desktop 一次性登入流程 | 回傳 system-browser URL 及短期 flow ID |
| POST | `/auth/desktop/exchange` | Desktop 交換一次性 code | code 只能使用一次及綁定 flow ID |
| GET | `/auth/session` | 取得目前 user、role、session expiry | 不回傳 secret |
| POST | `/auth/logout` | 撤銷目前 session | 可重複呼叫 |
| POST | `/auth/logout-all` | 撤銷所有裝置 | 敏感操作需重新驗證 |

Browser 及 Desktop 登入後取得相同 user ID。Desktop 不在 WebView 內開 Google OAuth。

### 7.4 Bootstrap 與 Sync API

| Method | Endpoint | 用途 |
|---|---|---|
| GET | `/bootstrap` | App 首次載入：user、studio、wallet summary、Worker catalog version、active tasks、feature flags |
| GET | `/sync/changes?cursor=` | 取得 cursor 之後的 Crew、偏好、作品及 tombstone 變更 |
| POST | `/sync/mutations` | 批次提交 IndexedDB outbox |
| GET | `/sync/status` | 回傳最新 server revision 及最低支援 client version |

`/sync/mutations` 每一項必須包含 operation ID、entity ID、base version、mutation type 及 payload。Server 對每項獨立回傳：

- applied；
- duplicate；
- conflict；
- rejected；
- latest entity version。

Wallet、付款、Quote、Task 執行及 Ledger 不接受 generic sync mutation；只能經專用 API 寫入。

### 7.5 Worker Catalog 與能力價格 API

| Method | Endpoint | 用途 |
|---|---|---|
| GET | `/workers` | 取得用戶可選 Worker、能力、輸入輸出及標準 Credit 顯示 |
| GET | `/workers/{worker_id}` | Worker 詳情及可調項目 |
| POST | `/workers/{worker_id}/clone` | 由官方 Base Worker 建立私人 Custom Worker draft |
| PATCH | `/my/workers/{worker_id}/draft` | 修改自己的標題、描述、標籤、Prompt 及允許範圍內的 I/O 設定 |
| POST | `/my/workers/{worker_id}/validate` | 驗證 schema、Prompt、Credit Profile 及 Self-Verification Policy |
| POST | `/my/workers/{worker_id}/publish-version` | 建立只供自己及其 Crew 引用的 immutable version |
| GET | `/my/workers` | 列出自己的私人 Custom Workers |
| GET | `/capabilities` | 取得 Text、Coding、Image、Video、Speech、OCR、Web Research 等 UI 選項 |
| GET | `/pricing/public` | 只回傳標準 Credit Rate Card 及版本 |

公開 API 不回傳：

- SiliconFlow API key；
- provider USD cost；
- primary／fallback 的敏感 routing 條件；
- Stripe secret price calculations；
- 內部 margin。

Worker 回傳 `price_profile_key`、`route_tier`、versioned `input_schema`、`output_schema`、`prompt_controls` 及可公開的 `verification_summary`。Crew 永遠引用 immutable Worker version 及能力價格 key，不把模型 ID 寫死在 Crew 版本內。

官方 Base Worker 為唯讀 public template，沒有社區評分。用戶複製後建立的 Custom Worker 預設 private，不能單獨上架 Marketplace，但可以封裝進 Crew version 出售。買家不會取得作者的 private Prompt；執行時由 server 讀取加密／受控版本。

### 7.6 Quote API：Credit Calculator 的唯一入口

| Method | Endpoint | 用途 |
|---|---|---|
| POST | `/quotes` | 根據單一 Worker 或 Crew 建立五分鐘報價 |
| GET | `/quotes/{quote_id}` | 取得報價及是否仍有效 |
| POST | `/quotes/{quote_id}/refresh` | 用相同規格按最新 price book 重新報價 |

建立 Quote 的必要輸入：

- `source_type`：worker／crew；
- `source_id` 及 version；
- 用戶輸入的產出類型；
- 文字長度／圖片數量／影片秒數／比例／解析度／頁數；
- input asset IDs；
- Marketplace license；
- client operation ID。

Quote 回傳：

- quote ID；
- price book version；
- expires at；
- output summary；
- estimated Credits；
- maximum Credits；
- estimation basis／confidence（只用「校準完成／保守估算」等用戶語言，不顯示 token）；
- 每個 Worker 的用戶可理解 breakdown；
- balance 是否足夠；
- 不足時所需 Top-up；
- 模型能力是否暫停。

Quote 只計價，不 reserve、不建 Task、不呼叫 AI。同一個 quote 只可被一個 Task consume。

### 7.7 Crew API

| Method | Endpoint | 用途 |
|---|---|---|
| GET | `/crews` | 列出自己的 Crew，支援 cursor、status、updated_since |
| POST | `/crews` | 建立 Draft Crew |
| GET | `/crews/{crew_id}` | 取得 Crew 及目前 version |
| PATCH | `/crews/{crew_id}` | 更新 metadata；需要 base version |
| PUT | `/crews/{crew_id}/draft` | 儲存完整 Draft steps；需要 base version |
| POST | `/crews/{crew_id}/clone` | 複製成新 Draft |
| POST | `/crews/{crew_id}/validate` | 驗證輸入輸出連接及能力限制，不執行 AI |
| POST | `/crews/{crew_id}/publish` | 建立 immutable published version |
| POST | `/crews/{crew_id}/archive` | Soft delete／archive |
| GET | `/crews/{crew_id}/versions` | 版本歷史 |

Published Crew version 不可原地修改。更新後建立新 version，進行中的 Task 繼續引用建立時的舊 version。

MVP Crew step 是有順序的卡片，不支援任意循環。每個 step 至少包含：

- Worker ID；
- capability price key；
- input mapping；
- output mapping；
- user-adjustable settings；
- maximum output；
- failure policy。

### 7.8 Task API

| Method | Endpoint | 用途 |
|---|---|---|
| POST | `/tasks` | Consume valid quote、原子 reserve Credit、建立 Task 及入 Queue |
| GET | `/tasks` | 列出自己的 Task |
| GET | `/tasks/{task_id}` | Task summary、steps、Credit summary、artifact |
| GET | `/tasks/{task_id}/events?cursor=` | 前景短輪詢取得增量進度 |
| POST | `/tasks/{task_id}/cancel` | 取消未開始步驟 |
| POST | `/tasks/{task_id}/retry-quote` | 為可重試的失敗步驟建立新 Quote |

`POST /tasks` 必須在同一個財務 transaction 中完成：

1. 驗證 quote 未過期及未使用；
2. 驗證 quote user；
3. 檢查 available balance；
4. 建立 reserve ledger entry；
5. 建立 Task；
6. 把 quote 標記 consumed；
7. transaction 成功後才送 Queue。

如果 Queue publish 失敗，Task 保持可恢復狀態並由 scheduled recovery 補送；不能再次 reserve。

### 7.9 Task 與 Step 狀態機

Task 狀態：

`reserved → queued → running → settling → completed`

終止狀態：

- failed；
- cancelled；
- partially_completed；
- refunded。

Step 狀態：

`pending → running → succeeded`

其他 Step 狀態：

- retry_wait；
- failed；
- skipped；
- cancelled。

合法規則：

- completed／failed 等終止狀態不可回到 running；
- completed Task 不能再次 capture；
- cancel 只影響 pending／retry_wait step；
- running provider request 不能假設可取消；
- retry 使用同一 Task、不同 attempt ID；
- 用戶主動「再生成」必須是新 Quote／新 Task。

### 7.10 Queue Consumer Contract

Queue message 只傳 task ID、step ID、attempt ID 及 trace ID，不傳完整 Prompt、API key 或大型檔案。

Consumer 每次處理：

1. 從 D1 讀 Task／Step；
2. 若 step 已完成，直接 ack；
3. 驗證 Task 仍允許執行；
4. 取得 server-side model route；
5. 驗證 route 成本不超過 capability ceiling；
6. 以 provider idempotency／request reference 呼叫 AI；
7. 保存 usage、normalized unit、provider cost 及 output；
8. 寫 task event；
9. 完成最後 step 後執行 settle；
10. transaction 成功後才 ack。

Queue 使用 at-least-once delivery，所有步驟必須可安全重放。超過最大重試進入 dead-letter queue，並將 Task 標記為需要人工或 scheduled recovery。

### 7.11 Asset 與 Artifact API

| Method | Endpoint | 用途 |
|---|---|---|
| POST | `/assets/upload-intents` | 驗證 MIME／大小後建立短期 R2 upload URL |
| POST | `/assets/{asset_id}/complete` | 確認上載完成、hash、metadata |
| GET | `/assets/{asset_id}` | 取得 metadata 及存取權 |
| DELETE | `/assets/{asset_id}` | Soft delete／排程刪除 |
| GET | `/artifacts` | 列出完成作品 |
| GET | `/artifacts/{artifact_id}` | 作品 metadata、版本及 preview |
| POST | `/artifacts/{artifact_id}/download` | 建立短時效 download URL |

客戶端不能自行指定 R2 object key。所有 input asset 在 Quote 及 Task 建立時驗證擁有權。

### 7.12 Wallet、Stripe 與 Billing API

| Method | Endpoint | 用途 |
|---|---|---|
| GET | `/wallet` | available、reserved、subscription、top-up、promotional bucket |
| GET | `/wallet/ledger` | 用戶可見交易記錄，cursor pagination |
| GET | `/billing/products` | 回傳四個 active USD 產品及顯示資料 |
| POST | `/billing/checkout-sessions` | 只接受 Starter／Pro／Expert／Top-up product key |
| POST | `/billing/portal-sessions` | Stripe Customer Portal |
| POST | `/webhooks/stripe` | Stripe signature 驗證及事件處理 |

客戶端不可提交任意 Stripe Price ID、金額或 Credit 數量。Server 只接受獨立定價規格內的 Product Key allowlist；實際售價及 Credit 配額不得在 API route 重複硬編。

Stripe webhook 規則：

- 以 Stripe event ID 去重；
- 只在已確認成功付款／invoice paid 後發 Credit；
- subscription renewal 每期只發一次；
- refund 建 reversal entry；
- chargeback 先 hold 相應 Credit／帳戶；
- webhook 回應前完成可重放的 durable write；
- 不相信 Browser 的「付款成功」redirect。

### 7.13 Pricing 與 Model Routing Admin API

只限 Admin role：

| Method | Endpoint | 用途 |
|---|---|---|
| GET | `/admin/pricing/versions` | Price book 歷史 |
| POST | `/admin/pricing/versions` | 建立 Draft price version |
| POST | `/admin/pricing/versions/{id}/validate` | 對四個 Stripe plan 跑 3× margin test |
| POST | `/admin/pricing/versions/{id}/activate` | 原子啟用新版本 |
| GET | `/admin/model-routes` | 能力 → primary／fallback |
| PATCH | `/admin/model-routes/{capability}` | 換模型但不改用戶價格 |
| POST | `/admin/model-routes/{capability}/test` | 驗證單位、成本 ceiling、健康及輸出 |
| POST | `/admin/kill-switches/{capability}` | 暫停 capability／fallback |
| GET | `/admin/reconciliation` | Provider、Task、Ledger 差異 |

Model route 更新不修改已存在 Quote。新 route 只適用於更新後建立的 Quote；若正在執行的 fallback 會超出原 ceiling，停止該 step 而不是超支。

### 7.14 Marketplace API（Phase 5）

| Method | Endpoint | 用途 |
|---|---|---|
| GET | `/marketplace/listings` | 公開 Crew listing |
| POST | `/marketplace/listings` | 發布指定 immutable Crew version |
| POST | `/marketplace/listings/{id}/purchase` | 建立 license purchase |
| POST | `/marketplace/listings/{id}/ratings` | 完成 Task 後評分 |
| GET | `/creator/earnings` | Creator earning ledger |

Marketplace license fee 與 AI execution fee 分開。Creator payout 不由 Task consumer 直接付款，而是先寫 earning ledger，再按 hold period 及 payout policy 處理。

Marketplace 的可評分實體只有 immutable Crew version，不是官方 Base Worker。Crew listing 包含代表作品、預設流程基本 Credits、社區評分與評分數、成功調用次數；實際執行仍必須建立新 Quote。系統另保存不公開的 `crew_quality_score`，供指揮官及推薦系統排序，作者不可寫入或覆寫。

### 7.15 標準錯誤碼

最少需要以下穩定錯誤碼：

| Code | HTTP | UI 行為 |
|---|---:|---|
| `AUTH_REQUIRED` | 401 | 開啟登入 |
| `FORBIDDEN` | 403 | 顯示無權限 |
| `VALIDATION_ERROR` | 400 | 標示欄位 |
| `VERSION_CONFLICT` | 409 | 顯示比較／複製版本 |
| `IDEMPOTENCY_CONFLICT` | 409 | 讀取原操作結果 |
| `QUOTE_EXPIRED` | 409 | 自動重新報價並要求確認 |
| `QUOTE_ALREADY_USED` | 409 | 開啟已有 Task |
| `INSUFFICIENT_CREDITS` | 402 | 顯示差額及 Top-up |
| `CAPABILITY_PAUSED` | 503 | 保留草稿，稍後再試 |
| `MODEL_PRICE_EXCEEDS_CEILING` | 503 | Server 停止 route，不向用戶超收 |
| `TASK_NOT_CANCELLABLE` | 409 | 顯示目前步驟 |
| `RATE_LIMITED` | 429 | 顯示 retry time |
| `ASSET_NOT_READY` | 409 | 等待上載完成 |
| `PROVIDER_TEMPORARY_ERROR` | 503 | 自動重試或保留 Task |

UI 不能直接顯示 provider 原始 error、stack trace、Prompt 或 secret。

### 7.16 API Rate Limit 基線

| 類型 | 初始基線 |
|---|---|
| OTP request | 每 email／IP 每小時 5 次 |
| Auth verify | 每 flow 最多 5 次 |
| Quote | 每 user 每分鐘 30 次 |
| Task create | 每 user 每分鐘 10 次；影片另有每日 spend cap |
| Sync | 每裝置每分鐘 60 次 |
| Upload intent | 每 user 每分鐘 20 次及總 bytes cap |
| Public catalog | Edge cache + IP rate limit |
| Admin | 強制重新驗證、低 rate limit、完整 audit |

實際上線值由觀測調整，但每個高成本 endpoint 在第一版已必須有 user、IP 及全平台三層限制。

### 7.17 D1 主要資料域

- identity：users、sessions、devices、roles；
- studio：studio_profiles、preferences、achievements；
- workflow：workers、worker_versions、worker_prompts、worker_io_schemas、worker_verification_policies、crews、crew_versions、crew_steps；
- execution：quotes、tasks、task_steps、task_events、idempotency_keys；
- finance：wallets、ledger_entries、payments、refunds、creator_earnings；
- pricing：providers、models、model_prices、fx_rates、pricing_versions；
- content：assets、artifacts、artifact_versions；
- marketplace：listings、listing_artifacts、licenses、crew_ratings、crew_usage_rollups、crew_quality_scores。

金融表與一般產品表可位於同一 D1 database，但 repository／service 邊界必須分開。只有 Billing／Ledger service 可以寫 finance domain。

必須有的額外約束：

- ledger entry immutable；
- Stripe event ID unique；
- operation／idempotency key unique within user scope；
- Quote consume only once；
- Crew version immutable after publish；
- Task step + attempt unique；
- Artifact object key immutable；
- 所有 financial amount 使用 integer Credits／minor currency unit，不使用浮點數。

### 7.18 R2 路徑責任

- 系統遊戲資產隨 Web build 部署；大型可選資產才放 R2。
- 用戶上載檔案使用 private bucket。
- AI 中間產物設定 retention，自動清理。
- 最終作品使用 immutable object key。
- 下載透過短時效 signed URL 或受權 API。
- D1 只存 metadata，不存大型 binary 或 base64。

### 7.19 Build 前 API Definition of Ready

以下全部完成後，API plan 才正式稱為 build-ready：

- OpenAPI 覆蓋本章所有 MVP endpoints；
- Request／response schema 不使用任意 `any` payload；
- D1 initial migration 及 rollback／forward-fix 策略；
- Auth cookie、CORS、CSRF、Desktop OAuth 決策測試；
- 四個 Stripe products 的 allowlist test；
- Stripe webhook replay／duplicate tests；
- Quote calculator golden test cases；
- 每個能力的 primary／fallback ceiling test；
- Task／Step 合法狀態轉移 tests；
- Queue duplicate delivery tests；
- reserve／capture／release 原子性及重播 tests；
- Sync version conflict tests；
- R2 ownership 及 signed URL expiry tests；
- 統一錯誤碼及前端 UX mapping；
- API version compatibility test；
- Admin route audit log；
- Provider／Ledger 每日 reconciliation runbook。

結論：完成本次更新後，架構文件已足以開始拆分 API implementation tickets；但第一個 coding sprint 應先產出 OpenAPI、D1 migration、狀態機 tests 及 Credit calculator golden tests，而不是直接寫零散 route。

---

## 八、`.env` 與 Secrets 結構

目前 `.env` 已涵蓋所需第三方類別：

- Public URL；
- Cloudflare；
- SiliconFlow；
- OpenRouter；
- Google OAuth；
- Email／OTP；
- Stripe；
- Telegram 管理通知；
- 管理員及測試設定。

不需要為了「資料同步」額外加入 Supabase。此方案以 D1 作唯一業務資料庫，避免雙資料庫同步。

### 8.1 三個設定層

| 層 | 可放內容 | 不可放內容 |
|---|---|---|
| Browser／Tauri build-time public | App URL、API URL、非敏感 feature flag | 任何 API key、secret、admin password |
| Local development | `.dev.vars` 或不提交的本機 secret store | 不應提交到版本控制 |
| Production | Wrangler Secrets／Cloudflare bindings | 不把 production secret 寫入 bundle 或 repository |

### 8.2 必須分類

Public：

- `PUBLIC_APP_URL`
- `PUBLIC_API_URL`

Server secret：

- Cloudflare API token；
- SiliconFlow／OpenRouter API keys；
- Google Client Secret；
- session secret；
- Stripe secret key 及 webhook secret；
- Telegram bot token 及 webhook secret；
- admin password；
- test user API keys。

Server config：

- model route slot IDs（按 capability + quality tier 分開）；
- OTP 長度及時效；
- cookie 名稱及 TTL；
- Stripe Price IDs；
- file size／retention；
- Email sender；
- allowed admin user IDs。

### 8.3 模型設定的單一真相與啟動快照

MVP 以 server-only `.env`／Wrangler config 作「部署模型槽位」的單一輸入來源，但不能讓執行中的 Task 每次直接讀散落的環境變數。Server 啟動或部署時必須：

1. 驗證所有必要 slot、model ID、provider 及拼字；
2. 把設定正規化為 immutable Model Route snapshot；
3. 對 snapshot 執行 capability、健康、usage unit 及 cost ceiling tests；
4. 通過後才標記 active，並寫入 route version／Price Book audit record；
5. Quote 及 Task 固定引用該 snapshot version。

目前設定應由：

- `SILICONFLOW_MODEL_TEXT_TO_TEXT` 拆成 Standard Text route；
- 另設 `SILICONFLOW_MODEL_TEXT_ADVANCED`，不可把高價模型只當 Standard fallback；
- `SILICONFLOW_MODEL_TEXT_TO_VIDEO` 改為真正 T2V model；
- 新增 `SILICONFLOW_MODEL_IMAGE_TO_VIDEO` 保存 I2V model；
- 所有 `*_FAILBACK` 更名為 `*_FALLBACK`，migration 期可讀舊名稱但啟動時發出警告；
- Web Research／Firecrawl 類服務使用獨立 service route，不冒充 LLM model；
- Nano Banana、Image 2、SeedDance 2.0、3D provider 等 planned route 在正式 provider ID、價格及 ceiling test 完成前保持 disabled。

這個設計令 `.env` 是部署設定的單一來源，同時保留 Quote 可重播、舊 Task 可對帳及 Admin 可安全回滾的版本紀錄。Production 的 model slot 可放 Wrangler Variables；API key 必須放 Wrangler Secrets。

### 8.4 安全警告

目前 `.env` 內有看似可用的 production secrets、live Stripe key、Google secret、Telegram token、admin password 及測試 API keys。

在開始開發前必須：

1. 輪換所有已存在於純文字 `.env` 的 production credentials；
2. Production 改用 Wrangler Secrets；
3. 確保 `.env`、`.dev.vars`、Tauri build log 及備份不會被公開；
4. 前端只允許白名單中的 `PUBLIC_*`；
5. Desktop binary 進行 secret scan，確認沒有 server key；
6. Stripe webhook、Google callback 及 Telegram webhook 各自驗證 signature／state／secret。

---

## 九、可靠性與安全底線

### 9.1 任務可靠性

- 所有建立任務、扣款、AI step 及 webhook 都有 idempotency key。
- Queue 設最大重試次數及 dead-letter queue。
- 付費重試上限包含在 quote 內。
- 任務可恢復，但不能重複 capture。
- 任務取消只會阻止未開始步驟；已產生的供應商成本按清楚政策處理。
- 高成本影片任務有每用戶、每日及全平台 spend limit。

### 9.2 Auth

- Browser 使用 Secure、HttpOnly、SameSite cookie。
- 敏感操作重新驗證 session。
- OAuth 使用 state + PKCE。
- OTP 儲存 hash，不儲存明文。
- 登入、OTP、quote、task、download 全部 rate limit。
- Desktop deep link／loopback callback 只接受單次 code。

### 9.3 資料及檔案

- 所有 D1 業務查詢由 Server 依 user／team scope 驗證。
- R2 bucket private by default。
- 上載檔案驗證 MIME、大小及實際內容。
- 用戶 prompt 及作品不自動成為公共 Marketplace 內容。
- AI logs 對 secret、個資及檔案 URL 做遮罩。
- 提供刪除帳戶、資料匯出及 retention policy。

### 9.4 Kill Switch

Admin 必須可以無需重新部署就：

- 停止指定 provider／model；
- 停止影片或其他高成本能力；
- 停止使用 fallback；
- 提高最低報價；
- 暫停 promotional Credit；
- 暫停 Marketplace creator payout；
- 將整個生成系統切為 read-only。

---

## 十、建議專案結構

此結構是一個 repository、一個主要前端，而不是多套 App：

- `apps/web`：Landing、Studio、React UI、Phaser bootstrap、PWA。
- `apps/desktop`：Tauri 2 shell、通知、檔案儲存、更新、Desktop OAuth。
- `workers/api`：Cloudflare Worker、API routes、Queue consumers、scheduled reconciliation。
- `packages/domain`：共用 entity、狀態機及 validation。
- `packages/ui`：React 設計系統及響應式組件。
- `packages/game`：Phaser scenes、sprites、animation adapter。
- `packages/sync`：IndexedDB、outbox、cursor sync、conflict handling。
- `packages/pricing`：quote 規則、price book types、margin tests。
- `assets`：受版本控制的像素圖、tilemap、字體及音效。
- `docs`：產品、架構、定價、runbook 及決策記錄。

應保持的依賴方向：

- Phaser 只依賴 game event contract，不依賴 Billing 或 API。
- React UI 可讀 domain state，不能直接修改 ledger。
- Web 與 Desktop 共用所有 packages。
- Desktop native command 不包含 AI provider key。
- Pricing 是獨立 domain，所有 AI 任務必須先經 quote。

---

## 十一、分階段開發路線

### Phase 0：安全與定價基線（1 週）

- 輪換 secrets，建立 Wrangler Secrets。
- 鎖定已核實的四個 Stripe USD 產品及 Credit 配額。
- 把本章確認的 primary／fallback、原幣價格、normalized unit 及 ceiling 寫入正式 model price book。
- 將 I2V 與 T2V 拆成兩個 capability route。
- 對每個 Stripe package 跑 margin test。
- 決定免費 Credit 預算及限制。
- 產出 OpenAPI、D1 initial migration、狀態機及 Credit calculator golden tests。

退出條件：所有啟用 route 均低於固定能力價格桶 ceiling，且 API Definition of Ready 全部通過。

### Phase 1：功能型 Web Studio（2–3 週）

- Landing + Auth + `/studio`。
- React 工作室骨架，不先追求完整動畫。
- 一個文字 Crew 端到端。
- Quote、reserve、Queue、settle、作品下載。
- D1 ledger、R2、Stripe test mode。
- 手機／iPad／Desktop 響應式 UI。

退出條件：同一帳戶在兩個 Browser 登入後，Crew、任務、作品及餘額一致；重送請求不會重複扣款。

### Phase 2：Phaser 4 遊戲層（2 週）

- 一個主工作室 scene。
- 5 個 Worker sprite 狀態。
- 任務 event 驅動動畫。
- 三種 viewport camera。
- reduced motion 及低效能模式。

退出條件：移除 Phaser Canvas 後，所有核心功能仍可操作。

### Phase 3：Desktop App（2 週）

- macOS／Windows Tauri build。
- 系統瀏覽器 OAuth。
- 原生儲存及通知。
- 簽署、自動更新及 crash reporting。
- 與 Web 共用 sync 及 IndexedDB 策略。

退出條件：Web 建立的任務可在 Desktop 看到並下載；Desktop 修改 Crew 可在手機 Web 看到。

### Phase 4：多媒體及成本控制（2–4 週）

- 圖片、圖片編輯、影片、OCR、語音逐項開放。
- 每項能力先完成 pricing verification、hard cap 及 failure policy。
- AI Gateway spend limit + 自有 ledger reconciliation。
- Provider fallback 只在成本不超過 quote 時啟用。

退出條件：壓力測試、重試及 provider timeout 都不能令 wallet 為負或使單任務成本超過 reserved。

### Phase 5：Marketplace（最後加入）

- Crew version、listing、license fee、rating。
- Creator earning 與 AI 成本分開。
- Refund／chargeback reversal。
- Creator payout hold period 及風險審查。

Marketplace 不應早於帳本、版本及對帳穩定後推出。

---

## 十二、驗收指標

### 跨平台

- Web、Tauri 顯示相同 server revision。
- 手機 360 px、iPad 768／1024 px、Desktop 1440 px 均無水平溢出。
- 核心流程可用 touch、mouse 及 keyboard 完成。
- Desktop 與 Web 功能差異只限 native capabilities。

### 同步

- 斷線編輯草稿後可安全同步。
- 同一 operation 重送 10 次只產生一次業務結果。
- Crew 版本衝突不會靜默覆蓋。
- 任務完成後重新登入仍可取得結果。
- Credit 餘額在購買、預留、完成、失敗及退款後均可由 ledger 重建。

### 成本

- 每個啟用模型都有計費單位、價格來源、生效時間及 owner。
- Quote 過期後不可執行。
- 以 Expert 的最低 Credit 現金價值計算，扣除 Stripe 費及 10% reserve 後的淨收入仍須至少為 provider cost 的 3×。
- 未知價格、未知模型或未知 fallback 一律 fail closed。
- Stripe package 折扣改變時，部署前 margin test 必須通過。
- 每日 provider invoice estimate 與內部 ledger 差異超過門檻即告警。

### 遊戲體驗

- Worker 動畫反映真實 task state，而不是隨機假進度。
- Phaser 首次載入不阻塞 Landing。
- 低效能手機可保持可操作。
- reduced motion 模式完整。
- Phaser 發生錯誤時，React 工作介面仍可取回任務及作品。

---

## 十三、最終架構決策摘要

1. 使用 React + Vite，不使用 Next.js SSR。
2. 使用 Phaser 4 做遊戲世界，React DOM 做生產工具 UI。
3. Web、手機、iPad 和 Tauri Desktop 共用同一 App。
4. 手機改變相機及面板佈局，不縮小整個 Desktop 畫面。
5. D1 是權威資料庫及金融帳本；KV 不保存權威餘額。
6. IndexedDB 是 Web／Desktop 共用本地快取；MVP 不另建 Desktop SQLite。
7. R2 保存檔案；Queues 執行 AI 任務。
8. MVP 以短輪詢同步任務；有實際需要才加入 Durable Objects WebSocket。
9. 每個 AI 任務先 quote、再 reserve、最後 settle；超出 reserve 必須停止。
10. Stripe 產品、Worker 標準價、3× 成本底線及 Model Route 以獨立定價規格為唯一真相來源。
11. Creator reward 與 AI provider reimbursement 分開，不再簡單分走總任務費 30%。
12. `.env` 只作本機設定；所有現有 production secrets 必須輪換並移到 Wrangler Secrets。
13. Worker／Crew 只引用固定 capability price key；更換模型只更新 server routing，成本高於 ceiling 時禁止啟用。
14. I2V 與 T2V 是兩種不同能力，不能作彼此的透明 fallback。
15. API 以 `/v1`、OpenAPI、D1 migrations、idempotency、Quote／Task 狀態機及標準錯誤碼作 build contract。

---

## 參考基線（截至 2026-07-24）

- Phaser 4.2.1 為 stable release，Scale Manager 支援 FIT、RESIZE、EXPAND 等響應模式。
- Tauri 2 支援 macOS、Windows、Linux、iOS 及 Android；本項目 MVP 只發佈 macOS／Windows。
- Cloudflare Workers Static Assets 可直接提供 SPA 及 `/api/*` routing。
- Cloudflare Queues 為 at-least-once delivery，必須自行實作 idempotent processing。
- D1 Read Replication 應配合 Sessions API bookmark 取得 sequential consistency。
- AI Gateway custom cost 對有 token usage 的回應較有效；圖片／影片仍需自有 price book。
- Stripe 香港公開標準價包含百分比及固定交易費；實際合約、Billing、退款及國際卡成本以 Stripe Dashboard 為準。
- SiliconFlow 價格會調整；本文 rate card 只在 price book version 有效期內生效。

---

*本文件取代舊版「Cloudflare + Tauri + SiliconFlow 全棧方案」。後續任何新增模型、Credit 套餐、fallback provider、Marketplace 分成或原生平台，都必須先更新本文件的同步與 margin 約束。*
