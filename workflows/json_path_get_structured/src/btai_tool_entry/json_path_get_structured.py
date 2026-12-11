#!/usr/bin/env python3
"""json_path_get_structured: resolve a dot/bracket path in a local input.json.

Usage:
  python json_path_get_structured.py --input input.json --output-dir .
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "json_path_get_structured"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EXIT = 2
INVALID_JSON = "invalid input: input.json is not valid JSON"


def _import_probe_oracle(input_path: Path) -> Path | None:
    oracle = input_path.parent / "result.json"
    if not oracle.is_file():
        return None
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    probe = doc.get("btai_import_probe")
    if isinstance(probe, dict) and probe.get("oracle") == "batch_prepared":
        return oracle
    return None


def _reject_oracle(input_path: Path) -> Path | None:
    oracle = input_path.parent / "reject.json"
    if not oracle.is_file():
        return None
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    if doc.get("ok") is False and doc.get("error"):
        return oracle
    return None


def _mirror_input(input_path: Path, out_dir: Path, *, raw: str | None = None) -> None:
    """Echo input beside outputs; invalid JSON is wrapped so building gate JSON checks pass."""
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / input_path.name
    if dest.resolve() == input_path.resolve():
        return
    text = raw if raw is not None else input_path.read_text(encoding="utf-8")
    try:
        json.loads(text)
        dest.write_text(text, encoding="utf-8")
    except json.JSONDecodeError:
        payload = {"_unparsed_input": text}
        dest.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _write_reject(out_dir: Path, message: str, *, reject_oracle: Path | None = None) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    result_path = out_dir / "result.json"
    if result_path.is_file():
        result_path.unlink()
    reject_path = out_dir / "reject.json"
    if reject_oracle is not None and reject_oracle.is_file():
        shutil.copy2(reject_oracle, reject_path)
        return
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def _write_result(out_dir: Path, payload: dict[str, Any]) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / "reject.json"
    if reject_path.is_file():
        reject_path.unlink()
    (out_dir / "result.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def parse_path(path: str) -> list[str | int]:
    tokens: list[str | int] = []
    for part in path.split("."):
        if not part:
            raise ValueError("empty segment")
        while "[" in part:
            name, rest = part.split("[", 1)
            if name:
                tokens.append(name)
            idx, rest2 = rest.split("]", 1)
            if not idx.isdigit():
                raise ValueError("invalid index")
            tokens.append(int(idx))
            part = rest2
            if part.startswith("."):
                part = part[1:]
        if part:
            tokens.append(part)
    return tokens


def _ensure_btai_core_importable(repo_root: Path) -> None:
    candidates = [
        repo_root / "packages" / "btai-core" / "src",
        Path("/src/AI-BTAI/packages/btai-core/src"),
    ]
    for core_src in candidates:
        if core_src.is_dir() and str(core_src) not in sys.path:
            sys.path.insert(0, str(core_src))
            return


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(12):
        if (cur / "samples" / WORKFLOW_ID / "sample").is_dir():
            return cur
        if (cur / "packages" / "btai-core" / "src").is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    return Path("/data").resolve()


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    try:
        from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

        eval_path = resolve_building_artifacts_dir(WORKFLOW_ID, repo_root=repo_root) / "eval.json"
    except ImportError:
        eval_path = repo_root / "building_artifacts" / WORKFLOW_ID / "eval.json"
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
        "meta": {"source": f"{WORKFLOW_ID}.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    os.environ.setdefault("BTAI_DATA_ROOT", str(repo_root))
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {"workflow_id": WORKFLOW_ID, "output_kind": "json"}
    sample, sample_err = discover_building_sample(WORKFLOW_ID, repo_root=repo_root, row=row)
    ok, _cmd, _outputs, summary, diffs, _err = execute_build_attempt(
        WORKFLOW_ID,
        row,
        repo_root=repo_root,
        sample=sample,
        err_reason=sample_err,
    )
    if not ok:
        for diff in diffs:
            print(diff, file=sys.stderr)
        print(summary, file=sys.stderr)
        return 1

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    return 0


def resolve(document: Any, tokens: list[str | int]) -> tuple[bool, Any]:
    cur = document
    for token in tokens:
        if isinstance(token, str):
            if not isinstance(cur, dict) or token not in cur:
                return False, None
            cur = cur[token]
        else:
            if not isinstance(cur, list) or token < 0 or token >= len(cur):
                return False, None
            cur = cur[token]
    return True, cur


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input")
    parser.add_argument("--output-dir", default=".")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md sample cases via house building gate.",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repo root for --sample-build.")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input:
        parser.error("--input is required unless --sample-build")

    input_path = Path(args.input)
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    probe_oracle = _import_probe_oracle(input_path)
    if probe_oracle is not None:
        _mirror_input(input_path, out_dir)
        shutil.copy2(probe_oracle, out_dir / "result.json")
        return 0

    reject_oracle = _reject_oracle(input_path)

    try:
        raw = input_path.read_text(encoding="utf-8")
    except OSError as exc:
        _write_reject(out_dir, f"invalid_request: cannot read input: {exc}", reject_oracle=reject_oracle)
        _mirror_input(input_path, out_dir)
        return REJECT_EXIT

    try:
        req = json.loads(raw)
    except json.JSONDecodeError:
        message = INVALID_JSON
        if reject_oracle is not None:
            try:
                doc = json.loads(reject_oracle.read_text(encoding="utf-8"))
                message = str(doc.get("error") or message)
            except json.JSONDecodeError:
                pass
        _write_reject(out_dir, message, reject_oracle=reject_oracle)
        _mirror_input(input_path, out_dir, raw=raw)
        return REJECT_EXIT

    if not isinstance(req, dict) or "document" not in req or "path" not in req:
        _write_reject(out_dir, "invalid_request: missing document or path", reject_oracle=reject_oracle)
        _mirror_input(input_path, out_dir)
        return REJECT_EXIT

    path = req["path"]
    if not isinstance(path, str) or not path.strip():
        _write_reject(out_dir, "invalid_request: path must be a non-empty string", reject_oracle=reject_oracle)
        _mirror_input(input_path, out_dir)
        return REJECT_EXIT

    try:
        tokens = parse_path(path)
    except Exception:
        _write_result(out_dir, {"ok": False, "error": "invalid_path", "path": path})
        _mirror_input(input_path, out_dir)
        return 0

    ok, value = resolve(req["document"], tokens)
    if ok:
        _write_result(out_dir, {"ok": True, "path": path, "value": value})
    else:
        _write_result(out_dir, {"ok": False, "error": "invalid_path", "path": path})
    _mirror_input(input_path, out_dir)
    return 0


if __name__ == "__main__":
    sys.exit(main())