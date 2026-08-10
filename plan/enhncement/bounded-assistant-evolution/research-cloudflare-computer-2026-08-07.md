# Cloudflare Computer × btai.work — Grilled decision

> **Date:** 2026-08-07（grilled）  
> **Status:** **Decision locked** — research closed; **no integration**, no deploy, no commit  
> **Stance:** **Watch only** — **no** Adopt · **no** scheduled Spike · **no** permanent Reject  
> **Primary external:** [cloudflare/computer](https://github.com/cloudflare/computer)（**PREVIEW ONLY**／NOT production；changelog 2026-08-03）  
> **Internal anchors:** `CONTEXT.md`、ADR-0011／0012／0013、`worker/src/crew-lifecycle/`、`worker/src/generation/`、`worker/src/execute/`、`worker/src/skills/`

---

## Grilled decision（最終裁決）

### Verdict（brutal）

**Cloudflare Computer 現在不改 btai 的 Worker／Crew／Credits／Launch Standard／ADR-0013 路徑。**

它解的是「open coding／shell agent 需要可持久工作目錄 + 可選 isolate／Container exec」；btai MVP 解的是「可報價、可測、fail-closed 的固定產出管線」。兩者產品哲學衝突大於技術互補。Preview 狀態與 Markets／Capture 證據標準不相容。既有研究裡任何「也許有用／可選 spike」語言，**以本節為準關閉**。

| Handle | 裁決 |
|--------|------|
| **Adopt now** | ❌ |
| **Spike now／排進 sprint** | ❌（不排程、不佔人日） |
| **Watch only** | ✅ **採用** |
| **Reject forever** | ❌ 過早；僅在 revisit 條件全失敗後升格 |

### Final solution — We will / We will not / Revisit when

#### We will do X

1. **維持**現有模型：Crew 步驟圖 → Lane A skill／provider → closed MIME `artifact-bus` → R2 `ASSETS`；Quote → Reserve → Capture／Release。
2. **維持** Official Crew Launch Standard + ADR-0011／0012；lifecycle 12／12 與 samples 契約不變。
3. **維持** ADR-0013 **pilot-only**（`official.photo-restyle-size-pack`）；Workflow = durable **等待**，不是 exec 工作區。
4. **文件能力缺口**先走 **Lane A skill 擴充**（可報價、可測、Launch Standard 相容）— 不為 pandoc 開 Computer。
5. **隔離執行未信任碼**若未來需要：優先評估 **Sandbox SDK** 或 **固定契約 Container**（`video_processor` 模式：固定 argv、`/health`／`/mux`），**不是** Computer preview。
6. **Watch 動作（低成本）：** 每季（或 CF 標 production-ready 時）掃 [computer releases](https://github.com/cloudflare/computer/releases)＋[changelog](https://developers.cloudflare.com/changelog/post/2026-08-03-cloudflare-computer/)；寫一行 memo 進本檔「Watch log」，**不**開工程票。

#### We will not do Y

1. **不**在 MVP／本規劃視野內接 `@cloudflare/computer` 進 production Worker。
2. **不**啟用 production DO／`experimental` Worker Loader／`computerd` Container **只為** Computer。
3. **不**把 Computer `exec`／AI SDK `read|write|edit|exec` 接到 Assistant／Grill／planner。
4. **不**用 Computer 取代或並行寫入 btai `artifact-bus`／`artifacts` 表／Credits ledger。
5. **不**為 Computer 擴 `DURABLE_GENERATION_CREW_IDS`；**不**把 `exec` 塞進 Workflow step 當 long poll。
6. **不**用 Computer 重做 `video_processor`（固定 ffmpeg 契約已存在且正確）。
7. **不**排「學習用 spike」進 critical path；學習需求不足以上位為工程工作。
8. **不**宣稱 Computer 會「加速複雜 Agent 多步工作」或「讓 ops 更乾淨」— 這兩句在 grill 中已 **killed**。

#### Revisit when Z（全部滿足才允許開 **out-of-band** spike 票）

| # | 門檻（falsifiable） | 為何必要 |
|---|---------------------|----------|
| Z1 | 官方標示 **production-suitable**（或同等 SLA／API stability 宣告），不再是 PREVIEW ONLY | Launch Standard／Capture 不可建在 unstable API |
| Z2 | 存在 **書面產品需求**：需要 Linux binary 工具鏈（例 pandoc／LibreOffice）**且** Lane A in-Worker **已證明不足**（品質／格式門 FAIL 證據） | 否則 Computer 無 uniquely 解的痛點 |
| Z3 | 該需求 **不**能用固定契約 Container（video_processor 模式）或 Sandbox SDK 更便宜／更安全地解決 | 避免 preview 當基礎建設 |
| Z4 | MVP Go 項穩定；spike **永不**進 Official Markets／Credits 主路徑；獨立 playground branch | 注意力稅與 ledger dual-owner 防護 |
| Z5 | Spike 前已寫 **rate-card 可建模的 ceiling**（時間／儲存／container-seconds）— 否則 Quote fail-closed 無解 | Credits 契約優先於能力炫技 |

**Z 未全滿 → 維持 Watch。Z 全滿 → 才允許 §「Deferred spike shape」（下方）；仍預設 no-go 進 Markets。**

### Spike kill criteria（僅在 Z 全滿後才適用）

若開了 out-of-band spike，**任一**觸發即停、退回 Watch：

1. API／binding **週級** breaking，或必須 `experimental` 才能上 staging。
2. 成本無法映射到現有 rate-card 單位批次 → **無法** fail-closed Quote。
3. 需要改 `executeTask`、artifact-bus MIME、Official contracts、或 Capture 雙 owner 才能「跑通」。
4. 對照現有 `document_assemble`／固定 Container：**延遲／品質／成本**無清晰勝出（三欄對照表不過關）。
5. 大媒體 I／O 經 FUSE 成為主路徑（見 Computer `docs/19_performance.md`：64 MiB 讀寫遠慢於 disk）— **失格**當媒體 scratch SSOT。

**預估（僅備忘，不排程）：** 3–5 人日 playground + memo；**不是**兩週產品化。

---

## Grilling transcript（adversarial Q → evidence A）

> 方法：把計畫／宣稱當受審對象；弱宣稱直接 kill；偏好 falsification。決策對齊 **保留並銳化** 既有 btai 路徑，除非 Computer 通過可證偽測試。

### G0 — 弱宣稱处决（killed claims）

| 宣稱 | 裁決 | 理由 |
|------|------|------|
| 「Computer 會加速複雜 AI Agent 多步工作」 | **KILL** | Official Crew 多步 = 固定 skill／provider 鏈 + artifact handoff，瓶頸在 provider poll／Quote health／Launch Standard，不在缺 shell FS。Computer 的「快」是 isolate vs 長駐 container（blog），**不是**加速 Runware／OpenRouter 或 Crew DAG。 |
| 「接上會讓 ops 更乾淨」 | **KILL** | 新增 DO class、可能 `experimental` + Loader、`computerd` image、stub disposal、sync retry alarms、FUSE 效能面 — **多一個 runtime surface**，不是更少。 |
| 「對所有 Crews 都有幫助」 | **KILL** | Benefit matrix：現有 12 Official = None–Low；video／ADR-0013 = None／負；Assistant = 負；僅遠期 code／binary 工具鏈才 Med–High。 |
| 「可選 spike 即將進行」 | **KILL／關閉** | 與 Watch only 矛盾；本 grill 後 **不排程 spike**。README／progress 已對齊。 |
| 「Workspace VFS 可取代 artifact-bus」 | **KILL** | artifact-bus = closed MIME + 可驗證 reads／writes；VFS = 任意樹。產品契約相反。 |

### G1 — Cloudflare 真實限制是什麼？

**答：**

1. **Preview only／NOT production** — repo README、`packages/computer` README、`docs/` 皆明文；APIs unstable；`docs/` 規格 **forward-looking ≠ 今日實作**。
2. **API／binding 不穩** — worker-shell／JS 要 `experimental` + Worker Loader；container 要 `computerd` + capnweb sync。
3. **定價不明（產品層）** — 無獨立「Computer SKU」；成本落在 DO 計算／SQLite 儲存＋可選 Containers。對 btai **rate-card 批次模型**仍是未知數 → 無法現在寫 fail-closed Quote ceiling。
4. **隔離模型** — Workspace 在 DO；exec 可進完整 Linux＋網路（container）或 just-bash／isolate JS。**不是**「自動安全」；開放 shell ≠ btai 固定 argv。
5. **硬限制** — ~10 GB／workspace；container FS 在記憶體；大 sequential I／O／大 `npm install` 明顯慢（`docs/19_performance.md`：sandbox-sdk 全量 install FUSE ~2× disk、~3.6× tmpfs）。
6. **它不取代** — Workflows、Credits／Quote、btai artifact-bus、Runware／OpenRouter durable poll、Launch Standard、Role-forward。

### G2 — btai 今天有什麼「只有 Computer 能解」的問題？

**答：沒有。**

| 今日真實痛點 | 正解 | Computer？ |
|--------------|------|------------|
| Long media poll → false fail + Release | ADR-0013 Workflows（pilot） | 否 |
| Hard mux health／Quote fail-closed | lifecycle + Quote gate + 固定 `/health` | 否（開放 shell 更糟） |
| Geo／requote | ADR-0015 | 否 |
| Document assemble 品質 | 已有 in-Worker OOXML／PDF | 弱／非 blocker |
| Agent shell／coding loop | **MVP 不做** | 是，但產品不做 |
| 每用戶持久工作目錄 | Task step + R2 已夠 | 是，但不需要 |

**Falsification：** 若要「現在就 Adopt」，必須先證明存在 **Lane A／固定 Container／R2／Workflow 都無法** 滿足的生產需求。今日無此證明。

### G3 — 真的會加速 Official Crews 的複雜多步 Agent 工作嗎？

**答：不會（對現況）。Evidence：**

- Official 多步 = `worker_ref` + closed `reads`／`writes`（`artifact-bus.ts`），不是模型開 `exec` 迴圈。
- 文件：`skill.document.assemble` 已在 Workers 內產出 PDF／DOCX／XLSX／PPTX。
- 影片：`video_processor` **固定 argv** ffmpeg（`containers/video-processor/README.md`）— Computer container shell 會 **降低**可預測性與 Quote 可建模性。
- Durable 等待：ADR-0013 明確 Workflow **不得**包 `executeTask`／`submitAndPoll*`；Computer exec **正交且易被誤混**。
- Computer 自身大檔 I／O 更慢 → 媒體管線若走 VFS 反而更差。

### G4 — Ops 更乾淨還是更髒？

**答：更髒（若現在接入）。**

btai production wrangler：**未**啟用 video DO／Container（local 用 `VIDEO_PROCESSOR_HTTP_URL`）；已有 Queues、Workflows、R2、D1。Computer 再加：SQLite DO workspace、backend 選擇、stub `using` 紀律、sync pending／alarms、可能第二套「artifacts」語彙（CF Artifacts ≠ btai artifacts）。

**Cleaner ops 路徑：** 少表面、固定契約、單一 ledger owner — 即現狀方向。

### G5 — 結構衝擊（Credits／Quote／Launch／ADR-0013／Markets）？

| 面 | 衝擊 |
|----|------|
| **Credits fail-closed** | 開放 `exec` 時間／產出不可事先 ceiling → **破壞** Quote 模型 |
| **Quote／Capture** | Computer session 與 `executeTask`／Workflow 並行寫 → **dual-owner** 帳本風險（ADR-0013 已禁 dual-owner） |
| **Launch Standard** | Preview 無法提供 production capture／sample 證據門 |
| **ADR-0013** | 誤用 Computer 當「順便 durable」→ 違 pilot 邊界 |
| **Markets samples** | 不應經 preview runtime 產出可發布 sample；ledger／SHA 門會更複雜 |
| **Assistant** | `exec` tool 與 bounded Grill、Role-forward、平台成本邊界衝突 |

**結論：** 接入會讓結構 **更複雜**；無簡化項。

### G6 — Adopt／Spike／Watch／Reject？

見文首表。**Watch only**，附 Z 門檻與 spike kill criteria。  
**為何不是 Reject forever：** post-MVP 若真有「需要 Linux binary 且固定 Container 不夠」的書面需求，Computer 敘事才對口 — 但那是 **條件觸發**，不是現在的模糊「maybe」。

### G7 — 什麼必須為真，Computer 才值得「現在」採用？

必須 **同時** 為真（今日 **全偽**）：

1. 非 preview／API 穩定到可進 Launch Standard。  
2. 有唯一痛點：持久 agent FS + 跨 isolate／container 同一樹，且 R2 handoff 不夠。  
3. Quote 能對 exec／storage 寫死 ceiling。  
4. 不破壞 single-owner Capture。  
5. 對現有 12 Crew 有可測的延遲／成本／品質勝出（或解鎖新官方 Crew 且 Lane A 失敗有證據）。

**因此：不值得現在 Adopt；也不值得現在 Spike。**

---

## Closed issues（原研究模糊點 → 關閉）

| 原模糊點 | 關閉結論 |
|----------|----------|
| Watch only vs「另開 spike／即將進行」 | **矛盾已消**：Watch only；**不**排程 spike；Z 全滿才允許 out-of-band |
| 「有價值的可能落在 post-MVP」 | 收斂為 **Z2–Z5 條件句**，不是開放式 maybe |
| 不明 benefit | Benefit = **僅**遠期 code／binary 工具鏈；對 MVP Official／Assistant／ADR-0013 = None／負 |
| Speed claim | **Refuted**（見 G3） |
| Ops cleaner claim | **Refuted**（見 G4） |
| Structural impact | **更複雜**（見 G5）；無「可忽略」說法 |
| Sandbox vs Computer | 未信任碼 → **先** Sandbox／固定 Container；Computer 非預設 |

---

## Deferred spike shape（僅備忘；Z 未滿 = 不開工）

| 項 | 內容 |
|----|------|
| 目標 | 驗證 isolate shell **或** container+pandoc 能否 markdown→PDF scratch→throwaway R2；**僅**工程學習 |
| In | 獨立 Worker／DO playground；單后端；throwaway R2 prefix；冷啟／成本紀錄 |
| Out | 擴 `DURABLE_GENERATION_CREW_IDS`；改 `executeTask`；接 Quote／Capture；改 Official contracts／artifact-bus；Assistant `exec`；Markets |
| 成功 | 可重現 tutorial；(2) preview 斷點清單；(3) vs `document_assemble` 品質／延遲／成本表；(4) go／no-go memo |
| 失敗 | 見文首 **Spike kill criteria** |

---

## Appendix A — What Cloudflare Computer is（verified 2026-08-07）

來源：[repo README](https://github.com/cloudflare/computer)、[`packages/computer/README.md`](https://raw.githubusercontent.com/cloudflare/computer/main/packages/computer/README.md)、[`docs/README.md`](https://raw.githubusercontent.com/cloudflare/computer/main/docs/README.md)、[CF changelog](https://developers.cloudflare.com/changelog/post/2026-08-03-cloudflare-computer/)、[blog](https://blog.cloudflare.com/cloudflare-computer/)、[`docs/19_performance.md`](https://github.com/cloudflare/computer/blob/main/docs/19_performance.md)。

| 概念 | 內容 |
|------|------|
| 核心 | Durable Object 內 **SQLite-backed virtual filesystem**（`@cloudflare/dofs`）；DO 為權威狀態 |
| 執行入口 | `workspace.runtime.exec(source, { backend })` — 單一 surface、多 backend |
| Backend A | **Container**：FUSE + `computerd`，完整 Linux／真實 binary／網路；capnweb sync |
| Backend B | **Isolate shell**：just-bash in Dynamic Worker；FS RPC 回 DO |
| Backend C | **Isolate JavaScript**：Dynamic Worker ESM；Workspace-backed `node:fs/promises` |
| 附帶 | AI SDK tools、git、R2 mounts、assets share、CF Artifacts facade |
| 限制 | ~10 GB／workspace；container FS 記憶體；大 I／O 慢 |
| 成熟度 | **Preview only**；不適合 production |
| 官方定位 | Agent runtime；container 僅必要時（blog 目標 &lt;10% 進 container） |

**非 Computer：** 不是 Workflows 替代；不是 Credits／Quote；不是 btai artifact-bus；不是 provider durable poll。

---

## Appendix B — btai 現況（內部證據）

### 執行／產品模型

- **Crew = 可執行步驟圖**；**Worker = 單一邏輯模型／local tool**；Role-forward + Credits。
- **Quote → Reserve → Capture／Release**；fail-closed（geo、hard mux、`runtime_ready`）。
- **Official Crew**：ADR-0011 + ADR-0012 + Launch Standard；`worker/src/crew-lifecycle/`。
- **ADR-0013**：**僅** `official.photo-restyle-size-pack`；`GENERATION_ORCHESTRATOR` 預設 off。
- **Assistant**：bounded Grill → planner → My Crew；執行仍走 Quote。

### 技術棧（`wrangler.jsonc` + code）

| 元件 | btai 現況 |
|------|-----------|
| Workers + `nodejs_compat` | 是 |
| D1／R2／Queues | 是 |
| Workflows | `GENERATION_WORKFLOW` — photo-restyle pilot |
| Durable Objects | **production 未啟用** video_processor Container（註解待 enable） |
| Containers | `containers/video-processor/` 固定 `/health`＋`/mux` |
| `@cloudflare/sandbox`／`@cloudflare/computer` | **未使用** |

### Lane A（與 Computer 最可能重疊）

- `skill.document.assemble`：Workers 內 OOXML／PDF — **無 pandoc、無 shell**。
- `skill.video.process`：固定 argv ffmpeg — **禁止 caller-supplied shell**。
- Artifact handoff：closed MIME + sequential reads／writes → R2。

---

## Appendix C — Architecture map

```text
┌─────────────────────────────────────────────────────────────────┐
│ Cloudflare Computer（preview — Watch only）                      │
│  Workspace (DO SQLite VFS) + runtime.exec backends               │
└─────────────────────────────────────────────────────────────────┘
                │ 不接入 MVP
                ▼
┌───────────────────────────┐   ┌──────────────────────────────────┐
│ btai Task / Crew step     │   │ btai Artifact bus + R2           │
│  Quote→Reserve→execute    │   │  closed MIME handoff             │
│  Lane A + providers       │   │  ≠ CF Artifacts product          │
└───────────────────────────┘   └──────────────────────────────────┘
                │
                ▼
┌───────────────────────────┐   ┌──────────────────────────────────┐
│ video_processor（固定契約）│   │ GenerationWorkflow (ADR-0013)    │
│  /health /mux 固定 argv   │   │  submit/check/sleep — NOT exec   │
└───────────────────────────┘   └──────────────────────────────────┘
```

| Computer 概念 | btai 對應 | 關係 |
|---------------|-----------|------|
| Workspace FS | Task 中間產物 + R2 | 弱替代候選 — 現行已夠；多層狀態所有權 |
| `exec` Container | VideoProcessor 固定 API | 部分重疊 — btai **不要**開放 shell |
| `exec` isolate | Lane A skill handlers | 能力重疊、產品模型不同 |
| AI SDK tools | Assistant allowlist tools | **哲學衝突**（open exec） |
| CF Artifacts | btai `artifacts` | **命名衝突** — 必須區分 |

---

## Appendix D — Benefit matrix（摘要）

| Use case | Benefit |
|----------|---------|
| MVP Official Crews（現有 12） | **None–Low** |
| document_assembler 強化（pandoc） | **Med（未來，且 Z 門檻後）** |
| video_processor／ffmpeg | **None**（既有路徑更佳） |
| ADR-0013 durable media | **None**（正交；誤用有害） |
| Bounded Assistant／Grill | **None／負** |
| Edit／My Crew 固定 skills | **Low** |
| 未來 Code／shell Worker | **Med–High（Phase 遠）** |
| 運維／Credits 簡化 | **None** |

---

## Watch log

| 日期 | 筆記 |
|------|------|
| 2026-08-07 | Grilled decision locked：**Watch only**；無排程 spike。Computer 仍 PREVIEW ONLY（repo README）。 |

---

## Links

### External

- https://github.com/cloudflare/computer  
- https://github.com/cloudflare/computer/blob/main/packages/computer/README.md  
- https://github.com/cloudflare/computer/blob/main/docs/19_performance.md  
- https://developers.cloudflare.com/changelog/post/2026-08-03-cloudflare-computer/  
- https://blog.cloudflare.com/cloudflare-computer/  
- Related：https://developers.cloudflare.com/sandbox/ 、https://developers.cloudflare.com/workflows/

### Internal

- `CONTEXT.md`  
- `docs/adr/0011-official-markets-staged-publication.md`  
- `docs/adr/0012-official-crew-lifecycle-assistant-eval.md`  
- `docs/adr/0013-durable-generation-workflows.md`  
- `docs/procedures/official-crew-launch-standard.md`  
- `worker/src/crew-lifecycle/`  
- `worker/src/generation/long-media.ts`  
- `worker/src/execute/artifact-bus.ts`  
- `worker/src/skills/handlers/document-assemble.ts`  
- `containers/video-processor/README.md`  
- `wrangler.jsonc`  
- `plan/enhncement/bounded-assistant-evolution/README.md`  
- `plan/enhncement/bounded-assistant-evolution/progress-vertical-slice-2026-08-06.md` §18  
- `plan/enhncement/bounded-assistant-evolution/archive-decision-appendix-2026-08-06.md`（§G ADR-0013）
