# Study: Assistant Capability Routes（ACR）

## 為何重要

Assistant 是**平台付費**；Paid Crew 走 **用戶 Credits + rate card**。若把 Assistant 預設模型塞進 `model_routes`，會污染 Quote／rate SSOT，也難做 per-capability 預算與 kill switch。

## 內部閱讀

1. `CONTEXT.md` — Chats／Assistant、平台成本、Planner pin  
2. `plan/openapi.yaml` Chats 區段（約 501–725 一带；以檔內搜尋為準）  
3. `worker/src/chats/service.ts`、`planner/openrouter-planner.ts`  
4. `worker/src/assets/ownership.ts` — 今日附件 MIME 上限  
5. 上層 `../05-assistant-stability.md`  
6. 原文 §5.0／§5.0A（ACR 完整形狀）

## 核心分離

| | Paid `model_routes` | ACR（建議） |
|--|---------------------|-------------|
| 誰付錢 | 用戶 Credits | 平台 |
| 用途 | Worker／Quote／Capture | analyzer／planner 等 capability |
| Fallback | ADR-0008 同 logical model | 平台預算內；可有受控 text fallback |
| Geo | 雙 gate | **同樣**要過；不因「免費」豁免 ToS |

## 何時需要完整 ACR

- P0：code pin + geo filter 即可  
- 多 analyzer、多 modality、Admin 要獨立治理、要 etag／kill／budget — 才上完整 ACR  

## 動手驗證

1. 追一次 Assistant turn：確認沒有 wallet Reserve／Capture。  
2. 列出若 image analyzer 與 writer 共用同一 `model_routes` 條目，會出現哪些計價／治理混亂。  
3. 設計最小「非 ACR」配置：env 或 catalog 頂層 `assistant_planner` refs — 與完整 ACR 的差距。

## 讀完應能回答

1. 為什麼 Auto Router 不能拿來補 Paid Crew geo 缺口？  
2. 附件鏈不完整時，正確降級是什麼？  
3. ACR 與 Catalog same-bundle rollback 為什麼是 Owner 決策而非工程預設？
