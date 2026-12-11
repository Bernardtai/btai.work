# epubcheck_report workflow

## Setup
- Install Python 3.8+.
- Install Java runtime (OpenJDK) for EPUBCheck.
- Download EPUBCheck JAR from https://github.com/w3c/epubcheck/releases or ensure `epubcheck` is on PATH.
- Set environment variable `EPUBCHECK_JAR` to the JAR path, or place `epubcheck.jar` in the working directory.

## Run
- Provide `input.json` with `{"epub_path": "book.epub"}` (relative to the case directory), or a single `.epub` with `--case-dir`.
- Building gate: `python epubcheck_report.py /path/to/input.json --output-dir /path/to/output`
- Legacy: `python epubcheck_report.py --case-dir /path/to/case --output-dir /path/to/output`
- Sample retest: `python epubcheck_report.py --sample-build --repo-root /data`
- Writes `result.json` on success or `reject.json` when input is rejected.
