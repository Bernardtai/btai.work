# jcode task: fix BUG-001 + I-P0b (zh PDF CJK) in btai.work

You are working in the btai.work repo at /Users/bernard/Desktop/btai_v2 (Cloudflare Workers TS project).
Repo root: /Users/bernard/Desktop/btai_v2. Use `npx vitest run <file>` to run tests (vitest v4). Do NOT deploy, do NOT commit, do NOT run wrangler.

## Task 1 — BUG-001: stale catalog seed count assertion
File: /Users/bernard/Desktop/btai_v2/worker/src/migrations/seed.test.ts
- Line 17 has `expect(catalog.workers.filter((worker) => worker.executable)).toHaveLength(42);`
- The canonical catalog `/Users/bernard/Desktop/btai_v2/plan/worker-catalog.json` currently has **43** executable workers (total 50, non-exec 7). Crews: 12 executable, 0 non-exec (those assertions at lines 19-20 are already correct).
- Fix: change `42` to `43` so the assertion matches the actual catalog.
- Sanity: run `npx vitest run worker/src/migrations/seed.test.ts` and confirm it passes (this test reads the JSON file directly; no network).

## Task 2 — I-P0b: zh PDF CJK must not be silently stripped
File: /Users/bernard/Desktop/btai_v2/worker/src/providers/document-extract.ts
- Function `extractPdf` (~line 190). At ~line 216 there is a cleaning regex:
  `const cleaned = decoded.replace(/[^\x09\x0a\x0d\x20-\x7e\u00a0-\u024f]/g, '').trim();`
- PROBLEM: the allowed range ends at U+024F, so it strips ALL CJK (CJK Unified Ideographs U+4E00–U+9FFF and CJK symbols U+3000–U+303F, fullwidth forms U+FF00–U+FFEF, etc.). A zh-TW/zh-CN born-digital text PDF therefore yields empty text and gets (in the caller) falsely re-classed as `possible_scanned_or_image_only_pdf` = silent wrong-understanding.
- FIX (scope-constrained, do NOT attempt full PDF rendering / cmap tables):
  1. Expand the allowed character class in `extractPdf` to also keep CJK: preserve the existing ASCII/Latin-1+extended range AND add CJK Unified Ideographs + CJK symbols + fullwidth forms + general punctuation. A reasonable literal regex:
     `/[^\x09\x0a\x0d\x20-\x7e\u00a0-\u024f\u3000-\u303f\u4e00-\u9fff\u3400-\u4dbf\uff00-\uffef\u2018-\u201c]/g`
     (keep the escaped control escapes exactly as-is; you may adjust the exact set, but it MUST include CJK Unified Ideographs U+4E00–U+9FFF and NOT break existing behavior for Latin/ASCII.)
  2. IMPORTANT: many zh PDFs encode content as literal strings where, if a raw byte is read as latin1, CJK bytes appear as high-latin1 chars (U+0080–U+00FF). The current regex already allows up to U+024F, but a latin1-decoded CJK string would be double-bytes of high chars that may not form valid text. Pragmatic approach: (a) if the PDF streams are actually UTF-16BE hex-encoded (common in some producers), keep handling literal strings; (b) most importantly, DO NOT silently produce empty/false `possible_scanned_or_image_only_pdf` for a text PDF. If after your best-effort extract the result has genuinely no text, keep the honest limitation labels (`no_extractable_text_streams`, etc.) — that is acceptable, but the key fix is: CJK code points that ARE present as decoded Unicode (e.g. `\u4e2d\u6587` from a UTF-16BE/`\xxx`-decoded stream) must survive the cleaning regex instead of being stripped.
  3. Keep all existing non-CJK behavior unchanged (other MIME extractors untouched; only `extractPdf`'s cleaning regex + any directly-related decode line).

## Task 3 — add zh PDF fixture + tests (I-P0b acceptance)
- Look at how existing provider/attachment tests are structured, e.g. `/Users/bernard/Desktop/btai_v2/worker/src/providers/document-extract.test.ts` (if exists) or `worker/src/attachments/*.test.ts`.
- Add a deterministic unit test proving the fix: construct a minimal born-digital PDF-ish byte buffer (or, if the test infra already has helpers to build `%PDF-` headers + literal-string streams), containing literal strings with CJK characters (e.g. `(中文簡報提案)`, `(商業計劃書)`), and assert `extractPdf` (or the public export that routes to it) returns `full_text`/paragraphs that CONTAIN the CJK text (non-empty, includes the zh characters), and does NOT add `possible_scanned_or_image_only_pdf` when text is present.
- Do not require an actual binary .pdf file if you can deterministically build the buffer in-test; reuse existing test helpers if any. Ensure the test is hermetic (no network).
- Run the test file(s) to confirm green.

## Rules
- Make the minimal correct change; do not refactor unrelated code.
- Run the focused tests until green: `npx vitest run worker/src/migrations/seed.test.ts` and the provider/attachment test file(s) you touch.
- Then run the full BAE regression set to be safe:
  `npx vitest run worker/src/execute/execute.test.ts worker/src/execute/artifact-bus.test.ts worker/src/tasks/needs-requote.contract.test.ts worker/src/crew-lifecycle/dependency-quote-gate.test.ts worker/src/planner/task-contract/task-contract.test.ts worker/src/geo/geo-policy.test.ts worker/src/quotes/quotes.test.ts worker/src/quotes/production-path-wiring.test.ts`
- Report exactly which files you changed, the diff summary, and the final vitest results (pass counts).

Do NOT commit, do NOT push, do NOT deploy.
