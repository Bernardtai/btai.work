# PDF Pipeline Prototype (single sample)

Throwaway spike — **one sample at a time** (default: A1-long 繁中長文).

## Run

```bash
npm run prototype:pdf
# or
node prototype/pdf-pipeline/run.mjs --sample=A1-long
node prototype/pdf-pipeline/run.mjs --sample=short-2p   # 2-page, 3 images, low-token
node prototype/pdf-pipeline/run.mjs --dry-run
```

## Modes

| Mode | Sample | Pages | Images | Notes |
|------|--------|-------|--------|-------|
| `long` | A1-long, B1-long | 1 + N sections | 1 cover + N section | Original flow |
| `short-2p` | short-2p | 2 | 3 (cover + 2 body) | Token-optimized writer |

Step 3 routes through `format-server.mjs` (`format_converter.server` seam). PDF uses pdfkit inside the adapter only; DOCX/XLSX are interface stubs.

## Outputs

- Long: `prototype/pdf-pipeline/output/A1-long/output.pdf`
- Short: `prototype/pdf-pipeline/output/short-2p/output.pdf`
