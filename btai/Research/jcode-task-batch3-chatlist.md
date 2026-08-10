# jcode task — Batch 3: chat session list infinite-scroll + Pin group (UI)

Repo: /Users/bernard/Desktop/btai_v2 (React + Vite web app in apps/web). Fix UI + tests only. Do NOT commit, do NOT deploy, do NOT push. Run vitest to confirm green (use `env -u OPENROUTER_API_KEY npx vitest run <files>`; live OpenRouter tests are gated behind RUN_LIVE=1 — do not set it).

## Context
The chat session list component is `apps/web/src/components/chat/ChatSessionsList.tsx`. It renders every session (from `chatSessions.ts` store, already sorted pinned-first then updatedAt desc). It is used in:
- Desktop home /app "history panel": `apps/web/src/layouts/DesktopHistoryPanel.tsx` → `ChatSessionsPanel.tsx` → `<ChatSessionsList>` (inside `.app-history-panel` / `.app-history-panel-inner`)
- Mobile drawer: `apps/web/src/components/chat/ChatListDrawer.tsx` → `<ChatSessionsList className="min-h-0 flex-1">`
- Mobile page: `apps/web/src/pages/ChatsPage.tsx` → `<ChatSessionsList />`

The list container `.ref-chat-list` (in `apps/web/src/styles/showcase-components.css` around lines 3097-3107) is already `display:flex; flex-direction:column; flex:1; min-height:0; overflow-y:auto`. `.ref-chat-list-shell` (lines 2948-2956) is `display:flex; flex-direction:column; flex:1; min-height:0; overflow:hidden`.

i18n lives in `apps/web/src/i18n.ts`. The `chat` block has keys for en/zh-TW/zh-CN (e.g. `title`, `newChat`, `pin`, `unpin`, `emptySessions`). CURRENTLY there is NO `pinnedSection` key.

Data store: `apps/web/src/components/chat/chatSessions.ts` exports `getChatSessions()` (all sessions, sorted pinned-first then updatedAt desc) and `isChatSessionPinned(id)`. `ChatSessionRow` renders a row and already shows a pin menu; `pinned` is a boolean on each session.

## Task 1 — Infinite scroll: preload first 20, load more on scroll-to-end
In `ChatSessionsList.tsx`:
- On mount, render only the first **20** sessions (`visibleCount` state, default 20).
- Add a scroll handler on the `.ref-chat-list` element (ref) that, when `scrollTop + clientHeight >= scrollHeight - threshold` (threshold ~24px), increments `visibleCount` by 20 (load more). Or use an IntersectionObserver on a sentinel element at the bottom — your choice, but it must work when the list is the scroll container.
- Only render `sessions.slice(0, visibleCount)`.
- When loading more, show a small "loading more…" row only if it's actually async; since the store is already fully loaded client-side, the increment is synchronous — so just render the extra rows (no artificial delay). Keep it simple.
- Guard: if `visibleCount >= sessions.length`, no-op (nothing more to load).
- IMPORTANT: the scroll container is the `.ref-chat-list` div itself (already `overflow-y:auto`). Attach the handler to that element, NOT the window. Must work in both desktop (history panel) and mobile (drawer + ChatsPage).
- If pinned sorting + slicing: apply slicing AFTER the store's existing sort (which is pinned-first). Slice the full sorted list.

## Task 2 — "Pin" group
In `ChatSessionsList.tsx`:
- Split `sessions` into `pinnedSessions` (isPinned) and `unpinnedSessions`.
- Render in the `.ref-chat-list` container in this order:
  1. (if any pinned) a small group header "置顶/Pin" (use new i18n key `chat.pinnedSection`) above the pinned rows
  2. pinned rows (each a `ChatSessionRow`)
  3. the existing main section header (t(locale,'chat.title')) — keep it, but only show the Chevron collapse toggle etc. as today
  4. unpinned rows
- Apply the SAME `visibleCount` slicing across the combined list (pinned first, then unpinned), so preload-20 + load-more spans both groups naturally. Simplest: build `ordered = [...pinned, ...unpinned]` (store already sorts pinned-first, but be explicit), slice `ordered.slice(0, visibleCount)`, then partition the visible slice into pinned/unpinned for grouping.
- If there are no pinned sessions, render exactly as today (no Pin group header).

## i18n — add `chat.pinnedSection`
In `apps/web/src/i18n.ts`, in each of the three `chat` blocks add:
- en: `pinnedSection: 'Pin',`
- zh-TW: `pinnedSection: '置頂',`
- zh-CN: `pinnedSection: '置顶',`
Place it near the existing `pin`/`unpin` keys. (Confirm the exact locale block structure before editing; keep valid TS.)

## CSS — ensure the list scrolls independently in desktop AND mobile
- Verify `.app-history-panel` (globals.css ~406) and `.app-history-panel-inner` (~414) and `.ref-chat-list-shell`/`.ref-chat-list` form a working independent-scroll chain. If the desktop panel or mobile drawer currently lets the PAGE scroll instead of the list, add CSS so the list is the constrained scroll element (e.g. ensure `.app-history-panel` inner is `display:flex; flex-direction:column; min-height:0` and `.ref-chat-list` is the flex-1 overflow-y:auto child). Do NOT change the layout/visual design beyond making the list scroll independently.
- Add a subtle "load more" spacer style if needed (e.g. `.ref-chat-list-load-more`).

## Tests
- Check for existing tests touching `ChatSessionsList` (search `apps/web/src/**/*.test.tsx` for ChatSessionsList / chat-sessions-list). If a test asserts all-sessions rendering, adjust it for the pagination (e.g. seed >20 sessions in the store and assert first 20 render; then simulate scroll and assert more render). Add a focused test file `apps/web/src/components/chat/ChatSessionsList.test.tsx` if none exists, covering:
  a) renders first 20 when >20 sessions exist in store,
  b) renders a "Pin" group header when pinned sessions exist, pinned rows appear above unpinned,
  c) no "Pin" group when nothing pinned.
- To seed the store, look at `chatSessions.ts` exports — you may need a test helper to populate `sessionsById`. If there's an existing test util for the chat store, reuse it; otherwise construct test data via the store's public functions where possible, or add a minimal test-only export `__setChatSessionsForTest(list)` guarded so it's not used in prod. Keep it minimal.
- Run: `env -u OPENROUTER_API_KEY npx vitest run apps/web/src/components/chat` and confirm green.

## Rules
Minimal, focused changes. Do not redesign the panels. Do not touch the worker backend (no API pagination — client-side slicing is intended). Do not commit/push/deploy. Report exact files changed + vitest results.