#!/usr/bin/env python3
"""Read .mmd or Markdown (first ```mermaid block) and write .mmd, preview .html, export_summary.json."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

MERMAID_CDN = "https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js"
SUMMARY_SCHEMA = "mermaid_diagram_export_summary/1"
MERMAID_FENCE = re.compile(r"```mermaid\s*\n([\s\S]*?)```", re.IGNORECASE)
VALID_THEMES = frozenset({"default", "dark", "forest", "neutral"})
VALID_INPUT_FORMATS = frozenset({"auto", "mmd", "markdown"})
WORKFLOW_ID = "mermaid_diagram_export"
SAMPLE_ROOT = Path("planning/ideas/workflows/mermaid_diagram_export/sample")
TESTING_MD = Path("planning/ideas/workflows/mermaid_diagram_export/testing.md")
BUILDING_REPORT_FORMAT = "btai-house-building-report/1"

_CASE_HEADING = re.compile(r"^###\s+`([^`]+)`\s*$", re.MULTILINE)
_INPUT_LINE = re.compile(r"\*\*輸入\*\*\s*\|\s*`sample/[^/]+/([^`]+)`")
_OUTPUT_STEM_PARAM = re.compile(r"output_stem\s*=\s*([^\s,`]+)", re.IGNORECASE)
_INPUT_FORMAT_PARAM = re.compile(r"input_format\s*=\s*([^\s,`]+)", re.IGNORECASE)
_THEME_PARAM = re.compile(r"theme\s*=\s*([^\s,`]+)", re.IGNORECASE)
_BACKGROUND_PARAM = re.compile(r"background\s*=\s*([^\s,`#]+|#[0-9a-fA-F]{3,8})", re.IGNORECASE)


def _fail(msg: str) -> None:
    print(msg, file=sys.stderr)
    raise SystemExit(2)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def read_source(path: Path, *, input_format: str, encoding: str) -> tuple[str, str]:
    if input_format not in VALID_INPUT_FORMATS:
        _fail(f"invalid input_format: {input_format}")
    text = path.read_text(encoding=encoding)
    fmt = input_format
    if fmt == "auto":
        fmt = "markdown" if path.suffix.lower() == ".md" else "mmd"
    if fmt == "mmd":
        return text, "mmd"
    m = MERMAID_FENCE.search(text)
    if not m:
        _fail("no ```mermaid fenced block found in markdown input")
    return m.group(1), "markdown"


def normalize_mmd_body(raw: str) -> str:
    lines = raw.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    while lines and not lines[0].strip():
        lines.pop(0)
    while lines and not lines[-1].strip():
        lines.pop()
    return "\n".join(lines)


def _mmd_lines_for_compare(text: str) -> list[str]:
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    while lines and not lines[-1].strip():
        lines.pop()
    return lines


def diff_mmd_against_oracle(actual_path: Path, expected_path: Path, *, encoding: str = "utf-8") -> list[str]:
    if not actual_path.is_file():
        return [f"missing output {actual_path.name}"]
    if not expected_path.is_file():
        return [f"missing oracle {expected_path.name}"]
    act_lines = _mmd_lines_for_compare(actual_path.read_text(encoding=encoding))
    exp_lines = _mmd_lines_for_compare(expected_path.read_text(encoding=encoding))
    if act_lines == exp_lines:
        return []
    diffs: list[str] = []
    for i, (a, e) in enumerate(zip(act_lines, exp_lines, strict=False), 1):
        if a != e:
            diffs.append(f"{actual_path.name} line {i}: actual={a!r} expected={e!r}")
    if len(act_lines) != len(exp_lines):
        diffs.append(f"{actual_path.name}: line count actual={len(act_lines)} expected={len(exp_lines)}")
    return diffs


def compare_html_against_oracle(actual_path: Path, expected_path: Path, *, encoding: str = "utf-8") -> list[str]:
    if not actual_path.is_file():
        return [f"missing output {actual_path.name}"]
    if not expected_path.is_file():
        return [f"missing oracle {expected_path.name}"]
    act = actual_path.read_text(encoding=encoding)
    exp = expected_path.read_text(encoding=encoding)
    diffs: list[str] = []
    if MERMAID_CDN not in act:
        diffs.append(f"{actual_path.name}: script src must be {MERMAID_CDN}")
    if act != exp:
        diffs.append(f"{actual_path.name}: content mismatch with oracle")
    return diffs


def compare_summary_against_oracle(actual_path: Path, expected_path: Path, *, encoding: str = "utf-8") -> list[str]:
    if not actual_path.is_file():
        return [f"missing output {actual_path.name}"]
    if not expected_path.is_file():
        return [f"missing oracle {expected_path.name}"]
    try:
        actual = json.loads(actual_path.read_text(encoding=encoding))
        expected = json.loads(expected_path.read_text(encoding=encoding))
    except json.JSONDecodeError:
        return [f"{actual_path.name} is not valid JSON"]
    if actual != expected:
        return ["export_summary.json: " + json.dumps(actual, sort_keys=True) + " != " + json.dumps(expected, sort_keys=True)]
    return []


def output_paths_in_out_dir(out_dir: Path, repo_root: Path) -> list[str]:
    paths: list[str] = []
    for p in sorted(out_dir.iterdir()):
        if p.is_file() and not p.name.startswith("."):
            paths.append(p.relative_to(repo_root).as_posix())
    return paths


def compare_building_outputs(
    *,
    repo_root: Path,
    out_dir: Path,
    oracle_dir: Path,
    output_stem: str,
) -> tuple[bool, list[str], list[str]]:
    """Panel building hook: diff {stem}.mmd (line-wise), .html, export_summary.json against case oracle."""
    diffs: list[str] = []
    diffs.extend(diff_mmd_against_oracle(out_dir / f"{output_stem}.mmd", oracle_dir / f"{output_stem}.mmd"))
    diffs.extend(
        compare_html_against_oracle(out_dir / f"{output_stem}.html", oracle_dir / f"{output_stem}.html")
    )
    diffs.extend(
        compare_summary_against_oracle(out_dir / "export_summary.json", oracle_dir / "export_summary.json")
    )
    return (not diffs, diffs, output_paths_in_out_dir(out_dir, repo_root))


def infer_diagram_type(source: str) -> str:
    for line in source.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("%%"):
            continue
        head = stripped.split()[0] if stripped.split() else ""
        if head in ("flowchart", "graph"):
            return "flowchart"
        if head in ("sequenceDiagram", "stateDiagram-v2", "classDiagram", "erDiagram", "gantt", "pie"):
            return head
        return "unknown"
    return "unknown"


def build_html(*, stem: str, mermaid_body: str, theme: str, background: str, locale: str) -> str:
    if theme not in VALID_THEMES:
        _fail(f"invalid theme: {theme}")
    lang = "zh-Hant" if locale == "zh-Hant" else "en"
    title = f"Mermaid preview — {stem}"
    return (
        "<!DOCTYPE html>\n"
        f'<html lang="{lang}">\n'
        "<head>\n"
        '  <meta charset="utf-8">\n'
        '  <meta name="viewport" content="width=device-width, initial-scale=1">\n'
        f"  <title>{title}</title>\n"
        "  <style>\n"
        "    body { margin: 0; font-family: system-ui, sans-serif; }\n"
        "    main { max-width: 960px; margin: 1.5rem auto; padding: 0 1rem; }\n"
        "    h1 { font-size: 1.125rem; font-weight: 600; }\n"
        "    .mermaid { background: transparent; }\n"
        "  </style>\n"
        "</head>\n"
        f'<body style="background:{background}">\n'
        "  <main>\n"
        "    <h1>Mermaid preview</h1>\n"
        f'    <pre class="mermaid">{mermaid_body}</pre>\n'
        "  </main>\n"
        f'  <script src="{MERMAID_CDN}"></script>\n'
        "  <script>\n"
        f'    mermaid.initialize({{ startOnLoad: true, theme: "{theme}" }});\n'
        "  </script>\n"
        "</body>\n"
        "</html>"
    )


def run_export(
    *,
    input_path: Path,
    output_dir: Path,
    output_stem: str,
    input_format: str,
    theme: str,
    background: str,
    locale: str,
    encoding: str,
    emit_summary_json: bool,
) -> None:
    raw, resolved_fmt = read_source(input_path, input_format=input_format, encoding=encoding)
    mmd_body = normalize_mmd_body(raw)
    output_dir.mkdir(parents=True, exist_ok=True)
    mmd_name = f"{output_stem}.mmd"
    html_name = f"{output_stem}.html"
    mmd_path = output_dir / mmd_name
    html_path = output_dir / html_name
    if resolved_fmt == "mmd":
        mmd_path.write_bytes(input_path.read_bytes())
    else:
        mmd_path.write_bytes(mmd_body.encode(encoding))
    if not mmd_path.is_file():
        _fail(f"failed to write {mmd_name}")
    html_path.write_bytes(
        build_html(stem=output_stem, mermaid_body=mmd_body, theme=theme, background=background, locale=locale).encode(
            encoding
        )
    )
    if emit_summary_json:
        summary = {
            "schema": SUMMARY_SCHEMA,
            "diagram_type": infer_diagram_type(mmd_body),
            "source_lines": len([ln for ln in mmd_body.split("\n") if ln.strip() and not ln.strip().startswith("%%")]),
            "input_format": resolved_fmt,
            "theme": theme,
            "background": background,
            "mmd": mmd_name,
            "html": html_name,
        }
        (output_dir / "export_summary.json").write_bytes(
            json.dumps(summary, ensure_ascii=False, indent=2).encode(encoding)
        )


def _case_section(testing_md: str, case_id: str) -> str:
    pattern = re.compile(
        rf"^###\s+`{re.escape(case_id)}`\s*$([\s\S]*?)(?=^###\s+`|^##\s+|\Z)",
        re.MULTILINE,
    )
    m = pattern.search(testing_md)
    return m.group(1) if m else ""


def _extra_cli_from_section(case_section: str) -> dict[str, str]:
    out: dict[str, str] = {}
    stem = _OUTPUT_STEM_PARAM.search(case_section)
    if stem:
        out["output_stem"] = stem.group(1).strip()
    inp_fmt = _INPUT_FORMAT_PARAM.search(case_section)
    if inp_fmt:
        out["input_format"] = inp_fmt.group(1).strip()
    theme = _THEME_PARAM.search(case_section)
    if theme:
        out["theme"] = theme.group(1).strip()
    bg = _BACKGROUND_PARAM.search(case_section)
    if bg:
        out["background"] = bg.group(1).strip()
    return out


def _discover_sample_cases(repo_root: Path) -> list[dict[str, Any]]:
    testing_path = repo_root / TESTING_MD
    testing_md = testing_path.read_text(encoding="utf-8") if testing_path.is_file() else ""
    case_ids = _CASE_HEADING.findall(testing_md) if testing_md.strip() else []
    sample_root = repo_root / SAMPLE_ROOT
    cases: list[dict[str, Any]] = []
    for case_id in case_ids:
        case_dir = sample_root / case_id
        if not case_dir.is_dir():
            continue
        section = _case_section(testing_md, case_id)
        input_m = _INPUT_LINE.search(section)
        if not input_m:
            continue
        input_name = input_m.group(1).strip()
        input_path = case_dir / input_name
        if not input_path.is_file():
            continue
        params = _extra_cli_from_section(section)
        stem = params.get("output_stem") or Path(input_name).stem
        cases.append(
            {
                "case_id": case_id,
                "input": input_path,
                "oracle_dir": case_dir,
                "output_stem": stem,
                "input_format": params.get("input_format", "auto"),
                "theme": params.get("theme", "default"),
                "background": params.get("background", "#ffffff"),
            }
        )
    return cases


def _write_building_report(
    *,
    repo_root: Path,
    ok: bool,
    command: list[str],
    output_paths: list[str],
    diffs: list[str],
    cases: list[dict[str, Any]],
) -> None:
    report_dir = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID
    report_dir.mkdir(parents=True, exist_ok=True)
    summary = "建置通過：2 案測試通過" if ok else "建置未通過：" + ("; ".join(diffs[:3]) if diffs else "比對失敗")
    sample_inputs = ", ".join(str(c.get("input") or "") for c in cases if c.get("input"))
    report: dict[str, Any] = {
        "format": BUILDING_REPORT_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "ok": ok,
        "summary": summary,
        "diff_summary": "; ".join(diffs[:12]) if diffs else "",
        "diffs": diffs,
        "command": command,
        "output_paths": output_paths,
        "sample_input": sample_inputs,
        "composer_attempts": 0,
        "finished_at": _utc_now_iso(),
        "cases": cases,
    }
    (report_dir / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    cases_meta = _discover_sample_cases(repo_root)
    if not cases_meta:
        print("no sample cases", file=sys.stderr)
        return 2
    run_root = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "run"
    if run_root.exists():
        shutil.rmtree(run_root)
    run_root.mkdir(parents=True, exist_ok=True)

    script = Path(__file__).resolve()
    py = sys.executable
    all_output_paths: list[str] = []
    all_diffs: list[str] = []
    case_reports: list[dict[str, Any]] = []
    last_cmd: list[str] = []
    all_ok = True

    for spec in cases_meta:
        out_dir = run_root / spec["case_id"]
        cmd = [
            py,
            str(script),
            "--input",
            str(spec["input"].resolve()),
            "--output-dir",
            str(out_dir.resolve()),
            "--output_stem",
            spec["output_stem"],
            "--input-format",
            spec["input_format"],
            "--theme",
            spec["theme"],
            "--background",
            spec["background"],
        ]
        last_cmd = cmd
        import subprocess

        proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            all_ok = False
            msg = proc.stderr.strip() or proc.stdout.strip() or f"exit {proc.returncode}"
            all_diffs.append(f"[{spec['case_id']}] export failed: {msg}")
            case_reports.append(
                {
                    "case_id": spec["case_id"],
                    "ok": False,
                    "output_paths": [],
                    "diffs": [msg],
                    "input": spec["input"].relative_to(repo_root).as_posix(),
                }
            )
            continue

        case_ok, diffs, output_paths = compare_building_outputs(
            repo_root=repo_root,
            out_dir=out_dir,
            oracle_dir=spec["oracle_dir"],
            output_stem=spec["output_stem"],
        )
        if not case_ok:
            all_ok = False
            all_diffs.extend(f"[{spec['case_id']}] {d}" for d in diffs)
        all_output_paths.extend(output_paths)
        case_reports.append(
            {
                "case_id": spec["case_id"],
                "ok": case_ok,
                "output_paths": output_paths,
                "diffs": diffs,
                "input": spec["input"].relative_to(repo_root).as_posix(),
            }
        )

    _write_building_report(
        repo_root=repo_root,
        ok=all_ok,
        command=last_cmd,
        output_paths=all_output_paths,
        diffs=all_diffs,
        cases=case_reports,
    )
    if all_ok:
        print(summary := "建置通過：2 案測試通過")
        return 0
    for d in all_diffs:
        print(d, file=sys.stderr)
    return 1


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(8):
        if (cur / SAMPLE_ROOT).is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    _fail("cannot find repo root (planning/ideas/workflows/mermaid_diagram_export/sample)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Export Mermaid source to .mmd, preview HTML, and summary JSON.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run all testing.md cases; diff .mmd/.html/export_summary.json against sample oracle; write building report",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repo root (for --sample-build)")
    parser.add_argument("--input", type=Path, help="Source .mmd or .md path")
    parser.add_argument("--output-dir", type=Path, help="Directory for outputs")
    parser.add_argument("--output-stem", "--output_stem", default=None, help="Output file stem (default: input stem)")
    parser.add_argument("--input-format", default="auto", choices=sorted(VALID_INPUT_FORMATS))
    parser.add_argument("--theme", default="default", help="Mermaid theme")
    parser.add_argument("--background", default="#ffffff", help="Page background CSS color")
    parser.add_argument("--locale", default="en", choices=("en", "zh-Hant"))
    parser.add_argument("--encoding", default="utf-8")
    parser.add_argument("--no-summary", action="store_true", help="Skip export_summary.json")
    args = parser.parse_args()

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        raise SystemExit(run_sample_build(repo_root))

    if not args.input or not args.output_dir:
        parser.error("--input and --output-dir are required unless --sample-build")

    stem = args.output_stem or args.input.stem
    run_export(
        input_path=args.input.resolve(),
        output_dir=args.output_dir.resolve(),
        output_stem=stem,
        input_format=args.input_format,
        theme=args.theme,
        background=args.background,
        locale=args.locale,
        encoding=args.encoding,
        emit_summary_json=not args.no_summary,
    )


if __name__ == "__main__":
    main()