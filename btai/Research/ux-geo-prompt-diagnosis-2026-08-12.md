# 生產診斷 —— btai.work 用戶體驗/geo/prompt 完整分析

> Date: 2026-08-12 · Author: Hermes (btai-v2 production director) · Based on: repo @ v1.10.3 (git clean), live code trace, prod smoke records.
> 性質：診斷 + 計劃（文件 only，未改 code / 未 deploy）

## 0. 一句話結論

**btai.work 個「ask anything → 靚 deliverable」條鏈其實已經搭好（geo 源頭過濾都存在），但卡喺 4 個薄位：① Confirm 時用戶睇唔到將產出咩（P0-C 未 render）；② 交付前無 contract QA（L1 未 enforce），偏題都當完成；③ 某啲 capability class 冇 asia-safe worker → 直接 dead-end（WORKER_GEO_UNAVAILABLE）；④ 完全冇用戶反饋收集 + 冇 telemetry → 睇唔到邊度斷。**
**「唔 smooth / 結果唔好」唔係單一 bug，而係「產出對唔上期望」嘅鏈式問題。**

---

## 1. 現況快照（證據）
- prod v1.10.3 LIVE；`GEO_ROUTING_MODE=enforce`（asia→DeepSeek，hasGemini:false 已驗）/ `ATTACHMENT_TO_MARKDOWN=off`（OCR 未開）/ `GENERATION_ORCHESTRATOR=off`。
- 測試 1172 綠 · Official lifecycle 12/12 · Assistant eval **9/9（≠12 intent，缺 social/qa/brand/illustrated）**。
- prod 真實 smoke：crew 3/3 ok；geo-enforce 3/3 ok（`chat_9a158424…`，asia_primary，明無 Gemini）。

## 2. Geo（問題②）—— 你個建議「優先揀無 geo 限制 worker」**技術上已存在於源頭**
- `worker-context.ts:92-108`：`listPlannerWorkerContext` 喺 enforce 下**先** apply「active ∧ runtime_ready ∧ ¬circuit ∧ geo-eligible」再交畀 planner LLM → DeepSeek planner 根本**唔會見到** asia 下嘅 Gemini worker。**呢步唔使做，已經啱。**
- 真正殘留問題係**覆蓋 dead-end**：當某 capability class 成個 class 都係 geo-denied（例如只綁 Gemini 嘅 media worker），allowlist 縮到無 → planner 出 `capability_gap` 或 plan 過唔到 validate → `WORKER_GEO_UNAVAILABLE`，用戶攞唔到結果。反饋覺得「壞咗」多數係呢度。
- v1.10.3 已加 **cross-provider fallback**（同 logical model：OR 503 → Runware/SiliconFlow）幫「攞到結果」；但 **STEP_TIMEOUT 自動 retry 已 revert**（credit-reentry 風險）——reliability vs credit 安全仍在拉鋸。

## 3. Root Cause 鏈（點解「結果唔 smooth / 唔對」）
| # | 薄位 | 證據 | 用戶體感 |
|---|------|------|---------|
| R1 | Confirm/CTA **冇 render 短投影**（將產出咩） | API `ConsumerTaskContract` 已到 client（chatSessions），但 `ChatScreen` CTA 只出 button（gap §3.2） | 以為出 A，結果出 B →「唔跟請求」 |
| R2 | **L1 contract QA 未 enforce**（must_include vs 交付） | `task-contract/contract.ts` 有 `must_include`，但 finalize 前無驗 | 偏題成品照當「完成」→「結果唔好」 |
| R3 | **geo/media 覆蓋洞** | roster：writer/researcher/animator/graphic_designer 有 asia-peer；部分 class 無 | 某請求直接 dead-end→「唔 smooth」 |
| R4 | zh PDF **CJK strip bug** | `document-extract.ts` 剝晒 CJK → 靜默錯理解 | 以爲助理讀過，其實冇 |
| R5 | **零反饋收集 + 零 telemetry** | 前端無 rating/feedback；無 429/503/`grill_turns_to_confirm`/`artifact_quality_pass_rate` 計數 | 你只聽到「唔好」，睇唔到邊度斷 |

## 4. 成功案例 + Approach（你問題①）
**Success case：「幫我寫一份俾投資人嘅 3 頁商業提案 DOCX（含數據圖表）。」**
理想路徑：Chat ask → planner（geo-clean allowlist）set goals {text,image,document} → Grill 問 1-2 個阻塞點 → confirmed → draft crew（writer→graphic_designer→document_assembler）→ **Quote + 短投影（新增）：「將產出 3 頁 DOCX，含標題＋數據圖表，對象＝投資人」** → Execute（k/N 進度）→ **L1 contract QA（新增）**：must_include={數據圖,投資人口吻} ✓ → Deliver + **結果卡＋👍/吐槽（新增）**。
呢個就係「ask anything → 靚 deliverable」承諾。現有 approach 已做到前半（Grill/geo/Quote/Credits fail-closed 都強），斷喺「投影＋驗證＋反饋」三個後段位。

## 5. 問題③（geo）具體行動
1. ✅ 確認源頭 allowlist 已 geo-filter（保留）。
2. 補覆蓋洞：冇 asia-safe peer 嘅 class → 加 Runware/SiliconFlow binding 或**誠實 capability_gap→Grill+suggested_worker_refs**（禁 dead-end 式「唔 available」）。Owner §F 裁決前不改 auto-remap 行為。
3. 保留 cross-provider fallback（同 logical model）；STEP_TIMEOUT retry 需 Bernard 拍板 credit-safe 方案（唔係簡單 revert-revert）。
4. 每次 release 後跑 `geo-enforce-smoke.mts` regression guard。

## 6. 問題④（prompt／提升結果＋使用）
- 每步 prompt 產生已成熟（`worker-instruction.ts`：STEP/ACCEPTANCE/USER_DATA template，idempotent）。**唔係 prompt 唔夠，而係無驗證 prompt 承諾咗嘅嘢有冇兌現** → 補 L1 contract QA。
- 「俾每個用戶更好 prompt」＝喺 **confirmed brief 萃取 must_include/avoid/style** 注入每步 prompt + contract_hash，交付前對齊。（Memory hint 個人化留 P4，依賴鐵律。）
- 「令用戶繼續用」＝補 **P0-C 投影**（confirm 前講清楚）+ **結果卡**（P2-G）+ **inline 反饋收集**（睇到邊度斷先改善到）。呢個係當前最大 data 缺口。

## 7. 行動計劃（2 週焦點，對齊五支柱）
| 優先 | 項 | 支柱 | 狀態 |
|------|----|------|------|
| P0 | 修 zh PDF CJK strip + fixture | ① | ✅ **已好**（v1.0.1，11 test 綠） |
| P0 | CTA 短投影 render（P0-C） | ② | ✅ **已實作**（CrewCtaProjection） |
| P0 | **前端 inline 反饋收集（👍/吐槽→DB）**＋後端存儲 | 閉環 | ✅ **已建**（feat/user-feedback，7 test） |
| P0 | geo/media 覆蓋洞盤點 + capability_gap 誠實出路 | ③⑤ | ✅ **已實證無 HOLE**（deny 僅 gemini；12 Day-1 class 全 GREEN）+ **guard test**（coverage.test.ts） |
| P1 | L1 contract QA（must_include vs 交付）enforce | ④ | ✅ **模組已建**（verify/contract-qa，6 test）；hot-wire 入 finalize = 下一 PR |
| P1 | telemetry 計數器（429/503/grill/quality_pass）| ⑤④ | ✅ **emitMetric helper 已建**（7 test）；wire 各點 = 下一 PR |
| 決策 | STEP_TIMEOUT retry 方案（credit-safe） | — | ⏳ **Bernard** |
| 決策 | Owner §F：auto-remap vs suggest-only | ⑤ | ⏳ **Bernard** |

版本：`feat/user-feedback` branch `c1940d2`；worker suite 953 pass · lifecycle PASS · assistant-eval 100%。Release 待 Bernard 拍板（worker deploy 會 apply migration 0018 + Pages deploy 帶前端）。

## 8. 我嘅角色
研究已由 Hermes 完成；判定 root cause 鏈；修 code 交 jcode；需要 deep 盤點（geo 覆蓋矩陣）可交 prime-agent。本檔入 Obsidian 作 SSOT 一節。
