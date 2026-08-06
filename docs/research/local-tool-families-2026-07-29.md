# Local tool product families（2026-07-29）

> Seed：`plan/worker-catalog.json` · version **`2026-07-29-local-tool-families-v1`**

## 決策

退役 catch-all `*.utility.utility-local`，改為三個產品族本地工具（`worker_kind: local_tool`，無 AI `logical_model_id`）。

| Worker id | 顯示名 | Route | Flat Credits／job | Config |
|-----------|--------|-------|-------------------|--------|
| `document_assembler.utility.local` | 文件組裝員 | `tool.document_assembler` | **10** | `output_format`: pdf\|docx\|pptx\|xlsx |
| `image_converter.utility.local` | 圖片轉檔員 | `tool.image_converter` | **2** | `output_format` + optional max w/h |
| `video_processor.utility.local` | 影片處理員 | `tool.video_processor` | **5** | container／video_codec／audio_codec |

計價：產品 flat fee（`basis: flat_local_tool`），**非** AI `max_provider_usd × 2 × (1e6/12)`。

## 退役

- `format_converter.utility.utility-local` → document_assembler
- `document_compiler.utility.utility-local` → document_assembler
- `video_editor.utility.utility-local` → video_processor
- `utility.included`（0 Credits）保留歷史，新 worker 不用
- `tool.local` 標 `retired`；請用三族 route

## Crew 鉤子

- `official.structured-pdf-studio` step 3 → document_assembler
- `official.short-video-mux`（stub，`executable: false`）→ seedance-mini → video_processor
- 雪景 internal_chain 註記 mux → video_processor

## Gap

Local tool **execute runtime**（pdfkit／sharp／ffmpeg 等）尚未在 Worker Task 路徑落地；本變更先鎖 catalog／Admin／Credits。

*更新：2026-07-29 · local-tool-families-v1*
