# Chat Header／Menu／Favorite Crew（2026-08-01）

## Goal

Chat page header 顯示實際 session title + 輸出類型 file icon；`…` menu 支援 Favorite／Edit Crew／Delete（共用 confirm dialog）；Favorite 後 My Crews 頂部顯示「Fav Crew」section。

驗收參考 URL（read／favorite 可還原；**不可刪**此歷史 session）：  
`http://localhost:5173/app/chats/chat_2ace0a9ce3934690`

## Favorite 資料模型（決策）

**選擇：additive columns on `crews`（owner-scoped）**

| Column | Type | Default | Notes |
|--------|------|---------|-------|
| `is_favorite` | `INTEGER NOT NULL` | `0` | boolean; backward compatible |
| `favorited_at` | `TEXT NULL` | `NULL` | ISO timestamp when favorited; cleared on unfavorite |

**理由**

- Favorite 是「每個 user 對自己的 My Crew」狀態；My Crew 已有 `owner_user_id`，無需獨立關聯表。
- Official／platform crews 既有 `owner_user_id != platform-official` 過濾，天然不可收藏。
- 他人物件／非 owner → `getMyCrew` 已回 404（不洩漏存在性）。
- Migration `0012_crew_favorites.sql`：`ALTER TABLE` only；舊列 default false。

**不選 join table 的原因**：MVP 無「收藏他人 public crew」；一對一 owner state 用欄位更簡單、排序便宜。

## API

| Method | Path | Behavior |
|--------|------|----------|
| `PUT` | `/v1/my-crews/:crewId/favorite` | Idempotent favorite；設 `is_favorite=1`、`favorited_at=now`（已收藏則保留原 `favorited_at`） |
| `DELETE` | `/v1/my-crews/:crewId/favorite` | Idempotent unfavorite；`is_favorite=0`、`favorited_at=NULL` |

- Auth + ownership 必須；回傳 sanitized consumer crew（含 `is_favorite`、`favorited_at`；無 model／provider／worker_ref 洩漏 beyond 既有 steps）。
- `GET /my-crews`、`bootstrap.my_crews`、`GET/PATCH` 回傳皆含 favorite 欄位。
- List SQL：`ORDER BY is_favorite DESC, favorited_at DESC, updated_at DESC`。

## Chat ↔ Crew 關聯

- 使用 session 既有 persisted `crewId`（from `crew_plan` / `run_context`），**不**從 prompt 猜。
- 無 `crewId`：Favorite／Edit Crew **disabled**（或 hidden + 說明），不可錯導。

## Header UI

- Icon：`resolveChatListIconSrc({ output_mime_type, expected_output_type })` → `/file-icons/*.svg`；~36px；broken → `md.svg`。
- Title：`session.title`；`min-width:0; nowrap; ellipsis`；actions `flex-shrink:0`。
- Fallback：loading／untitled → 自然文案（`chat.untitled`／thinking），**不**硬寫「Studio AI」為 header title（message bubble 的 AI 名稱可保留 `chat.aiTitle`）。

## Dropdown menu（順序）

1. Add to Favorite／Remove from Favorite（star icon + 文案；pending／錯誤；樂觀更新 + rollback）
2. Edit Crew → `/app/mycrews/:id`（無 crew → disabled）
3. separator + Delete chat session（destructive）

## Delete 共用

- 抽出 `DeleteChatDialog`（`ShowcaseDialog`）：header menu 與 `ChatSessionRow`／panel **同一元件＋文案**。
- 文案明確：刪除對話不可復原；**不**刪 Crew／Artifacts（與現有 DELETE `/chats/:id` contract 一致）。
- Confirm → delete mutation → navigate `/app/chats`（若刪的是當前 session）；Cancel 不刪；focus 回 trigger。
- 測試刪除必須用 isolated fixture chat，**不可**刪使用者提供的歷史 URL。

## My Crews list

- Client（或 server 已排序）分組：
  - Section「Fav Crew」（en）／「收藏 Crew」（zh-TW）／「收藏 Crew」（zh-CN）— 僅當 favorites.length > 0
  - 其後一般 My Crews（不含已在 Fav 的項）
- 取消收藏 → 移回一般區。

## Tests

| Suite | Result |
|-------|--------|
| `worker/src/crews/crews.test.ts` (incl. favorite owner/idempotent/404/unfavorite/list order) | PASS |
| `partitionMyCrews.test.ts` | PASS |
| `ChatHeaderActionsMenu.test.tsx` / `DeleteChatDialog.test.tsx` / `chatHeaderIcon.test.ts` / `ChatSessionRow.test.tsx` | PASS |
| Playwright mock `e2e/chat-header-favorite-crew.mock.spec.ts` (390 + 1440) | PASS |
| Playwright live `e2e/chat-header-favorite-crew.live.spec.ts` | PASS（test-session 無該歷史 chat 所有權 → isolated fixture；Credits Δ=0） |
| `db:migrate:local` / `db:migrate:e2e` `0012_crew_favorites.sql` | Applied |
| `apps/web` `tsc --noEmit` | pre-existing unrelated errors only |
| ReadLints on touched files | clean |

### After screenshots

- `/Users/bernard/Desktop/btai_v2/test-results/chat-header-favorite-crew-mobile-header-after.png`
- `/Users/bernard/Desktop/btai_v2/test-results/chat-header-favorite-crew-mobile-fav-section-after.png`
- `/Users/bernard/Desktop/btai_v2/test-results/chat-header-favorite-crew-mobile-after.png`
- `/Users/bernard/Desktop/btai_v2/test-results/chat-header-favorite-crew-desktop-after.png`
- `/Users/bernard/Desktop/btai_v2/test-results/chat-header-live-fixture-after.png`

## Remaining risks

- 指定歷史 URL 屬既有使用者；test-session live smoke 會 fallback fixture（不刪歷史 chat）。
- Dialog z-index 升至 `--z-toast` 以蓋過 mobile chat drawer；其他 dialog 亦受益。
- Favorite 樂觀更新：無本地 crew cache 時仍打 API，失敗時可能無 rollback 對象（少見）。
- List 排序依 server `favorited_at`；client partition 再分組，雙端需一致。
