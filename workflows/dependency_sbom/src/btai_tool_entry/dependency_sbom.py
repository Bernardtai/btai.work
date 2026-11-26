#!/usr/bin/env python3
"""dependency_sbom — CycloneDX-like sbom.json from requirements.txt or lock JSON (no registry)."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "dependency_sbom"
EVAL_FORMAT = "btai-house-building-eval/1"
SBOM_SPEC_VERSION = "1.4"


def detect_format(filename: str, content: str) -> str:
    if filename.endswith(".json") or content.strip().startswith("{"):
        return "lock_json"
    return "requirements"


def parse_requirements(content: str) -> list[dict[str, str]]:
    deps: list[dict[str, str]] = []
    for raw in content.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("-") or line.startswith("--"):
            continue
        line = line.split("#", 1)[0].strip()
        for sep in ("==", ">=", "<=", "~=", ">", "<"):
            if sep in line:
                name, version = line.split(sep, 1)
                name = name.strip()
                version = version.strip().split(";", 1)[0].strip()
                if name:
                    deps.append({"name": name, "version": version or "unknown"})
                break
        else:
            name = line.split(";", 1)[0].strip()
            if name:
                deps.append({"name": name, "version": "unknown"})
    return deps


def parse_lock_json(content: str) -> list[dict[str, str]]:
    data = json.loads(content)
    deps: list[dict[str, str]] = []
    if isinstance(data, dict) and isinstance(data.get("dependencies"), dict):
        for name, version in data["dependencies"].items():
            deps.append({"name": str(name), "version": str(version)})
    elif isinstance(data, dict) and isinstance(data.get("packages"), list):
        for pkg in data["packages"]:
            if isinstance(pkg, dict) and pkg.get("name"):
                deps.append(
                    {
                        "name": str(pkg["name"]),
                        "version": str(pkg.get("version", "unknown")),
                    }
                )
    return deps


def build_sbom(deps: list[dict[str, str]]) -> dict[str, Any]:
    components = [
        {
            "name": d["name"],
            "version": d["version"],
            "licenses": [],
        }
        for d in deps
    ]
    return {
        "bomFormat": "CycloneDX",
        "specVersion": SBOM_SPEC_VERSION,
        "components": components,
    }


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2
    try:
        raw = input_path.read_text(encoding="utf-8")
        fmt = detect_format(input_path.name, raw)
        if fmt == "lock_json":
            deps = parse_lock_json(raw)
        else:
            deps = parse_requirements(raw)
        if not deps:
            raise ValueError("no dependency coordinates found in input")
        sbom = build_sbom(deps)
    except (ValueError, json.JSONDecodeError) as exc:
        msg = str(exc)
        reject_path = output_dir / "reject.json"
        if reject_path.name == "reject.json":
            write_reject(reject_path, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2
    output_dir.mkdir(parents=True, exist_ok=True)
    out_path = output_dir / "sbom.json"
    out_path.write_text(json.dumps(sbom, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(out_path)
    return 0


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _ensure_btai_core_importable(repo_root: Path) -> None:
    src = repo_root / "packages" / "btai-core" / "src"
    entry = str(src.resolve())
    if src.is_dir() and entry not in sys.path:
        sys.path.insert(0, entry)


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any] | None = None) -> None:
    eval_path = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "eval.json"
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    evidence: list[dict[str, Any]] = []
    if report:
        for entry in report.get("file_inventory") or []:
            if isinstance(entry, dict):
                evidence.append(
                    {
                        "class": str(entry.get("kind") or "binary"),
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
        "meta": {"source": "dependency_sbom.py --sample-build", "oracle_match": True},
        "contract": (report or {}).get("contract"),
        "evidence": evidence[:40],
    }
    eval_path.write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(10):
        marker = cur / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample"
        if marker.is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    raise SystemExit("cannot find repo root")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/dependency_sbom.json",
        "output_kind": "json",
    }
    sample, sample_err = discover_building_sample(WORKFLOW_ID, repo_root=repo_root, row=row)
    ok, cmd, _outputs, summary, diffs, _err = execute_build_attempt(
        WORKFLOW_ID,
        row,
        repo_root=repo_root,
        sample=sample,
        err_reason=sample_err,
    )
    if not ok:
        for d in diffs:
            print(d, file=sys.stderr)
        print(summary, file=sys.stderr)
        return 1

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    if cmd:
        print(" ".join(cmd))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Build CycloneDX-like sbom.json from requirements.txt or lock JSON (no registry)."
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("input", type=Path, nargs="?", default=None, help="requirements.txt or lock JSON path")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory to write sbom.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input or args.output_dir is None:
        parser.error("input path and --output-dir are required unless --sample-build")
    return run(args.input.resolve(), args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())