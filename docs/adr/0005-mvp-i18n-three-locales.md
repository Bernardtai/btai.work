# MVP 三語系：en、zh-TW、zh-CN

狀態：accepted

## 決策

MVP 上線即支援三種 locale：

| BCP-47 | 語言 | 用途 |
|--------|------|------|
| `en` | English | 預設 fallback、國際用戶 |
| `zh-TW` | 繁體中文 | 港台用戶 |
| `zh-CN` | 簡體中文 | 大陸用戶 |

## 技術選型

- **i18next** + **react-i18next** + 靜態 JSON locale files（`apps/web/src/locales/{en,zh-TW,zh-CN}/*.json`）
- **Bootstrap locale**：`GET /v1/bootstrap` 回傳 `user.locale`（若已設）及 `supported_locales`；未登入用 `Accept-Language` + localStorage `btai.locale` 偵測
- **持久化**：登入用戶 locale 存 D1 **`studio_profiles.locale`**（grill 2026-07-26 Q1-B）；API 仍暴露 `user.locale`／`preferences.locale`（`en`／`zh-TW`／`zh-CN`）。`0002_mvp_seed.sql` 將預設由 `zh-Hant-HK` 改為 `en`，並將既有 `zh-Hant-HK` 正規化為 `zh-TW`。變更經 `POST /v1/sync/mutations`（`user.preferences.locale` entity）
- **範圍**：MVP 翻譯所有用戶可見 UI（6 頁 + PWA install + 錯誤訊息）；**不**翻譯官方 Crew 的 `role_prompt`（執行語言由平台 preset 控制）
- **格式**：日期／數字用 `Intl`；Credits 數字不加千分位或統一用 `toLocaleString`（待 grilling 確認）

## 取捨

- 不做 runtime CDN 載入語包（利於 PWA 離線殼）
- 不做 RTL（MVP 無阿拉伯語）
- Stripe Checkout 語言跟 Stripe hosted page；MVP 仍以 USD 計價（見 grilling 文件）

## 後果

- 新增 `packages/i18n` 或 `apps/web/src/i18n/` 設定
- design-reference 字體：`zh-TW`／`zh-CN` 用 Noto Sans SC／TC；`en` 用 system-ui
- 驗收：三語系各完成一次雪景短片全流程手動測試
