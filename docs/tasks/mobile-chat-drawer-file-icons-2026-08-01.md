# Mobile Chat Drawer — File Type Icons（2026-08-01）

## Goal

在 mobile Chat slide-out／middle panel 的每個 conversation list item 左側顯示最終輸出檔案類型圖示（`design/file-icons/*.svg`），並改善列表擁擠、截斷與掃描性。

## Metadata decision

**不要**從中／英標題 regex 猜類型。優先使用結構化欄位，server 在 `GET /v1/chats` list 以 additive 欄位一次算好（避免每 item N+1）：

| Priority | Source | Field used |
|----------|--------|------------|
| a | Latest succeeded final Artifact | `run_context.checkpoints` 最高 `step_order` 的 `mime` |
| b | Active / latest Task expected output | `tasks` → `quotes.route_snapshot_json` final step `config.expected_output`（batch IN） |
| c | Persisted crew plan final step | `crews.steps_json` final step `config.expected_output`（batch IN） |
| d | IntentBrief / SessionBrief | `brief.deliverable` / `deliverables` / `constraints.format` |
| e | Fallback | `md.svg` |

Additive API fields（consumer-safe；不含 model／provider／worker_ref）：

- `output_mime_type: string | null`
- `expected_output_type: string | null`

Client：`resolveChatListIconSrc` → `/file-icons/{key}.svg`（`<img>`，`alt=""`，旁有 visually-hidden type label）。

## Icon mapping / fallback

| MIME / structured token | Icon |
|-------------------------|------|
| `application/pdf` / `pdf` | `pdf.svg` |
| `image/png` / `image` | `png.svg` |
| `image/jpeg` | `jpg.svg` |
| `image/gif` | `gif.svg` |
| other `image/*` | `png.svg` |
| `video/mp4` / `video` | `mp4.svg` |
| `video/x-matroska` | `mkv.svg` |
| other `video/*` | `mp4.svg` |
| `text/plain` | `txt.svg` |
| `text/markdown` / unknown text / missing | `md.svg` |
| `application/zip` | `zip.svg` |

Icons served from `apps/web/public/file-icons/`（與 `design/file-icons` 同源安全 SVG）。Broken img → `md.svg`。

## UI before / after

**Before：** 純文字單行、貼左、無類型錨點、列距緊、單行 ellipsis。

**After：**

- 左固定 ~40px icon slot（含 skeleton）
- 中間 title 最多兩行 `line-clamp`
- 右側低調 time meta（不擠壓 title）
- sticky「新建會話」、section label、list 自身 scroll、drawer 尊重 safe-area／viewport
- selected／hover／focus／touch target 用既有 tokens
- Desktop 共用同一 list row（含 icon），不破壞 sidebar

## Tests

| Suite | Result |
|-------|--------|
| `chatOutputType.test.ts` + worker `output-type` / `session-output-type` | PASS |
| `ChatSessionRow.test.tsx` | PASS |
| `chats.test.ts` list additive fields + ownership | PASS |
| Playwright `e2e/chat-drawer-file-icons.mock.spec.ts`（390×844 + desktop smoke） | PASS |
| `ReadLints` on touched chat files | clean |
| `apps/web` `tsc --noEmit` | pre-existing unrelated errors only |

### After screenshots

- `/Users/bernard/Desktop/btai_v2/test-results/mobile-chat-drawer-file-icons-open-after.png`
- `/Users/bernard/Desktop/btai_v2/test-results/mobile-chat-drawer-file-icons-after.png`

## Remaining risks

- Older sessions without brief／checkpoints／crew steps 一律 md icon（預期行為）。
- Task expected output 依賴 quote `route_snapshot_json`；極舊 quote 缺 `step_plans` 時跳過 b。
- List batch IN 分塊 40；超大歷史列表仍 O(sessions) 但非 N+1 per item。
- Desktop history panel 是否顯示依 layout；smoke 僅保證 sidebar 不回歸。
