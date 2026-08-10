# Roadmap — Smooth Crew Reliability（最終增強路線圖）

> **日期**：2026-08-08（**rev：provider-queue FINAL**；**2026-08-10＋五支柱 SSOT 連結**）  
> **性質**：**文件計畫 only** — **不**實作、**不** deploy、**不** commit  
> **狀態**：執行分期路線圖（P0–P4）；**五弱點最終規劃 SSOT** → [`final-plan-five-pillars-2026-08-10.md`](./final-plan-five-pillars-2026-08-10.md)（本檔不刪、不取代）  
> **權威邊界**：`CONTEXT.md` · ADR-0011／0012／0013／0015 · Official Launch Standard · BAE hard invariants · Credits fail-closed  
> **研究輸入**（須已讀）：  
> - [`final-plan-five-pillars-2026-08-10.md`](./final-plan-five-pillars-2026-08-10.md)（**Final plan v2／五支柱**）  
> - [`research-ux-gap-audit-2026-08-08.md`](./research-ux-gap-audit-2026-08-08.md)  
> - [`research-oss-crew-orchestration-2026-08-08.md`](./research-oss-crew-orchestration-2026-08-08.md)  
> - [`research-user-memory-profile-2026-08-08.md`](./research-user-memory-profile-2026-08-08.md)  
> - [`research-fast-quality-routing-2026-08-08.md`](./research-fast-quality-routing-2026-08-08.md)  
> - [`research-kimi-swarm-patterns-2026-08-08.md`](./research-kimi-swarm-patterns-2026-08-08.md)（**可抄 UX／ceiling；不可抄開端 swarm／Computer**）  
> - [`research-cloudflare-computer-2026-08-07.md`](./research-cloudflare-computer-2026-08-07.md)（**Watch only**）  
> - [`research-provider-key-queue-reliability-2026-08-08.md`](./research-provider-key-queue-reliability-2026-08-08.md)（**FINAL**：單 key 多租戶 → DO fairness gate＋ceiling 內重試；**不**擴 ADR-0013 allowlist）  
> - OvisOCR2 research ×2（**無 VPS now**；Hybrid）· `chat-attachment-understanding/`  
> - README／progress／production checklist／archive appendix  
> - `plan/enhncement/geo-aware-assistant/`（含 `13-crew-creation-under-geo-plan.md`）

---

## 0. 一句話

**先讓失敗誠實、建 Crew 在各地區可預期、產出對齊請求；UI 借 Kimi Swarm 的「專員列＋N/M＋透明步驟」（仍 Role-forward／Credits fail-closed）；影／圖則用「平台側 provider fairness gate＋排隊可見＋ceiling 內自動重試」取代用戶狂重試；再用「Quote 時可見的 process 模式」做快／品質；記憶與 Adaptive 排最後。**  
「一次解決全部」＝**分期交付**同一產品目標，**不是** big-bang 改 runtime、接 CrewAI／Dify／Kimi PARL、開端集群、多 key 刷限、或重開 Cloudflare／Kimi Computer／擴 ADR-0013。

**產品心智（不變）：** 用戶忘記模型 · Workers＝能力（每位＝單一邏輯模型）· Crew＝workflow · 平台填缺槽 · 快＋品質 · production-level Credits／Launch Standard · **單平台 key 服務全員（公平入場，非 per-user key）**。

---

## 1. 問題診斷

### 1.1 Bernard 四痛 × 根因

| # | 用戶痛點 | 根因（現行系統） | 主要證據／錨點 |
|---|----------|------------------|----------------|
| **1** | Experience **不順** | 契約已 solid，體驗縫仍在：長媒體 legacy timeout／假失敗；**單 key 無 fairness gate → Runware 並發 stampede → 429／慢／逾時**；用戶手動狂重試；附件 `partial`／無 OCR 仍可能「往下走」；CTA 旁缺可見「將產出什麼」摘要；hard-mux 掛掉體感像整站壞；多步 Task **進度黑盒**；無 WebSocket → 以為卡死；Chat 結果需鑽 Tasks；執行中無法「補一句」而不失控 | UX audit P0-1～P0-5、P1-1／P1-5／P1-7；BAE Round-8；[`research-kimi-swarm-patterns`](./research-kimi-swarm-patterns-2026-08-08.md)；[`research-provider-key-queue`](./research-provider-key-queue-reliability-2026-08-08.md) |
| **2** | Crew 建立 **model not available／地區擋** | Geo enforce／remap／suggest 已有後端，但 **文案與產品流程未 solid**；Official 硬綁 vs asia-safe remount；Owner 未決 auto-remap vs suggest-only；provider health／eligible routes 對用戶不可見；**產能排隊與 geo deny 易被混成「壞了」**；`all_location_guaranteed=∅` 誠實 → 某些區必然缺鏈 | ADR-0015；geo `13`；appendix §F；CONTEXT region-403／`WORKER_GEO_UNAVAILABLE`／`NEEDS_REQUOTE`；provider-queue §5.3 |
| **3** | 結果 **不夠標／不跟請求** | Grill 題數／約束 completeness 不穩；`task_contract` 缺槽未填滿就建 Crew；Official 匹配 eval **9≠12** intent；capability gap 未誠實引導；`optimize_for`／quality **display-only**（無 Crew 差異）→ 信任債；sample／rubric 靠 Launch Standard 人工，非自動進化 | UX P1-3／P1-4；fast-quality §5–6；ADR-0011／0012；assistant-eval 9 cases |
| **4** | Crews **不同情境失敗** | 長媒體非 ADR-0013 durable → timeout／Release 錯感；**暫態 provider 失敗未在 ceiling 內自動恢復**；hard dependency unknown → fail-closed（正確）但缺可觀測＋人話；lifecycle invariants／golden path 覆蓋不均；付費 recovery 必須新 Quote（正確）但 **NEEDS_REQUOTE productization** 未打磨；incident fixtures 未覆蓋所有高頻失敗 | ADR-0013 pilot-only；lifecycle module；P0-D NEEDS_REQUOTE；UX P0-1／P0-5；provider-queue §2 |

### 1.2 已 solid（勿重做當「解痛」）

- Vertical slice P0：`runtime_status`、Artifact MIME、Single Worker geo、`NEEDS_REQUOTE` envelope、hard dependency Quote fail-closed、Task Contract Lite／ConfirmationReceipt、message path **不** auto-draft  
- Credits：Assistant 不扣；Start→Capture≤ceiling；fail→Release  
- Role-forward；Official lifecycle **12/12**；tools eval **9/9**（production-path baseline，**非**智力分數）  
- Production deploy 2026-08-07（consumer）；Computer **Watch only**

### 1.3 Ops leftovers ≠ 本 roadmap 工程痛

`admin.btai.work` DNS · ToS／Privacy · GAP-05 · OAuth redirect — **並行 ops**，不擋 P0 工程票設計，也**不**算進「體驗不順」的同一張產品驗收。

---

## 2. 原則（不可破）

| # | 原則 | 含義 |
|---|------|------|
| 1 | **Credits fail-closed** | Quote→Reserve→Capture≤ceiling／Release；付費 recovery＝**新 Quote**；禁止 silent paid recovery／mid-Task 升價 cascade |
| 2 | **Role-forward** | UI／錯誤文案永不露 model ID／provider；只見職級／角色／Credits |
| 3 | **Official Launch Standard** | 新／改官方 Crew 必須過 ADR-0011／0012＋`docs/procedures/official-crew-launch-standard.md`；**禁止**發明第 13 official id |
| 4 | **ADR-0013 pilot-only** | 僅 `official.photo-restyle-size-pack` 可完整 Workflow；`GENERATION_ORCHESTRATOR` 預設 off＝legacy；擴 `DURABLE_GENERATION_CREW_IDS` 需 per-stage pilot 完成 |
| 5 | **Cloudflare Computer = Watch only** | 不 Adopt、不排程 spike、不接 Worker／Crew／Credits／Assistant（Z1–Z5 未滿） |
| 6 | **Memory = hint only** | `user_memory`→`authority: hint`／`provisional`；禁止 memory 定 Quote／升職級／升 control；geo **不**進 user profile（ADR-0015） |
| 7 | **Fast／quality = Quote-time** | `optimize_for` 只能影響 **建圖／Quote 可見** 的 Crew 組成；禁止 mid-Task 跨模型／跨 tier silent escalate；best-of-N／MoA 預設拒絕於 consumer 付費路徑 |
| 8 | **Attachment untrusted** | 不可升 control；`partial`／`needs_ocr` 必須誠實 Grill |
| 9 | **Geo：Quote 後同 logical-model only** | Quote 前：同 capability class remap／suggest＋重計價；Quote 後 region-403 → `NEEDS_REQUOTE`（ADR-0008／0015） |
| 10 | **不採 OSS／Kimi runtime 替換** | 可 steal UX／模式（process modes、agents-as-tools、loop caps、**Kimi 專員面板**）；**不**接 CrewAI／LangGraph／Dify／n8n／**Kimi PARL Swarm** 當 Crew 執行層 |
| 11 | **Kimi Swarm = pattern steal only** | 可抄透明 specialist 進度、Quote 內有限並行、中途補註→**hint 或** Grill／requote；**不**抄開端集群、model ID、Computer shell、無 ceiling spend（詳 **§2.1**） |
| 12 | **Kimi's Computer ≠ 可接執行面** | 產品「電腦視窗」僅啟發 **artifact／步驟預覽**；**不**接 Kimi Computer、**不**接 Cloudflare Computer（Watch only） |
| 13 | **Provider fairness（單 key 多租戶）** | 平台 OpenRouter／Runware **單 key 服務全員**可接受；必經 **DO admission／公平排隊＋有界重試**；**禁止**多帳號刷限、無界重試、排隊時提前 Capture；詳 [`research-provider-key-queue`](./research-provider-key-queue-reliability-2026-08-08.md) |

---

## 2.1 從 Kimi Swarm／Kimi's Computer 可抄什麼／不可抄什麼

> 完整觀察：[`research-kimi-swarm-patterns-2026-08-08.md`](./research-kimi-swarm-patterns-2026-08-08.md)（截圖：專員列 Ted…Berg、進度 **2/6**、並行搜尋日誌、底欄「對任務做進一步的補充」、右側「Kimi's Computer」）。  
> 官方敘事：[Agent Swarm Help](https://www.kimi.com/help/agent/agent-swarm)（Commander＋Specialists、PARL、大量平行）— **僅對照**。  
> **不**改變 §6 四痛→階段主映射；下列把「Kimi 體感」釘進 P0–P4 工項。

### 可抄（Steal → 階段）

| ID | 可抄項 | 編進 | btai 約束 |
|----|--------|------|-----------|
| **S1** | **Specialist swarm panel**（角色名＋一句任務＋執行中／等待） | **P0-G**（線框／最小列表）→ **P3-E**（完整進度卡） | Role-forward；對應 TaskStep／Worker 職級，**永不** model ID |
| **S2** | **Progress N/M**（如當前進度 2/6） | **P0-F／P0-H** | 來自 crew plan 步數；focus-refresh 更新（**無** WebSocket） |
| **S3** | **Transparent tool／step log**（思考／待辦／搜尋句等人話） | **P0-H**→**P2** | 可顯示 capability 動作與 artifact MIME；禁止 provider／model／raw shell |
| **S4** | 底欄專員切換／焦點視窗 | **P0-G** 線框 → **P2-G** | 切換 step 檢視＝預覽，**不是** Computer exec |
| **S5** | Mid-run「進一步補充」 | **P2-H**＋**P3-E** | Δcredits 或改圖 → **Grill／`NEEDS_REQUOTE`**；否則 session note（非 control） |
| **S6** | Waiting vs Executing 誠實 | **P1-F** | Geo／health 不可用＝「等待／此區暫不可用」，不假跑 |
| **S7** | 待辦清單當可見計劃 | **P0-C／P2-B** | 對齊 task_contract／safe projection |
| **S8** | **Quoted parallel steps**（真平行且先報價） | **P2-D／P3-D** | N 與 Credits 在 Quote 可見；禁未預留 fan-out |
| **S9** | Context sharding／lean specialist return | **P3-G／P4** | Artifact `writes[]` 只回結論／refs |
| **S10** | 明顯 Stop／取消 | **P0／P3** | 取消 → Release 規則不變 |

### 不可抄（Reject）

| 不可抄 | 理由 |
|--------|------|
| **PARL**／自訓練 orchestrator／開放 100–300 agents | 無 catalog／Launch Standard／fail-closed Quote |
| **Kimi's Computer** 開放瀏覽／exec 當主執行面 | 與 CF Computer 一樣 **不**進 production；名稱撞車勿混 |
| Mid-run 補充 **靜默加步／加價／加 specialist** | 違反 ConfirmationReceipt／Credits |
| Consumer 露出 **K3／model** 名 | 違反 Role-forward |
| 「更多 agent＝更好品質」／fake parallelism | 同 MoA 拒絕；信任債 |
| WebSocket 即時「電腦視窗」當 MVP 同步 | C-hybrid／無 WS |

**產品驗收句：**「這次 Quote 含最多 N 個步驟（可含有限並行）；進度 k/N；專員列 Role-forward；補充若改花費會重新報價。」  
**對照一句：** Kimi＝聊天式開放研究 swarm；btai＝可報價工作室 Crew — **抄儀表板，不抄工廠。**

---

## 3. 最終目標狀態（用戶視角）

用戶體驗到：

1. **順**：Grill→可見摘要→建 Crew→Quote→執行；執行中有 **專員／步驟列＋進度 N/M＋可讀步驟日誌**（Kimi 級透明，無 model ID）；產能不足時見 **排隊／等待** 而非假執行或狂重試；長任務誠實標示 legacy／durable。  
2. **地區可預期**：缺 Worker 時專員卡顯示「等待／此區暫不可用」而非假執行；要嘛同等角色＋新價，要嘛建議／改 Crew — **從不**靜默換模型。  
3. **跟請求**：MIME／must_include／avoid／假設確認前可見；執行中可「補充」— 花費／圖不變可記 note，否則 Grill／新 Quote；缺能力明示、不靜默降級。  
4. **失敗可恢復**：暫態 provider 失敗在 **Quote ceiling／`max_retries` 內自動恢復**；超限或需改圖 → `NEEDS_REQUOTE`／Release／明確下一步；並行僅在 **已 Quote 的圖**；Credits 正確；官方 golden＋incident。

工程對應心智：**Workers＝catalogued capabilities**；**Crew＝quoted workflow**；Swarm 面板是 **可視化**，不是開放式 agent 工廠；快／品質＝**SKU／Quote options**；**單 key＋fairness gate＝多租戶吞吐護欄**。

---

## 4. 綜合 roadmap（分階段）

```text
P0 Smooth & fail-honest
  → P1 Regional availability & create resilience
    → P2 Request fidelity（Grill／contract／process modes as SKUs）
      → P3 Failure reduction（lifecycle／golden／requote productization）
        → P4 Memory／profile（narrow；authority 已鎖）
          → Later（Adaptive／Computer／開端 Swarm／framework — explicit out）
```

**依賴鐵律：** P4 不得先於 P0–P2 權威邊界；Adaptive selector 不得先於 P2 process modes＋paired evidence；ADR-0013 擴張不在本 roadmap 主線（可另開 pilot 票）；**Provider Fairness Gate 主實作在 P3**，P0／P1 只做誠實狀態＋粗限／telemetry（見 §4.1）。

---

### 4.1 Provider fairness queue + media reliability（FINAL · 2026-08-08）

> **決策全文：** [`research-provider-key-queue-reliability-2026-08-08.md`](./research-provider-key-queue-reliability-2026-08-08.md)  
> **一句話：** 單平台 key 服務全員 → **TASK_QUEUE（可粗限）+ DO semaphore／token-bucket（per OpenRouter／Runware）+ Quote ceiling 內有界自動重試 + 用戶可見「排隊」**；ADR-0013 擴 allowlist＝**later／out of band**。

| 階段 | 吸收的工作 | 不做 |
|------|------------|------|
| **P0** | **P0-I**：媒體／429／timeout／wall 基線 telemetry；專員／Task **queued／等待產能** 狀態語彙（可先於真 DO）；可選 staging `max_concurrency` 粗限實驗 | 真 DO Gate；擴 durable crews |
| **P1** | **P1-G**：產能 Waiting 與 geo Waiting **同一 Role-forward 狀態機**；Admin／內部 queue depth＋circuit 表面 | 多 key pool 當吞吐方案 |
| **P3** | **P3-H**：實作 `PROVIDER_FAIRNESS` DO Gate；idempotent resume（同 provider job 優先）；與 **P3-D** ceiling retries／**P3-E** requote 合流；fair per-user 配額防霸佔 | 無界重試；silent 升 model；BullMQ；擴 `DURABLE_GENERATION_CREW_IDS` |

**Kill／改判：** 見 research §5.5（入場等待 SLO 惡化→調 slot／拆 queue；Capture 回歸→關 auto-retry；誤投多 key 刷限→kill pool）。

**四痛：** 影圖狂重試 → **①＋④**（主）；產能 Waiting 文案 → **②**（輔）；禁止靜默換模求過 → 護住 **③**。

---

### P0 — Smooth & fail-honest（約 1–2 週）

**目標：** 用戶不再「以為做好了但其實會痛」；失敗人話＋可觀測；工程可不重研即可開工。

#### Workstreams（具體到路徑）

| ID | 工作 | 錨點 |
|----|------|------|
| **P0-A** | **長媒體 smoke＋誠實文案** | Staging／付費腳本：`official.idea-to-video-concept`、`official.snow-scene-short`、`official.photo-restyle-size-pack`（flag off＝legacy）各 ≥1；記錄時延、失敗碼、Credits、用戶可見文案。UI：長任務「可能逾時／非 durable」誠實句（對齊 ADR-0013）。代碼：`worker/src/generation/`、`docs/tasks/long-running-generation-runbook-2026-08-02.md` |
| **P0-B** | **附件 honesty 閘** | `partial`／`needs_ocr`／`image_content_not_understood` → **強制 Grill**＋禁止假裝 ready／發 `build_crew_cta`。錨：`plan/enhncement/chat-attachment-understanding/`；chats planner 路徑 |
| **P0-C** | **CTA／Quote 前極短投影** | 不恢復完整 `UnderstandingConfirmationCard`；在 CTA 旁或 Quote 前顯示目標／交付物／限制／假設（API safe projection 已存在）。錨：chats build-crew CTA；Round-8 決策 |
| **P0-D** | **Geo／remap 人話** | 統一三語：「此區改用同等角色（價可能變）」vs「此區暫不可用＋建議」。禁止技術洩漏 model。錨：`worker/src/geo/`、`quotes/service.ts`、geo plan §R7、appendix §F（**Owner 未決前：只修文案／可觀測，不擅自改 auto-remap 政策**） |
| **P0-E** | **Hard-mux production 可觀測** | `video_processor`／hard-mux health probe 在 production Env 有 metrics／log／用戶可懂錯誤（「音訊處理暫時不可用」）；Snow optional defer 維持誠實標示。錨：BAE README §3；ADR-0012 mux health；`dependency-quote-gate` |
| **P0-F** | **Focus-refresh／進行中空態＋ Progress N/M（S2）** | 接受無 WebSocket；「正在製作／切回再更新」；多步已知步數時顯示誠實 `k/N`（Role-forward）。錨：UX P1-7；Kimi §2.1 S2 |
| **P0-G** | **Specialist swarm panel 最小版（S1／S4）** | Task／Execute：步驟列＝角色職稱＋一句任務＋狀態（等待｜執行中｜完成｜失敗）；可點切換焦點。**線框可先於完整動畫**。禁止 Computer shell／model ID。錨：Kimi 截圖左側列＋底欄；§2.1 S1／S4 |
| **P0-H** | **Transparent step log 最小版（S3）** | 當前步驟人話事件（例：組裝文件、產生圖像、處理音訊）— **非** raw tool／搜尋 API dump；無 provider 洩漏。完整「搜尋 query」級透明度僅在有平台工具且安全時於 P2 擴。錨：§2.1 S3 |
| **P0-I** | **Provider／媒體可靠性基線（fairness 前置）** | Staging／prod telemetry：Runware／OR 429・503・`POLL_TIMEOUT`・`TASK_WALL`／`MEDIA_STEP` 次數與時延；三條媒體 smoke 對齊 P0-A。UI：專員／Task 可顯示 **排隊中／等待產能**（Role-forward；可先假接「系統繁忙」文案）。可選：`wrangler` consumer `max_concurrency` staging 實驗（粗限 stampede）。**不**實作 DO Gate（→P3-H）。錨：[`research-provider-key-queue`](./research-provider-key-queue-reliability-2026-08-08.md) §5.2；`runware.ts` poll；`queue/`；`execute/timeouts.ts` |

#### Acceptance

- [ ] 三條媒體 smoke 有書面時延／失敗／Credits 表；假失敗與 Release 行為符合 ledger  
- [ ] 掃描 PDF＋純圖各 1：不偽「已理解」就 CTA  
- [ ] HK／unknown 與至少一筆 deny（若可）：remap／deny 文案 Role-forward 且人話  
- [ ] hard-mux unhealthy：Quote fail-closed＋用戶可見原因；Snow≠hard 行為不變  
- [ ] 多步 Task 執行中可見 `k/N` **或** 等價步驟狀態列（P0-F／G）；無 model ID leak  
- [ ] 媒體／暫態錯誤有書面基線表（P0-I）；排隊／等待產能文案無 provider 洩漏  
- [ ] 既有 vitest 綠：`needs-requote.contract`、`dependency-quote-gate`、`geo-policy`、`quotes`、`production-path-wiring`（見 BAE README §4）

#### Dependencies / Risks

- **Dep：** production／staging 可跑付費 smoke 的帳號與 Credits 預算  
- **Risk：** 把 ADR-0013 擴張當「修順」捷徑 → **禁止**；只能誠實標示 legacy  
- **Risk：** Owner 未決 appendix §F 時改 remap 行為 → P0 只作文案／telemetry  
- **Risk：** 把 P0-G／H 做成 Kimi Computer 複刻 → **禁止**；僅 Studio 步驟可視化  
- **Risk：** P0 就把「多 OpenRouter key」當吞吐解 → **禁止**（OR 文件：多 key 不提速）

---

### P1 — Regional availability & crew creation resilience（約 2–3 週）

**目標：** 各地區「建得成／建不成」可預期；blocked 時有明確出路（suggest／requote／改 Crew）。

#### Workstreams

| ID | 工作 | 錨點 |
|----|------|------|
| **P1-A** | **執行 geo plan `13` 產品契約** | Official／public／My Crew：**Quote 前**同 class remount＋重計價；無路徑 → `WORKER_GEO_UNAVAILABLE`＋`suggested_worker_refs`。HK solid checklist 優先。`plan/enhncement/geo-aware-assistant/13-crew-creation-under-geo-plan.md`；code：`worker/src/geo/`、quotes、crew validate |
| **P1-B** | **Owner 裁決 appendix §F** | Official auto-remap vs suggest-only — **寫進 CONTEXT／ADR-0015 附註或 geo `08` 補丁**後再改行為；在此之前前端至少能一鍵套用 suggest |
| **P1-C** | **Provider／binding health 表面化（Role-forward）** | Admin／內部：health＋geo-eligible 路由表；Consumer：只見「此角色此區可用／暫不可用」，不露 model |
| **P1-D** | **Planner allowlist = runtime_ready ∧ ¬circuit ∧ geo-eligible** | 維持 CONTEXT；缺鏈 → Grill degraded／明示，**永不** emit `build_crew_cta` when planner unavailable（已有 — 補 UI 可恢復） |
| **P1-E** | **NEEDS_REQUOTE 地區路徑** | region-403／geo deny 後 Chat＋Task 三語 recovery；禁止 silent swap（已契約 — 補 live 實證） |
| **P1-F** | **專員 Waiting 狀態＝geo／health 誠實（S6）** | Swarm／步驟列：不可用角色顯示「等待／此區暫不可用」＋ suggest 入口，**不**顯示假「執行中」。錨：§2.1 S6；P0-G 面板 |
| **P1-G** | **產能 Waiting＝公平排隊語彙（provider-queue）** | 與 P1-F 共用 Waiting／「稍候」；區分（內部碼可分、用戶文案可近）：geo deny vs **系統產能繁忙／排隊**。Admin：circuit＋（若有）queue depth。Consumer：**永不**露 Runware／OR／key。錨：provider-queue §5.3；P0-I |

#### Acceptance

- [ ] HK（含 unknown→`asia_primary`）下：官方 12 中可執行子集 Quote／建 My Crew 有通過／阻擋矩陣  
- [ ] Deny 必帶人話＋（若有）同 class 建議；套用建議＝新 Quote  
- [ ] `GEO_ROUTING_MODE=enforce` staging 行為與 shadow 差異有文件  
- [ ] 無跨 logical-model post-quote recovery（回歸 ADR-0008）  
- [ ] 產能繁忙與 geo deny 文案可區分或至少不誤導「請換模型／VPN」（P1-G）

#### Dependencies / Risks

- **Dep：** P0-D 文案；P0-I 狀態語彙；Owner §F 裁決  
- **Risk：** 假「全球同一套模型」行銷 — 違反 `all_location_guaranteed=∅`  
- **Risk：** 用 VPN／US relay「解鎖」— **明確不做**  
- **Risk：** 把產能排隊宣傳成「個人專屬 GPU」— 禁止（仍是共享平台 key）

---

### P2 — Request fidelity（約 2–4 週）

**目標：** 產出對齊用戶請求；快／品質變成 **可見 Crew／Quote 選擇**，不是隱形欄位。

#### Workstreams

| ID | 工作 | 錨點 |
|----|------|------|
| **P2-A** | **Grill completeness** | 度量 `grill_turns_to_confirm`（appendix §E）；三語腳本：夠清楚 0 題 vs 模糊多題；must_include／avoid／deliverable 缺槽必問或列於投影 |
| **P2-B** | **task_contract 品質** | 建 Crew 前 contract facts 完整度閘；capability gap（需圖無 designer、長片／多鏡、XLSX 等）誠實 Grill／建議官方替代 — `CONTEXT.md` |
| **P2-C** | **Official intent 補洞** | `worker/src/assistant-eval/cases.ts`：補 `social-post-pack`／`qa-polished-brief-pack`／`brand-visual-draft`／`structured-illustrated-pdf` unpaid cases；`npm run assistant:official-tools-eval` |
| **P2-D** | **Process modes 產品化（steal OSS＋Kimi 有限並行，不接 runtime）** | 文件＋契約：`fixed_recipe`｜`planned_sequential`｜`planned_with_review`（OSS Rank 1）；可選 **Quote 可見的 bounded parallel**（上限 N、Credits 含在 ceiling）— **不**開端 swarm。對用戶＝Official 固定配方 vs My Crew 計劃 vs 含 review／有限並行 — **Credits／延遲／N Quote 可見**。錨：OSS research；Kimi research §4 Rank 4；本檔 §2.1 **S8** |
| **P2-E** | **Fast vs quality = Crew SKUs／Quote options** | **不要**先做 adaptive selector。選：(a) Official `*.fast`／`*.quality` 變體（各過 Launch Standard），或 (b) 單 Crew 雙 Quote option（「草稿／工作室」）。映射 `optimize_for`：未 enforce 前 **隱藏欄位或明示「尚未影響配方」**（fast-quality §6） |
| **P2-F** | **Fill-missing with confirmed hints** | Contract 預填僅 hint；升 control 僅 ConfirmationReceipt／當回合明示（memory research 對齊；**尚未建 profile 表**） |
| **P2-G** | **Chat 結果可見性（最小）＋專員焦點（S4）** | CONTEXT Phase 2：結果卡＋開 Task／下載；可與步驟切換共用。設計可先於完整 inline preview |
| **P2-H** | **Mid-run 補充 → Grill／requote（S5）** | Task／Chat：「補充說明」入口。若變更 must_include／交付物／職級／步驟數／並行 N → **使 Receipt／Quote 失效**→Grill 或 `NEEDS_REQUOTE`；僅澄清且不改圖／不改價 → session note（hint）。**禁止** silent 加 specialist。錨：Kimi 底欄補註；§2.1 S5；P3-E 產品化 |

#### Acceptance

- [ ] 模糊請求不會 0 題直衝錯誤 MIME 交付  
- [ ] Eval ≥ 覆蓋 12 official 的主要 intent（或書面豁免＋no_match 誠實）  
- [ ] 至少一條 document_proposal：**Draft Quote → Refine Quote** 階梯可走通（或一個 Official quality 變體過 Launch gate）  
- [ ] `optimize_for` 不再「確認了卻無 Crew 差異」的信任債（隱藏或已映射）  
- [ ] Mid-run 補充改價路徑必經 requote（無 silent Capture 變化）  
- [ ] Bounded parallel（若啟用）在 Quote 明示 N 與 Credits

#### Dependencies / Risks

- **Dep：** P0-C 投影；P1 eligible routes（否則 fidelity 會選到不可用 Worker）  
- **Risk：** 把 MoA／best-of-N 當 quality — Credits 爆炸（fast-quality §3.3）  
- **Risk：** 發明第 13 official 填缺口 — **禁止**；用 Grill／My Crew／research-pool

---

### P3 — Failure reduction（約 2–4 週，可與 P2 尾重疊）

**目標：** 不同情境失敗率下降；失敗可產品化恢復。

#### Workstreams

| ID | 工作 | 錨點 |
|----|------|------|
| **P3-A** | **Lifecycle invariants 持續** | `npm run crew:lifecycle-check` 12/12；硬依賴／MIME／preview_lineage；`worker/src/crew-lifecycle/` |
| **P3-B** | **Golden paths／official** | 每 official ≥1 deterministic＋（預算內）少量 live；高價值：DI、proposal DOCX、idea-to-video、snow、short-video-mux |
| **P3-C** | **Incident fixtures** | 生產失敗 → `design/official-crews/incident-fixtures/`＋`npm run crew:incident-run`（ADR-0012） |
| **P3-D** | **Retries within ceiling** | 同 logical-model／quoted `max_retries`；僅暫態（429／5xx／可恢復 timeout）；超限 → NEEDS_REQUOTE；**禁止**開端 cascade／執行中加 specialist／升 tier。優先 **resume 既有 provider job** 再新 submit。錨：provider-queue §5.4；與 **P3-H** 合流 |
| **P3-E** | **NEEDS_REQUOTE productization（含 mid-run note S5）** | Chat＋Task：checkpoint、差價、一鍵 requote；接 P2-H。可選完整專員進度卡（P0-G 升級：等待｜排隊｜執行｜完成｜失敗＋`k/N`）。錨：`buildNeedsRequoteView`；§2.1 S1／S5 |
| **P3-F** | **Sample／reference 品質** | Launch Standard human rubric；雪景建議無人景觀來源；禁止 scaffold grandfather |
| **P3-G** | **Hard loop caps＋lean returns（S9；反開端 swarm）** | Planner／replan／並行度上限 → Grill／requote；禁止無限 manager／「集群进阶」；specialist 只回 refs／結論（Haystack＋Kimi context sharding） |
| **P3-H** | **Provider Fairness Gate（FINAL 主工程）** | DO `PROVIDER_FAIRNESS`：per-provider（至少 `runware`／`openrouter`）semaphore 或 token-bucket；submit **前** acquire；滿則 Task／專員＝**queued**（Reserve 持有）；fair per-user 配額。建議 Runware media slots ≈ **3**（env 可調；對齊官方 2–4）。Gate **內不長 poll**。與 P3-D idempotent retry、P0-I／P1-G UX 接線。錨：[`research-provider-key-queue`](./research-provider-key-queue-reliability-2026-08-08.md) §5；CF DO rate-limiter 模式；**不**擴 ADR-0013 allowlist |

#### Acceptance

- [ ] 高頻錯誤碼各有用戶路徑＋至少一則 incident 或 golden  
- [ ] Capture≤ceiling／Release on fail 無回歸  
- [ ] 媒體 Crew 失敗率相對 P0 smoke 基線有測量（非只「感覺好了」）；**手動狂重試率↓**（P3-H／D）  
- [ ] Fairness Gate：全域 Runware 並發有上限；單用戶無法霸佔全部 slots；Capture≤ceiling／無雙 submit 雙計費  
- [ ] 執行中加 specialist／升並行 **不可能** 不經新 Quote（契約或測試鎖定）

#### Dependencies / Risks

- **Dep：** P0 媒體基線（含 P0-I）；P1 geo＋P1-G 狀態語彙  
- **Risk：** 為降失敗率擴 ADR-0013 到多 Crew — **另開 pilot，不塞本階段「完成」定義**  
- **Risk：** 靜默降級「讓它過」— 違反 capability-gap 規則  
- **Risk：** Gate 內長 poll 堵死 DO — **禁止**（acquire→submit→release→他處 poll／Workflow）  
- **Risk：** 無界／超 ceiling 自動重試 — **禁止**（kill：關 auto-retry，見 research §5.5）

---

### P4 — Memory／profile（僅在 P0–P2 權威鎖定後）

**目標：** 窄域、可審計偏好；補缺槽；**不**宣稱 Adaptive Evolution／個人化已上線。

#### Workstreams（對齊 memory research R1–R6）

1. 文件鎖死：`user_memory`＝hint／provisional；Credits 欄不可單靠 memory（**可先於工程**）  
2. Durable trajectory（append-only refs／hash／outcome）— **先於** derived profile  
3. `UserCreationProfile` 窄欄：execution_prefs＋creative must_avoid＋opt-in／可刪  
4. Grill／build-crew 檢索：預填 options 標「來自記憶／可改」；success_index 只排序候選  
5. Quote：軟上限警告 only  
6. （可選）Lean trajectory facts 對齊 Kimi context sharding — **仍 hint**；不存 raw Computer／tool 全文

#### Acceptance

- [ ] Validator 拒絕 memory→control  
- [ ] Opt-out／刪除；無 ToS／Privacy 前 **不**對既有用戶預設 derived memory  
- [ ] 不存 country／model ID  

#### Dependencies / Risks

- **Dep：** P2 Contract／Receipt 穩定；ToS／Privacy（ops）  
- **Risk：** Dreaming／Mem0／Zep 整包 — **不做**  
- **Risk：** 與 Adaptive selector 混宣 — **禁止**

---

### Later／明確不在本 roadmap 完成定義內

| 項目 | 姿態 |
|------|------|
| Adaptive Evolution full／canary／selector enforce | Deferred；需 paired evidence（appendix §C） |
| Cloudflare Computer | **Watch only** |
| **Kimi's Computer**／開放 shell 主面板 | **Reject**（僅步驟／artifact 預覽隱喻） |
| Kimi／Moonshot Swarm **runtime**；PARL；開端「集群进阶」 | Reject（只 steal §2.1） |
| 以 CrewAI／Dify／LangGraph／n8n **替換** runtime | Reject |
| ADR-0013 擴至 idea-to-video／snow／多 stage 圖包 | 獨立 per-crew pilot，非本圖「P3 完成」條件（**provider fairness 不替代** durable） |
| 第 13 official Crew | 禁止發明 |
| ChatGPT 式背景記憶合成 | 禁止 |
| WebSocket 即時同步 | 與 C-hybrid MVP 決策衝突 |
| GAP-33 訂閱完整變現 UX | 營收平行軌，非本四痛主線 |
| OpenRouter／Runware **多帳號刷限**／per-user BYOK 當 MVP 吞吐 | Reject（OR 多 key 不提速；BYOK 非本決策） |
| 以 BullMQ／自建 Redis 替換 CF Queues | Reject |

---

## 5. 各階段摘要表

| 階段 | 目標 | 主要驗收 | 依賴 | 主要風險 |
|------|------|----------|------|----------|
| **P0** | 誠實順＋可觀測＋Kimi 最小進度 UX＋媒體／排隊基線 | 媒體 smoke、附件、投影、geo 文案、hard-mux、`k/N`／專員列最小、**P0-I** | Staging Credits | 複刻 Computer／開端 swarm／多 key 刷限 |
| **P1** | 跨區建 Crew 韌性＋產能 Waiting | HK 矩陣、suggest／requote、§F、Waiting 誠實、**P1-G** | P0-D／G／I；Owner | 假全球覆蓋；silent remap；產能當 geo |
| **P2** | 請求保真＋快／品質 SKU＋mid-run 補註閘 | Grill／contract、eval、Quote options、P2-H | P0-C；P1 | MoA／silent 補註加價 |
| **P3** | 降失敗＋可恢復＋完整專員卡＋**Fairness Gate** | Golden／incident、requote UX、loop／並行 caps、**P3-H／D** | P0 基線；P1 | 靜默降級；塞 ADR-0013；無界重試 |
| **P4** | 窄記憶 hint | Profile＋trajectory；無 Credits 權威 | P0–P2；Privacy | Dreaming；與 Evolution 混談 |

---

## 6. 問題 → 階段對照表

| Bernard 痛點 | 關閉它的階段 | 如何關閉（摘要） |
|--------------|--------------|------------------|
| **1. 不順** | **P0**（主：含 P0-F／G／H／**I**）＋ P2-G／P2-H／P3-E／**P3-H**（輔） | 專員列＋`k/N`＋步驟日誌／附件／投影／mux；**排隊可見**；結果卡；補註→hint 或 requote；Fairness 減 stampede |
| **2. 地區不可用／擋** | **P1**（主：含 P1-F／**G**）＋ P0-D（文案） | Remount／suggest／Waiting；產能 vs geo 不混淆；Quote 後 NEEDS_REQUOTE |
| **3. 結果不跟請求** | **P2**（主：含 P2-H／D）＋ P3-F＋P4 | Grill／contract／eval／bounded parallel SKU；補註不靜默改圖；**禁止**為過關而換 model |
| **4. 多情境失敗** | **P3**（主：含 **P3-H／D／E**）＋ P0-A／E／**I**＋P1 | Lifecycle／golden／incident／**DO Gate**／ceiling retry／並行 caps／requote |

**四痛全部「解決」＝走完 P0–P3（P4 加分）；不是單一 sprint。**  
**Provider-queue FINAL** 已編進 P0-I → P1-G → P3-H／D（見 §4.1）。

---

## 7. 建議優先序（接下來 2–4 週）

### 週 1–2（只做 P0，可開工清單）

1. **P0-E** hard-mux production 可觀測＋用戶錯誤句（README 已標「最小下一切片」）  
2. **P0-B** 附件 honesty 閘（掃描／純圖）  
3. **P0-C** CTA／Quote 極短投影（接既有 safe projection）  
4. **P0-D** geo remap／deny 三語人話（**不**改 §F 政策）  
5. **P0-A／P0-I** 三條媒體 smoke＋429／timeout／wall 基線表（建立 P3 與 Fairness 對照）  
6. **P0-F／G／H** 進行中 `k/N`＋專員列最小＋步驟人話日誌（Kimi UX steal；**不做** Computer shell）；排隊／等待產能文案可先上

### 週 3–4（開 P1，並行準備 P2）

1. Owner **書面裁決** appendix §F（auto-remap vs suggest-only）  
2. **P1-A／P1-F／P1-G** 對齊 geo `13`：HK 矩陣＋Waiting（geo **與** 產能）誠實狀態  
3. **P1-E** region／geo → NEEDS_REQUOTE live 路徑  
4. **P2-C** eval 補 4 個 official intent（低風險、高回歸價值）  
5. **P2-E／P2-H 設計決策**：Quote options vs Official `*.fast`／`*.quality`；mid-run 補註→hint 或 requote 線框  
6. **P3-H 設計預研（文件／介面 only）**：DO Gate 契約、slot 預設、與 P3-D retry 合流 — **實作可排 P3 開工週**

**明確本 4 週不做：** Adaptive selector、Memory 表、CF／Kimi Computer、ADR-0013 擴張、框架替換、第 13 crew、Kimi 開端 swarm／PARL、**多 key 刷限**、**生產 DO Gate 完整上線**（P0 只允許 §2.1 S1–S3 最小可視化＋P0-I 基線／粗限實驗）。

---

## 8. 成功指標

| 維度 | 指標 | 說明 |
|------|------|------|
| **Smoothness** | `grill_turns_to_confirm`；CTA→Quote 完成率；「假卡死」↓；**步驟可見率**；**queued 狀態正確率** | Appendix §E；P0-F／G／H／I |
| **跨區建 Crew** | Create／Quote **success rate by market tier**；deny 時 suggest 採用率；Waiting 狀態正確率（geo **與** 產能） | P1；P1-F／G |
| **Request-match** | `artifact_quality_pass_rate`；must_include；capability-gap 誠實率；**mid-run 補註→hint／requote 合規率**（改價必 requote） | P2；P2-H |
| **Task 成敗** | `first_pass_success_rate`；`NEEDS_REQUOTE` rate；媒體 p95；**手動重試率↓**；**未預留並行嘗試＝0**；Runware 並發 ≤ 設定 slots | P0→P3；P3-H |
| **Credits 正確** | Capture≤ceiling；fail→Release；Assistant Δ＝0；無 silent recovery／silent 補註加價；**無雙 submit 雙計費** | 硬不變式＝**必須 0 回歸** |
| **信任** | Role-forward leak＝0；geo／mux／**產能排隊**無人話 residual；無 Computer／model／key 露出 | D5／P0／§2.1／§4.1 |

Intent-to-treat：eligible 請求進分母（含 gap／abandon）— appendix §E。

---

## 9. 明確不做清單

1. 接 **Cloudflare Computer**（Watch only；Z1–Z5 未滿）  
2. **Adaptive selector／canary／online RL**／宣稱 Evolution Control Plane 完成  
3. 用 **CrewAI／Dify／Flowise／n8n／LangGraph** 替換 btai Crew runtime  
4. **擴 ADR-0013** `DURABLE_GENERATION_CREW_IDS` 無 per-stage pilot  
5. **發明第 13** official Crew id  
6. **Silent** cross-model／跨 tier／付費 recovery；memory→Capture／升職級  
7. **Mem0／Zep／Letta／Dreaming** 當 production 記憶 SSOT  
8. 永久存 **country** 進 user profile；profile 存 **model ID**  
9. Mid-Task **best-of-N／MoA** 未預留全額 ceiling  
10. US relay／VPN **規避** provider geo  
11. 宣稱 **個人化 preference memory 已上線**（P4 完成前）  
12. 把 **ops leftovers**（DNS／ToS）當 P0 產品完成阻擋條件（可並行，但驗收分離）  
13. **Kimi／Moonshot 開端 swarm**、**PARL**、consumer **model ID**、**Kimi's／CF Computer／shell** 主面板、未預留 ceiling 的動態開 agent（§2.1 不可抄）  
14. **無界自動重試**；排隊時 **提前 Capture**；**多 OpenRouter／Runware 帳號刷限**；BullMQ 替換 CF Queues；Fairness Gate **內長 poll**（§4.1／provider-queue §6）

---

## 10. 工程師 P0 開工索引（免重研）

| 主題 | 讀這些 | 動這些（實作時） |
|------|--------|------------------|
| 契約／不變式 | 本檔 §2；archive appendix §B；BAE README | — |
| Mux／dependency | ADR-0012；`worker/src/crew-lifecycle/dependency-quote-gate*`；quotes `videoProcessEnv` | health probe＋錯誤碼→i18n |
| Geo 文案 | geo README＋`13`；ADR-0015；appendix §F | FE／API error projection only（政策等 Owner） |
| 附件 | `plan/enhncement/chat-attachment-understanding/README.md` | chats ready／CTA 閘 |
| 投影／CTA | progress Round-8；`build-crew-cta-authority` tests | Chat UI 短摘要 |
| NEEDS_REQUOTE | `worker/src/tasks/needs-requote*`；TaskPage／Chat recovery | 文案與一鍵路徑 |
| **Kimi UX steal** | §2.1 S1–S10；[`research-kimi-swarm-patterns-2026-08-08.md`](./research-kimi-swarm-patterns-2026-08-08.md) | **P0-F／G／H**；P1-F；P2-D／H；P3-D／E／G |
| **Provider fairness** | §4.1；[`research-provider-key-queue-reliability-2026-08-08.md`](./research-provider-key-queue-reliability-2026-08-08.md) | **P0-I** telemetry／queued 文案；P1-G；**P3-H** DO Gate＋P3-D |
| 回歸命令 | BAE README §4 vitest 清單 | 每 PR 跑 focused set |
| 不做 | 本檔 §9；CF Computer research；Kimi §2.1 不可抄；provider-queue §6 | — |

---

## 11. 修訂紀錄

| 日期 | 變更 |
|------|------|
| 2026-08-08 | 初稿：合成四研＋geo／ADR／BAE；P0–P4＋對照表＋2–4 週優先＋不做清單 |
| 2026-08-08 | 併入 Kimi Swarm：§2.1＝S1–S10 可抄／不可抄；P0-G／H、P1-F、P2-H；研究檔；CF／Kimi Computer 雙拒絕執行面；四痛映射不變 |
| 2026-08-08 | Docs reconcile：research↔roadmap 錨點；mid-run hint vs requote 一致 |
| 2026-08-08 | **Provider-queue FINAL**：§4.1；原則 #13；P0-I／P1-G／P3-H；四痛／摘要／優先／指標／§9 更新；研究檔 [`research-provider-key-queue-reliability-2026-08-08.md`](./research-provider-key-queue-reliability-2026-08-08.md) |
| 2026-08-10 | 連結 **Final plan v2／五支柱** SSOT：[`final-plan-five-pillars-2026-08-10.md`](./final-plan-five-pillars-2026-08-10.md)；新增 **§12**；本檔仍為 P0–P4 執行地圖 |

---

## 12. Final plan v2／五支柱（2026-08-10）

> **規劃 SSOT（五弱點）：** [`final-plan-five-pillars-2026-08-10.md`](./final-plan-five-pillars-2026-08-10.md)  
> **本檔角色不變：** Smooth Crew Reliability 的 **P0–P4 執行分期**（含 Kimi UX steal、provider fairness）。  
> **關係：** 五支柱回答「強化什麼／最佳路徑／不做什麼」；本檔回答「哪一週做哪張票」。二者對齊，**不**互相刪改。

### 12.1 五支柱 → 本 roadmap

| 支柱 | 一句最佳路徑 | 主工項 |
|------|--------------|--------|
| **① OCR／input** | Hybrid local→toMarkdown→OR vision；**無 Ovis VPS now**；P0-B honesty＋CJK | P0-B；Phase E（P1）；bake-off later |
| **② Grill** | 缺槽必問／短投影；Receipt 才升權；禁臆測交付 | P0-C；P2-A／B／F／H |
| **③ Plan crew** | allowlist 閘＋handoff；eval 補洞；gap 誠實；fast／quality＝Quote SKU | P0-D／E；P1；P2-C／D／E；P3-A–C |
| **④ Verify** | L0 MIME 硬；L1 契約檢查；L2 QA＝Quote 可見 SKU | P0-A／I；P2-G；P3-B／F |
| **⑤ Credits＋geo** | 2× rate 重算；OCR＝平台成本；geo remount／suggest 透明；禁 silent wrong route；§F Owner 未決 | P0-D／I；P1-A／B／E–G；GAP-28；P3-H／E |

### 12.2 E2E（與五支柱檔 §2 同敘事）

`Input → Grill → Plan → Quote → Execute（queue）→ Verify → Deliver` — 詳見五支柱檔；本檔 P0–P3 是把該鏈路上的誠實／地區／保真／降失敗分期落地。

### 12.3 2 週焦點（與五支柱 §6 對齊）

沿用本檔 **§7 週 1–2**，並顯式加入：**zh PDF CJK 誠實債（I-P0b）**、**不開 Ovis VPS**。
