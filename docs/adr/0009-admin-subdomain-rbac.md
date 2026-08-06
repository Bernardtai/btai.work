# Admin 子網域與營運 RBAC（admin.btai.work）

狀態：accepted  
日期：2026-07-28  
修訂：2026-07-28 — AdminAuth 改為獨立 `admin_users`＋username/password（非 consumer Google／`users.is_admin`）；Catalog 鎖定 draft→publish；Admin UI 固定 zh-TW

先前 MVP 明確排除 Admin UI（seed／手動改 catalog）。營運需在正式 consumer 前端之前，用後台設定 Worker／Model／Credits，故納入 **MVP 前期軌**。

## 決策

| 項目 | 決策 |
|------|------|
| 網域 | **`admin.btai.work`** — 獨立於 `btai.work`／`api.btai.work` |
| App | **獨立 Admin 前端**（建議 `apps/admin`）；**非** `apps/web` 路由；**無** responsive；UI 文案 **固定 zh-TW**（**無** i18n／語系切換） |
| 登入 | **完全獨立於 consumer Auth**：username／password 對 **`admin_users`** 驗證；session／cookie **僅**綁 `admin.btai.work`。**不用** Google OAuth（MVP）；**不用** `users.is_admin`／consumer allowlist／`users.role = 'admin'` |
| 首帳 bootstrap | 讀環境變數 **`ADMIN_LOGIN`**、**`ADMIN_PASS`**（名稱 only；真值勿進 repo）：若 `admin_users` 為空則 hash 密碼後寫入首筆；**永不**存 plaintext。Production：若尚未有任何 admin 且 env 未設 → **fail closed**（拒啟 Admin 寫入／登入） |
| API | **`/v1/admin/*`**（同一 API Worker 或同 repo 路由）；所有 admin 路由經 **AdminAuth** 守衛；consumer `/v1/*` **永不**回傳 model ID／provider／abilities 細節給一般用戶 |
| Catalog 寫入 | **唯一**執行期寫入路徑 = **Catalog 深模組**（Admin UI 薄表單 → Admin API → Catalog）。採 **draft → publish**（publish 原子 bump `catalog_version`）；consumer／Quote／Execute **只讀 published**。檔案 seed（`plan/worker-catalog.json`）= 初次 bootstrap／migration 來源；DB published 為執行期真相 |
| Usage | MVP 先 **空殼**；後續才做全站用量、購買 vs provider 成本、營收 |

## 考慮過的替代

| 方案 | 為何不採 |
|------|----------|
| 嵌在 `apps/web` 的 `/admin` | 易漏 i18n／mobile shell；與「無 responsive／固定語系」衝突；RBAC 邊界模糊 |
| Consumer Google + `is_admin`／allowlist | 與「separate」決策衝突；營運帳與創作者身分耦合；誤提權風險 |
| 獨立 Admin Google OAuth client | MVP 過重；首帳已用 `ADMIN_LOGIN`／`ADMIN_PASS`；Google Admin 列 **out of MVP** |
| 完全不做 Admin、只改 JSON + redeploy | 無法即時調價／綁定；阻塞「先把 Worker 設對再做 consumer」 |
| 獨立 API host `admin-api.*` | MVP 過重；同 Worker 路徑前綴即可 |
| 活改 published（無 draft） | 半編輯狀態可能進 Quote／Execute；與 `catalog_version` 快照語意衝突 |

## 後果

- 部署拓撲加：`admin.btai.work` → Pages（`apps/admin`）
- D1 需 **`admin_users`**（及 admin session 表或同等）；**不**以 `users.role`／`is_admin` 當 AdminAuth 來源（既有 skeleton 的 `role IN ('user','admin')` 視為遺留，Admin 軌勿依賴）
- Secrets：`ADMIN_LOGIN`／`ADMIN_PASS` 僅 bootstrap／空庫種子；上線後輪換密碼、勿把真值寫進 markdown／commit；`.env` 必須 gitignore
- 與 ADR-0005（consumer i18n）、ADR-0008（catalog／rate cards）並存：Admin **不受** consumer i18n 約束；寫入仍須遵守 rate-card／Role-forward 不洩漏規則
- 開發順序：**Catalog 規格鎖定 → Backend Catalog＋AdminAuth／Admin API → Admin UI → 再 consumer 前端**（見 `plan/mvp-spec-gaps.md`／`plan/admin-panel.md`）
