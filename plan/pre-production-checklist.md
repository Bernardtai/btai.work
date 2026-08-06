# btai.work — Production Deploy 前檢查清單

> 日期：**2026-07-26**（implement ticket 01–15 完成後）  
> 關聯：`plan/design-reference.md`、`plan/mvp-spec-gaps.md`（GAP-25）、`plan/mvp-spec.md` §Edit Crew 路由

---

## UI Shell 需求（REQ-UI）

### REQ-UI-01：Unified App Shell Layout

**單一 `AppLayout` 元件**包裝所有已登入路由；公開路由（Landing、Login）使用精簡版或無 shell。

| 區塊 | 規格 |
|------|------|
| Shell 結構 | `AppLayout` → `AppHeader` + `main` slot + 可選 `MobileBottomNav`／`DesktopSidebar` |
| 已登入路由 | `/app`、`/app/markets`、`/app/mycrews`、`/app/tasks`、`/app/profile`、`/crews/:id/run`、`/wallet` 等（見 `mvp-spec.md` 路由表） |
| 公開路由 | `/`（Landing）、`/login` |
| 舊路徑 | `/catalog`→`/app/markets`；`/execute`→官方雪景 run |
| Auth guard | 未登入訪問已登入路由 → 導向 `/login` |

**驗收**：所有已登入頁面共用同一 header／nav；頁面內容僅填 `children` slot。

---

### REQ-UI-02：Design Tokens 一致套用

自 `plan/design-reference.md` §2–4 提取 tokens，集中於 `apps/web/src/styles/tokens.css`。

| Token 類別 | 現況（ticket 13） | 目標 |
|------------|------------------|------|
| 背景 | `#0f0f1a`（漂移） | `--color-bg: #1a1f2e` |
| 強調色 | `#6c63ff` 紫（漂移） | `--color-accent: #6ec8e8` 冰藍 |
| Display 字體 | Courier New | `Press Start 2P`（Logo、Credits 數字） |
| Body 字體 | monospace | `system-ui` + Noto Sans TC／SC |
| 像素元件 | `.pixel-border` 部分 | `.pixel-card`、`.pixel-btn-primary` 完整模式 |
| theme-color | `#1a1a2e` | `#1a1f2e`（PWA manifest 同步） |

**驗收**：grep 無硬編碼 `#6c63ff`／`#0f0f1a`；所有頁面引用 tokens。

---

### REQ-UI-03：Mobile-first PWA Shell

| 項目 | 規格 | 現況 |
|------|------|------|
| manifest | `display: standalone`；192／512 PNG 圖示 | ⚠️ SVG only；缺 PNG |
| theme-color | `#1a1f2e` | ⚠️ 響應式 mobile `#0a0a0a` / desktop `#f5f5f5` |
| Install banner | 非侵入式頂部條；iOS「分享 → 加入主畫面」 | ❌ 無 UI |
| safe-area | 底部 CTA 預留 `safe-area-inset-bottom` | ✅ `MobileBottomNav` |
| Mobile nav | `md:` 以上水平 nav；以下可選 bottom tab bar | ✅ `DesktopSidebar` + `MobileBottomNav` |

**驗收**：360px 無水平溢出；Chrome `beforeinstallprompt` 有自訂 banner；iOS 有圖文指引。

---

### REQ-UI-04：i18n Locale Switcher in Shell

| 項目 | 規格 | 現況 |
|------|------|------|
| 元件 | `LocaleSwitcher`（地球圖示 + EN／繁／简） | ✅ UI 存在 |
| 位置 | AppHeader 右側 | ✅ |
| 行為 | 切換 → `packages/sync` locale outbox → server | ❌ 僅 `localStorage`；`@btai/sync` 未 import |
| 函式庫 | i18next + JSON locales（design-reference §11） | ⚠️ 自訂 minimal `i18n.ts`（三語可用） |

**驗收**：三語可即時切換；刷新後 locale 持久（bootstrap／sync）。

---

### REQ-UI-05：Credits Display in Shell

| 項目 | 規格 | 現況 |
|------|------|------|
| 元件 | `CreditDisplay` — 可用 Credits 摘要 | ✅ UI 存在 |
| 位置 | AppHeader（連結 `/wallet`） | ✅ |
| 格式 | `Intl.NumberFormat(locale)`；單位走 i18n `credits.unit` | ⚠️ 硬編碼 420,000；待 bootstrap API |
| 禁止 | 任何語言 UI 顯示 Token、model ID | ✅ 目前無洩漏 |

**驗收**：已登入 shell 始終顯示可用 Credits；點擊進 Wallet；無 provider 名稱。

---

## Readiness Checklist

| ID | 需求 | 狀態 | 備註 |
|----|------|------|------|
| REQ-UI-01 | Unified AppLayout | ✅ **PASS** | `AppLayout` + `PublicLayout` + `AuthGuard`；六頁 scaffold |
| REQ-UI-02 | Design tokens | ✅ **PASS** | showcase tokens + `ThemeProvider`；全站 Playful studio 預設 |
| REQ-UI-03 | PWA shell | ⚠️ **PARTIAL** | `InstallBanner` ✅；safe-area ✅；PNG icons 192/512 仍缺 |
| REQ-UI-04 | Locale switcher | ✅ **PASS** | `LocaleSwitcher` + `@btai/sync` outbox；`PATCH /me/preferences` fallback |
| REQ-UI-05 | Credits in shell | ✅ **PASS** | `BootstrapProvider` → `GET /v1/bootstrap`；`CreditDisplay` + `WalletPage` |

### 非 UI Production Blockers

| ID | 項目 | 狀態 |
|----|------|------|
| GAP-05 | Secrets 輪換 | 🟡 accepted risk；上線前須完成 |
| GAP-15 | ticket 15 E2E 三語 + 雙 Crew smoke | 🟡 待執行 |
| DESKTOP | Tauri macOS 本機 `cargo tauri dev` 登入循環 | 🟡 scaffold only |

---

## 建議架構（目標）

```
apps/web/src/
├── styles/
│   ├── tokens.css          # design-reference §2–4
│   └── components.css      # pixel-card, pixel-btn-*
├── layouts/
│   ├── AppLayout.tsx       # REQ-UI-01：shell + outlet
│   ├── AppHeader.tsx       # logo, nav, CreditDisplay, LocaleSwitcher
│   └── MobileBottomNav.tsx # md:hidden 底部 tab
├── components/
│   ├── PixelCard.tsx
│   ├── PixelButton.tsx
│   ├── CreditDisplay.tsx   # REQ-UI-05
│   ├── LocaleSwitcher.tsx  # REQ-UI-04
│   └── InstallBanner.tsx   # REQ-UI-03
├── pages/                  # 僅內容 slot，無重複 header
└── App.tsx                 # Router + auth guard + layout 選擇
```

### Shell 線框（mobile）

```
┌─────────────────────────────┐
│ btai.work    [420,000 Cr] 🌐│  ← AppHeader
│ EN ▾                        │
├─────────────────────────────┤
│                             │
│      {page children}        │  ← main slot
│                             │
├─────────────────────────────┤
│ [Crews] [Wallet] [···]      │  ← MobileBottomNav (optional)
└─────────────────────────────┘
```

### 與 ticket 13 差距摘要

| 面向 | ticket 13（現況） | production-ready |
|------|-------------------|----------------|
| 路由 | `/catalog`、`/execute` | `/crews`、`/crews/:id/run` |
| Layout | `App.tsx` 內聯 | `AppLayout` + public/authenticated 分層 |
| 視覺 | 紫色 Courier 風 | 「深夜工作室」冰藍 + Press Start 2P |
| i18n | 偵測一次、無切換 | shell switcher + sync persistence |
| Wallet | 頁內 mock 數字 | header `CreditDisplay` + API bootstrap |
| PWA | manifest only | install banner + PNG icons |

---

## 建議下一張 Ticket

**Ticket 16 — Unified App Shell + Design Tokens（GAP-25）**

- Blocked by：無（可立即開始）
- 交付：REQ-UI-01–05 全 pass
- 估算：1–1.5 天（含路由對齊、tokens 遷移、三語 shell 文案）

---

### 設計系統開發指引（2026-07-26，showcase 主題遷移後）

| 用途 | 路徑 | 說明 |
|------|------|------|
| 預設主題 | `styles/themes/showcase-tokens.css` + `showcase-components.css` | Playful studio（`ref-*` 類別） |
| 主題切換 | `hooks/useTheme.tsx` + `ThemeModeToggle` | `data-theme` / `data-mode`；`localStorage` 持久 |
| 生產元件 | `components/` + `components/showcase/` | Button、Dialog、Progress、Toast、Skeleton 等 |
| `/component` | `pages/ComponentShowcasePage.tsx` | Primitives catalog + mockup 參考 |
| 組合範例 | `pages/CrewsPage.tsx` | Shell + section 組合 |

**功能頁開發：** ✅ **GO** — MVP 端到端流程已串接（login → crews → run → task → wallet）；production deploy 待 PNG icons + E2E smoke。

---

*本清單為 production deploy 的 UI 就緒 gate；implement scaffold 完成不等於可上線。*
