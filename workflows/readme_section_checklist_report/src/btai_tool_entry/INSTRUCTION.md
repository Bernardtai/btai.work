# readme_section_checklist_report (planning draft)

Setup: Python 3.11+.

Run:

```bash
python3 planning/work/readme_section_checklist_report/readme_section_checklist_report.py --input-dir <dir> --output-dir <dir>
```

Inputs:
- `<dir>/sections.json`: JSON array of expected H2 title strings.
- `<dir>/README.md`: README to inspect.

Outputs:
- `readme_section_report.json`: auxiliary machine-readable result.
- `readme_section_report.md`: primary human-readable checklist report.

Options:
- `--case-insensitive` (default) / `--no-case-insensitive`
- `--sections-filename` (default: `sections.json`)
- `--readme-filename` (default: `README.md`)

No network access is required or used.
