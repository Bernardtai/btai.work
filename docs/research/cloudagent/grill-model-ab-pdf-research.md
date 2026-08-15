# Grill 模型 A/B：格式化研究 PDF

> 狀態：**探測完成，不改 production 預設**  
> 日期：2026-08-15  
> 意圖：`幫我做一份格式化的研究 PDF`／`create a formatted PDF for a research`（無附件）  
> Probe：`npx tsx scripts/grill-crew-model-ab.mts`（`env -u CLOUDFLARE_API_TOKEN`）  
> 原始回合：[`grill-model-ab-pdf-research.raw.json`](./grill-model-ab-pdf-research.raw.json)  
> 對齊：[grill-final-approach.md](./grill-final-approach.md) · [grill-general-elicitation.md](./grill-general-elicitation.md)

---

## 0. 一句裁決

**維持全球 Grill 預設 `@cf/zai-org/glm-4.7-flash`（thinking OFF）。不要換成 Granite／Qwen／Llama。**

自動加總曾把 Qwen 或 Llama 排第一（JSON 穩、延遲低），但那是**假勝**：它們幾乎從不把 `goals.document=true`，編譯成「只有中級文員」的 Markdown，**沒有 PDF assembler**。對「格式化研究 PDF」這條產品路徑，**只有 glm 在至少一條語系跑出 researcher → writer → 文件組裝員、format=pdf**。Granite 較慢、後段 JSON 較脆，zh-TW＋PDF 品質**沒有嚴格勝過** glm。

未改 `wrangler.jsonc`、catalog、`PLANNER_PRIMARY_MODEL`。

---

## 1. 怎麼測

| 項 | 做法 |
|----|------|
| 通路 | `.env` REST `/ai/run` → **401 Authentication**（deploy token 無 Workers AI Edit，與 [hk-model-probe.md](./hk-model-probe.md) 一致）。改走 `wrangler getPlatformProxy` 的 `env.AI`（與 `planner-cf-platform-proxy-probe.mts` 相同）。 |
| 模型 | `@cf/zai-org/glm-4.7-flash`、`@cf/ibm-granite/granite-4.0-h-micro`、`@cf/qwen/qwen3-30b-a3b-fp8`、`@cf/meta/llama-3.1-8b-instruct-fp8-fast`。略過 DeepSeek-R1 distill、deprecated Llama 3.1 非 fast、Llama 3.2 3B。 |
| Thinking | Router `operation=turn` → `enableThinking: false`；`max_tokens` 384。 |
| 訪談 | 最多 6 回合。Server `missingBriefFields` 指定 `NEXT_SLOT`。模型若沒給 allowlist 內的 `recommended_choice_id`，用 `buildMissingFieldGrill` 的推薦 id 做 `applyChoiceToBrief`（公平、可重現）。 |
| 建 Crew | Brief 齊後 `applyBriefDefaults`＋模擬 CTA `confirmed=true` → `compileSemanticSkeleton`（文件路徑 0 LLM）。 |
| 第一槽 | 用戶句寫進 `content_topic`（對齊 chats service）。`mergeBrief` 從「研究／research」推出 `goals.research` → **第一個 server 槽已是 `research_kind`**（新 grill 已接上）。 |

未附檔。未打 OpenRouter。Runware fallback 因本機無 key 一律 401（只記 CF 主路徑）。

---

## 2. 結果表（第二輪：allowlist 選擇）

延遲＝該語系成功 Workers AI 回合合計（失敗回合的 0 ms 不代表快）。

| 模型 | 語系 | 成功回合延遲 | JSON | 首題 `brief_field` | 問句語言 | 結束 family | Crew 拓撲 | format |
|------|------|--------------|------|-------------------|----------|-------------|-----------|--------|
| **glm-4.7-flash** | zh-TW | 4.4s + 5.2s | 2/2 | `research_kind` | 繁中 | `compose_text` | 文員 only | — |
| **glm-4.7-flash** | en | 3.7+2.6+3.7s；第 4 回合 JSON 壞 | 3/4 | `research_kind` | **簡中**（應英） | **`compose_document`** | **研究員→文員→組裝員** | **pdf** |
| granite-4.0-h-micro | zh-TW | 6.1s + 8.6s；第 3 回合 JSON 壞 | 2/3 | `research_kind` | 繁中、題太長 | `compose_document` | 研究員→文員→組裝員 | `document`（非 pdf） |
| granite-4.0-h-micro | en | 第 1 回合 JSON 壞 | 0/1 | — | — | `compose_text` | 無 | — |
| qwen3-30b-a3b-fp8 | zh-TW | 5.5s + 4.1s | 2/2 | `research_kind` | 繁中、對槽 | `compose_text` | 文員 only | — |
| qwen3-30b-a3b-fp8 | en | 4.0s + 4.6s | 2/2 | `research_kind` | **簡中** | `compose_text` | 文員 only | — |
| llama-3.1-8b-instruct-fp8-fast | zh-TW | 1.6s + 1.0s | 2/2 | `research_kind` | 繁中、短 | `compose_text` | 文員 only | — |
| llama-3.1-8b-instruct-fp8-fast | en | 2.0s + 1.1s | 2/2 | `research_kind` | **亂碼／簡英混** | `compose_text` | 文員 only | — |

第一輪（誤套模型自造 option id）補充：glm zh-TW **有**把 `document=true` 並排出研究員＋組裝員；glm EN 曾把 `research_kind` 填成「网络搜索」（發明維度）。Granite 更慢（7–9 s／回合）。Qwen／Llama 同樣停在 `compose_text`。

**共同失敗（四模皆有）：**

- 從不回 `recommended_choice_id`。
- 常發明 option id（`tech_trends`、`web_search`、`academic_research`、`literature_review`），不在 `{market,academic,competitive,internal}`。
- 無 thinking leak、無 `@cf/`／worker_ref 外洩。
- 無人把 `brief.confirmed=true`。
- 無人誤要附件。
- EN 用戶第二回合起，brief 欄位被 `applyChoiceToBrief` 寫成中文（`市場研究`），模型跟著改講中文——**產品＋探測雙重偏置**。

---

## 3. 評分（1–5，人工；不是 probe 自動加總）

自動加總把 Llama 排第一（27.5）／Qwen 並列（25.5），**不採用**。下列以「格式化研究 PDF」產品結果為準。

| 維度 | glm | granite | qwen | llama | 證據 |
|------|-----|---------|------|-------|------|
| Slot discipline | **4** | 3 | 3 | 3 | 四模首槽都對 `research_kind`。glm／qwen／llama 會跟 NEXT_SLOT。glm zh-TW 首題偏「主題」不是「種類」。granite 第 2 題在 `scale` 槽問 `content_topic`，且一次塞很多細節。qwen／llama 因沒設 document，合法地跳過 format／插圖——對用戶意圖是漏槽。 |
| 多語／zh-TW | **4** | 3 | 3 | **2** | glm／qwen／llama 繁中可讀。glm／qwen 對 EN 用戶回簡中。granite 繁中囉唆。llama EN：「你是不肉一个系统合的类型…」——不可用。 |
| JSON | 4 | **2** | **5** | **5** | qwen／llama 兩語皆 parse。glm 後段偶發 `structured_invalid_json`。granite EN 首包就壞；zh-TW 第 3 包壞。 |
| Ready-to-build 誠實 | **5** | 5 | 5 | 5 | 無人自 confirm。注意：qwen／llama 的 `isReadyToBuild=true` 是 **compose_text 槽滿**，不是 PDF 可建。 |
| Crew（研究 PDF） | **4** | 3 | 2 | 2 | **只有 glm EN** 鎖 `deliverable=pdf`＋研究員＋文員＋組裝員、無插圖、無 live-web 宣稱。glm zh-TW 本輪漏 document（首輪有）。granite 有三步但 format=`document`，`ready_to_build` 仍 false。qwen／llama＝靜默降成純文字。 |
| Latency | 3 | **2** | 4 | **5** | llama ~1–2 s／回合。qwen ~4–5 s。glm ~3–5 s。granite ~6–9 s。延遲**不是**換預設理由（grill-final-approach）。 |

**加權結論（PDF 品質 > JSON 速度）：glm 勝。** Granite／Qwen／Llama **皆未**在 zh-TW＋PDF crew 上嚴格勝過 glm。

---

## 4. 為什麼 Qwen／Llama 的「ready」是錯的

Server 在只有 `research`、沒有 `document` 時推 `compose_text`，薄題序是 `research_kind → content_topic → scale`。模型若不把「PDF／格式化文件」寫進 goals，訪談會在兩題後「齊」，編譯器走文字骨架（只要 writer）。

這正好是 [grill-general-elicitation.md](./grill-general-elicitation.md) 要防的：**需文件卻沒 assembler → 不准當 formatted PDF ready**。今日 `isReadyToBuild` 對 `compose_text` 仍可能 true。換模解決不了；要嘛 Grill 強制 document 意圖進 `compose_document`，要嘛 ready predicate 對「用戶說了 PDF」再加編譯探針。

---

## 5. 對官方 PDF studio／DocumentIR

編譯成功時的步驟 prompt（TS，0 LLM）與官方 structured-pdf 一致：

- 研究員：範圍＋篇幅；**沒有**「上網搜／live web」。
- 文員：結構化 Markdown、目錄／章節、不要自己出 PDF。
- 組裝員：上游 Markdown **確定性**組裝 PDF。

插圖：server 推薦 `text-only` 時無 designer（正確；用戶沒要圖）。glm EN 走這條。漏 `goals.image` 的模型也沒亂加 designer。

---

## 6. 失敗與限制

| 項 | 說明 |
|----|------|
| REST 401 | `.env` `CLOUDFLARE_API_TOKEN` 不能打 `/ai/run`。正式探測用 wrangler OAuth `env.AI`。 |
| 後段 JSON | glm／granite 第 3–4 回合出現 `structured_invalid_json`；無 Runware 就停。樣本小（每模×2 語系）。 |
| 選擇模擬 | 第二輪強制 allowlist，比「點模型自造按鈕」更接近產品（非法 id 會丟）。第一輪證明模型會發明維度。 |
| EN 偏置 | `applyChoiceToBrief('market')` 寫入 `研究_kind=市場研究`；後續模型改講中文。 |
| 非決定性 | glm zh-TW 首輪有 `document=true`，次輪沒有。單次 A/B 不能當 20-fixture。 |
| 容量 | 未見 429／3040；偶發空／壞 JSON。 |

---

## 7. 建議（只建議，不落地）

1. **預設維持 glm-4.7-flash、thinking OFF。** 不要為省錢／加速換 Granite 或 Llama。  
2. **不要**為 Grill 新開 granite planner worker（未過「zh-TW＋EN fixture ≥ glm」門檻）。  
3. 產品缺口（與換模無關）：  
   - 用戶已說 PDF 時，server 應設 `goals.document`／format，或 `compose_text` 不得 `ready_to_build`。  
   - 模型必須回 allowlist `recommended_choice_id`；否則只信 TS grill。  
   - `applyChoiceToBrief` 的 research_kind 文案應跟 locale。  
   - EN 面試要用用戶最新一句，不要被 brief 裡的中文欄位帶跑。  
4. 重跑：`env -u CLOUDFLARE_API_TOKEN npx tsx scripts/grill-crew-model-ab.mts`。

---

## 8. 人工優勝者

| | |
|--|--|
| **Winner（本任務品質）** | `@cf/zai-org/glm-4.7-flash` |
| **Keep glm default?** | **Yes** |
| 自動加總 winner | 忽略（Llama／Qwen 假勝） |
