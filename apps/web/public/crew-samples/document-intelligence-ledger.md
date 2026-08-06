## Honesty notice
This is **document extraction from a user-provided file**, not live web search and not OCR of scanned pages.
Facts below come only from extractable text in the uploaded DOCX/PDF. Missing content is **not invented**.
Scanned / image-only PDFs are **unsupported** until an OCR worker is runtime_ready.
Sensitive-looking patterns are flagged for human review — they are not redacted automatically.

# Source / Assumption Ledger

## Input artifact
- format: docx
- mime: application/vnd.openxmlformats-officedocument.wordprocessingml.document
- sha256: 33ac99c4cd5e65592f6736852f0f85129c6861ae0f63368d8f0688a29e6a8772
- filename: mock-fixture.docx
- page_count: unknown
- paragraph_count: 29
- table_count: 1
- magic_ok: true

## Facts from provided materials
- Heading L1: "Harbor Loom Intake" (source: paragraph[0])
- Heading L1: "Harbor Loom — Intake Form" (source: paragraph[1])
- Heading L2: "Project scope" (source: paragraph[5])
- Heading L2: "Deliverables" (source: paragraph[7])
- Heading L2: "Contact" (source: paragraph[10])
- Heading L2: "Notes" (source: paragraph[14])
- Paragraph[0]: "Harbor Loom Intake" (source: paragraph[0])
- Paragraph[1]: "Harbor Loom — Intake Form" (source: paragraph[1])
- Paragraph[2]: "Client: Harbor Loom Woven Goods" (source: paragraph[2])
- Paragraph[3]: "Date: 2026-08-01" (source: paragraph[3])
- Paragraph[4]: "Locale: en" (source: paragraph[4])
- Paragraph[5]: "Project scope" (source: paragraph[5])
- Paragraph[6]: "Fictional rights-clear sample for Document Intelligence. No third-party trademarks beyond this invented brand." (source: paragraph[6])
- Paragraph[7]: "Deliverables" (source: paragraph[7])
- Paragraph[8]: "Catalog excerpt review" (source: paragraph[8])
- Paragraph[9]: "Care notes inventory" (source: paragraph[9])
- Paragraph[10]: "Contact" (source: paragraph[10])
- Paragraph[11]: "Owner: Mira Chen" (source: paragraph[11])
- Paragraph[12]: "Email: mira.sample@harbor-loom.example" (source: paragraph[12])
- Paragraph[13]: "Phone: +1 555 010 2299" (source: paragraph[13])
- Paragraph[14]: "Notes" (source: paragraph[14])
- Paragraph[15]: "Wash cold. Air dry preferred. Avoid bleach." (source: paragraph[15])
- Paragraph[16]: "| SKU | Fiber | Qty |" (source: paragraph[16])
- Paragraph[17]: "| --- | --- | --- |" (source: paragraph[17])
- Paragraph[18]: "| HL-01 | Linen | 12 |" (source: paragraph[18])
- Paragraph[19]: "| HL-02 | Cotton | 8 |" (source: paragraph[19])
- Paragraph[20]: "SKU" (source: paragraph[20])
- Paragraph[21]: "Fiber" (source: paragraph[21])
- Paragraph[22]: "Qty" (source: paragraph[22])
- Paragraph[23]: "HL-01" (source: paragraph[23])
- Paragraph[24]: "Linen" (source: paragraph[24])
- Paragraph[25]: "12" (source: paragraph[25])
- Paragraph[26]: "HL-02" (source: paragraph[26])
- Paragraph[27]: "Cotton" (source: paragraph[27])
- Paragraph[28]: "8" (source: paragraph[28])
- Table[0] rows=3 cols≈3 (source: table[0])
  - row[0]: ["SKU","Fiber","Qty"]
  - row[1]: ["HL-01","Linen","12"]
  - row[2]: ["HL-02","Cotton","8"]
- Field "Client" = "Harbor Loom Woven Goods" (source: paragraph[2])
- Field "Date" = "2026-08-01" (source: paragraph[3])
- Field "Locale" = "en" (source: paragraph[4])
- Field "Owner" = "Mira Chen" (source: paragraph[11])
- Field "Email" = "mira.sample@harbor-loom.example" (source: paragraph[12])
- Field "Phone" = "+1 555 010 2299" (source: paragraph[13])

## Model inferences
- None. This run used deterministic local extraction only (no generative model).

## Assumptions
- Uploaded file is user-owned / rights-clear for this Task.
- Born-digital encoding; glyph order roughly matches reading order.

## Unknowns
- born_digital_docx_extract_only
- not_ocr_scanned_pages
- Exact page count unknown for this format/path.
- Visual layout / fonts / images are not reconstructed as semantic content.

## Needs human verification
- Confirm extraction completeness against the original file.
- Review sensitive pattern flag: email_pattern_detected
- Review sensitive pattern flag: phone_like_pattern_detected
- Do not treat this as legal, compliance, or OCR-verified transcription.
