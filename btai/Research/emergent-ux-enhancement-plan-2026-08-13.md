# Emergent UX Enhancement Plan — btai.work

> 日期：2026-08-13
> 來源：Bernard 提供 Emergent (app.emergent.sh) 你親手截圖的 6 點 + Hermes 實測登入前結構 + prime-agent 公開資料研究
> 狀態：草案（待 Bernard 拍板）
> 對應：`plan/enhncement/final-plan-five-pillars-2026-08-10.md`（5 pillars enhancement SSOT）

---

## 0. 目標（一句話）

參考 Emergent 的「單一 chat 流程 + 常駐 credit + browser-IDE split」UX，把 btai.work 的 Home / Chat / My Crew / Run 整合成更流暢、**並確保每個 UI 狀態正確 sync 到 server** 的 Studio 流程。

---

## 1. 現況對照（Hermes 實測 btai.work 前端）

| 層面 | 現況 |
|------|------|
| Shell | `AppLayout`：desktop `grid-cols-[15rem_minmax(0,1fr)]`（home+chats 時 `[15rem_280px_1fr]`）= **左 sidebar + 中間 history panel + 右 main**；mobile `MobileBottomNav`（bottom tab）+ `ChatSessionDrawer`（bottom sheet）|
| 導航 | `navTabs`：home / myCrews / markets / profile（`routes.ts`）；sidebar + bottom nav 共用 |
| Home | `TaskPromptCard`（大 prompt 輸入）+ `RecentCrewsGrid`（官方 crew 卡）+ DesktopDownloadCard |
| Credit | `CreditDisplay`（CreditDisplay.tsx）用 `useBootstrap().wallet.available_credits`；位置：DesktopSidebar 底部 + AppHeader（desktop top）|
| Credit sync | `useBootstrap`：mount + focus 時 `api.getBootstrap()` 拉一次；無 polling、無即時 push；扣款後要靠 refresh／reload 先見 |
| Chat | `ChatScreen`：真 Assistant（Grill → planner → crew_plan message → Start crew run → run panel）。`patchChatMessageCrewRun` 只在 localStorage；server 以 `run_context` 記錄 last_task/quote |
| My Crew | `MyCrewsPage`／`CrewBuildSheet`／`MyCrewWorkerEditorDrawer`；專用 CRUD（`/v1/my-crews`）|
| Sync 機制 | C-hybrid：`@btai/sync`（openSyncDb + outbox + focus pull）；**無 WebSocket**；Wallet 餘額**不**經 sync（屬 bootstrap）|

---

## 2. Emergent 6 點 → btai.work 落地建議 + data/sync 考量

### 2.1 ✅ Responsive desktop + mobile（btai 已有，需維持）
- **現況**：已有 desktop sidebar + mobile bottom nav。合格。
- **考量**：確保新增功能（下方 2.2-2.6）在 `useIsDesktop` 雙端都齊全。

### 2.2 🔺 Top bar「每個 chat / task 一個 tab」（desktop）— **btai 最大 gap**
- **Emergent**：頂 bar 左 Home button + 每個 project/task 一個 tab（如 `habit-pulse-106`），像 browser tabs。
- **btai 現況**：desktop 是 **sidebar + history panel（ChatSessionsPanel）**，無「每 session 一個 tab」概念；切換要經左邊列表。
- **建議落地**（desktop）：在 main 內容區頂部加 **session tab strip**（horizontal，每 open chat session 一個 tab，可 close），Home 一撳返 `/app`。Tab 顯示 title + status（規劃中/進行中/完成）。
- **UI 元件**：新 `SessionTabs`（`components/chat/SessionTabs.tsx`），由 `chatSessions` store 的 `getChatSessions()` 驅動。
- **Data/sync**：tab 清單 = `chatSessions` store（已 sync）。※ **不新增 server entity**——tab 只是已存在 chat session 的 UI 投影，無需新 sync。close tab = 已存在 delete API。

### 2.3 ✅ Home button 永遠左邊返 app page（btai 已有）
- **現況**：DesktopSidebar 頂 Logo → `/app`；mobile 有 back。
- **建議**：保底即可。可在 SessionTabs strip 最左加 Home 掣（對齊 Emergent 直覺）。

### 2.4 🔺 Task 進行中 desktop split（chat + run preview）— **btai 已 partial，需強化**
- **Emergent**：build 中 browser-IDE split：左 = file tree + chat/agent console；右 = live preview。
- **btai 現況**：`ChatScreen` 內有一體化 `RunResultPanel`（run 完成後顯示 artifact），但**無持續 split view**（chat 同 run 狀態並排）。
- **建議落地**（desktop）：ChatScreen 在 crew run「進行中/已完成」時，切 **split layout**：左 = 對話 + 控制（Save/stop/重試）；右 = `RunResultPanel`（preview artifact / 下載）。
- **UI**：ChatScreen 現有 run panel 重用，包尾加 `lg:grid lg:grid-cols-2` split class。
- **Data/sync**：run 狀態 = server Task polling（`CHAT_TASK_POLL_MS`）已存在，正確同步。split 毋需新 sync，只係 layout。

### 2.5 🔺 Mobile：recent chat 用 left menu / 非 3-panel（btai 已有近似，需確認）
- **Emergent**：mobile 用簡化 navigation，recent 放側邊、crew 用 bottom sheet run。
- **btai 現況**：mobile 用 `MobileBottomNav` + `ChatSessionDrawer`（bottom sheet）+ `MobileFloatingActions`。**已經符合**「非複雜 3 panel」精神。
- **建議**：確認 mobile Chat 內 run crew 可喺 **bottom sheet 內啟動**（同 Emergent 一致）。`MobileFloatingActions` 已做 chat history，需驗證 crew run 入口。
- **Data/sync**：同 2.4，TBD 驗證。

### 2.6 🔺 Credit 常駐 + **實時扣減**（btai 有常駐顯示，**缺實時**）— **data sync 重點**
- **Emergent**：credit pill 常駐 + 我地實測見 balance 會跳（build 中實時扣減）。
- **btai 現況**：`CreditDisplay` 常駐（sidebar + header）✅，但 **無實時**——`useBootstrap` 只在 mount/focus refresh，跑完 crew 扣款後 CreditDisplay 唔會即時變，要 refresh／睇 Wallet 先見。
- **建議落地**（重點）：
  1. **Task 執行中/完成時，主動 refresh wallet**：在 `ChatScreen` 的 task poll 得到「完成/扣款」節點後 call `bootstrap.refresh()`，令 CreditDisplay 同步顯示實時餘額。
  2. **CreditDisplay 加輕量過渡**：從 `useBootstrap` 提升為可感知 task completion event（或引 `useCredits` hook 監聽）。
  3. **（進階，非 MVP）** 若想真・實時，可加 Wallet 狀態的 server push——但 MVP 同步契約為**無即時/WebSocket**，所以採 **poll-at-terminal-node + focus refresh** 即可，符合現有架構。
- **Data/sync 準則**：Credit 餘額**權威在 server**（bucket sums），UI 只是 **projection**（ADR-0014）。所以「實時」的正解是**扣款發生點驅動 refresh**，唔係本地假扣。

---

## 3. Data 狀態 & 同步要點（用戶特別要求）

| 項目 | 權威來源 | UI 投影 | 同步方式 |
|------|---------|--------|---------|
| Wallet / Credit 餘額 | server bucket sums（ADR-0014）| `CreditDisplay` | **task terminal node → refresh bootstrap**（新增）＋ focus refresh（已有）|
| Chat sessions | server `/v1/chats` + `run_context` | `chatSessions` store + localStorage cache | C-hybrid focus pull（已有）|
| My Crews | server `/v1/my-crews` CRUD | `myCrewsStore` | 專用 CRUD（已有）|
| Active Task / run 狀態 | server Task | `ChatScreen` poll | `CHAT_TASK_POLL_MS`（已有，正確）|

**核心原則（寫死唔好違反）**：
1. **唔好喺 UI 做假 credit 扣減**——Credit 是 server 權威，UI 只顯示 projection。實時感來自「terminal 節點 refresh」。
2. **tab strip 毋需新 server entity**——只是 chat session 的 UI 投影。
3. **run split 毋需新 sync**——沿用 Task polling。
4. **所有新 UI 狀態必須有 sync source**，避免「畫面同 server 唔一致」。

---

## 4. 建議實施順序（bite-sized，TDD）

### Phase A — Credit 實時（最高價值，data 敏感）
- [ ] Task completion/扣款 terminal node → `bootstrap.refresh()`（ChatScreen）
- [ ] CreditDisplay 驗證：run 完成後餘額即時更新，無需 reload

### Phase B — Desktop SessionTabs
- [ ] `SessionTabs.tsx`（讀 chatSessions store）
- [ ] 接 AppLayout main 頂部（desktop only）
- [ ] Home 掣 + close tab
- [ ] 測試

### Phase C — Desktop run split view
- [ ] ChatScreen run panel → `lg:grid-cols-2` split（chat 左 / preview 右）

### Phase D — Mobile crew run bottom sheet 驗證
- [ ] 確認 mobile chat 內 run crew 可喺 bottom sheet 內啟動

---

## 5. 驗收

- [ ] Desktop：session 開喺 tab strip，Home 返 `/app`
- [ ] Desktop：crew run 進行中 split（chat + preview），狀態輪詢正確
- [ ] Mobile：chat history 側邊/drawer，crew run 喺 bottom sheet 啟動
- [ ] **Credit：run 完成後頂欄/側欄餘額即時更新，與 Server 一致（無需 reload）**
- [ ] 所有狀態有 sync source，無伺服器/UI 不一致
- [ ] 三語（en/zh-TW/zh-CN）+ desktop/mobile 齊全

---

## 6. 已拍板（2026-08-13 Bernard）

1. **Credit 實時**：✅ 接受「task terminal refresh」（唔硬上 WebSocket）。
2. **SessionTabs**：✅ **desktop only tabs**；mobile 改 **從左上角 side menu** 顯示 sessions（side menu 頂部放 profile／用戶資料），非 bottom sheet。
3. **實施者**：✅ 交 **jcode** 執行，Hermes 監控結果。

## 7. 執行（jcode — 見下方 Phase A-D）

> 依 plan §4 Phase A-D。Let jcode implement, Hermes verify.
