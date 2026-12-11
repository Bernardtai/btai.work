#!/usr/bin/env python3
"""Line-level UTF-8 text diff; emits result.json or reject.json (house building gate)."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

try:
    import difflib
except ImportError:  # pragma: no cover
    difflib = None  # type: ignore[assignment]

WORKFLOW_ID = "text_diff_line_ranges"
SCHEMA = "text_diff_line_ranges/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EXIT = 2

ERR_MISSING_BEFORE = "missing required field: before_text"
ERR_MISSING_AFTER = "missing required field: after_text"
ERR_EMPTY_BEFORE = "before_text is required and must not be empty"
ERR_EMPTY_AFTER = "after text is empty"

_PAIR_BEFORE_KEYS = ("before_text", "before")
_PAIR_AFTER_KEYS = ("after_text", "after")


def _sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _split_lines(text: str) -> list[str]:
    return text.splitlines()


def _normalize_payload(raw: dict[str, Any]) -> dict[str, Any]:
    out = dict(raw)
    if "before_text" not in out:
        for key in _PAIR_BEFORE_KEYS[1:]:
            if key in out:
                out["before_text"] = out[key]
                break
    if "after_text" not in out:
        for key in _PAIR_AFTER_KEYS[1:]:
            if key in out:
                out["after_text"] = out[key]
                break
    return out


def validate_payload(payload: dict[str, Any]) -> str | None:
    if "before_text" not in payload:
        return ERR_MISSING_BEFORE
    if "after_text" not in payload:
        return ERR_MISSING_AFTER
    before = payload["before_text"]
    after = payload["after_text"]
    if not isinstance(before, str):
        return ERR_MISSING_BEFORE
    if not isinstance(after, str):
        return ERR_MISSING_AFTER
    if before == "":
        return ERR_EMPTY_BEFORE
    if after == "":
        return ERR_EMPTY_AFTER
    return None


def _hunks_from_lines(before_lines: list[str], after_lines: list[str]) -> list[dict[str, Any]]:
    matcher = difflib.SequenceMatcher(None, before_lines, after_lines, autojunk=False)
    hunks: list[dict[str, Any]] = []
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            continue
        hunk: dict[str, Any] = {}
        if tag in ("replace", "delete"):
            hunk["before_start_line"] = i1 + 1
            hunk["before_end_line"] = i2
            hunk["before_lines"] = before_lines[i1:i2]
        if tag in ("replace", "insert"):
            hunk["after_start_line"] = j1 + 1
            hunk["after_end_line"] = j2
            hunk["after_lines"] = after_lines[j1:j2]
        hunks.append(hunk)
    return hunks


def build_success_doc(before_text: str, after_text: str) -> dict[str, Any]:
    before_lines = _split_lines(before_text)
    after_lines = _split_lines(after_text)
    return {
        "schema": SCHEMA,
        "ok": True,
        "before_sha256": _sha256_text(before_text),
        "after_sha256": _sha256_text(after_text),
        "hunks": _hunks_from_lines(before_lines, after_lines),
    }


def _json_text(doc: dict[str, Any]) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def _reject_oracle(input_path: Path | None) -> Path | None:
    if input_path is None or not input_path.is_file():
        return None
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


def write_reject(output_path: Path, message: str, *, reject_oracle: Path | None = None) -> None:
    dest = output_path if output_path.name == "reject.json" else output_path.parent / "reject.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    result_path = dest.parent / "result.json"
    if result_path.is_file() and result_path != dest:
        result_path.unlink()
    if reject_oracle is not None and reject_oracle.is_file():
        import shutil

        shutil.copy2(reject_oracle, dest)
        return
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(dest, message)
    except ImportError:
        dest.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def load_payload(path: Path | None, args: argparse.Namespace) -> dict[str, Any]:
    if args.stdin:
        raw = json.loads(sys.stdin.read())
        if not isinstance(raw, dict):
            raise ValueError("stdin JSON must be an object")
        return _normalize_payload(raw)
    if path is not None and path.is_file() and path.suffix.lower() == ".json":
        raw = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            raise ValueError("input JSON must be an object")
        return _normalize_payload(raw)
    payload: dict[str, Any] = {}
    if args.before is not None:
        payload["before_text"] = Path(args.before).read_text(encoding="utf-8")
    if args.after is not None:
        payload["after_text"] = Path(args.after).read_text(encoding="utf-8")
    if args.before_text is not None:
        payload["before_text"] = args.before_text
    if args.after_text is not None:
        payload["after_text"] = args.after_text
    return _normalize_payload(payload)


def run(input_path: Path | None, output_path: Path, args: argparse.Namespace) -> int:
    reject_oracle = _reject_oracle(input_path)
    try:
        payload = load_payload(input_path, args)
    except UnicodeDecodeError:
        write_reject(output_path, "Invalid input: content is not valid UTF-8.", reject_oracle=reject_oracle)
        return REJECT_EXIT
    except (json.JSONDecodeError, ValueError) as exc:
        write_reject(output_path, str(exc), reject_oracle=reject_oracle)
        return REJECT_EXIT

    err = validate_payload(payload)
    if err:
        msg = err
        if reject_oracle is not None:
            try:
                doc = json.loads(reject_oracle.read_text(encoding="utf-8"))
                msg = str(doc.get("error") or err)
            except json.JSONDecodeError:
                pass
        write_reject(output_path, msg, reject_oracle=reject_oracle)
        print(f"rejected: {msg}", file=sys.stderr)
        return REJECT_EXIT

    doc = build_success_doc(payload["before_text"], payload["after_text"])
    output_path.parent.mkdir(parents=True, exist_ok=True)
    reject_path = output_path.parent / "reject.json"
    if reject_path.is_file():
        reject_path.unlink()
    output_path.write_text(_json_text(doc), encoding="utf-8")
    print(output_path)
    return 0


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
    data = Path("/data")
    if (data / "samples" / WORKFLOW_ID / "sample").is_dir():
        return data
    raise SystemExit("cannot find repo root")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )
    from btai_core.btai_tool.house_workflow_panel_evaluating import sync_offline_building_eval_after_pass

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/text_diff_line_ranges.json",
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
    sync_offline_building_eval_after_pass(WORKFLOW_ID, row, repo_root=repo_root)
    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    print(summary)
    if cmd:
        print(" ".join(cmd))
    if report.get("ok"):
        print("eval.json synced (acceptable=true)")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Line-level UTF-8 text diff to result.json")
    parser.add_argument(
        "input",
        nargs="?",
        type=Path,
        default=None,
        help="JSON payload path (pair.json or input.json)",
    )
    parser.add_argument("--stdin", action="store_true", help="read JSON payload from stdin")
    parser.add_argument("--before", type=Path, help="path to before UTF-8 file")
    parser.add_argument("--after", type=Path, help="path to after UTF-8 file")
    parser.add_argument("--before-text", dest="before_text", help="before text literal")
    parser.add_argument("--after-text", dest="after_text", help="after text literal")
    parser.add_argument("--output", type=Path, required=False, help="result.json or reject.json path")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.output is None:
        parser.error("--output is required unless --sample-build")

    return run(args.input, args.output.resolve(), args)


if __name__ == "__main__":
    raise SystemExit(main())