# 誠實對照：現有附件理解 × VPS OvisOCR2（準確度 × 成本）

> **Date:** 2026-08-10  
> **Status:** Research only — **docs only**；不實作、不部署、不 commit  
> **Parent SSOT:** [`research-ovisocr2-attachment-understanding-2026-08-10.md`](./research-ovisocr2-attachment-understanding-2026-08-10.md)  
> **Attachment plan:** [`../chat-attachment-understanding/README.md`](../chat-attachment-understanding/README.md)  
> **Code anchors（read-only）:** `worker/src/attachments/local-parse.ts` · `document-extract.ts` · `to-markdown-adapter.ts` · `ingest.ts` · `brief.ts` · `providers/document-intelligence-pipeline.ts`

---

## 0. 先澄清：先前裁決說了什麼／沒說什麼

Bernard 聽到的版本：「OCR2 太貴，existing 最好」——**那不是原檔的準確度結論**。

| | 先前實際主張（`research-ovisocr2-…2026-08-10.md`） | 常見誤讀 |
|--|--|--|
| 決策類型 | **Ops／hosting／何時買機器** | 「existing 準確度全面勝出」 |
| 核心句 | **現在不要為 OvisOCR2 單開 OCR-only VPS**；CF Workers 塞不下；官方路徑要 **GPU＋vLLM**；先走 **Hybrid（local → toMarkdown → OpenRouter vision）** | 「永遠別用 Ovis」 |
| 準確度 | Ovis 有 **文件頁解析 SOTA 級潛力（claimed）**；managed VLM 對照片說明強、複雜版面可能輸專用 OCR；**zh 必須自測** | 「existing 準確度永遠最好」 |
| 成本 | 低量時常駐 GPU **常貴過** per-call API；**高量掃描頁才可能勝出** | 「VPS 永遠比較貴」／「existing 永遠比較便宜」 |
| 時機 | 自託管僅在 managed 路徑 **quality／unit cost at volume eval FAIL** 後才 spike | 「已經證明 existing 全面優勝」 |

**一句話：** 先前是「**現在別買 VPS**（平台適配＋閒置成本＋CPU 延遲）」，不是「**existing 在準確度與成本上雙贏**」。本檔專門把準確度與成本拆開、兩邊 steelman。

---

## 1. 比較對象定義（避免拿蘋果比橘子）

### A) Existing — production baseline（**今天真實行為**）

Phase A–D 已落地；**Phase E 仍 blocker**：

| 能力 | 現況 |
|------|------|
| Born-digital PDF／DOCX／XLSX／純文字 | Local extract → `AttachmentManifest`／Brief |
| 掃描／純圖 PDF | `partial`＋`needs_ocr`；**不 OCR**；誠實 degraded |
| 圖片（jpeg／png／webp） | `partial`＋`image_content_not_understood`；**不 vision** |
| Workers AI `toMarkdown` | Seam 在；`ATTACHMENT_TO_MARKDOWN` **預設 off**；production **無** `AI` binding |
| OpenRouter vision escalate | **計畫中（Phase E-2）**，**未接線** |
| Honesty | Brief／Grill：禁止假裝已讀；roadmap P0-B 強化 CTA 閘 |

→ 對「掃描件／照片／截圖」：**今天 existing 的準確度 = 誠實失敗（0 內容）**，不是「讀得很好」。

### B) Existing — planned Hybrid（先前推薦的「existing 路徑」）

```text
local extract → (flag) toMarkdown enrich → still thin? OpenRouter vision（cap）→ still fail? honest Grill
```

成本＝平台（CONTEXT）；**不**進用戶 Quote。本檔成本列會同時標 **baseline（$0 OCR）** 與 **Hybrid（有 escalate）**。

### C) VPS OvisOCR2（外部 GPU／CPU 推論 HTTP）

頁影像 → Markdown（正文／LaTeX／HTML 表／圖區 bbox）。官方：**GPU＋vLLM**；CPU-only＝Chat UX kill。

---

## 2. Accuracy（依文件類型）

標籤：**verified**＝repo／官方 docs 可核；**claimed**＝HF／paper／社群；**unknown**＝需 bake-off。

### 2.1 Existing pipeline — 強項／弱項（證據）

| 強項（verified） | 證據 |
|------------------|------|
| Born-digital DOCX：段落／標題／表格／`key:value` fields | `document-extract.ts` XML 抽取；Doc Intel 同路徑 |
| Born-digital XLSX：sharedStrings＋sheet cells | `local-parse.ts` `extractXlsx` |
| 純文字／Markdown：完整可讀 | `local.text` |
| Fail-closed honesty：掃描／圖不假裝已讀 | `needs_ocr`／`image_content_not_understood`；`brief.ts` degraded |
| 零推論成本、確定性、可 cache（content hash） | ingest＋KV |

| 弱項（verified） | 證據 |
|------------------|------|
| **無 OCR／vision（production）** | attachment README Phase E blocker；圖永遠 partial |
| PDF＝粗字串抽取，**非**版面重建；**無表格結構** | `pdf_table_structure_not_reconstructed`；tables=`[]` |
| PDF literal string 清洗 **排除 CJK**（只留 Latin／Latin-Extended） | `document-extract.ts`：`[^\x09\x0a\x0d\x20-\x7e\u00a0-\u024f]` → **zh-TW／zh-CN born-digital PDF 可能被剝光或嚴重殘缺** |
| PPTX：僅 slide 文字、layout 不還原；status 常 `partial` | `pptx_layout_not_reconstructed` |
| 嵌入圖不轉寫 | `embedded_images_present_but_not_ocr_transcribed` |
| toMarkdown 影像路徑偏 **描述／摘要**，≠版面忠實 OCR | CF docs：detr＋gemma **describe** image；`descriptionLanguage` 無 zh |
| Hybrid vision escalate **尚未實作** | 無 OpenRouter attachment OCR 接線 |

### 2.2 OvisOCR2 — 預期強項／弱項

| 強項 | 標籤 |
|------|------|
| OmniDocBench v1.6 **96.58**（端到端登頂）；PureDocBench Avg3 **75.06** | **claimed**（HF／arXiv:2607.13639） |
| 頁→閱讀順序 Markdown；公式 LaTeX、表 HTML、圖 bbox | **claimed**（model card prompt／paper） |
| 訓練含 Chinese text 正規化；OmniDocBench 含多語 | **claimed**；**無**獨立 zh-TW／zh-CN F1 官方表 |
| 0.8B、Apache-2.0、可固定契約 HTTP sidecar | **verified**（HF license／serving 說明） |

| 弱項 | 標籤 |
|------|------|
| 輸入假設＝**頁級影像**；born-digital 文字 PDF 若硬 rasterize 再 OCR＝多餘且可能輸 local exact text | 推理 |
| 「這張照片在幹嘛」一般場景理解 ≠ 專長（OCR／layout→MD） | 與先前 research 一致 |
| Greedy 偶發重複迴圈（~0.5% 頁 claimed） | **claimed**（社群／card 清洗函式） |
| 需 GPU 才有 Chat 可用延遲；CPU-only 不適合 | **verified**（官方 vLLM GPU 範例） |
| btai fixture（合約掃描、繁中表單）**未測** | **unknown** |

### 2.3 分類型對照

| Doc type | Existing baseline | Existing Hybrid（計畫） | VPS OvisOCR2 | 誰可能贏 |
|----------|-------------------|-------------------------|--------------|----------|
| Digital PDF（Latin 正文） | Local 常夠用；順序／表弱 | Local 先；罕 escalate | Raster＋OCR 通常多餘 | **Existing local**（準＋免費） |
| Digital PDF（**zh 正文**） | **高風險殘缺／空**（CJK strip） | toMarkdown／vision 可能救 | 專用解析可能救 | **Ovis 或 Hybrid vision**；local **可能輸** — **bake-off** |
| Digital DOCX／XLSX | Local 強 | Local | 多餘 | **Existing local** |
| Scanned PDF | 誠實 0 | OR vision／toMarkdown | 專用 OCR SOTA **claimed** | **Ovis 可能贏** dense layout；vision 可能夠用 — **bake-off** |
| Photos of docs | 誠實 0 | Vision／toMarkdown 描述或轉寫 | 文件頁 OCR | **Ovis 可能贏**（版面）；簡單收據 vision 可能夠 — **bake-off** |
| Screenshots（UI／聊天） | 誠實 0 | Vision **理解**常夠 | OCR→MD；非 UI 語義 | **Hybrid vision 可能贏「理解」**；純文字截圖 Ovis 可能贏轉寫 — **bake-off** |
| Forms／tables／公式 | PDF 表＝無；DOCX 表有 | Vision 中等；toMarkdown 影像≠結構化 OCR | 表 HTML／公式 LaTeX **claimed 強** | **Ovis 可能贏** — **bake-off** |
| zh-TW／zh-CN | DOCX OK；**PDF local 弱**；圖／掃描＝0 | 視模型；toMarkdown 圖語選項無 zh | 訓練含中文 **claimed**；繁簡自測必要 | **Unknown without bake-off** |

### 2.4 準確度總結（誠實）

- **Existing baseline 並非準確度冠軍**——它在掃描／圖上是 **誠實不讀**；在 zh PDF 上還有 **CJK 剝除** 的確定缺陷。  
- **OvisOCR2 在「文件頁解析」基準上 claimed 很強**，但對 btai 真實附件 **未驗證**。  
- **Hybrid managed vision** 可能在「理解截圖／說明意圖」贏 Ovis，在「密集表／公式／掃描合約逐字」輸 Ovis——**必須 bake-off 才能定勝負**。  
- 因此：**不能**說「existing 準確度全面優於 VPS OvisOCR2」；也 **不能**在未測前說 Ovis 一定贏。

---

## 3. Cost（假設寫清楚；非報價單）

### 3.1 假設

| 符號 | 假設 |
|------|------|
| $N | Workers AI：$0.011／1,000 Neurons；每日 10k Neurons 免費額 |
| Gemma-4-26b（toMarkdown 影像） | **$0.10／M in、$0.30／M out**（CF model page，2026-08） |
| OpenRouter Flash-Lite 級 vision | **$0.25／M in、$1.50／M out**（例：Gemini 3.1 Flash Lite on OR，2026-08 公開價；實際路由可能變） |
| 每頁 vision 粗估 | 輕：~1k in＋0.5k out；重（長 OCR MD）：~2k in＋3–5k out |
| GPU VPS | 小卡／4060 級常駐 **~$40–120／月**；4090 級 24/7 **~$200–250／月**（marketplace 動態）；另加工程／監控／TLS 工時 |
| CPU VPS | **~$5–20／月** 但 Chat 延遲不可接受 → **不當主路徑** |
| 公平比較範圍 | 只比 **需要 OCR／vision 的頁**；born-digital local 成功＝兩邊都應 $0（Hybrid 不 escalate；Ovis 也不該無腦全跑） |

### 3.2 Existing — 單位成本

| 路徑 | 單位成本（量級） | 備註 |
|------|------------------|------|
| Local extract | **~$0／頁** | CPU on Workers；無模型費 |
| toMarkdown（PDF／DOCX／XLSX 非影像） | CF：**多數格式轉換宣稱免費** | 掃描 PDF live 行為仍須驗收 |
| toMarkdown（影像＝detr＋gemma） | 粗估 **~$0.0002–0.002／圖**（輸出短描述時偏低）；超出每日 Neurons 後計費 | 偏描述，非整頁 OCR；語選項無 zh |
| OpenRouter vision OCR（Hybrid E-2） | 粗估 **~$0.001–0.008／頁**（≈ **$1–8／千頁**）；輸出超長可上探 **~$0.01／頁** | 輸出 token 常主導帳單 |
| Baseline 今天（無 Phase E） | OCR 相關 **$0**，但產品能力也 **$0** | 「便宜」來自「不做」 |

**不要**把「今天 $0」當成「Hybrid 做完後仍永遠最便宜」——escalate 後是真實平台帳單。

### 3.3 VPS OvisOCR2 — 固定＋變動

| 項目 | 量級 |
|------|------|
| GPU 常駐月費 | **~$50–250／月**（依卡與供應商） |
| 電費（自架） | 視瓦數；常 **~$15–40／月** 級（粗） |
| Ops | 補丁、權重、OOM、重複迴圈監控、佇列、TLS——**隱藏成本常 > 機費差額** |
| 閒置 | Chat 附件量低時，**幾乎整月固定費白燒** |
| 每頁邊際（電／折舊，忽略工程） | GPU 飽和時可極低（例 5–10 頁/s claimed 吞吐時）；**低併發時邊際≈0、固定費全攤** |

### 3.4 損益兩平（只算雲帳單，不含工程）

令：

- \(C_{api}\)＝每 escalate 頁成本（取中位 **$0.003／頁**）  
- \(F_{gpu}\)＝GPU 月費（取 **$80** 與 **$200** 兩檔）

**Break-even pages／月** ≈ \(F_{gpu} / C_{api}\)：

| GPU 月費 | @ $0.003／頁 | @ $0.006／頁（輸出偏重） | @ $0.001／頁（極省） |
|----------|--------------|---------------------------|---------------------|
| $80 | ~**27k** 頁／月 | ~**13k** | ~**80k** |
| $200 | ~**67k** 頁／月 | ~**33k** | ~**200k** |

| 量級情境（僅 escalate 頁） | Hybrid API 月費（@$0.003） | $80 GPU | 誰較便宜（帳單） |
|----------------------------|----------------------------|---------|------------------|
| 低：500 頁／月 | ~$1.5 | $80 | **Hybrid** |
| 中：5,000 頁／月 | ~$15 | $80 | **Hybrid** |
| 高：40,000 頁／月 | ~$120 | $80 | **GPU 可能勝**（若利用率高、ops 可承受） |
| 很高：100,000 頁／月 | ~$300 | $80–200 | **GPU 更可能勝** |

**結論（成本）：**  
- **低量：不要宣稱 VPS 較便宜**——閒置固定費通常碾壓。  
- **高量：不要宣稱 existing／API 永遠較便宜**——超過 break-even 後自託管單位成本可更低。  
- **今天 baseline「$0」** 不是成本優勝，是 **能力缺席**。

---

## 4. Latency／Concurrency（Chat UX）

| 路徑 | 延遲（量級） | 併發 |
|------|--------------|------|
| Local extract | ms～數十 ms | Workers 自然橫向 |
| toMarkdown | 通常秒級（單檔／單圖） | 平台側 |
| OpenRouter vision | 通常數秒；受區／429／輸出長影響 | 平台＋既有 fairness／queue 故事 |
| Ovis＋GPU vLLM | 單頁 p50 ~**1.5–3s** claimed／社群；吞吐 ~5–10 頁/s／卡 | **單機有上限**；需公平佇列，否則尾延遲爆 |
| Ovis＋CPU-only | 數十秒～分鐘級風險 | **Kill for Chat** |

Chat 回合要 Grill／Planner：多頁掃描若串行 10×3s＝半分鐘級——**兩邊都要 page cap**；自託管還要防用戶重試打爆單卡。

---

## 5. Final honest matrix

「Existing」下行拆 **Baseline**／**Hybrid**。

| 維度 | Existing baseline | Existing Hybrid | VPS OvisOCR2（GPU） | VPS（CPU-only） |
|------|-------------------|-----------------|---------------------|-----------------|
| **Accuracy（總）** | 數位文字尚可；掃描／圖＝0；zh PDF 有坑 | 覆蓋掃描／圖；版面／公式／zh **未證** | 文件頁解析 **claimed 強**；btai **未證** | 同左但 UX 差 |
| **Cost @ low volume** | $0（無能力） | **通常最低**（按次） | **通常最高**（閒置） | 機費低但不可用 |
| **Cost @ high volume** | N/A（能力不夠） | 線性升高 | **可能最低**（過 break-even） | 不建議 |
| **Ops** | 最低 | 低（既有 OR／未來 AI binding） | **高** | 中高＋無效 |
| **Fit Credits** | 平台 $0 | 平台成本；禁進 Quote | 須算平台成本；禁進 Quote | 同左 |
| **Recommend when** | 僅當產品接受「掃描／圖不讀」＋修 zh PDF | **現在預設**（驗收 Phase E） | Managed **品質或單位成本** FAIL 且量過 break-even | **Never for Chat** |

---

## 6. 直接回答 Bernard

### 「Is existing better on accuracy AND cost than VPS OvisOCR2？」

**否——不能這樣一句話概括。**

1. **準確度：**  
   - Baseline existing **不是**準確度贏家（掃描／圖＝不讀；zh PDF local 還可能剝 CJK）。  
   - 對 **born-digital DOCX／XLSX／Latin PDF**，existing local **通常更好且該繼續當第一刀**。  
   - 對 **掃描／表格／公式／中文掃描件**，Ovis **claimed** 可能更好；vs Hybrid vision **未知，要 bake-off**。  

2. **成本：**  
   - **低量：** Hybrid／按次 API **通常比常駐 GPU VPS 便宜**（這點先前說對了）。  
   - **高量：** VPS **可以**更便宜——**取決於月頁數是否跨過 ~1–3 萬 escalate 頁（中位假設）**。  
   - Baseline 的「$0」＝不做 OCR，**不是**成本優勝論據。  

3. **先前「先別買 VPS」仍成立**——理由是：**現在量與 Phase E 未驗收**，不是「準確度 existing 已勝」。  

### 建議（依證據，不忠於舊 Hybrid 口號）

1. **現在：** 仍 **不買** OCR-only VPS；優先 **P0-B honesty**＋**Phase E**（toMarkdown 驗收＋OR vision＋**zh-TW／zh-CN fixture bake-off**，含 Ovis 若要評估）。  
2. **Bake-off 必測集：** 掃描合約、手拍文件、UI 截圖、密集表、公式頁、zh-TW／zh-CN born-digital PDF（對照 local CJK 坑）。  
3. **改買 GPU sidecar 的門檻：** bake-off 顯示 Ovis（或當時 SOTA）在目標類型 **明顯贏** Hybrid，**或** escalate 頁量穩定超過 break-even **且**願付 ops。  
4. **順手債（準確度）：** local PDF CJK strip 是 existing 的確定弱點——與是否上 Ovis **無關**，Hybrid／修 extract 都該面對。

---

## 7. Sources（短）

- 本 repo：`document-extract.ts`（PDF CJK strip）、`local-parse.ts`、`to-markdown-adapter.ts`、`brief.ts`、attachment README  
- Parent research：`research-ovisocr2-attachment-understanding-2026-08-10.md`  
- Ovis：HF ATH-MaaS/OvisOCR2 · arXiv:2607.13639  
- CF：Workers AI pricing · toMarkdown how-it-works · gemma-4-26b-a4b-it unit pricing  
- OR：Gemini Flash-Lite 級公開價（$0.25／$1.50 per M）— 路由可變  
- GPU 月費：marketplace／RunPod 級公開區間（動態；非報價）
