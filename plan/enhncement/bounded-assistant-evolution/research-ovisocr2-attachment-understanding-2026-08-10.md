# OvisOCR2 × Chat 附件理解 — Research／Review only

> **Date:** 2026-08-10  
> **Status:** **Research only** — Bernard：「wait… check first (review)」；**不**實作、**不**部署、**不**commit、**不**改 production 程式  
> **SSOT for this topic:** 本檔（勿把結論散寫進 roadmap 全文）  
> **Internal anchors:** `CONTEXT.md` · [`../chat-attachment-understanding/README.md`](../chat-attachment-understanding/README.md) · [`roadmap-smooth-crew-reliability-2026-08-08.md`](./roadmap-smooth-crew-reliability-2026-08-08.md)（P0-B 附件 honesty）· [`research-cloudflare-computer-2026-08-07.md`](./research-cloudflare-computer-2026-08-07.md)（固定契約 Container 模式）· [`research-user-memory-profile-2026-08-08.md`](./research-user-memory-profile-2026-08-08.md)（memory＝hint only；與 OCR 無直接衝突）  
> **Primary external:** [ATH-MaaS/OvisOCR2](https://huggingface.co/ATH-MaaS/OvisOCR2) · [arXiv:2607.13639](https://arxiv.org/abs/2607.13639) · CF [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Containers instance types](https://developers.cloudflare.com/containers/platform-details/limits/) · [Workers AI toMarkdown](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/)

---

## 1. Executive verdict

**現在不要為 OvisOCR2 單開一台「只跑 OCR」的 VPS。** Cloudflare Workers 無法承載此模型；官方推論路徑是 **GPU + vLLM**，CPU-only VPS 對 Chat UX 延遲不可接受。btai 近期最佳路徑是 **Hybrid（E）**：維持 local born-digital extract → 啟用／驗收既有 **Workers AI `toMarkdown` seam** → 掃描／純圖 escalate 至 **OpenRouter vision**（平台成本）→ 嚴格 **P0-B honesty 閘**；自託管 OvisOCR2 僅在 managed 路徑品質／成本／量級 **eval FAIL** 後，才考慮 **小 GPU sidecar（固定 HTTP 契約，類 `video_processor`）**，而非先買機器。

> **誤讀澄清（2026-08-10）：** 本裁決是 **ops／hosting／何時買機器**，**不是**「existing 準確度全面勝出」或「VPS 永遠較貴」。準確度 × 成本誠實對照見 sibling：[`research-ovisocr2-accuracy-cost-compare-2026-08-10.md`](./research-ovisocr2-accuracy-cost-compare-2026-08-10.md)。

---

## 2. What OvisOCR2 is（verified vs Bernard’s ~1.2GB RAM / ~800MB disk）

| 項目 | Bernard 口述 | 已核對來源 |
|------|--------------|------------|
| 身分 | OCR／文件分析模型 | **ATH-MaaS/OvisOCR2**：0.8B（卡面亦寫 ~0.9B safetensors）**end-to-end page→Markdown** VLM；base＝Qwen3.5-0.8B post-train（SFT＋RL＋OPD） |
| 任務 | 讀用戶 docs／images、抓清請求 | 輸入＝**頁級影像**；輸出＝閱讀順序 Markdown（正文、LaTeX 公式、HTML 表格、圖區 bbox tag） |
| Disk | ~800MB | HF 樹 **BF16 權重合計 ~1.73GB**；社群 GGUF：**Q8≈812MB**、**Q4≈529MB** → Bernard 的 800MB **接近量化權重**，**不是**官方預設 BF16 磁碟 |
| RAM／VRAM | ~1.2GB | 第三方估：FP16 推論峰值 **~1.9GB VRAM**；INT4 **~0.5GB**。1.2GB 落在「量化＋runtime 開銷」樂觀區間；**不可**當成「任意 CPU 盒子塞進去就跑」 |
| 推論棧 | （未指定） | 官方範例＝**`vllm==0.22.1` + GPU**（`gpu_memory_utilization`、`gdn_prefill_backend="triton"`）；另有 SGLang／Docker；**無**官方「CPU-first Chat 延遲 SLA」 |
| License | — | **Apache-2.0**（商用友善） |
| 品質宣稱 | — | OmniDocBench v1.6 **96.58**（端到端首度登頂）；PureDocBench Avg3 **75.06** |
| 語言（zh/en） | btai 關鍵 | OmniDocBench 含 **5 language types**；訓練管線明確處理 **Chinese text** 正規化。**無**獨立「繁中／簡中 OCR F1」官方表 → **必須自測 zh-TW／zh-CN 掃描件** 才能採用 |
| 已知坑 | — | 實測社群：greedy 偶發 **重複迴圈**（~0.5% 頁）；需 frequency_penalty／截斷清洗（官方程式亦有 `_clean_truncated_repeats`） |

**一句話對 Bernard 數字：** 方向對（「很小的文件解析 VLM」），但 **800MB≈量化磁碟、1.2GB≈偏樂觀 runtime**；生產預設應假設 **GPU + ≥2GB 級 VRAM／系統餘裕**，不是「1GB RAM VPS 即可」。

---

## 3. Why CF Workers alone cannot host it

| 限制 | 數字／事實 | 對 OvisOCR2 |
|------|------------|-------------|
| Isolate memory | **128 MB**／isolate（Free／Paid 皆同） | 模型權重單獨已 ≫128MB |
| CPU time | Paid 預設 30s，最高 5 min／invocation | 多頁 decode＋prefill 仍不適合塞進 API Worker 路徑 |
| Bundle／啟動 | Worker 體積與 cold start 約束 | 無法 ship GB 級 weights |
| GPU | Workers **無**本地大模型 GPU | 官方路徑需要 GPU＋vLLM |
| 現況 seam | `ATTACHMENT_TO_MARKDOWN` 預設 **off**；`wrangler` production **無** `AI` binding（見 attachment README Phase E） | 平台已預留 **遠端** toMarkdown，不是本地權重 |

結論：**OvisOCR2 不可能「跑在 Worker 裡」**；最多是 Worker `fetch` 外部推論 HTTP（或 CF AI binding／OpenRouter）。

---

## 4. Options matrix

比較維度：latency · cost · ops · quality（doc+image）· zh · Quotes／Credits · failure modes。

### A) Dedicated VPS／GPU（或 CPU）inference HTTP — Worker 呼叫

| | |
|--|--|
| **形狀** | 小機跑 vLLM／SGLang；固定 `/health`＋`/parse`；Worker 送 R2 signed URL 或 page image；回 Markdown |
| **Latency** | **GPU（例消費級／雲端小卡）**：單頁 p50 約 **1.5–3s** 量級（社群 RTX 5090＋vLLM：cc=8→~1.6s；飽和 ~5–10 頁/s 視 DPI）。**CPU-only**：0.8B VLM 仍受 **prefill（影像 token ≫ 輸出）** 綁死；Chat 多頁掃描易 **數十秒～分鐘** → **不建議當主路徑** |
| **Cost** | 固定機月費＋電／GPU 時租；低量時 **貴過** per-call API；高量掃描頁才可能勝出 |
| **Ops** | 補丁、權重更新、OOM、重複迴圈監控、TLS、容量規劃；**多一個 runtime surface**（對齊 Computer research：固定契約可以，開端 swarm／自由 shell 不行） |
| **Quality** | 文件頁解析 SOTA 級潛力；一般「理解這張照片在幹嘛」≠專長（仍是 OCR／layout→MD） |
| **zh** | 需自備 fixture eval |
| **Credits** | 應算 **Assistant 平台成本**；**禁止**靜默進用戶 Quote |
| **Failure** | 機掛→`partial`＋Grill；逾時→誠實 degraded；**禁止**假裝已讀後發 `build_crew_cta` |
| **Verdict** | **現在 No**（專用 OCR-only VPS）。**以後 Maybe**：managed 路徑 FAIL **且**量夠，才上 **小 GPU sidecar**（非 CPU-only） |

### B) Cloudflare Containers／Sandbox 載模型

| | |
|--|--|
| **形狀** | 類 `video_processor`：Container image 內嵌模型；DO 驅動；固定 argv／HTTP |
| **Feasibility** | Instance：`standard-1`＝4GiB RAM／8GB disk 起 — **量化模型磁碟／RAM 可塞**。**但 CF Containers 無 GPU SKU** → 實質＝**CPU 推論** |
| **Latency** | Cold start＋CPU prefill → Chat 差；與「固定 ffmpeg 短作業」不同性質 |
| **Cost** | Container vCPU／memory／disk 按 provision＋utilization；長駐權重＝常態記憶體帳單 |
| **Ops** | 已有 video_processor 經驗曲線，但 **OCR VLM ≠ ffmpeg**；image 50GB 帳號上限、權重更新痛苦 |
| **Credits／fail** | 同 A；健康探針必須進 Quote／Assistant degraded 契約 |
| **Verdict** | **現在 No**（無 GPU＋延遲）。保留為「遠期固定契約」選項，**低於** GPU VPS／managed API |

### C) Managed API／OpenRouter-hosted equivalent

| | |
|--|--|
| **形狀** | Worker → OpenRouter（或 Runware 若有合適 vision）送圖／PDF 頁；拿 Markdown／文字；**不**自託管 OvisOCR2。HF 卡面：**尚未**挂 Inference Provider |
| **Latency** | 通常 **秒級**（視模型／區）；符合 Grill 回合 |
| **Cost** | 依 token；文件 OCR **輸出 token 常主導帳單**（業界粗估 Flash-Lite 級可到約 **$0.3+/千頁** 量級，隨模型變）。低量時 **遠低於** 常駐 GPU |
| **Ops** | 零模型運維；吃既有 OR key＋geo／fairness 故事 |
| **Quality** | 通用 VLM 對「照片說明／簡表」強；**複雜版面／公式／密集表**可能輸專用 OCR；需 fixture |
| **zh** | Gemini／同類多語通常可用；仍要 zh-TW 掃描抽測 |
| **Credits** | Assistant＝**平台成本**（CONTEXT）；執行 Crew 仍 Quote |
| **Failure** | 429／region → degraded＋Grill；對齊 provider fairness research；**禁止** silent swap 跨 logical model 花用戶錢 |
| **Verdict** | **現在主 escalate 路徑**（與技術棧一致） |

### D) Workers AI／edge vision-OCR（`toMarkdown`）

| | |
|--|--|
| **形狀** | 既有 `to-markdown-adapter.ts`：`ATTACHMENT_TO_MARKDOWN=on` **且** `env.AI` bound → enrich local manifest |
| **Latency** | Edge／區域推論；適合「單圖／短文件」enrich |
| **Cost** | 多數格式轉換宣稱免費；**影像**走 object-detect＋vision（例 detr＋gemma 路徑）→ 超 Neurons 免費額後計費 |
| **Ops** | 需帳號綁 `AI`；**PPTX 官方不支援**；掃描 PDF 行為需 live 驗收（README 禁止偽造 success） |
| **Quality** | 影像路徑偏 **描述／摘要**，未必＝「版面忠實 OCR」；born-digital 可能幫得上 |
| **zh** | 視模型／conversion options；需測 |
| **Credits** | 平台成本；enrich **不得**把空掃描謊稱 ready（adapter 已有防護精神） |
| **Failure** | binding 缺→保持 Phase E off；失敗→`partial` |
| **Verdict** | **Phase E 第一刀（低 ops）** — 先開縫驗收，不當唯一 OCR 真理 |

### E) Hybrid：cheap OCR／extract first → escalate（**推薦**）

```text
R2 asset
  → local document-extract（Lane A 風格、Workers-safe）
      ready? → AttachmentBrief → Grill／Planner
      needs_ocr / image_content_not_understood / scanned?
        → (flag) Workers AI toMarkdown enrich
        → still thin? → OpenRouter vision（cap pages／chars）
        → still fail? → honest Grill（P0-B）；禁止 build_crew_cta
  → KV cache by content hash（已有契約）
```

| | |
|--|--|
| **Latency** | 多數附件不碰遠端；escalate 才付秒級 |
| **Cost** | 平台成本可控；頁數／字數 cap＋cache |
| **Ops** | 無新 VPS；重用 OR＋未來可選 AI binding |
| **Quality** | born-digital 用本地；難例用 VLM；專用 Ovis 留作後備 |
| **Credits** | 全程 **不**靜默扣用戶；My Crew 執行才 Quote |
| **Failure** | fail-closed honesty（與 Quote hard-dep 精神一致） |
| **Verdict** | **btai now：Adopt this sequencing** |

---

### Matrix 速覽

| Option | Chat UX latency | Ops | Fit now | Notes |
|--------|-----------------|-----|---------|-------|
| A GPU VPS | Good | High | Later | 固定契約 sidecar；**非** CPU-only |
| A CPU VPS | Poor | Med–High | **Kill for Chat** | 不符 UX |
| B CF Container | Poor（無 GPU） | Med–High | No now | RAM 夠、算力錯型 |
| C OpenRouter vision | Good | Low | **Yes（escalate）** | 與 CONTEXT 棧對齊 |
| D Workers AI toMarkdown | Good–OK | Low | **Yes（Phase E 先）** | 縫已在；需 live 驗 |
| E Hybrid | Best overall | Low | **Recommend** | 含 P0-B 閘 |

---

## 5. Performance expectations（realistic）

| 場景 | 期望（量級，非承諾） |
|------|----------------------|
| OvisOCR2 + GPU vLLM，150 DPI，單頁 | p50 **~1.5–3s**；飽和吞吐 **~5–10 pages/s／卡**（視並發與輸出長） |
| 同模型 CPU-only 小 VPS | **不適合**互動 Chat；多頁請求易拖垮回合 |
| CF Container CPU 載 0.8B VLM | 冷啟＋慢 prefill；並發靠多 instance＝**帳單與複雜度上升** |
| OpenRouter Flash-class vision，1–3 頁 | 通常 **數秒**；受區／429／輸出長度影響 |
| Workers AI toMarkdown 單圖 | 通常可接受；「太大圖」會先縮放再 vision |
| 單 VPS 併發用戶 | 無 queue 時尾延遲爆；若自託管需 **公平佇列**（對齊 provider-queue research 精神），否則用戶狂重試 |

**Cold start：** 自託管權重載入＝數秒～數十秒；managed API 無「載模型」但有連線／區延遲。

---

## 6. Architecture fit（btai）

### 現況（已落地）

- **Attachment ingest** → local parse → `AttachmentManifest`／`AttachmentBrief`（untrusted；user-role only）  
- 掃描 PDF → `partial`＋`needs_ocr`；純圖 → `image_content_not_understood`  
- Planner／Grill 已有 degraded 文案；**Phase E OCR 仍 blocker**  
- Roadmap **P0-B**：degraded → **強制 Grill**，禁止假裝 ready／發 `build_crew_cta`  
- **Lane A**＝local skill／tool；**Lane B**＝provider（OR／Runware）；**Container**＝固定契約（video_processor，production enable 另軌）；**poll**＝媒體長任務 — OCR **不應**塞進 ADR-0013 Workflow，payload 僅 asset ref（attachment README）

### 應插入點（若日後實作）

```text
ingest / parse pipeline
  → (optional) OCR／vision enricher  // 平台成本；flag；page cap
  → Manifest.status / limitations 誠實更新
  → Brief → Grill slots / task_contract hints（authority: evidence｜hint）
  → ConfirmationReceipt / build_crew_cta 僅在「夠清楚」
  → Quote／Task 仍只對 Crew 執行
```

### Credits／Quote（fail-closed）

| 成本 | 誰付 |
|------|------|
| Assistant 回合、附件 extract、OCR／toMarkdown／vision enrich | **平台成本**（CONTEXT：不進用戶 Quote） |
| My Crew／官方 Crew 執行 | 用戶 **Quote→Reserve→Capture** |
| OCR 失敗 | **不**靜默重試燒 Credits；不升 control；Grill 或 degraded |

對齊 memory research：**hint only** — OCR 文字＝untrusted evidence，**禁止**因 OCR 臆測而靜默定價／升職級。

### 與 Computer／Sandbox

- **不**為 OCR 開 Cloudflare Computer（已 Watch-only grill 關閉）。  
- 若自託管：只允許 **固定契約**（health／parse／timeout），模式抄 `video_processor`，不是 open shell。

---

## 7. Best recommended approach for btai now＋phased later＋kill criteria

### Now（review 通過後的工程順序建議 — **仍不在本檔實作**）

1. **先做／做完 P0-B 附件 honesty**（路線圖已有）— 無 OCR 也不許謊讀。  
2. **Phase E-1：** 配置並驗收 **Workers AI `toMarkdown`**（flag＋binding）；shadow enrich；測 jpeg／png／webp／掃描 PDF。  
3. **Phase E-2：** `needs_ocr`／純圖 → **OpenRouter vision** escalate（頁數／字元 cap、KV cache、平台成本計量）。  
4. **zh-TW／zh-CN fixture pack**（掃描合約、表格、手寫註記）比較 D vs C；決定是否值得碰專用 OCR。

### Later（僅當 gate 全滿）

5. **Eval FAIL on quality／unit cost at volume** → spike **小 GPU sidecar** 跑 OvisOCR2（或當時 SOTA 小模型），HTTP 固定契約；**CPU-only VPS = kill**。  
6. CF Container 載 VLM：**預設不採用**（無 GPU），除非平台出現 GPU instance 且延遲達標。

### Kill criteria（任一即停該選項）

| 對象 | Kill if |
|------|---------|
| CPU-only VPS／CF Container CPU | Chat 單頁 p95 **>15s** 或並發 3 用戶尾延遲不可用 |
| 自託管 Ovis | 重複迴圈／幻讀導致錯誤 CTA；無可靠 detector |
| Managed vision | zh 掃描系統性失敗且 Grill 無法補救 **且** 專用 OCR eval 明顯勝出 → 才開 sidecar spike；否則改產品文案／限 MIME |
| 任何路徑 | 成本進用戶 Credits 而無 Quote；或 silent recovery 跨模型 |

### Roadmap 指標（建議措辭，**不**改寫整份 roadmap）

可於 [`roadmap-smooth-crew-reliability-2026-08-08.md`](./roadmap-smooth-crew-reliability-2026-08-08.md) 日後加一行 **Pending review**：

> **P1（候補）：** Attachment Phase E OCR／vision enrich — 見 `research-ovisocr2-attachment-understanding-2026-08-10.md`；**先** P0-B＋toMarkdown／OR hybrid；**不**預設新 VPS。

（本 review **不**強制改 roadmap；本檔為 SSOT。）

---

## 8. Explicit: do not implement yet

- **不**買／租 OCR 專用 VPS  
- **不**把 OvisOCR2 打進 Worker／Container production  
- **不**開啟 production `ATTACHMENT_TO_MARKDOWN` 除非另開驗收任務  
- **不**擴 ADR-0013、**不**接 Computer、**不**把 OCR 當用戶計費項  
- 本檔＝**review 結論**；實作需 Bernard 明確下令下一切片

---

## 9. 誠實對照：準確度 × 成本（pointer）

完整矩陣、分類型準確度、損益兩平數字與「existing 是否雙贏」直答：

→ **[`research-ovisocr2-accuracy-cost-compare-2026-08-10.md`](./research-ovisocr2-accuracy-cost-compare-2026-08-10.md)**

| 速記 | |
|------|--|
| 先前裁決 | **現在別買 VPS**（Workers 塞不下＋GPU 需求＋低量閒置） |
| 準確度 | Baseline existing **不是**冠軍（掃描／圖＝不讀；zh PDF local 有 CJK strip 坑）；Ovis **claimed** 文件頁強；vs Hybrid vision → **要 bake-off** |
| 成本 | 低量 Hybrid／API 通常勝；高量（約 **1–3 萬＋ escalate 頁／月**，中位假設）GPU 才可能勝 |
| 雙贏？ | **否** — 不能說 existing 在準確度 **且** 成本全面優於 VPS OvisOCR2 |

---

## Sources（短）

- HF：https://huggingface.co/ATH-MaaS/OvisOCR2  
- Paper：https://arxiv.org/abs/2607.13639  
- CF Workers memory／CPU：https://developers.cloudflare.com/workers/platform/limits/  
- CF Containers：https://developers.cloudflare.com/containers/platform-details/limits/  
- toMarkdown：https://developers.cloudflare.com/workers-ai/features/markdown-conversion/  
- 社群 GPU 吞吐筆記（非官方 SLA）：bittide / aicompass OvisOCR2 medical-doc writeup  
- VRAM 估：Spheron GPU recommender for ATH-MaaS/OvisOCR2  
