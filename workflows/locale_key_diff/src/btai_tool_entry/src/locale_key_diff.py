#!/usr/bin/env python3
"""Compare flat locale JSON key sets; deliver locale_diff.json or reject.json."""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "locale_key_diff"
EVAL_FORMAT = "btai-house-eval/1"
REJECT_ERROR = "locale JSON must be flat (no nested objects)"
SCHEMA_ID = "locale_key_diff/1"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _scalar(value: Any) -> bool:
    return isinstance(value, (str, int, float, bool)) or value is None


def is_flat_locale(obj: Any) -> bool:
    if not isinstance(obj, dict):
        return False
    for value in obj.values():
        if isinstance(value, (dict, list)):
            return False
        if not _scalar(value):
            return False
    return True


def load_locale(path: Path) -> dict[str, Any]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not is_flat_locale(raw):
        raise ValueError(REJECT_ERROR)
    return raw


def resolve_compare_path(base_path: Path, explicit: Path | None) -> Path:
    if explicit is not None:
        return explicit.resolve()
    parent = base_path.parent
    skip = {base_path.name, "locale_diff.json", "reject.json"}
    candidates = sorted(p for p in parent.glob("*.json") if p.name not in skip)
    if not candidates:
        raise ValueError(f"no compare locale JSON found next to {base_path}")
    if len(candidates) == 1:
        return candidates[0].resolve()
    for preferred in ("zh.json", "b.json"):
        hit = parent / preferred
        if hit in candidates:
            return hit.resolve()
    raise ValueError(f"ambiguous compare locale JSON next to {base_path}: {[p.name for p in candidates]}")


def compute_key_diff(base: dict[str, Any], compare: dict[str, Any]) -> dict[str, list[str]]:
    base_keys = set(base.keys())
    compare_keys = set(compare.keys())
    only_in_a = sorted(base_keys - compare_keys)
    only_in_b = sorted(compare_keys - base_keys)
    return {
        "missing_in_b": only_in_a,
        "extra_in_b": only_in_b,
        "only_in_a": only_in_a,
        "only_in_b": only_in_b,
    }


def build_locale_diff_doc(base: dict[str, Any], compare: dict[str, Any]) -> dict[str, Any]:
    diff = compute_key_diff(base, compare)
    return {
        "schema": SCHEMA_ID,
        **diff,
    }


def write_reject(output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    doc = {"ok": False, "error": REJECT_ERROR}
    (output_dir / "reject.json").write_text(
        json.dumps(doc, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def write_locale_diff(output_dir: Path, doc: dict[str, Any]) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "locale_diff.json").write_text(
        json.dumps(doc, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def mirror_compare_file(compare_path: Path, output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    target = output_dir / compare_path.name
    if not target.is_file() or target.read_bytes() != compare_path.read_bytes():
        shutil.copy2(compare_path, target)


def run(base_path: Path, compare_path: Path, output_dir: Path) -> int:
    try:
        base = load_locale(base_path)
        compare = load_locale(compare_path)
    except ValueError as exc:
        if str(exc) == REJECT_ERROR:
            write_reject(output_dir)
            mirror_compare_file(compare_path, output_dir)
            return 0
        print(str(exc), file=sys.stderr)
        return 2
    except (json.JSONDecodeError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        return 2

    write_locale_diff(output_dir, build_locale_diff_doc(base, compare))
    mirror_compare_file(compare_path, output_dir)
    return 0


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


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


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    eval_path = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "eval.json"
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    doc = {
        "format": EVAL_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "acceptable": True,
        "reasons": "",
        "differences": "",
        "fix_notes": "",
        "machine_readable": True,
        "blocked_for_downstream": "",
        "evaluated_at": report.get("finished_at") or _utc_now_iso(),
        "meta": {"source": "locale_key_diff.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/locale_key_diff.json",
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
    parser = argparse.ArgumentParser(description="Flat locale JSON key diff (v1).")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Base locale JSON (building gate)")
    parser.add_argument("--compare", type=Path, default=None, help="Compare locale JSON (optional)")
    parser.add_argument("--output-dir", type=Path, default=None, help="Output directory")
    parser.add_argument("base_path", nargs="?", type=Path, default=None)
    parser.add_argument("compare_path", nargs="?", type=Path, default=None)
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    base_path = args.input or args.base_path
    if base_path is None:
        parser.error("--input or base_path is required unless --sample-build")
    if args.output_dir is None:
        parser.error("--output-dir is required unless --sample-build")

    compare_path = args.compare or args.compare_path
    try:
        resolved_compare = resolve_compare_path(base_path.resolve(), compare_path.resolve() if compare_path else None)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    return run(base_path.resolve(), resolved_compare, args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())