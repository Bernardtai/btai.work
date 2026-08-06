# MVP 納入 PWA + Tauri Desktop，重申不用 Phaser

狀態：accepted（2026-07-25，取代先前「Desktop Phase 2+」裁決）

## 決策

MVP 必須同時交付：

1. **Cloudflare Pages** 部署的 React Web App（mobile-first、可安裝 PWA）
2. **Tauri 2** 包裝同一套 Web build（macOS／Windows，證明多平台商業模式）
3. **不用 Phaser**（延續 ADR-0001；遊戲層列 Phase 2+ Virtual Studio）

## 理由

- 用戶要求 MVP 即證明「跨 Web／手機／桌面」可付費使用，而非僅瀏覽器 POC
- 單一 React + Vite codebase 經 Static Assets／Pages 部署，Tauri 載入同一 build，避免雙前端
- PWA 覆蓋 iOS／Android「加到主畫面」與離線殼；Tauri 覆蓋桌面原生體驗（通知、檔案儲存、Updater）
- Phaser 與 PWA／Desktop 無關；排除 Phaser 可將 effort 轉到 i18n、sync、安裝體驗

## 取捨

| 選項 | 取捨 |
|------|------|
| **Tauri 2 + PWA（採用）** | +2–3 週；一套 UI；桌面 OAuth 需 system browser flow |
| PWA-only 當 desktop | 省工但無法滿足「desktop app」與 macOS／Windows 分發敘事 |
| Capacitor | 行動原生較佳，但桌面支援弱於 Tauri；MVP 桌面優先選 Tauri |
| Electron | bundle 大、與 Cloudflare 輕量策略不符 |

## 後果

- `apps/web` + `apps/desktop`（Tauri shell）+ `packages/sync` 納入 MVP monorepo
- MVP 實作 `/bootstrap` + `/sync/*`（見 `plan/mvp-spec.md`）
- Desktop OAuth：`POST /auth/desktop/start` + `exchange`（browser 完成 Google OAuth 後回 App）
- ADR-0002 中「Desktop Tauri OAuth 列 MVP Out of Scope」**作廢**，以本 ADR 為準
- Cloudflare 為唯一核心：API（Workers）、靜態（Pages）、DNS、R2、D1、KV、Queues
