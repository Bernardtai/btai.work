# MVP 僅 Google OAuth，不含 Email OTP

狀態：accepted

完整架構文件包含 Email OTP 與 Google OAuth 雙軌登入。MVP 裁決為 **僅 Google OAuth**，以降低 Auth module 範圍（無 OTP 發送、hash 儲存、resend rate limit）並對齊目標用戶（內容創作者普遍已有 Google 帳戶）。

Email OTP 相關環境變數與 API 契約保留於架構文件供 Phase 2；MVP 的 `worker` Auth routes 不實作 `/auth/otp/*`。

> **2026-07-25 更新**：Desktop Tauri OAuth 已納入 MVP（見 ADR-0003）；本段「Desktop 列 Out of Scope」**已作廢**。
