# 學習指南索引（Study Guides）

逐題深讀用。每份含：**為何重要**、**內部閱讀**、**外部一手來源**、**動手驗證**、**讀完應能回答的問題**。

建議總時程：每天 1 題，約 8 個工作日。

---

## 建議學習順序

| Day | 檔案 | 主題 |
|-----|------|------|
| 1 | [`cloudflare-geo-routing.md`](./cloudflare-geo-routing.md) | CF country／colo／Placement／Localization — 先釐清「位置」 |
| 2 | [`openrouter-geo-blocks.md`](./openrouter-geo-blocks.md) | OpenRouter／provider 地區限制與 routing API |
| 3 | [`dual-gate-policy.md`](./dual-gate-policy.md) | 為何要兩個 gate、AND、unknown |
| 4 | [`catalog-policy-ssot.md`](./catalog-policy-ssot.md) | Catalog binding SSOT 與 Admin projection |
| 5 | [`model-fallback-chains.md`](./model-fallback-chains.md) | ADR-0008 vs 今日 Lane B 跨模型 fallback |
| 6 | [`quote-snapshot-and-recovery.md`](./quote-snapshot-and-recovery.md) | Quote 凍結、requote、無 silent recovery |
| 7 | [`assistant-capability-routes.md`](./assistant-capability-routes.md) | Assistant 平台成本與 ACR 分離 |
| 8 | [`mvp-scope-and-adr-conflicts.md`](./mvp-scope-and-adr-conflicts.md) | CONTEXT／ADR／兩份 geo 計畫如何取捨 |

讀完再回頭：[`../08-decision-fail-policy-and-flows.md`](../08-decision-fail-policy-and-flows.md)、[`../02-target-scheme.md`](../02-target-scheme.md)、[`../06-implementation-phases.md`](../06-implementation-phases.md)。

---

## 與拆分主檔對照

| Study | 主檔 |
|-------|------|
| Cloudflare／OpenRouter | `03`、`04` |
| Dual gate／SSOT | `00`、`02`、`04`、**`08`** |
| Fallback／Quote | `01`、`02`、`05`、**`08`** |
| ACR／MVP | `05`、`06`、`00`、**`08`** |
