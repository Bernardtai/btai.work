# Study: Catalog Policy SSOT

## 為何重要

若 geo 規則複製到每個 Worker，或 Admin 另存一份「可寫 effective 清單」，數週內必 drift。原文裁決：**binding 是政策最細 SSOT**；logical model 定上限；Worker 只能加嚴；Admin 顯示 projection。

## 內部閱讀

1. `plan/worker-catalog.schema.md`  
2. `worker/src/catalog/document-types.ts`、`validate.ts`  
3. `plan/admin-panel.md` — draft→publish 唯一寫入  
4. `docs/adr/0009-admin-subdomain-rbac.md`（Admin 邊界）  
5. 上層 `../01-existing-approach.md`、原文 §3  
6. 對照舊案：`tasks/plan-worker-geo-availability.md` §2（route-level `geo_policy`）

## 目標資料流

```text
policy_registry (versioned, sourced)
        ↑ ref
provider binding  ←── logical model route minimum_policy
        │
        └─ intersection + optional worker.constraint_policy_ref（subset proof）
                    ↓
           WorkerEffectivePolicy（只讀）
```

## Publish gate 應擋什麼（概念）

- binding 無 policy ref 卻標 eligible  
- Worker constraint **放寬**了 route／binding（非法）  
- evidence `expires_at` 已過  
- replacement 比 rate basis 更貴卻仍當 silent runtime fallback  

## 動手驗證

1. 在草稿 JSON 設計一條 denylist policy + 兩個 bindings（一掛一不掛）— 預期 effective 差異。  
2. 讀 `apps/admin/src/pages/WorkerDetailPage.tsx`：今天能編什麼、缺什麼欄位。  
3. 說明為何「coverage badge 手填 global」是禁止的。

## 讀完應能回答

1. P0 用 route-level denylist「投影」到 bindings，是否仍符合 SSOT 方向？條件是什麼？  
2. Admin 若可編輯 effective countries 會有什麼後果？  
3. Catalog publish 與 runtime resolver 誰是權威？
