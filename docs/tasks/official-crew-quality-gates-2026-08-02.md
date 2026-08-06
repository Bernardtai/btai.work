# 官方 Crew 品質閘門（2026-08-02）

> **審核對象**：Editable Business Proposal · Snow Scene Short · Idea-to-Video 5s Concept  
> **方法**：repo 證據 + 第一方文件；自動檢查定義 + 人工 rubric；**不**因 prompt 寫「preserve face」而判 PASS  
> **存取日**：2026-08-02  
> **關聯**：`docs/research/official-crew-market-2026-08-02.md`

---

## 0. 總表（Verdict）

| Crew | Verdict | 最關鍵缺口 |
|------|---------|------------|
| **Editable Business Proposal** | **CONDITIONAL** | 無 official crew id；DOCX **無表格**；跨 Word／LO／GDocs smoke 未跑；catalog 文案與 runtime 不一致 |
| **Snow Scene Short** | **CONDITIONAL** | **`video_processor` 非 `runtime_ready`** → BGM mux 生產路徑未就緒；face lock **不可宣稱**；樣本僅 2/10 v5 |
| **Idea-to-Video 5s Concept** | **CONDITIONAL**（偏 C gate） | 無官方 recipe／storyboard schema；若要求 BGM 則同 video_processor blocker；不得退化成純 T2V |

**全域最重要 blocker**：`video_processor.utility.local` 可 `executable` 但 **`runtime_ready !== true`**（Workers ffmpeg.wasm M2 **FAIL**；需 Container／HTTP ffmpeg）。雪景成品 BGM 與任何 mux 依賴短片皆受阻。

**本輪證據**：Vitest 21 PASS（document-formats／runtime-conformance／worker-context／resolve-worker-ref）；**未**跑付費 live AI。

---

## 1. 共用發布 Gate Checklist

每 Crew 上架 Markets／對外宣稱「可執行」前，下列 **全部** 勾選或明示 defer：

### 1.1 Runtime readiness

- [ ] 每個對外 step 的 Worker：`active ∧ runtime_ready ∧ published ∧ ¬draft ∧ ¬circuit-open`
- [ ] Local tool：handler `runtime_status=ready`（非 `needs_container`）於 **目標環境**（prod bind）
- [ ] Provider binding（Runware／OpenRouter）健康；失敗路徑有用戶可見 recovery（非靜默付費重試）

### 1.2 Catalog publish

- [ ] Admin Catalog **draft→publish** 含 crew id、steps、`output_artifact_type`、三語 title
- [ ] Quote 使用 R-card；**不以**硬編碼 legacy Credits 為真相（ADR-0004／0008）
- [ ] Worker／crew **description 與能力一致**（例：不可寫「docx 未 ready」卻 io_contract 已含 DOCX）

### 1.3 Quote ceiling

- [ ] `max_units × rate` 可計算；插圖張數／秒數有硬天花板
- [ ] Reserve≤ceiling；Capture 按單位批次（不 ceil 未滿批次）
- [ ] 失敗 Release 路徑有 mock／整合測試

### 1.4 Mock E2E

- [ ] 隔離 `MOCK_AI_PROVIDERS` + `SCRIPTED_PLANNER`（勿污染 daily）
- [ ] Artifact **非** placeholder 藍圖／空 PDF（依既有 assistant 品質契約）
- [ ] Handoff：`reads[]`／`writes[]` 順序正確

### 1.5 Live sample（**需事先批准成本**）

- [ ] 書面批准：預估 USD／Credits、樣本數、誰付錢
- [ ] 樣本存檔路徑 + seed／prompt **摘要**（不複製 proprietary 全文到公開行銷）
- [ ] Live 與 mock 結果分層記錄（不得把 mock 當 live PASS）

### 1.6 安全／權利

- [ ] 用戶上傳同意／ToS；人像／第三人／未成年政策
- [ ] 不收集／不依賴高風險 biometric production API
- [ ] 平台 BGM／模板資產授權清楚（雪景 `music.mp3` provenance）

### 1.7 三語 marketing honesty（en／zh-TW／zh-CN）

- [ ] 能力＝實際 gate 通過項；失敗項不寫進 slogan
- [ ] 禁用：face lock、live web search（無工具時）、PDF＝editable、純 T2V 冒充 idea-to-video

### 1.8 Sample provenance

- [ ] 輸入／輸出哈希或 R2 key；模型 logical id **僅後台**（用戶 UI 永不暴露 model ID）
- [ ] Prototype 日期與 production 差異列表（例：v5 無 mux）

### 1.9 Rollback

- [ ] Catalog 可退回上一 publish 版本
- [ ] Feature flag 或 `executable: false` 緊急下架
- [ ] 進行中 Task：Release 規則文件化

---

## 2. Snow Scene Short — 品質與可工作性

### 2.1 產品定義（驗收真相）

| 項 | 要求 | 證據狀態 |
|----|------|----------|
| 解析度 | 480p（catalog default；Runware 亦支援 720p） | Catalog `config_defaults.resolution=480p`；[Runware docs](https://runware.ai/docs/models/bytedance-seedance-2-0-fast) `480p`\|`720p` |
| 時長 | 約 5s（API duration default 5，min 4 max 15） | Catalog `duration_seconds: 5`；prototype 實測 ~4s → **可接受區間 4–6s** |
| First／last frame | Seedance `frameImages` first=原圖、last=end-scene | Runware 官方支援；prototype PSNR 門檻；**≠ face lock** |
| 動態雪 | 飄落／深度變化；非靜態 overlay | 人工 rubric（自動難） |
| 人物／環境 | 有人→肢體反應；無人→環境動態 | 人工 rubric |
| BGM | 靜音 I2V + `platform/snow/music.mp3` mux | ADR-0007；**video_processor 未 ready** |
| Face lock | **官方文件未保證** | Prompt「Do not change identity」=意圖 **≠** SLA → **不可 PASS** |

### 2.2 低成本自動檢查（無／低 AI 費用）

| ID | 檢查 | Pass |
|----|------|------|
| S-A1 | 輸出 MIME `video/mp4`；檔頭含 `ftyp` | 是 |
| S-A2 | ffprobe：`duration ∈ [4.0, 6.0]` | 是 |
| S-A3 | ffprobe：高度≤480p 路徑或標記為 480p preset | 是（依產品鎖定） |
| S-A4 | 音軌：mux 路徑必須 **有** audio；silent-only beta 必須 **無** 模型胡亂音軌 | 依發布宣告二選一 |
| S-A5 | 若宣稱 BGM：音訊指紋或時長對齊 `music.mp3` trim | 是 |
| S-A6 | First-frame 抽幀 vs 原圖 PSNR ≥15（prototype） | 是 |
| S-A7 | Last-frame vs end-scene PSNR ≥12 | 是 |
| S-A8 | `video_processor` 呼叫結果 ≠ `needs_container`（prod） | **目前 FAIL** |

### 2.3 人工 rubric（1–5；發布建議平均 ≥4，無 1）

| 維度 | 5 | 3 | 1（自動 fail 發布） |
|------|---|---|---------------------|
| 雪動態 | 明顯位移／遠近層次 | 弱但可見 | 靜態貼圖／無雪 |
| 人物／環境 | 反應或環境動合理 | 微動 | 完全死圖 |
| 身份穩定性（**觀察項，非保證**） | 觀感可接受 | 輕微漂移 | 換臉／恐怖畸變 → **拒收該樣本**，仍不宣稱 lock |
| 氛圍／偽影 | 電影感、少閃爍 | 可接受 | 嚴重扭曲／NSFW |
| 音訊體驗 | BGM 合適、無模型原聲殘留 | 略突兀 | 錯誤音軌／爆音 |

### 2.4 安全：禁止上生產的依賴

- **不**建議加入高風險 biometric／人臉鎖定 production dependency。  
- **Mask-based strict identity version** → **follow-up only**（研究／實驗軌道），不阻擋「氛圍短片」誠實發布。  
- 行銷三語禁用：face lock、保證同一張臉、官方鎖定身份。

### 2.5 證據 vs 缺口

| 已有 | 缺口 |
|------|------|
| Prototype v5 GO（2026-07-25）；2/2 樣本 PSNR pass | 其餘 8 張未完整 v5 |
| `animator.mid` `runtime_ready: true`；Runware frameImages 第一方文件 | Prod BGM：video_processor + BGM seed + Container |
| ADR-0007 決策清楚 | v5 未執行 mux；M2 gate FAIL |
| `official.snow-scene-short` `executable: true` | 完整 E2E「上傳→下載有聲片」live 未在本輪證明 |
| role_prompt 要求 preserve identity | **不能**當 face-lock 證據 |

### 2.6 Snow 發布 Gate 狀態

| Gate | 狀態 |
|------|------|
| Runtime（I2V） | **PASS（條件）** — animator ready |
| Runtime（BGM） | **FAIL** — video_processor |
| Catalog | **PARTIAL** — crew 存在；定價 note 正確方向 |
| Quote ceiling | **PARTIAL** — R-card 設計有；需環境驗證 |
| Mock E2E | **PARTIAL** — 有 I2V／mux mock 單元；完整官方路徑需再鎖 |
| Live sample | **NOT RUN**（本輪；需批准） |
| 安全／權利 | **CONDITIONAL** — 政策文案待鎖；無 biometric |
| 三語 honesty | **FAIL until** 去掉任何 face-lock 暗示；BGM 狀態誠實 |
| Provenance | **PARTIAL** — `design/snow/` 10 JPG + music |
| Rollback | **未知／需 Admin 流程確認** |

**Snow verdict: CONDITIONAL** — 可對內稱「I2V 視覺路徑接近」；**不可**對外稱完整有聲官方體驗直至 BGM gate PASS；**不可**稱 face lock。

---

## 3. Editable Business Proposal — 品質與可工作性

### 3.1 定義：什麼叫「真正 editable」

| 是 | 否 |
|----|----|
| DOCX = OOXML ZIP；`word/document.xml` 內可選中編輯的文字 runs | PDF 當「可編輯源」 |
| 段落樣式（Title／Heading／正文）在編輯器中可改 | 僅光柵化整頁圖 |
| 表格為 `w:tbl` 原生（**目標**；現況未實作） | Markdown 表格轉成無法編的圖 |
| 圖片為 embedded media part，可替換／移動 | 掃描件 PDF |

**主輸出**：`application/vnd.openxmlformats-officedocument.wordprocessingml.document`  
**Reference**：`application/pdf`（定稿預覽，非 source of truth）

### 3.2 現況 runtime（2026-08-02）

| 能力 | 狀態 |
|------|------|
| `skill.document.assemble` `output_format=docx` | `runtime_ready: true`；單元測試：PK + Content_Types + document.xml + media |
| 文字／H1–H3／清單／JPEG|PNG | **有** |
| `w:tbl` 表格 | **無**（parser／emitter 皆無） |
| 完整 `word/styles.xml` | **無**（依賴編輯器內建樣式名） |
| Catalog `document_assembler` description「docx 尚非 runtime_ready」 | **過時／矛盾**（io_contract 已含 DOCX） |
| Official crew「Editable Business Proposal」 | **不存在**（僅有 PDF studio） |

### 3.3 自動檢查

| ID | 檢查 | Pass |
|----|------|------|
| P-A1 | 檔頭 `PK`；含 `[Content_Types].xml`、`word/document.xml` | 是 |
| P-A2 | MIME = DOCX OOXML | 是 |
| P-A3 | `document.xml` 含用戶關鍵句（抽樣 escape 後） | 是 |
| P-A4 | 若 embed：`word/media/` 存在 | 是 |
| P-A5 | 宣稱表格時：存在 `w:tbl` | **現無法 PASS** |
| P-A6 | PDF reference：`%PDF` + 可選 DCTDecode／FlateDecode 圖 | 是（既有 PDF 路徑） |
| P-A7 | Assembler 不改寫：preserve 模式 char／hash 契約（沿用 PDF prototype 精神） | 需 crew 級測試 |

### 3.4 內容／視覺／結構／跨應用 Smoke Gate

**內容（人工 + 字串）**

- 標題、3–6 節、語言與用戶一致  
- 無模型元註解洩漏（「作為 AI…」）  
- 報價／數字不胡謅（QA 或用戶確認）

**視覺**

- 插圖：flat／limited palette；圖內無亂碼文字（designer brief）  
- DOCX 內圖可顯示；PDF reference 版式可讀

**結構**

- Heading 層級可導航  
- 清單可繼續編輯  
- （目標）報價表為原生表

**跨應用 smoke（發布前至少 1 次／每應用）**

| 應用 | 打開 | 改一字存檔 | 圖仍在 | 樣式不崩 |
|------|------|------------|--------|----------|
| Microsoft Word | ☐ | ☐ | ☐ | ☐ |
| LibreOffice Writer | ☐ | ☐ | ☐ | ☐ |
| Google Docs（上傳） | ☐ | ☐ | ☐ | ☐ |

未跑完三格 → **不可**對外宣稱「全相容 editable」。

### 3.5 證據 vs 缺口

| 已有 | 缺口 |
|------|------|
| DOCX handler + Vitest | 表格、styles.xml、編號定義完整化 |
| writer／designer／assembler ready | 無 proposal official crew／Markets 文案 |
| PDF illustrated 路徑成熟 | DOCX+PDF 雙輸出 Task 契約 |
| ADR-0006 多 step 證明 | 「Editable」命名與 PDF studio 差異教育 |

### 3.6 Proposal 發布 Gate 狀態

| Gate | 狀態 |
|------|------|
| Runtime | **CONDITIONAL PASS** — DOCX bytes ready；表格未就緒則縮小宣稱 |
| Catalog | **FAIL** — 無 crew；assembler 文案矛盾 |
| Quote ceiling | **NOT SET** for this crew |
| Mock E2E | **PARTIAL** — skill 級有；crew 級無 |
| Live sample | **NOT RUN** |
| 安全 | **OK 方向** — 無 biometric |
| 三語 honesty | **CONDITIONAL** — 可說「可編輯 DOCX（段落／圖）」；不可說「完整提案表／全樣式引擎」直至表格 gate |
| Provenance | N/A until samples |
| Rollback | N/A until published |

**Proposal verdict: CONDITIONAL**

---

## 4. Idea-to-Video 5s Concept — 品質與可工作性

### 4.1 產品定義（非純 T2V）

```
文字 idea
  → brief + shot plan（結構化）
  → style frame（T2I）
  → I2V ≤5s 480p（frameImages 約束）
  →（可選）mute + BGM via video_processor
```

**Fail 條件**：官方路徑若變成「只呼叫 `video_generator`／純 T2V」→ **產品定義 FAIL**（即使出片）。

### 4.2 Storyboard schema（建議契約 v0）

```json
{
  "schema_version": "idea-to-video-shotplan/v0",
  "idea": "string",
  "locale": "en|zh-TW|zh-CN",
  "duration_seconds": 5,
  "resolution": "480p",
  "style": {
    "keywords": ["string"],
    "negative": ["string"]
  },
  "shots": [
    {
      "id": "s1",
      "beat": "string",
      "camera": "string",
      "subject": "string",
      "motion": "string",
      "continuity_notes": "string"
    }
  ],
  "motion_prompt": "string",
  "first_frame_source": "style_frame",
  "last_frame_policy": "none|generated_end|user_upload"
}
```

Gate：JSON schema 驗證；`shots.length ≥ 1`；`motion_prompt` 非空；禁止含 model ID。

### 4.3 Motion prompt／continuity／技術 MP4

| 層 | Pass |
|----|------|
| Motion prompt | 對齊 shot plan；含鏡頭／主體／動作；無 NSFW |
| Continuity | 人工：首幀與 style frame 主體／色調一致；無跳切感（單鏡頭 5s） |
| Technical | MP4 ftyp；duration 4–6s；480p；若無 BGM 宣告則允許無音軌 |

### 4.4 自動檢查

| ID | 檢查 | Pass |
|----|------|------|
| I-A1 | 中間 artifact：valid shotplan JSON | 需實作 |
| I-A2 | style frame：PNG／JPEG 非 mock 藍圖 | mock／live 分層 |
| I-A3 | 最終 MP4 technical gate（同 S-A1–A3） | 是 |
| I-A4 | Crew steps ≥3 且含 designer + animator | 需 recipe |
| I-A5 | 未選用非 ready `video_generator` 當唯一生成步 | 政策 |
| I-A6 | BGM 可選；若開 → video_processor ready | **現 blocker** |

### 4.5 人工 rubric

| 維度 | 關注 |
|------|------|
| Idea fidelity | 短片是否「看得出原 idea」 |
| Style coherence | 畫風與 brief 一致 |
| Motion quality | 自然微動 vs 抖動／變形 |
| Continuity | 首幀錨點是否守住 |
| Honesty | 是否像「概念驗證」而非「完整廣告片」 |

### 4.6 證據 vs 缺口

| 已有 | 缺口 |
|------|------|
| writer／designer／animator Day-1 ready | 無 `official.idea-to-video*` |
| Runware I2V + frameImages 第一方 | Storyboard schema 未進 validate／seed |
| Planner 已區分 wallpaper≠animator、I2V 路徑 | 官方 Markets 一鍵 recipe |
| video_generator **非** runtime_ready（正確地不該當 Day-1 依賴） | 若文案暗示 T2V 會誤導 |
| video_processor 未 ready | 有聲概念片 |

### 4.7 Idea-to-Video 發布 Gate 狀態

| Gate | 狀態 |
|------|------|
| Runtime（silent I2V chain） | **CONDITIONAL** — 組件 ready；未組 crew |
| Runtime（BGM） | **FAIL** if required |
| Catalog | **FAIL** — 未 publish |
| Quote ceiling | **NOT SET** |
| Mock E2E | **FAIL** — 無專用 fixture |
| Live sample | **NOT RUN** |
| 安全 | **CONDITIONAL** — 同雪景人像政策；無 face lock |
| 三語 honesty | **必須**寫「style frame → I2V」；禁「純文字直出電影」 |
| Provenance | N/A |
| Rollback | N/A |

**Idea-to-Video verdict: CONDITIONAL**（距離 Markets 比 Snow／PDF 更遠；屬 Stage C）

---

## 5. 對照：三 Crew × 共用 Gate 矩陣

| Gate | Proposal | Snow | Idea-to-Video |
|------|----------|------|---------------|
| Runtime readiness | Cond（DOCX−tables） | Cond（BGM FAIL） | Cond（無 recipe；BGM FAIL if needed） |
| Catalog publish | FAIL | PARTIAL | FAIL |
| Quote ceiling | 缺 | PARTIAL | 缺 |
| Mock E2E | PARTIAL | PARTIAL | FAIL |
| Live sample | 未跑 | 未跑（本輪） | 未跑 |
| 安全／權利 | Cond | Cond（no face-lock claim） | Cond |
| 三語 honesty | Cond | Cond／Fail if overclaim | Cond |
| Sample provenance | 缺 | PARTIAL | 缺 |
| Rollback | 缺 | 需確認 | 缺 |
| **Verdict** | **CONDITIONAL** | **CONDITIONAL** | **CONDITIONAL** |

無一者本輪評為無條件 **PASS**。無一者評為硬性 **FAIL**（組件方向正確；屬「未就緒／條件發布」而非錯誤產品）。

若強制二值：Idea-to-Video 在「必須有官方可點 Execute」標準下最接近 **FAIL-to-publish**；Snow 在「必須有 BGM 成品」標準下 **FAIL**；Proposal 在「必須有表格提案」標準下 **FAIL**，在「段落級 DOCX」標準下可 Cond-PASS。

---

## 6. 建議下一動作（僅文件建議；本輪不改碼）

1. **P0**：Production bind `video_processor` + `assets:seed` BGM；重跑雪景有聲 smoke（批准成本後）。  
2. **P0**：修正 catalog `document_assembler` 文案；Proposal crew draft：DOCX primary + PDF reference；表格列迭代。  
3. **P1**：Idea-to-Video shotplan schema + mock E2E + official draft（silent）。  
4. **P1**：三語文案審查：刪 face lock／editable-PDF／live-search／純 T2V。  
5. **P2**：Mask-based identity → 獨立研究，不進官方依賴。

---

## 7. 來源索引

| 類型 | 路徑／URL |
|------|-----------|
| 產品真相 | `CONTEXT.md` |
| Catalog | `plan/worker-catalog.json` |
| 雪景 prototype | `plan/prototype-snow-scene.md` |
| PDF prototype | `plan/prototype-pdf-crew.md` |
| ADR | `docs/adr/0006-mvp-second-crew-structured-pdf.md`、`docs/adr/0007-snow-scene-audio-postprocess.md` |
| Skill readiness | `worker/src/skills/runtime-capabilities.ts` |
| DOCX | `worker/src/skills/handlers/docx-from-markdown.ts`、`document-formats.test.ts` |
| M2 mux | `worker/src/media/m2-gate.md` |
| Planner allowlist | `worker/src/planner/worker-context.test.ts` |
| Runware Seedance 2.0 Fast | https://runware.ai/docs/models/bytedance-seedance-2-0-fast |
| 市場 scorecard | `docs/research/official-crew-market-2026-08-02.md` |
