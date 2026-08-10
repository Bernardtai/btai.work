# Final Plan v2 — Five Pillars（最終增強計畫 SSOT）

> **日期**：2026-08-10  
> **性質**：**文件計畫 only** — **不**實作、**不** deploy、**不** commit  
> **狀態**：Bernard 同意的 **五弱點最終規劃 SSOT**（本檔優先於同主題散落建議；既有 P0–P4 roadmap **保留**為執行分期地圖）  
> **權威邊界**：`CONTEXT.md` · ADR-0011／0012／0013／0015 · Official Launch Standard · BAE hard invariants · Credits fail-closed  
> **決策鎖定（本檔）**：**不做 OvisOCR2 VPS（現在）**；Hybrid OCR／vision 為主；bake-off 後才考慮 GPU sidecar  
> **不重開**：Cloudflare Computer Adopt · Adaptive Evolution 宣稱完成 · 框架替換 · 第 13 official id  

**關聯：**

| 檔 | 關係 |
|----|------|
| [`roadmap-smooth-crew-reliability-2026-08-08.md`](./roadmap-smooth-crew-reliability-2026-08-08.md) | 執行分期 P0–P4；本檔加 **§Final plan v2／五支柱** 對照 |
| [`README.md`](./README.md) | 入口；本檔＝五支柱最終規劃 |
| Ovis research + accuracy-cost | 無 VPS；Hybrid；zh bake-off |
| [`../chat-attachment-understanding/README.md`](../chat-attachment-understanding/README.md) | Phase A–D 落地；Phase E blocker |
| UX／OSS／memory／fast-quality／provider-queue／Kimi／geo | 輸入研究；本檔合成結論 |
| Progress／archive appendix | Done＝vertical slice；Deferred≠本檔「完成」 |

---

## 0. 一句話

**五支柱把「不順／不懂請求／Crew 不對／產出不驗／錢與地區說不清」收成一條可報價工作室鏈：誠實讀入 → 精準 Grill → 可驗證 Crew 計劃 → Quote（含 geo／產能）→ 公平執行 → 交付前驗證 → 失敗可 requote；不以 VPS OCR、Adaptive、或 Computer 當捷徑。**

---

## 1. 原則（繼承＋本檔強調）

| # | 原則 | 本檔含義 |
|---|------|----------|
| 1 | Credits fail-closed | Quote→Reserve→Capture≤ceiling／Release；付費 recovery＝新 Quote；OCR／Grill＝**平台成本** |
| 2 | Role-forward | 永不露 model／provider；geo／產能 Waiting 用人話 |
| 3 | Official Launch Standard | 新／改官方須 ADR-0011／0012；**禁止**發明第 13 id |
| 4 | ADR-0013 pilot-only | 僅 photo-restyle 完整 Workflow；長媒體誠實 legacy |
| 5 | Computer = Watch only | 不 Adopt |
| 6 | Memory = hint only | 不可定 Quote／升職級／升 control |
| 7 | Fast／quality = Quote-time | 可見 Crew／SKU；禁 mid-cascade 升價 |
| 8 | Attachment untrusted | `partial`／`needs_ocr` → 強制 Grill；禁偽 CTA |
| 9 | Geo：Quote 後同 logical-model | Quote 前同 class remount／suggest；禁止 silent wrong route |
| 10 | 不替換 runtime | 可 steal UX／ceiling；不接 CrewAI／Dify／Kimi PARL |
| 11 | **無 Ovis VPS now** | Hybrid＝local → toMarkdown → OR vision；sidecar 僅 bake-off＋量級 gate |
| 12 | Provider fairness | 單 key＋DO gate（roadmap P3-H）；禁多帳刷限 |

---

## 2. End-to-end「最佳路徑」敘事

```text
Input（附件／文字）
  → 誠實理解（local extract；escalate OCR／vision；CJK 修補；失敗＝partial＋Grill）
    → Grill（缺槽必問；夠清楚可 0 題；確認 vs 臆測分權）
      → Plan Crew（runtime_ready ∧ ¬circuit ∧ geo-eligible；handoff／MIME；capability gap 明示）
        → Quote（ceiling 可見；geo remount 重計價或 deny＋suggest；產能 Waiting ≠ geo）
          → Execute（公平排隊；ceiling 內暫態重試；長媒體誠實；專員列 k/N）
            → Verify（契約／MIME／must_include／可選 QA step；不合格 → requote 或明示）
              → Deliver（Chat 結果卡＋Task；Credits Capture≤ceiling）
```

**產品心智：** 用戶忘記模型 · Workers＝能力 · Crew＝可報價 workflow · 平台填缺槽（hint／Grill）· 快＋品質＝Quote 選項 · 失敗誠實可恢復。

**與五支柱對應：**

| 階段 | 支柱 |
|------|------|
| Input | **① OCR／user input** |
| Grill | **② Grill** |
| Plan Crew | **③ Plan crew**（含 worker 覆蓋） |
| Quote＋Execute | **⑤ Credits＋geo**（＋roadmap fairness） |
| Verify→Deliver | **④ Result verification** |

---

## 3. Worker／Catalog 覆蓋缺口（跨支柱共用）

### 3.1 已覆蓋（強）

| 類型 | Official／Day-1 ready | 證據 |
|------|----------------------|------|
| 短文件／提案 DOCX | structured-pdf／提案工作室 | CONTEXT；lifecycle 12/12 |
| 文件智能／知識 brief | Document Intelligence、Honest Knowledge Brief | Markets v12 |
| 社群貼文／QA brief／品牌圖 | social／qa／brand | executable；eval **缺**部分 intent |
| 圖：重風格／壁紙／插圖 PDF | photo-restyle、outpaint、illustrated | ADR-0013 pilot＝僅 restyle |
| 影：概念短片／雪景／voice mux | idea-to-video、snow、short-video-mux | 長媒體多為 **legacy** |
| 文字／組裝／轉檔／質檢 | writer、assembler、converter、quality_inspector | CONTEXT Day-1 |

### 3.2 常見請求 vs 缺口（弱／missing）

| 用戶常說 | 現況 | 處置（本檔） |
|----------|------|--------------|
| 掃描／手拍／截圖文字 | Phase E 未開＝誠實 0 | 支柱① Hybrid＋P0-B |
| zh born-digital PDF | local CJK strip 坑 | 支柱① P0 修 extract |
| 長片／多鏡／旁白 | Official **刻意不承諾** | Grill 邊界＋短概念片建議；**不**發明 official |
| XLSX／PPTX 主產出 | assembler 有條件；非主力 | capability gap；My Crew／honest refuse |
| TTS／配音成片 | 多 unbound／provisional | 不 silently 假完成 |
| 3D／任意程式／搜網保證 | research-pool 或 no_match | Grill／拒絕；eval forbid 過度承諾 |
| 跨區缺 Gemini writer 等 | asia DeepSeek＋remap／suggest | 支柱⑤；Owner §F 未決 |

### 3.3 「計劃的 Crew 能否用盡所有 Worker？」

**誠實答案：不能、也不該。**

- Planner allowlist＝`active ∧ runtime_ready ∧ published ∧ ¬draft ∧ ¬circuit-open ∧ geo-eligible`（CONTEXT）。  
- Catalog／roster 有大量 **focus／research／provisional** Worker；**runtime_ready Day-1 子集**才是「真的能進 sequential plan」。  
- Official 硬綁 recipe ≠ 全 roster 可拼；Edit／My Crew 可選更多，但仍受同一閘門。  
- **驗收：** 對「常見請求」做 **capability class 覆蓋矩陣**（text／image／short-video／doc-assemble／mux），缺鏈 → Grill／官方替代／明示 gap — **禁止**為覆蓋而放寬閘門或發明第 13 crew。

---

## 4. 五支柱深析

---

### Pillar 1 — OCR／User input（文件／圖片理解）

#### Current state

| 面向 | 強度 | 證據 |
|------|------|------|
| Born-digital DOCX／XLSX／txt／md | **Strong** | attachment Phase A–D；`document-extract`／`local-parse` |
| Fail-closed honesty（掃描／純圖） | **Strong（契約）／Weak（產品完成感）** | `needs_ocr`／`image_content_not_understood`；roadmap P0-B 尚未當「強制 CTA 閘」打磨完 |
| OCR／vision production | **Missing** | Phase E blocker；`ATTACHMENT_TO_MARKDOWN` off；無 AI binding；無 OR vision 接線 |
| zh PDF local | **Weak** | CJK strip 於 `document-extract`（accuracy-cost §2.1） |
| OvisOCR2 VPS | **Out（now）** | Bernard 同意；research 2026-08-10 |

#### Why it hurts UX now

用戶上傳掃描／截圖後「以為助理讀過」→ 錯 Grill／錯 Crew／錯交付；或誠實不讀但 CTA／文案仍含糊。zh PDF 可能「看起來是 PDF」卻被剝成空／殘缺 → 靜默錯理解比誠實失敗更糟。

#### Best approach（btai）

**Hybrid（E）— 無 VPS：**

```text
R2 asset → local extract
  → ready? Brief → Grill／Planner
  → needs_ocr／image／scanned?
      → (flag) Workers AI toMarkdown enrich
      → still thin? OpenRouter vision（page／char cap；平台成本）
      → still fail? honest Grill；禁止 build_crew_cta
  → KV cache by hash
```

- OCR／vision＝**Assistant 平台成本**；**永不**靜默進用戶 Quote。  
- Evidence＝untrusted；不可升 control。  
- **Later：** bake-off（掃描合約、繁簡表、公式、UI 截圖）顯示 Ovis／SOTA **明顯贏** Hybrid **或** escalate 頁量過 break-even（約 1–3 萬頁／月中位假設）→ 才 spike **小 GPU sidecar**（固定 HTTP，類 `video_processor`）。CPU-only VPS＝kill。

#### Workstreams

| ID | 優先 | 工作 | Acceptance |
|----|------|------|------------|
| **I-P0a** | P0 | 附件 honesty 閘＝roadmap **P0-B** | 掃描＋純圖各 1：不偽理解、不發 CTA |
| **I-P0b** | P0 | 修／緩解 PDF **CJK strip**（local） | zh-TW／zh-CN born-digital PDF fixture 可抽出可讀正文或誠實 `partial`＋limitation |
| **I-P1a** | P1 | Phase E-1：`AI` binding＋`ATTACHMENT_TO_MARKDOWN` live 驗收 | jpeg／png／webp／掃描 PDF 有書面結果；失敗保持 partial |
| **I-P1b** | P1 | Phase E-2：OR vision escalate＋cap＋cache＋成本計量 | needs_ocr／純圖可 enrich；超 cap／失敗→Grill |
| **I-P2** | P2 | zh／表／公式／截圖 **bake-off**（Hybrid vs 可選 Ovis eval） | 書面分數；決定是否開 sidecar spike |
| **I-Pn** | Later | GPU Ovis sidecar（僅 gate 滿） | Chat p95、重複迴圈偵測、平台成本帳、公平佇列 |

#### Will NOT

- 現在買／租 OCR-only VPS；CF Container CPU 載 VLM；OCR 進用戶 Credits；把 OCR 當 control；擴 ADR-0013 包 extract；接 Computer。

#### 連到其他四柱

① 餵給 ② Grill 的 slots；缺理解→② 必須問。錯讀→③ 錯 plan、④ 假通過、⑤ 平台成本暴衝。

---

### Pillar 2 — Grill（準需求／補缺／確認 vs 臆測）

#### Current state

| 面向 | 強度 | 證據 |
|------|------|------|
| Grill＝釐清 only；不建 Crew 權威 | **Strong** | Round-8；`confirm` 不 elevate `brief.confirmed`；唯一 CTA＝server |
| 夠清楚可 0 題 | **Strong（契約）** | CONTEXT |
| 題數／completeness 穩定 | **Weak** | UX P1-4；`grill_turns_to_confirm` 未產品化 |
| task_contract 缺槽閘 | **Weak／Partial** | Task Contract Lite 有；建 Crew 前完整度閘未打滿（roadmap P2-A／B） |
| CTA 旁「將產出什麼」 | **Weak** | Round-8 去掉完整確認卡；safe projection 在 API；P0-C |
| Memory 補缺 | **Missing（正確）** | hint only deferred；不可當已上線 |

#### Why it hurts UX now

模糊請求 0 題直衝錯誤 MIME；或轉太多圈；用戶不知「確認了什麼假設」→ 交付「不跟請求」（Bernard 痛點 ③）。

#### Best approach

1. **缺槽必問或列投影**：objective／deliverable MIME／must_include／avoid／假設 — 缺則 Grill 或 CTA 旁短投影（P0-C），**不是**恢復巨型確認卡。  
2. **確認升權唯一路徑**：server ExplicitConfirmationAction／`build_crew_cta`＋ConfirmationReceipt；附件／OCR／memory＝hint。  
3. **Capability gap 誠實**：需圖無 designer、長片、XLSX 主產 → Grill／建議官方／拒絕；**禁**靜默降級。  
4. **度量**：`grill_turns_to_confirm`；三語腳本（清楚 0 題 vs 模糊多題）。  
5. Memory／Adaptive：**不**本柱解法；P4／Later。

#### Workstreams

| ID | 優先 | 工作 | Acceptance |
|----|------|------|------------|
| **G-P0** | P0 | CTA／Quote 極短投影（roadmap **P0-C**） | 目標／交付／限制／假設可見；無 model ID |
| **G-P1** | P1 | Grill completeness 度量＋腳本（**P2-A**） | 書面基線；模糊不誤 CTA |
| **G-P2** | P2 | task_contract 完整度閘（**P2-B**）＋ fill-missing confirmed hints（**P2-F**） | 缺槽擋／問；hint 標可改 |
| **G-P2b** | P2 | Mid-run 補充→hint 或 Grill／requote（**P2-H**） | 改價必 requote |

#### Will NOT

- message path auto-draft；memory→control；假記憶補槽；為「少問」而臆測交付物。

#### 連到其他四柱

② 把 ① 的 limitations 變成問題；輸出契約給 ③；確認邊界餵 ④；花費假設在 ⑤ Quote 前凍結。

---

### Pillar 3 — Plan crew（計劃是否有效／Worker 是否蓋得住）

#### Current state

| 面向 | 強度 | 證據 |
|------|------|------|
| Artifact handoff／MIME 驗證 | **Strong** | P0-B artifact-bus；build-crew server 驗證 |
| Official lifecycle 12/12 | **Strong** | ADR-0012；`crew:lifecycle-check` |
| Assistant tools eval | **Strong（path）／Weak（intent 覆蓋）** | 9/9 ≠ 12 intent；缺 social／qa／brand／illustrated |
| Planner geo-eligible allowlist | **Strong（契約）／Weak（產品）** | CONTEXT；geo `13` UX；appendix §F Owner 未決 |
| 「全 Worker 可用」 | **Missing（正確拒絕）** | 僅 Day-1 ready 子集 |
| Process modes／fast-quality SKU | **Weak／display-only** | `optimize_for` 未 enforce；fast-quality research |

#### Why it hurts UX now

計劃「看起來能跑」但地區擋、缺 designer、或匹配錯官方 → Quote 失敗／錯成品；eval 洞讓回歸漏常見意圖。

#### Best approach

1. **Validity 定義（硬）：** steps 皆 `runtime_ready ∧ ¬circuit ∧ geo-eligible`；handoff closed MIME；hard-dep healthy；無 capability silent downgrade。  
2. **Official 加速＝hint**（`accelerateOfficialCrewFromIntent`），仍 `verifyCrewPlan`；錯 modality 拒。  
3. **覆蓋策略：** 補 eval intent（不發明 crew）；常見 gap → Grill 矩陣；research-pool 保持 `executable:false`。  
4. **Fast／quality：** Quote-time SKU（Official `*.fast`／`*.quality` 或雙 Quote option）— **先於** Adaptive selector。  
5. **Geo remount：** Quote 前同 class；重計價；Owner §F 裁決前不擅自改政策行為（可作文案／suggest UX）。

#### Workstreams

| ID | 優先 | 工作 | Acceptance |
|----|------|------|------------|
| **C-P0** | P0 | Geo／remap／deny 人話（**P0-D**）；hard-mux 可觀測（**P0-E**） | Role-forward；Quote fail-closed 有人話 |
| **C-P1** | P1 | 執行 geo `13`＋HK 矩陣（**P1-A**）；Owner §F 書面（**P1-B**） | 通過／阻擋矩陣；suggest→新 Quote |
| **C-P2** | P2 | Official intent eval 補 4 案（**P2-C**） | unpaid cases 綠或書面豁免 |
| **C-P2b** | P2 | Process modes＋fast／quality SKU（**P2-D／E**） | `optimize_for` 不再「確認無差異」信任債 |
| **C-P3** | P3 | Lifecycle／golden／incident（**P3-A–C**） | 高頻失敗有路徑 |

#### Will NOT

- 第 13 official；放寬 runtime_ready；跨 class silent swap；接 CrewAI 當 plan runtime；宣稱 Adaptive 完成。

#### 連到其他四柱

③ 消費 ② 契約；受 ⑤ geo／Credits 約束；產出圖給 ④ 驗；缺輸入理解回 ①。

---

### Pillar 4 — Result verification（交付前是否驗過？）

#### Current state

| 面向 | 強度 | 證據 |
|------|------|------|
| Artifact MIME／magic／handoff | **Strong** | artifact-bus；lifecycle envelope |
| Launch Standard sample／rubric（官方上架） | **Strong（上架）／N／A（每次 Task）** | ADR-0011／0012 |
| `quality_inspector` 可組進 Crew | **Partial** | roster 有；非每條路徑強制 |
| 每次付費 Task 的 must_include／契約對齊自動驗 | **Weak／Missing** | 無 production「交付前契約 QA」產品化 |
| Paired eval／artifact_quality 指標 | **Weak（骨架）** | appendix §E；多數未接 production |
| 用戶可見「驗過什麼」 | **Missing** | Chat 結果卡仍 Phase 2（P2-G） |

#### Why it hurts UX now

技術上「跑完＋MIME 對」≠「跟請求」；用戶收到偏題成品才發現 → 信任崩、狂重試、Credits 抱怨。官方 Launch rubric **不等於**每次 run 的驗收。

#### Best approach

**分層驗證（野心＋可分期）：**

| 層 | 何時 | 內容 | 誰付 |
|----|------|------|------|
| L0 Structural | 每步／Finalize | MIME、magic、handoff、非 stub success | 執行成本（已在） |
| L1 Contract check | Finalize 前 | must_include／avoid／deliverable 型別 vs contract_hash | 若加 LLM／inspector step → **須在 Quote 可見** |
| L2 Optional QA Worker | Quote-time SKU（quality） | `quality_inspector` 步；fail → NEEDS_REQUOTE 或明示缺陷 | 用戶 Credits（預報） |
| L3 Human／sample | Official publish | Launch Standard | 平台／營運 |

- **禁止**未預留的 mid-Task 加 QA（違反 Quote-time）。  
- **禁止**用「驗不過就 silent 換更強模型」。  
- 媒體：誠實標 legacy／durable；假失敗→Release 正確（P0-A smoke）。

#### Workstreams

| ID | 優先 | 工作 | Acceptance |
|----|------|------|------------|
| **V-P0** | P0 | 媒體 smoke＋失敗／Credits 表（**P0-A／I**） | 三條書面基線 |
| **V-P1** | P1 | Finalize L0 用戶可懂狀態＋checkpoint（對齊專員列） | 失敗碼→人話；無假成功 Capture |
| **V-P2** | P2 | L1 contract checklist（規則／輕量）＋結果卡（**P2-G**） | must_include 可測子集；Chat 可見成品入口 |
| **V-P3** | P3 | Quality SKU＝含 inspector 的 Quote option；golden／incident（**P3-B／C／F**） | 至少一條 document 路徑 Draft→Refine 或 quality 變體 |
| **V-Pn** | Later | `artifact_quality_pass_rate` production 儀表 | 與 appendix §E 對齊；非 Adaptive |

#### Will NOT

- 無 Quote 的 best-of-N／MoA 當驗收；驗不過 silent 升 tier；把 Launch sample 當每次 Task 已驗；宣稱 Adaptive 品質進化已上線。

#### 連到其他四柱

④ 驗的是 ②③ 凍結的契約；失敗走 ⑤ requote；輸入錯由 ①② 擋在更早。

---

### Pillar 5 — Credits＋Geo blocking（獲利／地區偏好／不可用模型）

#### Current state

| 面向 | 強度 | 證據 |
|------|------|------|
| Ledger Quote→Reserve→Capture≤ceiling／Release | **Strong** | ADR-0004／0008；D3 live |
| Assistant 不扣用戶 | **Strong** | CONTEXT；B9 |
| Rate card 數字 | **Weak（provisional）** | v0 seed；GAP-28；上線前須 2× 重算 |
| 平台 OCR／Grill 成本 vs 用戶 Credits | **Weak（未計量產品化）** | Hybrid 後平台帳單上升；無 per-turn 儀表 |
| Geo 政策核心 | **Strong（後端）** | ADR-0015；asia_default_capability_closed；Phase 1–1c |
| Geo 產品／Owner §F | **Weak** | Official auto-remap vs suggest-only **未決**；文案／Waiting 未 solid |
| 禁 silent wrong route | **Strong（契約）** | 跨模型 region fallback 已清空 |

#### Why it hurts UX now

標價與真實成本脫節→「貴／便宜」信任問題；geo deny／remap／產能排隊被混成「壞了」；用戶偏好某區模型但系統必須 remount — 若 silent 換錯模型＝最糟。

#### Best approach

##### 5.1 Credits／獲利

| 題 | 建議 |
|----|------|
| Rate card | 維持 **最貴 provider 成本 × 2× bake-in**；上線前完成 **GAP-28 真實成本重算**；provisional 對內標示 |
| 單位批次 | Capture 按批次、不 ceil 未滿（已鎖）— 勿為「好看整數」改契約 |
| Assistant／OCR | **平台吸收**；設 **頁／字元／回合 cap**＋cache；儀表：`planner_cost`／`ocr_escalate_pages` vs 用戶 Capture |
| 邊際風險 | 免費試用＋intern 0 Credits＋高 OCR 用戶 → 需 abuse／cap；長媒體 stampede → fairness gate（P3-H）減無效重試成本 |
| Geo remount | **必須重計價**（可能更貴／更便宜）；UI 明示「同等角色、價格可能變」 |
| 獲利誠實句 | 2× 是目標毛利框架，**不是**已證明「每 Crew 都賺錢」；v0 seed 下 **不可**宣稱已 profitable |

##### 5.2 Geo：個人偏好 vs 系統 remount

| | |
|--|--|
| **系統（權威）** | `request.cf.country` → market tier；雙 gate；Quote 前同 class remount／suggest；Quote 後同 logical-model only／`NEEDS_REQUOTE` |
| **個人偏好** | 可作 **hint**（「偏好較快／較省」→ Quote options）— **不可**存 country 進 profile；**不可**用偏好繞過 geo deny |
| **Owner 仍 open（§F）** | Official／My Crew：**auto-remap** vs **suggest-only**。本檔建議：**預設 suggest＋一鍵套用**（透明）；高流量 Official 可對 asia 維護變體 recipe 降驚喜；**裁決前只作文案／telemetry／一鍵 suggest，不改 ADR** |
| **不可用模型** | 明示 Waiting／不可用＋`suggested_worker_refs`；**禁止** VPN／US relay；**禁止**跨 logical-model silent recovery |

#### Workstreams

| ID | 優先 | 工作 | Acceptance |
|----|------|------|------------|
| **$‑P0** | P0 | Geo remap／deny 三語人話（**P0-D**）；產能 vs geo 語彙（**P0-I** 排隊文案） | 無 model／key 洩漏；不誤導換 VPN |
| **$‑P1** | P1 | Owner §F 裁決寫入；geo `13` HK 矩陣（**P1-A／B／E／F／G**） | deny→suggest／requote live；Waiting 誠實 |
| **$‑P2** | P2 | GAP-28 rate 重算＋Quote 文案；平台 OCR／Assistant 成本儀表 | 書面 2× 表；ocr 成本可查 |
| **$‑P3** | P3 | Fairness Gate＋ceiling retry（**P3-H／D**）；NEEDS_REQUOTE 產品化（**P3-E**） | 手動狂重試↓；Capture 無雙計費 |

#### Will NOT

- Silent cross-model；多 key 刷限；把產能當 geo；country 進 user memory；OCR 轉嫁進 Quote 無明示；宣稱「全球同一套模型」。

#### 連到其他四柱

⑤ 為 ③ 過濾可用 Worker；為 ④ 失敗提供 requote；為 ① 平台成本設 cap；與 ② 一起在 Quote 前凍結花費假設。

---

## 5. 映射既有 Roadmap 階段

| 五支柱 | 主落點 | Roadmap 工項 |
|--------|--------|--------------|
| ① OCR／input | P0→P1（E）→P2 bake-off | P0-B；Phase E；CJK；**無** VPS |
| ② Grill | P0-C → P2-A／B／F／H | 投影→completeness→contract |
| ③ Plan crew | P0-D／E → P1 geo → P2-C／D／E → P3 lifecycle | eval／SKU／HK |
| ④ Verify | P0-A／I → P2-G／L1 → P3 QA SKU／golden | 非 Adaptive |
| ⑤ Credits＋geo | P0-D／I → P1 §F／13 → P2 GAP-28 → P3-H | fairness＋requote |

**依賴鐵律（不變）：** P4 Memory 不得先於 P0–P2 權威；Adaptive 不得先於 process modes＋paired evidence；ADR-0013 擴張另開 pilot；Computer Watch only。

---

## 6. 建議：接下來 2 週（First focus）

只做 **能開工、護信任** 的交集（對齊 roadmap §7，並釘五支柱）：

1. **P0-B／I-P0a** — 附件 honesty 閘（掃描／純圖）  
2. **I-P0b** — zh PDF CJK 誠實修復或 limitation（準確度確定債）  
3. **P0-C／G-P0** — CTA／Quote 極短投影  
4. **P0-D／$‑P0** — geo remap／deny 人話（**不**改 §F 政策）  
5. **P0-E** — hard-mux production 可觀測  
6. **P0-A／P0-I／V-P0** — 媒體 smoke＋429／timeout 基線＋排隊文案  
7. **P0-F／G／H（最小）** — `k/N`＋專員列＋步驟人話（Kimi steal；無 Computer）

**2 週明確不做：** Ovis VPS、Adaptive、Memory 表、CF Computer、ADR-0013 擴張、第 13 crew、多 key、Owner 未決下改 auto-remap 行為、生產 DO Gate 完整上線。

---

## 7. 明確不做清單（五支柱總表）

1. OvisOCR2／OCR-only **VPS（現在）**；CPU-only 當 Chat OCR  
2. Cloudflare／Kimi **Computer** 執行面  
3. Adaptive Evolution／selector enforce／宣稱完成  
4. CrewAI／Dify／LangGraph／n8n／Kimi PARL **替換** runtime  
5. 擴 ADR-0013 allowlist 無 per-stage pilot  
6. 發明第 13 official Crew  
7. Silent cross-model／跨 tier／付費 recovery；OCR／memory→Credits control  
8. US relay／VPN 規避 geo  
9. 無界重試；排隊提前 Capture；多帳刷限  
10. 把 ops leftovers（DNS／ToS）當五支柱完成阻擋條件（可並行）

---

## 8. 成功指標（五支柱）

| 支柱 | 指標 |
|------|------|
| ① | 掃描／圖偽 CTA＝0；zh PDF 可讀或誠實 partial；escalate 成本有 cap／儀表 |
| ② | `grill_turns_to_confirm`；模糊誤交付↓；投影可見率 |
| ③ | plan validate 失敗有人話出路；eval intent 覆蓋；capability-gap 誠實率 |
| ④ | L0 假成功＝0；contract check 覆蓋率；quality SKU 可選 |
| ⑤ | Capture≤ceiling；geo／產能 Waiting 正確率；rate 重算完成；無 silent wrong route |

Credits 硬不變式回歸＝**必須 0**。

---

## 9. 修訂紀錄

| 日期 | 變更 |
|------|------|
| 2026-08-10 | 初稿：五支柱最終計畫 SSOT；無 Ovis VPS；Hybrid；映射 roadmap P0–P4；2 週焦點 |

---

## 10. 給工程師的讀序

1. 本檔 §0–§2（敘事＋原則）  
2. 本檔對應支柱 §4  
3. [`roadmap-smooth-crew-reliability-2026-08-08.md`](./roadmap-smooth-crew-reliability-2026-08-08.md) 同 ID 工項  
4. 主題研究：Ovis ×2、attachment README、geo `13`／appendix §F、provider-queue、UX audit  
5. 實作時跑 BAE README §4 vitest 焦點集  
