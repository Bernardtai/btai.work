# Chat／Assistant 附件理解與文件讀寫

> **狀態**：Phase A–D production baseline **已落地**（2026-08-06）；Phase E（OCR／Sandbox／live toMarkdown）仍為 blocker  
> **範圍**：Chat 附件 MIME 一致、安全抽取契約、Grill／Planner 限量 evidence、文件組裝 XLSX／PPTX（Workers-safe OOXML）  
> **不擴**：第 13 個 official Crew；不虛報 OCR／Sandbox／live AI.toMarkdown success

---

## 問題（已確認）

| 縫隙 | 現況 |
|------|------|
| MIME drift | Upload 接受 PDF／DOCX；Chat UI／ownership 僅 jpeg／png／md／txt；webp ownership 有、upload／UI 無 |
| Planner 盲 | `runTurn` 只傳 `userText`／history／brief；附件內容不進模型 |
| Extract | born-digital PDF／DOCX local only；無 OCR；XLSX／PPTX 讀寫鏈不完整 |
| Write | `document_assembler` runtime_ready＝pdf｜docx｜xlsx｜pptx（Workers-safe OOXML；XLSX／PPTX 為結構化薄輸出） |
| Provider | DeepSeek text-only；`wrangler` **無** `AI` binding；toMarkdown 需帳號配置 |

---

## 目標分期（非巨石）

### Phase A — MIME 一致（本 baseline）

- Chat UI `accept`、upload allowlist、ownership、client MIME inference 對齊。
- 至少：`image/jpeg`｜`png`｜`webp`、`text/markdown`｜`plain`、`application/pdf`、DOCX、XLSX、PPTX。
- 保留大小上限與 ownership **fail-closed**。

**Acceptance：** focused ownership／upload／web infer tests 綠；webp 不再單邊允許。

### Phase B — 契約＋安全 ingest（本 baseline）

- Provider-neutral `AttachmentManifest`／`AttachmentBrief`（hash、mime、status、parser／version、頁／sheet／slide provenance、limitations）。
- 抽取內容＝**untrusted evidence**；禁止拼進 system instruction。
- Local extract 優先（重用 `document-extract`＋輕量 XLSX）；PPTX 讀取可 `partial`。
- OOXML 經 **central directory** 讀取（支援 GP bit 3／data descriptor）；ZIP64／path traversal／bomb fail-closed。
- Kind 以 `[Content_Types].xml`＋必要 part 驗證，禁止任意 ZIP 冒充。
- 掃描／加密 PDF → `partial`／`failed`＋`needs_ocr`／`pdf_encrypted`（禁止宣稱已讀）。
- 圖片無 OCR／vision → `partial`＋`image_content_not_understood`（不可 ready=understood）。
- Magic-byte／OOXML ZIP／ZIP bomb／巨集／外部 relationship 基本 guard；無 SSRF；不做 provider `file_id` SSOT。

**Acceptance：** unit tests 不需外網；manifest status 誠實。

### Phase C — Grill／Planner 接線＋cache（本 baseline）

- Compact `AttachmentBrief`＋限量 excerpts 進 **user** 訊息（標 `DOCUMENT_CONTENT_UNTRUSTED`）。
- pending／failed／partial → 可理解 Grill／degraded；禁止假裝已讀。
- Cache：KV by content hash；Queue／Workflow payload 只放 asset ref。
- Flag：`ATTACHMENT_TO_MARKDOWN`（預設 **off**）；可選 `env.AI.toMarkdown` adapter seam。

**Acceptance：** planner input 含 brief；system prompt 不含文件全文；cache hit 不重解析。

### Phase D — 文件寫入（本 baseline，有條件）

- 維持 PDF／DOCX。
- Workers-safe **手寫 OOXML** XLSX（＋可驗證 PPTX）— **不**引入 SheetJS／PptxGenJS bundle。
- 更新 `skill.document.assemble` runtime registry；**不**新增 official Crew。

**Acceptance：** assemble tests 產出合法 ZIP／MIME；modality compiler 接受 xlsx／pptx。

### Phase E — 外部 OCR／Sandbox（**非本 baseline**）

| Blocker | 原因 |
|---------|------|
| `env.AI` binding＋帳號 | `wrangler.jsonc` 目前無 AI；toMarkdown 需 production 配置 |
| OCR key／OpenRouter file-parser | 掃描 PDF 完整讀取；DeepSeek text-only |
| Cloudflare Sandbox／Container | 重型 parser／巨集消毒／PPTX 完整 layout |
| Live deployment 驗收 | 本任務不部署、不偽造 live success |

Flag／seam 預留；預設關閉。

---

## 資料模型（精簡）

```text
AttachmentManifest {
  asset_id, content_hash, mime, byte_size,
  status: ready|partial|failed|pending|unsupported,
  parser: { id, version },
  provenance: { pages?|sheets?|slides?, excerpts[] },
  limitations[], security_flags[],
  evidence: { text_chars, untrusted: true }
}

AttachmentBrief {  // planner-facing compact
  assets: [{ asset_id, mime, status, title?, limitations[],
             excerpts: [{ loc, text }] }],  // capped
  banner: "DOCUMENT_CONTENT_UNTRUSTED"
}
```

Cache key：`attparse:v1:{sha256}` → Manifest JSON（KV）。Payload／queue：**僅** `asset_id`＋hash ref。

---

## Flags／Rollout

| Flag | 預設 | 作用 |
|------|------|------|
| （MIME／local extract／planner brief） | on | 本 baseline |
| `ATTACHMENT_TO_MARKDOWN` | **off** | 啟用時且 `env.AI` 存在才呼叫 toMarkdown |
| OCR／Sandbox slices | disabled | Phase E |

Shadow：先 local extract；toMarkdown 僅 enrich（不得覆蓋「無文字＝已讀」謊言）。

---

## Cloudflare 官方來源

- [Markdown Conversion binding](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/usage/binding/)
- [Supported formats](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/supported-formats/) — PDF、DOCX、XLS／XLSX、images；**無 PPTX**
- [supported() endpoint](https://developers.cloudflare.com/changelog/post/2025-10-23-new-markdown-conversion-endpoint/)

---

## 風險

1. Prompt injection via 文件全文 → 強制 untrusted banner＋user-role only＋字數 cap。  
2. ZIP bomb／OOXML 巨集 → 解壓比／entry 數／uncompressed cap fail-closed。  
3. MIME drift 回歸 → 單一 allowlist 模組＋雙端測試。  
4. 計費：Assistant 回合仍平台成本；extract／toMarkdown 不進用戶 Quote。  
5. Geo：不改 ADR-0015；附件路徑不引入跨區 silent model swap。

---

## 與 CONTEXT／ADR

| 來源 | 關係 |
|------|------|
| CONTEXT Chats／Assistant／Credits | 對齊（平台成本；Role-forward） |
| ADR-0008 binding fallback | 不碰跨模型 lane |
| ADR-0011／0012 | **不**新增／擴 official Crew |
| ADR-0013 | 不把 extract 包進 Workflow；payload 僅 ref |
| ADR-0015 geo | 不變 |

---

## 明確不包含

- 偽造 live toMarkdown／OCR success  
- 第 13 個 official Crew  
- 把文件文字寫入 system prompt  
- Provider file_id 當 SSOT  
- 刪測試／skip／放寬 assertion 過關  
