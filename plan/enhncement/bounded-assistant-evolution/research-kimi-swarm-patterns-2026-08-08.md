# Kimi Swarm／Kimi's Computer — UX＆架構模式研究（2026-08-08）

> **Date:** 2026-08-08  
> **Status:** Research only — **no** btai code · **no** Adopt of Kimi runtime · **no** Cloudflare Computer reopen  
> **Audience:** Roadmap author（吸收進 [`roadmap-smooth-crew-reliability-2026-08-08.md`](./roadmap-smooth-crew-reliability-2026-08-08.md)／後續 P0–P2 UX）  
> **Internal anchors:** `CONTEXT.md` · BAE [`README.md`](./README.md) · [`research-cloudflare-computer-2026-08-07.md`](./research-cloudflare-computer-2026-08-07.md)（Watch only）· [`research-oss-crew-orchestration-2026-08-08.md`](./research-oss-crew-orchestration-2026-08-08.md) · [`research-fast-quality-routing-2026-08-08.md`](./research-fast-quality-routing-2026-08-08.md)  
> **Visual evidence:** User screenshot — job「Voice-to-Voice CS Proposal」· Swarm 5 specialists · 「Kimi's Computer」workspace · mode「K3 集群 进阶」  
> **Primary external:** [Agent Swarm Help](https://www.kimi.com/help/agent/agent-swarm) · [Agent Swarm Blog](https://www.kimi.com/blog/agent-swarm) · [Agent Overview](https://www.kimi.com/help/agent/agent-overview) · [kimi.com/agent-swarm](https://www.kimi.com/agent-swarm)

---

## 0. Executive verdict

Kimi 讓人覺得「能做更多」，**不只是更大模型**，而是四件產品事同時成立：

1. **真實平行**（orchestrator 動態 spawn 子代理 + 大量 tool calls）  
2. **角色劇場**（人名／領域任務／執行中｜等待）  
3. **Computer 隱喻**（思考、待辦、搜尋 query 可見）  
4. **執行中可補指令**（mid-run steering）

對 btai：**可偷 UX／進度／Role-forward 命名與「Quote 內平行」形狀**；**不可偷** open-ended swarm spend、模型面向 UI、無 Quote 的 unbounded research、或把「Computer shell」當執行層（與 CF Computer **Watch only** 同向拒絕）。

| Import blindly | Verdict for btai |
|----------------|------------------|
| Commander + N specialists with **named personas** | ✅ UX／Crew 語彙；對齊 Role-forward |
| Parallel research **inside a known fan-out** | ✅ 僅當 Quote 已預留最壞分支／單位 |
| Progress `k/N` + tool-query transparency（無 model ID） | ✅ P0／P1 高 ROI |
| Mid-run user addendum | ✅ 若成本不變＝hint；若改步驟／tier＝**新 Quote** |
| Self-architecting 300-agent swarm, metered by subscription credits mid-flight | ❌ 破 Credits fail-closed |
| OK Computer／filesystem／browser／terminal as product surface | ❌ ≠ Official Crew；且 CF Computer 已 Watch only |
| User-facing model switcher（「K3 Swarm」） | ❌ 違反 Role-forward |

---

## 1. Visual evidence（screenshot）

**Job title:** Voice-to-Voice CS Proposal  

| Panel | Observed |
|-------|----------|
| **Left — Swarm roster** | 5 named specialists：Ted（Realtime voice model landscape · **executing**）、Plang（Agent architecture and AREAL · **executing**）、Lester（Memory and knowledge architecture · **waiting**）、Huatuo（Cloudflare edge product stack · **waiting**）、Berg（Voice CX market pricing GTM · **waiting**） |
| **Swarm chrome** | 「集群｜5 个助手正在运行」；thinking done；「正在获取网页…」 |
| **Mid-run input** | 「对任务做进一步的补充」＋ mode chip「**K3 集群 进阶**」 |
| **Right — Kimi's Computer** | Progress **2/6**；current phase「Run parallel technical research agents」；focus on Ted：思考完成 → 编写待办清单 → live **web search** query strings（Moshi／Silero VAD…） |
| **Agent carousel** | Bottom strip to switch Computer focus across Ted／Plang／… |

**UX signal（not architecture proof）：** Parallelism is *presented* as first-class； tool use is *legible*； user can steer without waiting for completion； specialists feel like **studio employees**, not model IDs.

---

## 2. What Kimi is doing（architecture／UX hypothesis）

### 2.1 Official product story（cited）

From Moonshot Help／Blog（2026）：

| Claim | Source |
|-------|--------|
| Agent Swarm = **horizontal scaling**：orchestrator coordinates many sub-agents in parallel； no hand-crafted workflow required | [Help: Agent Swarm](https://www.kimi.com/help/agent/agent-swarm) |
| Scale claims evolved：K2.5 ~100 agents／~1,500 tools → K2.6／K3 up to **300** sub-agents／**4,000+** tool calls； ~**4.5×** faster vs single-agent | [Help](https://www.kimi.com/help/agent/agent-swarm) · [Blog](https://www.kimi.com/blog/agent-swarm) · [Overview](https://www.kimi.com/help/agent/agent-overview) |
| Core pattern：**Commander + Specialists**； train／improve orchestrator（PARL）； freeze specialist capability set | [Help § Technical](https://www.kimi.com/help/agent/agent-swarm) |
| **Context sharding**：each sub-agent keeps its own notebook； only conclusions return to orchestrator | same |
| Rewards punish **serial collapse** and **fake parallelism**； critical-path = slowest specialist per stage | same |
| Entry：Web [kimi.com/agent-swarm](https://www.kimi.com/agent-swarm)； mobile model switch → **K3 Swarm**； membership tiers； Swarm tasks **consume significantly more credits** than standard Agent | [Help](https://www.kimi.com/help/agent/agent-swarm) |
| Predecessor Agent mode branded **「OK Computer」**（2025-09）：autonomous plan + 20+ tools（FS、browser、terminal、codegen、media…）； real-time progress of reasoning／tools／sites | [Overview](https://www.kimi.com/help/agent/agent-overview) |

「Kimi's Computer」in the screenshot is the **workspace chrome** for that agent／swarm run（thinking · todo · tool traces · `k/N`），continuing the OK Computer metaphor — not a separate open-source product the user installs.

### 2.2 Server-side vs UI theater（hypothesis matrix）

| Layer | Likely **real** (server) | Likely **theater／projection** (UI) |
|-------|--------------------------|-------------------------------------|
| Parallel HTTP／browser／search across sub-agents | Yes — product differentiator； BrowseComp gains claimed | — |
| Dynamic spawn count／width | Yes — orchestrator decides at runtime | Avatar names／cartoon faces |
| Tool call payloads（search strings） | Yes — model tool use | Pretty icons、expandable「思考」 |
| Progress `2/6` | Partially — plan steps exist | Step labels may be post-hoc narrative |
|「5 assistants running」while 3 are Waiting | Count = roster size, not all CPU-hot | Status chips still reduce anxiety |
| Mid-run「补充」 | Likely injected into orchestrator context | May not instantly replan all waiting agents |
| Mode「K3 集群 进阶」 | Model／product SKU selection | **Model-facing** — anti-pattern for btai |
| Pixel computer icon／「电脑视窗」 | Branding | Does **not** prove local desktop control |

**Third-party noise to discount:** Unofficial repos claiming「K3 Workstation／300 agents desktop」or local Computer-Use bridges are **not** Moonshot SSOT. Stick to kimi.com help／blog／overview for product claims.

### 2.3 Comparison sketch vs btai

```text
Kimi Swarm                         btai.work
─────────                          ─────────
Self-designed org at runtime       Catalogued Workers + quoted Crew graph
Open tool sandbox (Computer)       Lane A skills + closed artifact MIME
Subscription／agent credits burn   Quote→Reserve→Capture≤ceiling fail-closed
User sees model SKU (K3 Swarm)     Role-forward only（永不 model ID）
Mid-run replan common              Mid-run cost change → NEEDS_REQUOTE
Unbounded web research fan-out     Official Launch + capability gates
```

---

## 3. Why it feels「can do much more」

| Driver | User feeling | Mechanism |
|--------|--------------|-----------|
| **A. Server tools** | Agent is *working the world* | Web fetch／search／files／code — not chat-only |
| **B. Parallel specialists** | Team, not one intern | Fan-out research／writing； wall-clock ↓ |
| **C. Transparent progress** | Trust＋patience | Roster status、`k/N`、visible tool queries |
| **D. Mid-run steering** | User still in control | Composer stays live during execution |
| **E. Persona naming** | Memorable studio cast | Ted／Plang… ≫ `gpt-…` |
| **F. Deliverable promise** | Office／folders／sites | End-to-end artifact handoff（Agent Overview） |

btai already has **A-lite**（Workers／providers）and **E-seed**（工作室人名／職級），but under-delivers **C**（多步 Task 進度黑盒；無 WS → 假卡死 — roadmap P0）and must **not** copy F via open Computer shell.

---

## 4. Copy into btai（ranked； Credits／Official Crew compatible）

Fit tests：Role-forward · Quote-time routing · Capture≤ceiling · no mid-task cascade without new Quote · Launch Standard · CF Computer Watch only · Assistant platform-cost ≠ execution Credits.

| Rank | Pattern | btai shape | Why it fits |
|------|---------|------------|-------------|
| **1** | **Role-forward specialist roster** | Task／Execute／Chat：顯示「作家·中級／研究員·…」或工作室人名＋**任務一句話**＋狀態（執行中／等待／完成／失敗） | 對齊 Worker 語彙；截圖的 Ted／Plang 感；**永不**露 model ID |
| **2** | **Progress `k/N` + phase label** | `当前进度 2/6` → Crew step index＋人話 phase（「撰寫大綱」「組裝 DOCX」） | 解 smoothness 黑盒；可用 focus-refresh 輪詢，不必 WebSocket |
| **3** | **Tool transparency without model IDs** | 顯示「正在搜尋／讀附件／產生圖像」＋**安全摘要**（query 可截斷）；禁止 provider／model 字串 | 學 Computer 可讀性；守 Role-forward |
| **4** | **Parallel steps inside quoted ceiling** | 無依賴的 text research／normalize 步驟可 fan-out；Quote = **最壞單位加總**；早結束 **Release** | 對齊 fast-quality：parallel OK **iff** pre-reserved；拒 post-Quote best-of-N 加購 |
| **5** | **Official／My Crew as「commander plan」** | Grill／planner 產出固定 `crew_plan`（已有）；UI 渲染成 swarm roster，**不是** runtime 自孵 300 agents | Commander+Specialists 的 *產品投影*，執行層仍是 quoted graph |
| **6** | **Mid-run user instruction → policy split** | 補充說明若**不改** steps／tier／MIME → 寫入 task note／下一 HITL；若改 scope／加步驟／升職級 → **NEEDS_REQUOTE**／新 Quote | 偷 steering；守 Credits |
| **7** | **Perspective specialists as catalog SKUs** | 「多視角審稿」＝**預先定價**的 Official／My Crew 變體（固定 N 個 inspector／writer），非動態專家無限加 | 對應 Kimi「perspective at scale」但可 Launch／Quote |
| **8** | **Waiting vs executing honesty** | 明確「排隊等待上游 artifact」vs「provider 執行中」 | 降假失敗；對齊 artifact handoff |

**Non-ranked but useful UI chrome:** agent carousel to inspect per-step logs（admin／power user）；keep consumer default = one focused stream + roster.

---

## 5. Do NOT copy

| Anti-pattern | Why banned for btai |
|--------------|---------------------|
| **Open-ended swarm spend**（runtime 決定再雇 50 個研究 agent） | Quote ceiling 未知 → 破 ADR-0004／0008 |
| **Model-facing UI**（K3 Swarm／model switcher） | 違反 Role-forward；用戶應忘模型 |
| **Unbounded web-research agents without Quote** | 成本／安全／產出契約不可控；Assistant 可平台付費做有限 Grill，**執行**仍須 Quote |
| **Computer-like shell as execution substrate**（FS／shell／browser sandbox） | 與 Official Crew＋artifact-bus 哲學衝突；[`research-cloudflare-computer`](./research-cloudflare-computer-2026-08-07.md) **Watch only** — 不借 Kimi 品牌重開 |
| **Silent mid-run replan that adds paid steps** | 必須新 Quote；禁止 cascade escalation（fast-quality §0） |
| **Fake parallelism theater**（UI 顯示 5 執行、實際 1 serial）若宣稱「平行加速」 | Kimi 自己用 reward 懲罰 fake parallelism；btai 若只做動畫會傷信任 |
| **Self-healing retries that swap logical models** | Region-403／失敗 → `NEEDS_REQUOTE`／suggest；禁止 silent cross-model |
| **300-agent marketing as MVP goal** | 非創作者 Markets 主路徑；複雜度與 Launch Standard 證據成本爆炸 |

---

## 6. How this helps Bernard’s four pains

Mapped to [`roadmap-smooth-crew-reliability-2026-08-08.md`](./roadmap-smooth-crew-reliability-2026-08-08.md) §1.1：

| Pain | Kimi-inspired help（bounded） | Explicit non-help |
|------|------------------------------|-------------------|
| **1 Smoothness** | Roster＋`k/N`＋tool chips＋waiting／executing；mid-run「補充」入口降低「只能乾等」 | 不靠 WebSocket；不靠 Computer 炫技 |
| **2 Regional model blocks** | Roster 顯示「此步驟改用同等角色」／「暫不可用」人話；平行僅在 **geo-eligible** 集合內 | 不學 Kimi 靜默換模型；不把 geo 藏進 Computer |
| **3 Request fidelity** | Phase／todo 可見 → 用戶早發現跑偏；mid-run 補充對齊 brief；多視角＝**預先約定** must_include | 不靠無限研究堆字數假裝完整 |
| **4 Crew failures** | Per-specialist status隔離失敗感（一步掛 ≠ 全黑盒）；失敗步 → Release／requote CTA | 不靠 agent 自動無限 retry 燒 Credits |

---

## 7. Roadmap wiring（已吸收；SSOT＝路線圖 §2.1）

Absorb as **UX／orchestration patterns**, not a new runtime workstream.  
**已接線：** [`roadmap-smooth-crew-reliability-2026-08-08.md`](./roadmap-smooth-crew-reliability-2026-08-08.md) **§2.1 S1–S10** → P0–P3（勿再另開「Kimi runtime」工項）。

| Research pattern（§4 Rank） | Roadmap steal ID | 階段工項 |
|----------------------------|------------------|----------|
| Rank 1 Role-forward roster | **S1**（＋S4 焦點） | **P0-G** → **P3-E** |
| Rank 2 Progress `k/N` | **S2** | **P0-F**（最小句）／完整卡見 P3-E |
| Rank 3 Tool transparency | **S3** | **P0-H** → P2 擴（安全摘要 only） |
| Rank 4 Parallel within Quote | **S8** | **P2-D**＋**P3-D** |
| Rank 6 Mid-run **hint vs requote** | **S5** | **P2-H**＋**P3-E**（不變價＝session note／hint；改圖／改價＝Grill／`NEEDS_REQUOTE`） |
| Rank 8 Waiting vs executing | **S6** | **P1-F**（geo／health 誠實） |
| Commander plan 投影／lean return | **S7／S9** | P0-C／P2-B；**P3-G**／P4 |

### Explicit out（confirm）

- No Kimi／Moonshot API as planner.  
- No Agent Swarm-scale autonomy／開端「集群进阶」.  
- No OK Computer／CF Computer／Kimi Computer shell as execution surface.  
- No user-visible model tiers／chips named after frontier SKUs（例：「K3 集群」）.

### Cross-links（已就位）

- Roadmap「研究輸入」已列本檔；BAE README 一行：**UX steal only**（parallel-in-quote＋progress＋personas）；runtime steal = reject.

---

## 8. Sources

| URL | Use |
|-----|-----|
| https://www.kimi.com/help/agent/agent-swarm | Architecture caps、credits note、Commander+Specialists、PARL、how-to |
| https://www.kimi.com/blog/agent-swarm | Product narrative、use cases、100-agent preview era |
| https://www.kimi.com/help/agent/agent-overview | OK Computer lineage、tools、progress UX、K3／Swarm timeline |
| https://www.kimi.com/en-cn/help/agent/agent-overview | Same overview（locale mirror） |
| https://www.kimi.com/agent-swarm | Product entry |
| https://platform.kimi.com/docs/guide/use-kimi-k3-to-setup-agent | API-side tool wiring（web-search etc.）— server tools are real |
| User screenshot `…/assets/Screenshot_2026-08-08_at_10.59.33-….png` | Live Swarm＋Computer UX evidence |
| Internal：`CONTEXT.md`、BAE README、OSS／fast-quality／CF Computer research、roadmap 2026-08-08 | Constraints |

**Discount：** Third-party「K3 Swarm Max workstation」marketing／unofficial Computer-Use bridges — not authoritative for Moonshot product architecture.

---

## 9. One-line for parent synthesis

**Steal Kimi’s studio-swarm UX（named specialists, parallel-within-quote, progress + tool transparency, mid-run hint vs requote）；reject open spend, model switchers, and Computer shells.**

---

## 10. 修訂紀錄

| 日期 | 變更 |
|------|------|
| 2026-08-08 | 初稿（詳研）：截圖＋官方 Help／Blog＋可抄 Rank／不可抄＋四痛 |
| 2026-08-08 | Reconcile：保留詳研為 SSOT；§7 改為已接線對照表（對齊 roadmap §2.1 S1–S10／P0–P3）；併入 merge 稿的階段接線清晰度（merge 短稿被覆蓋，不另存） |
