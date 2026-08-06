# Study: MVP Scope 與 ADR 衝突取捨

## 為何重要

有兩份 geo 計畫、一份 2500 行終態藍圖、以及 `CONTEXT.md` 的 Catalog／Admin 優先 sprint。不先做 **範圍裁決**，實作會同時違反「小步交付」與「架構純度」。

## 內部閱讀

1. `CONTEXT.md` — MVP 表、本 sprint、Chats／Assistant、開發順序  
2. `docs/adr/0008`、`0011`、`0012`、`0013`、`0014`  
3. `tasks/plan-worker-geo-availability.md`（簡化 P0）  
4. `plan/enhncement/geo-aware-assistant-worker-routing-plan.md` §0、§1.2、§12（終態）  
5. 本目錄 `../00-validation.md`、`../06-implementation-phases.md`  
6. `AGENTS.md` — Official lifecycle／durable generation 約束  

## 衝突清單（學習用）

| ID | 衝突 | 取捨問題 |
|----|------|----------|
| C1 | unknown：fail-open vs fail-closed | **✅ 已裁決**：[`../08-decision-fail-policy-and-flows.md`](../08-decision-fail-policy-and-flows.md) — `asia_default_capability_closed` |
| C2 | route denylist vs binding registry 雙 gate | P0 簡化能否「方向相容」？ |
| C3 | Lane B 跨模型 vs ADR-0008 | 能否在「顧 Day-1 成功率」下暫留？建議：**不能** |
| C4 | 終態 ACR／Composition vs Catalog sprint | geo P0 是否允許阻塞 Admin？建議：**否** |
| C5 | all-official matrix vs 12 Crew launch 節奏 | 覆蓋證明是否為 launch blocker？建議：**先可見失敗** |
| C6 | ADR-0013 pilot-only vs 全面 decision TTL | 先哪條執行路徑證明？ |

## 動手驗證

1. 用一句話寫出你建議的 P0 DoD（可測行為）。  
2. 列出「寫進 Proposed ADR-0015」vs「另開 RFC」的項目各 ≥5。  
3. 檢查若同時執行原文 Phase 0 全部 task，會不會動到 `apps/admin`、`openapi`、Assistant、Queue — 與 sprint 優先的張力。

## 讀完應能回答

1. 本拆分目錄相對「完整稿」的定位是什麼（決策用 vs archive）？  
2. Top 3 風險是否同意？要否追加？  
3. Owner 簽核前，工程師是否允許開始寫 production code？（兩份計畫皆：**否**）
