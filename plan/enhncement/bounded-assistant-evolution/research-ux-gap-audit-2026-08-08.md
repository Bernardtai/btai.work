# UX Gap Audit — Bounded Assistant × Official Crews（2026-08-08）

> **性質**：Research-only／suggestions only — **不**實作、**不** deploy、**不** commit  
> **範圍**：對齊 `CONTEXT.md`、本目錄 README／progress／checklist／deploy／Computer grilled／archive appendix、ADR-0011／0012／0013、相關 enhancement 計畫與 consumer Chat／Markets 現況  
> **問句**：現行 btai 路徑是否 **solid**？為 **best user experience** 還缺哪些測試／修正？

---

## 1. Verdict（雙軸）

| 軸 | Verdict | 一句話 |
|----|---------|--------|
| **產品路徑／架構取向**（Worker＝邏輯模型、Crew＝workflow、Role-forward、fail-closed Quote、Launch Standard） | **solid** | 與「用戶忘記模型、平台補齊缺口、快＋品質」目標一致；Computer／Adaptive Evolution **不**應打亂此軸 |
| **MVP vertical slice 交付**（P0 契約 + Grill→build-crew CTA→Quote + 12 official + production deploy 2026-08-07） | **solid-with-gaps** | 正確性與上線門檻已過；**最佳體驗**仍有可測可修的縫隙 |
| **Long-term vision**（Adaptive Evolution／durable trajectory／個人化 preference／全媒體 durable／完整 Evolution Control Plane） | **not-yet** | 文件明確 deferred／No-go；不可宣稱已上線 |

**給 Bernard 的短答：**  
路徑本身已 **solid**；**現在上線的垂直切片**是 **solid-with-gaps**（可服務真實用戶，但未達「幾乎每次請求都順、快、品質可預期」）；**長期自動變聰明／個人化**仍是 **not-yet**。

---

## 2. 已屬 production-solid（有證據）

下列可誠實宣稱「契約正確、已上線、有回歸」——**不是**「所有 UX 已打磨完」。

| 區塊 | 證據（摘要） |
|------|----------------|
| Vertical slice P0 | runtime_status、Artifact MIME、Single Worker geo、`NEEDS_REQUOTE`、hard dependency fail-closed、Task Contract Lite／ConfirmationReceipt、authority boundary（message path **不** auto-draft）— README §2；focused vitest 綠 |
| Chat 建 Crew 權威路徑 | 唯一建 Crew＝server `build_crew_cta` → POST `build-crew`（idempotency）；Grill／`choice_id=confirm` **不** elevate `brief.confirmed`；planner unavailable **永不** emit CTA — checklist B3／B4；live 三語 `confirmed:false` |
| Assistant 不扣 Credits | Grill／build-crew／Quote Δ available＝0 — D1／B9 |
| Credits 主帳本 | Start→Capture≤ceiling（live `official.document-intelligence` API+UI Δ−1）；fail→Release（ledger unit）— D3／D4 |
| Role-forward | live leak check；UI 不露 model ID／tokens — D5／CONTEXT |
| Official Crews | lifecycle **12/12** PASS；snow poster **非** scaffold；assistant-official-tools-eval **9/9**（production-path baseline，**非**智力分數）— C1–C6 |
| Production deploy | API `api.btai.work` version `f77439a0-…`；Pages `btai.work` `92954686-…`；health／`mock_ai=false`／無 prod test-session — F6／progress §17 |
| ADR 邊界誠實 | ADR-0011 staged 12；ADR-0012 lifecycle＋eval；ADR-0013 **photo-restyle pilot-only**＋`GENERATION_ORCHESTRATOR` 預設 off — checklist A3 |
| Cloudflare Computer | grilled **Watch only** — 不接 Worker／Crew／Credits／Assistant（與本路徑解耦） |

**刻意未宣稱：** Adaptive Evolution、durable experience／trajectory、adaptive selector／`fast`／`highest_quality`、個人化 memory、ADR-0013 全媒體 durable、第 13 個 official Crew。

---

## 3. 剩餘 UX／測試／修正缺口（優先序）

> 用語偏 **user-facing**。工程細節僅在括號註記。  
> **P0**＝會直接傷信任或「以為做好了但其實會痛」；**P1**＝明顯拉低完成率／滿意度；**P2**＝打磨與長期目標。

### P0 — 先測／先修才敢說「日常好用」

| # | 用戶會感受到什麼 | 建議（僅建議） | 現況依據 |
|---|------------------|----------------|----------|
| P0-1 | **短片／重圖 Crew 跑很久或莫名失敗**，錢被卡住或以為壞了 | 對 `idea-to-video`／`snow-scene`／品牌圖包等做 **付費或 staging live** Start→結果／`NEEDS_REQUOTE`／Release 腳本；明確告知「長任務仍可能 legacy timeout」（ADR-0013 多數仍非 Workflow） | D3 只關 DI（est=1）；`GENERATION_ORCHESTRATOR` off；ADR-0013 pilot-only |
| P0-2 | **「我上傳了掃描 PDF／照片，助理卻沒讀懂」** 卻仍往下走 | 附件 `partial`／`needs_ocr`／`image_content_not_understood` 時：**強制誠實 Grill**＋禁止假裝 ready；Phase E OCR／vision 未開前，文案要寫清限制 | chat-attachment Phase A–D 落地；Phase E blocker |
| P0-3 | **地區不可用**時被換人／重報價，用戶不知道為什麼 Credits 變了 | 統一 Quote 前 remap／deny 文案：「此區改用同等角色」vs「此區暫不可用＋建議」；**禁止**靜默跨模型；Owner 裁決 Official auto-remap vs suggest-only（appendix §F） | geo plan §R7；appendix §F 張力未關 |
| P0-4 | **建 Crew 一鍵下去，不清楚會產出什麼／假設是什麼** | 在 CTA 旁或 Quote 前補 **極短** consumer projection（目標／交付物／限制／假設）— 不必恢復完整 `UnderstandingConfirmationCard`，但要有「我確認過什麼」的可見摘要 | Round-8 生產 Chat **不再渲染**確認卡；safe projection 仍存在於 API |
| P0-5 | **Mux／配樂依賴掛掉**時 Video Voice Enhancer 直接不能報價，體感像整站壞 | hard-mux health **production 可觀測**＋用戶可懂錯誤（「音訊處理暫時不可用」）＋Snow optional defer 誠實標示 | README 建議下一切片；Snow≠hard |

### P1 — 明顯影響「大多數請求」完成體驗

| # | 用戶會感受到什麼 | 建議（僅建議） |
|---|------------------|----------------|
| P1-1 | Chat 做完 **看不到／下不了成品**，要自己鑽 Tasks | CONTEXT 已標 Chat inline preview／download＝**Phase 2**；排最小「結果卡＋開 Task／下載」 |
| P1-2 | **Edit Crew** 選人仍像技術調色盤，或 E2E 不穩 | 關 GAP-27：職級 only UI、My Crew→Quote→Task E2E；與 Assistant 建出的 My Crew 體驗一致 |
| P1-3 | Official 匹配 **漏掉社群／QA Brief／品牌／插圖 PDF** 等常見意圖 | tools eval 現 **9 cases** 覆蓋 8 crews＋`no_match`；補 `social-post-pack`／`qa-polished-brief-pack`／`brand-visual-draft`／`structured-illustrated-pdf` 的 unpaid＋少量 live 路徑 |
| P1-4 | Grill 轉太多圈／或太快 CTA，體感不穩 | 度量 `grill_turns_to_confirm`（appendix §E）；三語真實用戶腳本：夠清楚 0 題 vs 模糊多題；planner unavailable 路徑已正確不發 CTA，需 **UI 可恢復** |
| P1-5 | Task 多步驟 **進度黑盒**（作家→設計師→組裝） | GAP-11：步驟文案＋checkpoint 誠實狀態（NEEDS_REQUOTE 已有 checkpoint 數，成功路徑也要對齊） |
| P1-6 | **暫定 Credits 標價**與真實成本脫節 →「怎麼這麼貴／便宜」 | GAP-28／rate card provisional：上線前 2× 重算；Wallet／Quote 文案對齊單位批次 |
| P1-7 | 無即時更新，**切走再回來才變** | 接受無 WebSocket；強化 focus refresh 提示與「正在製作」空態，避免以為卡死 |
| P1-8 | 訂閱入口半套／關 flag，變現路徑斷裂 | GAP-33 為產品／營收 UX，**非**本 vertical slice 阻擋，但影響「可付費長期使用」體驗 |

### P2 — 打磨與長期（勿與 MVP 切片混稱）

| # | 主題 | 建議 |
|---|------|------|
| P2-1 | Adaptive Evolution／selector（`fast`／`highest_quality`／cost-first） | **維持 deferred**；先有 paired evidence 與 metrics，再談 promotion |
| P2-2 | Durable trajectory／experience bus | 現 in-memory only；**禁止**同時宣稱 durable 又允許靜默遺失 |
| P2-3 | 個人化 preference memory | **未上線**；勿假記憶影響 Grill |
| P2-4 | ADR-0013 擴到更多 long media | 每 crew 完整 per-stage pilot 後再擴 `DURABLE_GENERATION_CREW_IDS` |
| P2-5 | Capability gap（XLSX／PPTX 產出、TTS、長片、多鏡頭） | 誠實 Grill／建議官方替代；**禁止**靜默降級；不發明第 13 id |
| P2-6 | Computer／Sandbox | 維持 Watch only；文件工具鏈先 Lane A skill |
| P2-7 | Admin／catalog 營運 UX | 影響上架速度，不直接等於 consumer 首屏體驗 |
| P2-8 | full repo tsc／全 vitest／無 GH Actions | 工程衛生；不直接等於用戶可見 bug，但提高回歸風險 |

---

## 4. Human／ops leftovers ≠ Product UX gaps

下列 **仍 open**，但屬 **人為／營運／法務**，**不**應與「Chat 好不好用」混為同一張工程票（progress §18／deploy plan）：

| 項目 | 說明 |
|------|------|
| **`admin.btai.work` DNS** | Admin secrets 已 put；DNS 未解析 → 營運台進不去；**不**阻塞已上線 consumer Studio |
| **正式 ToS／Privacy** | 無正文可接；**不發明**假條款；法務審定後再上頁 |
| **GAP-05 secrets 輪換** | CONTEXT Q12 accepted risk；時機由 ops 決定 |
| **Google OAuth redirect 人工確認** | Console 與 production var／secret 對齊 |

**產品 UX gaps**＝§3 的 P0–P2。  
**Ops leftovers**＝本節。兩者可並行，但驗收標準不同。

---

## 5. 對齊 Bernard 目標（映射）

| Bernard 目標 | 現行路徑怎麼對 | 缺口（體驗層） |
|--------------|----------------|----------------|
| **用戶忘記模型** | Role-forward；永不露 model ID；Planner／binding 後端 | Geo remap／失敗原因若寫太技術，仍會「感覺在碰模型」 |
| **Workers＝models**（每位單一邏輯模型） | Roster／id 契約；runtime_ready∧geo∧circuit | 用戶只見職級；背後 health／geo 不可見時需友好降級文案 |
| **Crew＝workflow** | Official Launch Standard＋My Crew steps＋Artifact handoff | Edit Crew UI／Assistant 自建 Crew 的可讀步驟敘事仍可加強 |
| **填補缺失部分** | Grill→plan→capability gap 明示；禁止靜默降級／付費 silent recovery | OCR／長片／部分格式仍 gap；需「缺什麼、能改什麼」引導 |
| **快＋品質** | Assistant 平台成本、document_proposal budget、paired eval 骨架、12 crew samples | Adaptive／preference **deferred**；長媒體非 durable → **慢與假失敗**風險；品質靠 Launch Standard＋人工 rubric，非自動進化 |

**結論：** 目標與架構 **對齊且 solid**；「快＋品質」在 **文件／短任務** 路徑較可信，在 **長媒體／附件理解／跨區** 仍屬 solid-with-gaps。

---

## 6. Official Crews vs「大多數用戶請求」

**已覆蓋（Markets executable＝12，類型面）：**

- 文件：提案 DOCX、插圖 PDF、Document Intelligence、Honest Knowledge Brief  
- 圖：品牌視覺、照片重風格、壁紙 outpaint  
- 影：Idea-to-Video、雪景短片、Video Voice Enhancer（mux）  
- 社群／品管：social-post-pack、qa-polished-brief-pack  

**仍易「落空」的請求類型（誠實）：**

| 用戶常說 | 現況 | UX 建議 |
|----------|------|---------|
| 掃描件／手寫／圖裡文字 | 無 OCR（Phase E） | Grill 明示；建議重傳 born-digital |
| 長片／多鏡頭／旁白保證 | Official 刻意不承諾 | 能力邊界文案＋建議短概念片 |
| Excel／簡報為主產出 | assembler 有條件；非主力 official | capability gap＋建議 DOCX／PDF |
| 即時搜網／保證事實 | research-brief **誠實**非 live search | 禁止過度承諾（eval 已 forbid） |
| 任意 3D／遊戲引擎等 | `no_match`→應走 build My Crew 或拒絕 | CTA／拒絕文案要清楚，勿假匹配 |
| research-pool／未上架 | `executable:false` 不可 Quote | Markets 不露出；Assistant 勿暗示有 |

**Eval 覆蓋注意：** 9/9 ≠ 12/12 intent；缺社群／QA／品牌／插圖 PDF 的 deterministic case → **匹配回歸有洞**（P1-3）。

---

## 7. Chat UX 現況速覽（契約已 solid／體驗仍有縫）

| 元件 | 契約狀態 | UX 剩餘問題 |
|------|----------|-------------|
| **Grill** | 釐清 only；不建 Crew 權威 | 題數／推薦品質；三語文案；unavailable 恢復 |
| **build-crew CTA** | 唯一建 Crew；idempotent | 缺可見「將建立什麼」摘要（P0-4）；mobile ≥44px 已修 |
| **Quote** | 不扣款；geo／dependency fail-closed | remap 透明度；provisional 標價 |
| **NEEDS_REQUOTE** | Chat＋Task 三語；無 silent retry／swap | live 重媒體路徑實證仍少；成功多步進度敘事 |
| **Role-forward** | 不洩 model | Edit Crew／錯誤碼文案需持續守門（GAP-07／27） |

---

## 8. 建議的下一批「最小驗證」（仍不實作）

1. **P0 媒體 smoke：** 各選 1 條 idea-to-video／snow／photo-restyle（flag off legacy）→ 記錄時延、失敗碼、Credits、用戶可見文案。  
2. **P0 附件 honesty：** 掃描 PDF＋純圖各 1 → 確認不會偽「已理解」就發 CTA。  
3. **P0 geo 文案：** HK／unknown 與一筆 deny 區（若可）→ remap 或 suggest 是否人話。  
4. **P1 eval 補洞：** 4 個未蓋 official 的 unpaid cases。  
5. **P1 Chat 結果卡：** 設計-only 線框（preview／download Phase 2）。  
6. **Ops 並行：** DNS／OAuth／ToS／GAP-05 — 不阻塞上述 UX 測試設計。

**明確不要做（本審計同意既有 No-go）：** Adaptive selector、durable trajectory 宣稱、擴 ADR-0013 無 pilot、接 Cloudflare Computer、發明第 13 official id。

---

## 9. 總結句

- **Approach：solid。**  
- **MVP vertical slice：solid-with-gaps** — 正確性與 production gate 已過；最佳體驗取決於 P0 媒體／附件／geo 誠實與 P1 結果可見性／Edit Crew／eval 補洞。  
- **Long-term Adaptive／個人化：not-yet。**  
- **Human ops leftovers** 與 **product UX gaps** 請分開追蹤。

---

## 參考（本審計讀過）

- `CONTEXT.md`、`AGENTS.md`  
- `plan/enhncement/bounded-assistant-evolution/`：README、progress、production checklist、deploy plan、Computer research、archive appendix  
- ADR-0011／0012／0013  
- `plan/enhncement/chat-attachment-understanding/README.md`、`plan/enhncement/geo-aware-assistant/`（含 §13）  
- `plan/mvp-spec-gaps.md`（GAP-05／27／28／33 等）  
- `worker/src/assistant-eval/cases.ts`（9 cases／8 crews＋no_match）
