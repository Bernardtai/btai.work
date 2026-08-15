# Cloudflare-first inference 研究包

> 狀態：research + **實作進行中**（見 [implementation-status.md](./implementation-status.md)）  
> 日期：2026-08-14  
> **執行 SSOT：** [final-approach.md](./final-approach.md)  
> 前身計畫：[changeworker.md](./changeworker.md)（裁決與分期仍有效；細節衝突以 final-approach 為準）

| 檔案 | 用途 |
|------|------|
| [implementation-status.md](./implementation-status.md) | **實作進度／Ops 閘門／Wave 5 ingest** |
| [post-production-test.md](./post-production-test.md) | **Production 驗收**：建 Crew CF-first + **Crew 執行終態**（`scripts/post-production-test.mts`；非僅 200） |
| [final-approach.md](./final-approach.md) | **最終工程方案**：建 Crew picker、binding 優先序、防卡住 wait loop、文件 ingest 矩陣、接進現有 module、開放項＋owner |
| [changeworker.md](./changeworker.md) | 為何、裁決、現況架構、官方 picker、分期（已被 final-approach 補洞） |
| [geo-hosted-models.md](./geo-hosted-models.md) | `@cf/` hosted 模型 geo／授權／DLS 核對 |
| [hk-model-probe.md](./hk-model-probe.md) | 2026-08-14 香港本機 live probe（USABLE vs geo／auth／paid）— **HK 可用性 SSOT** |
| [model-tier-mapping.md](./model-tier-mapping.md) | intern／junior／mid／senior／planner／developer／inspector → `@cf/` id＋2× Credits |
| [pdf-and-qc.md](./pdf-and-qc.md) | 文件**產出**（DOCX／PDF 組裝）與 QC；**讀入**矩陣見 final-approach §4 |

**裁決（一句）：** 維持 ADR-0008「Worker＝角色＋單一邏輯模型＋多 provider bindings」。新增 provider `workers-ai`，官方 Crew **優先選「夠用」的 Cloudflare-hosted `@cf/`**。**不**重寫 Worker 設計。HK probe：推薦 `@cf/` 文字全部 USABLE、無 geo-block。
