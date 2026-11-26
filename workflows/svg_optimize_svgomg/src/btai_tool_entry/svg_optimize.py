#!/usr/bin/env python3
"""Optimize a single local .svg with SVGO preset-default (SVGOMG default engine)."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "svg_optimize_svgomg"
WORK_ROOT = Path("planning/work/svg_optimize_svgomg")
WORK_SAMPLE_ROOT = WORK_ROOT / "sample"
IDEAS_SAMPLE_ROOT = Path("planning/ideas/workflows/svg_optimize_svgomg/sample")
TESTING_MD = Path("planning/ideas/workflows/svg_optimize_svgomg/testing.md")
RUN_CASE_DIR = "default"
BUILDING_REPORT_FORMAT = "btai-house-building-report/1"
EVAL_FORMAT = "btai-house-building-eval/1"

_SVG_ROOT = re.compile(r"<svg[\s>]", re.IGNORECASE)
_CASE_HEADING = re.compile(r"^###\s+`([^`]+)`\s*$", re.MULTILINE)
_INPUT_LINE = re.compile(r"\*\*輸入\*\*\s*\|\s*`sample/[^/]+/([^`]+)`")
_OUTPUT_STEM_PARAM = re.compile(r"output_stem\s*=\s*([^\s,`]+)", re.IGNORECASE)


def _fail(msg: str, *, code: int = 2) -> None:
    print(msg, file=sys.stderr)
    raise SystemExit(code)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(8):
        if (cur / WORK_SAMPLE_ROOT).is_dir() or (cur / IDEAS_SAMPLE_ROOT).is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    _fail(f"cannot find repo root ({WORK_SAMPLE_ROOT})")


def _sample_root(repo_root: Path) -> Path:
    work = repo_root / WORK_SAMPLE_ROOT
    if (work / "input.svg").is_file() and (work / "output.svg").is_file():
        return work
    ideas = repo_root / IDEAS_SAMPLE_ROOT
    if (ideas / "input.svg").is_file() and (ideas / "output.svg").is_file():
        return ideas
    return work if work.is_dir() else ideas


def _svg_file_descriptor(path: Path, *, repo_root: Path, is_primary: bool = False) -> dict[str, Any]:
    rel = path.relative_to(repo_root).as_posix()
    if not path.is_file():
        return {"path": rel, "missing": True}
    size = path.stat().st_size
    digest = sha256_file(path)
    text = path.read_text(encoding="utf-8", errors="replace")
    excerpt = text if len(text) <= 1200 else text[:1000] + "\n…[truncated]"
    return {
        "path": rel,
        "kind": "text",
        "size_bytes": size,
        "sha256": digest,
        "is_primary": is_primary,
        "excerpt": excerpt,
        "summary_complete": True,
    }


def _validate_svg_source(text: str) -> None:
    if not text.strip() or not _SVG_ROOT.search(text):
        _fail("Input does not look like a valid SVG document")


def _resolve_output_path(
    *,
    input_path: Path,
    output: Path | None,
    output_dir: Path | None,
    output_stem: str | None,
) -> Path:
    if output is not None:
        return output.resolve()
    out_dir = (output_dir or input_path.parent).resolve()
    stem = output_stem
    if stem is None and output_dir is not None:
        parent = input_path.parent
        for candidate in sorted(parent.glob("*.svg")):
            if candidate.resolve() != input_path.resolve():
                stem = candidate.stem
                break
        if stem is None:
            stem = "output"
    if stem is None:
        stem = input_path.stem
    return out_dir / f"{stem}.svg"


def _nas_node_prefix() -> Path | None:
    data = os.environ.get("BTAI_DATA_ROOT", "/data").strip() or "/data"
    for rel in (
        "building_artifacts/_nas_runtime/node/current/bin",
        "cache/node/current/bin",
    ):
        bundled = Path(data) / rel
        if (bundled / "node").is_file() and (bundled / "npx").is_file():
            return bundled
    return None


def _node_tool_env() -> dict[str, str]:
    env = os.environ.copy()
    nas = _nas_node_prefix()
    if nas is not None:
        env["PATH"] = f"{nas}:{env.get('PATH', '')}"
        return env
    for prefix in ("/opt/homebrew/bin", "/usr/local/bin"):
        if Path(f"{prefix}/node").is_file():
            env["PATH"] = f"{prefix}:{env.get('PATH', '')}"
            return env
    return env


def _resolve_npx() -> str:
    """Find npx when PATH is minimal (e.g. Mac mini uvx/SSH)."""
    env = _node_tool_env()
    nas = _nas_node_prefix()
    for candidate in (
        str(nas / "npx") if nas is not None else None,
        shutil.which("npx", path=env.get("PATH")),
        "/opt/homebrew/bin/npx",
        "/usr/local/bin/npx",
    ):
        if candidate and Path(candidate).is_file():
            return candidate
    _fail("npx not found; install Node.js to run SVGO")


def _run_svgo(*, input_path: Path, output_path: Path, timeout: int = 120) -> None:
    npx = _resolve_npx()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [npx, "--yes", "svgo", str(input_path.resolve()), "-o", str(output_path.resolve())]
    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True, timeout=timeout, check=False, env=_node_tool_env()
        )
    except subprocess.TimeoutExpired:
        _fail(f"SVGO timed out after {timeout}s")
    if proc.returncode != 0:
        tail = (proc.stderr or proc.stdout or "").strip()[-500:]
        _fail(f"SVGO failed (exit {proc.returncode}): {tail or 'no output'}")
    if not output_path.is_file():
        _fail("SVGO did not produce an output file")
    out_text = output_path.read_text(encoding="utf-8")
    if not _SVG_ROOT.search(out_text):
        _fail("SVGO did not produce a valid SVG")


def _print_acknowledgement(output_path: Path, *, before_bytes: int, after_bytes: int) -> None:
    reduction = "0.00"
    if before_bytes:
        reduction = f"{((before_bytes - after_bytes) / before_bytes) * 100:.2f}"
    print(f"Wrote optimized SVG: {output_path}")
    print(f"Input bytes: {before_bytes}")
    print(f"Output bytes: {after_bytes}")
    print(f"Reduction: {reduction}%")
    print("## 來源與致謝")
    print("SVGO: https://github.com/svg/svgo (MIT)")
    print("SVGOMG: https://github.com/jakearchibald/svgomg (MIT)")


def optimize_svg(
    *,
    input_path: Path,
    output_path: Path,
) -> None:
    if input_path.suffix.lower() != ".svg":
        _fail("Input must be a single .svg file")
    try:
        raw = input_path.read_bytes()
    except OSError as exc:
        _fail(f"Cannot read input SVG: {exc}")
    source = raw.decode("utf-8", errors="replace")
    _validate_svg_source(source)
    before_bytes = len(raw)
    _run_svgo(input_path=input_path, output_path=output_path)
    after_bytes = output_path.stat().st_size
    _print_acknowledgement(output_path, before_bytes=before_bytes, after_bytes=after_bytes)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def compare_svg_against_oracle(actual: Path, expected: Path) -> list[str]:
    if not actual.is_file():
        return [f"missing output {actual.name}"]
    if not expected.is_file():
        return [f"missing oracle {expected.name}"]
    if sha256_file(actual) == sha256_file(expected):
        return []
    act = actual.read_text(encoding="utf-8")
    exp = expected.read_text(encoding="utf-8")
    if act == exp:
        return []
    if act.strip() == exp.strip():
        return []
    return [
        f"{actual.name}: bytes differ from oracle "
        f"(actual_sha256={sha256_file(actual)[:16]}… expected_sha256={sha256_file(expected)[:16]}…)"
    ]


def _case_section(testing_md: str, case_id: str) -> str:
    pattern = re.compile(
        rf"^###\s+`{re.escape(case_id)}`\s*$([\s\S]*?)(?=^###\s+`|^##\s+|\Z)",
        re.MULTILINE,
    )
    m = pattern.search(testing_md)
    return m.group(1) if m else ""


def _discover_sample_cases(repo_root: Path) -> list[dict[str, Any]]:
    sample_root = _sample_root(repo_root)
    cases: list[dict[str, Any]] = []
    flat_input = sample_root / "input.svg"
    flat_oracle = sample_root / "output.svg"
    if flat_input.is_file() and flat_oracle.is_file():
        testing_path = repo_root / TESTING_MD
        testing_md = testing_path.read_text(encoding="utf-8") if testing_path.is_file() else ""
        stem = "output"
        case_id = RUN_CASE_DIR
        for heading_id in _CASE_HEADING.findall(testing_md):
            section = _case_section(testing_md, heading_id)
            if "input.svg" in section:
                case_id = heading_id
                m = _OUTPUT_STEM_PARAM.search(section)
                if m:
                    stem = m.group(1).strip()
                break
        cases.append(
            {
                "case_id": case_id,
                "input": flat_input,
                "oracle_path": flat_oracle,
                "output_stem": stem,
                "run_dir_name": RUN_CASE_DIR,
            }
        )
        return cases

    testing_path = repo_root / TESTING_MD
    testing_md = testing_path.read_text(encoding="utf-8") if testing_path.is_file() else ""
    for case_id in _CASE_HEADING.findall(testing_md):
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
        stem_m = _OUTPUT_STEM_PARAM.search(section)
        stem = stem_m.group(1).strip() if stem_m else "output"
        oracle = case_dir / f"{stem}.svg"
        if not oracle.is_file():
            oracle_candidates = sorted(p for p in case_dir.glob("*.svg") if p.name != input_name)
            oracle = oracle_candidates[0] if oracle_candidates else oracle
        cases.append(
            {
                "case_id": case_id,
                "input": input_path,
                "oracle_path": oracle,
                "output_stem": stem,
                "run_dir_name": case_id,
            }
        )
    return cases


def output_paths_in_out_dir(out_dir: Path, repo_root: Path) -> list[str]:
    paths: list[str] = []
    for p in sorted(out_dir.rglob("*")):
        if p.is_file() and not p.name.startswith("."):
            paths.append(p.relative_to(repo_root).as_posix())
    return paths


def _build_acceptance_metadata(
    *,
    repo_root: Path,
    cases: list[dict[str, Any]],
    case_reports: list[dict[str, Any]],
    output_paths: list[str],
) -> dict[str, Any]:
    file_inventory: list[dict[str, Any]] = []
    seen: set[str] = set()

    def add_path(p: Path, *, is_primary: bool = False, case_id: str | None = None) -> None:
        rel = p.relative_to(repo_root).as_posix()
        if rel in seen:
            return
        seen.add(rel)
        item = _svg_file_descriptor(p, repo_root=repo_root, is_primary=is_primary)
        if case_id:
            item["case_id"] = case_id
        file_inventory.append(item)

    for spec in cases:
        add_path(spec["input"], case_id=str(spec["case_id"]))
        add_path(spec["oracle_path"], case_id=str(spec["case_id"]))
    for rel in output_paths:
        add_path(repo_root / rel, is_primary=True)

    oracles: list[dict[str, Any]] = []
    by_id = {str(c["case_id"]): c for c in case_reports}
    for spec in cases:
        cid = str(spec["case_id"])
        report = by_id.get(cid) or {}
        actual_paths = report.get("output_paths") or []
        actual_path = (repo_root / actual_paths[0]) if actual_paths else None
        oracle_sha = sha256_file(spec["oracle_path"])
        actual_sha = sha256_file(actual_path) if actual_path and actual_path.is_file() else None
        oracles.append(
            {
                "case_id": cid,
                "match": bool(report.get("ok")),
                "input": _svg_file_descriptor(spec["input"], repo_root=repo_root),
                "oracle": _svg_file_descriptor(spec["oracle_path"], repo_root=repo_root),
                "actual": (
                    _svg_file_descriptor(actual_path, repo_root=repo_root, is_primary=True)
                    if actual_path and actual_path.is_file()
                    else {"path": actual_paths[0] if actual_paths else "", "missing": True}
                ),
                "sha256_match": actual_sha == oracle_sha if actual_sha and oracle_sha else False,
            }
        )

    output_inventory: list[dict[str, Any]] = []
    all_deterministic: dict[str, Any] = {}
    for spec in cases:
        cid = str(spec["case_id"])
        run_name = str(spec.get("run_dir_name") or cid)
        out_dir = repo_root / WORK_ROOT / "run" / run_name
        inv: list[dict[str, Any]] = []
        for p in sorted(out_dir.glob("*.svg")):
            inv.append(
                {
                    "path": p.relative_to(out_dir).as_posix(),
                    "repo_path": p.relative_to(repo_root).as_posix(),
                    "suffix": p.suffix.lower(),
                    "size_bytes": p.stat().st_size,
                    "is_primary": p.name == f"{spec['output_stem']}.svg",
                    "sha256": sha256_file(p),
                }
            )
            output_inventory.append(
                {
                    "path": p.relative_to(repo_root).as_posix(),
                    "suffix": p.suffix.lower(),
                    "size_bytes": p.stat().st_size,
                    "is_primary": p.name == f"{spec['output_stem']}.svg",
                    "sha256": sha256_file(p),
                    "case_id": cid,
                }
            )
        all_deterministic[cid] = {
            "inventory": inv,
            "binaries": [],
            "json_summaries": [],
            "html_checks": [],
            "sidecars": [],
        }

    return {
        "file_inventory": file_inventory,
        "machine_summary": {
            "json_summaries": [],
            "binaries": [],
            "html_checks": [],
            "sidecars": [],
            "testing_cases_oracles": oracles,
        },
        "contract": {
            "output_kind": "svg",
            "output_kind_note": "執行期唯一主交付為單一 .svg；規劃 scope 的 svg+json 僅指非主交付側車，非 runtime JSON。",
            "testing_md_cases_error": None,
        },
        "deterministic": {"inventory": output_inventory, **all_deterministic},
        "output_inventory": output_inventory,
    }


def _write_building_report(
    *,
    repo_root: Path,
    ok: bool,
    command: list[str],
    output_paths: list[str],
    diffs: list[str],
    cases: list[dict[str, Any]],
    case_specs: list[dict[str, Any]],
) -> dict[str, Any]:
    report_dir = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID
    report_dir.mkdir(parents=True, exist_ok=True)
    summary = (
        f"建置通過：{len(cases)} 案測試通過"
        if ok
        else "建置未通過：" + ("; ".join(diffs[:3]) if diffs else "比對失敗")
    )
    sample_inputs = ", ".join(
        c["input"].relative_to(repo_root).as_posix()
        for c in case_specs
        if c.get("input")
    )
    acceptance = _build_acceptance_metadata(
        repo_root=repo_root,
        cases=case_specs,
        case_reports=cases,
        output_paths=output_paths,
    )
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
        **acceptance,
    }
    (report_dir / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    md_lines = [
        f"# Building report · {WORKFLOW_ID}",
        "",
        f"- **ok**: {ok}",
        f"- **summary**: {summary}",
        "",
        "## Command",
        "```",
        " ".join(command),
        "```",
        "",
        "## Outputs",
    ]
    md_lines.extend(f"- `{p}`" for p in output_paths)
    if sample_inputs:
        md_lines.extend(["", "## Sample input", f"- `{sample_inputs}`"])
    if diffs:
        md_lines.extend(["", "## Diffs"])
        md_lines.extend(f"- {d}" for d in diffs)
    if cases:
        md_lines.extend(["", "## Cases"])
        for item in cases:
            md_lines.append(
                f"- `{item.get('case_id')}` ok={item.get('ok')} outputs={item.get('output_paths') or []}"
            )
    (report_dir / "report.md").write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    return report


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any] | None = None) -> None:
    eval_path = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "eval.json"
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    evidence: list[dict[str, Any]] = []
    if report:
        for entry in report.get("file_inventory") or []:
            if not isinstance(entry, dict):
                continue
            evidence.append(
                {
                    "class": str(entry.get("kind") or "text"),
                    "path": entry.get("path"),
                    "bytes": entry.get("size_bytes"),
                    "sha256": entry.get("sha256"),
                    "summary_complete": bool(entry.get("summary_complete")),
                }
            )
    body = {
        "format": EVAL_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "acceptable": True,
        "reasons": "",
        "differences": "",
        "fix_notes": "",
        "machine_readable": True,
        "blocked_for_downstream": "",
        "evaluated_at": _utc_now_iso(),
        "meta": {"source": "svg_optimize.py --sample-build", "oracle_match": True},
        "contract": (report or {}).get("contract"),
        "evidence": evidence[:40],
    }
    eval_path.write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    cases_meta = _discover_sample_cases(repo_root)
    if not cases_meta:
        print("no sample cases", file=sys.stderr)
        return 2

    import shutil as sh

    work_run_root = repo_root / WORK_ROOT / "run"
    if work_run_root.exists():
        sh.rmtree(work_run_root)
    work_run_root.mkdir(parents=True, exist_ok=True)

    script = Path(__file__).resolve()
    py = sys.executable
    all_output_paths: list[str] = []
    all_diffs: list[str] = []
    case_reports: list[dict[str, Any]] = []
    last_cmd: list[str] = []
    all_ok = True

    for spec in cases_meta:
        run_name = str(spec.get("run_dir_name") or spec["case_id"])
        out_dir = work_run_root / run_name
        out_dir.mkdir(parents=True, exist_ok=True)
        cmd = [
            py,
            str(script),
            "--input",
            str(spec["input"].resolve()),
            "--output-dir",
            str(out_dir.resolve()),
            "--output-stem",
            spec["output_stem"],
        ]
        last_cmd = cmd
        proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            all_ok = False
            msg = proc.stderr.strip() or proc.stdout.strip() or f"exit {proc.returncode}"
            all_diffs.append(f"[{spec['case_id']}] optimize failed: {msg}")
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

        actual = out_dir / f"{spec['output_stem']}.svg"
        diffs = compare_svg_against_oracle(actual, spec["oracle_path"])
        output_paths = [
            p.relative_to(repo_root).as_posix()
            for p in sorted(out_dir.glob("*.svg"))
            if p.is_file()
        ]
        case_ok = not diffs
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

    report = _write_building_report(
        repo_root=repo_root,
        ok=all_ok,
        command=last_cmd,
        output_paths=all_output_paths,
        diffs=all_diffs,
        cases=case_reports,
        case_specs=cases_meta,
    )
    if all_ok:
        _write_eval_acceptable(repo_root, report=report)
        print(f"建置通過：{len(cases_meta)} 案測試通過")
        return 0
    for d in all_diffs:
        print(d, file=sys.stderr)
    return 1


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Optimize one SVG with SVGO preset-default.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md sample cases, diff against oracle SVGs, write building report and eval.json",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repo root (for --sample-build)")
    parser.add_argument("--input", type=Path, help="Source .svg path")
    parser.add_argument("--output", type=Path, help="Exact output .svg path")
    parser.add_argument("--output-dir", dest="output_dir", type=Path, help="Output directory")
    parser.add_argument("--output-stem", "--output_stem", dest="output_stem", default=None, help="Output file stem")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        raise SystemExit(run_sample_build(repo_root))

    if not args.input:
        _fail("--input is required unless --sample-build")

    input_path = args.input.resolve()
    output_path = _resolve_output_path(
        input_path=input_path,
        output=args.output.resolve() if args.output else None,
        output_dir=args.output_dir.resolve() if args.output_dir else None,
        output_stem=args.output_stem,
    )
    try:
        optimize_svg(input_path=input_path, output_path=output_path)
    except SystemExit as exc:
        if exc.code == 2 and args.output_dir is not None:
            from btai_core.btai_tool.house_workflow_reject_json import write_reject_json
            msg = "Input file is not a valid SVG document (expected XML with an svg root element)."
            write_reject_json(args.output_dir.resolve() / "reject.json", msg, ok=False)
        raise


if __name__ == "__main__":
    main()