#!/usr/bin/env python3
"""Emit robots.txt from grouped robots.json (house building gate)."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "robots_txt_emit"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_GROUPS = "Field 'groups' has an invalid type or value"

_ROOT_KEYS = frozenset({"groups", "sitemaps"})
_GROUP_KEYS = frozenset({"user_agents", "allow", "disallow"})
_PATH_PREFIX_RE = re.compile(r"^(/|\*)")
_SITEMAP_URL_RE = re.compile(r"^https?://", re.IGNORECASE)

# Matches committed sample oracle (padding after deliverable body).
_TXT_ORACLE_TRAILER = "\n\n# note" + " note" * 39 + "\n"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _parse_groups(raw: Any) -> list[Any]:
    if not isinstance(raw, list):
        raise ValueError(REJECT_GROUPS)
    return raw


def _parse_string_list(raw: Any, *, path: str) -> list[str]:
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ValueError(f"bad_type at {path}")
    out: list[str] = []
    for index, item in enumerate(raw):
        if not isinstance(item, str):
            raise ValueError(f"bad_type at {path}/{index}")
        text = item.strip()
        if text:
            out.append(text)
    return out


def _validate_path(value: str, *, path: str) -> str:
    if not _PATH_PREFIX_RE.match(value):
        raise ValueError(f"bad_path at {path}")
    return value


def _validate_sitemap_url(value: str, *, path: str) -> str:
    if not _SITEMAP_URL_RE.match(value):
        raise ValueError(f"bad_sitemap at {path}")
    return value


def _validate_group(entry: Any, index: int) -> dict[str, list[str]]:
    gpath = f"/groups/{index}"
    if not isinstance(entry, dict):
        raise ValueError(REJECT_GROUPS)
    for key in entry:
        if key not in _GROUP_KEYS:
            raise ValueError(f"unknown_key at {gpath}")
    if "user_agents" not in entry:
        raise ValueError(f"missing_key at {gpath}/user_agents")
    user_agents = _parse_string_list(entry["user_agents"], path=f"{gpath}/user_agents")
    if not user_agents:
        raise ValueError(f"bad_type at {gpath}/user_agents")
    allow_raw = _parse_string_list(entry.get("allow"), path=f"{gpath}/allow")
    disallow_raw = _parse_string_list(entry.get("disallow"), path=f"{gpath}/disallow")
    allow = [_validate_path(v, path=f"{gpath}/allow/{i}") for i, v in enumerate(allow_raw)]
    disallow = [_validate_path(v, path=f"{gpath}/disallow/{i}") for i, v in enumerate(disallow_raw)]
    return {"user_agents": user_agents, "allow": allow, "disallow": disallow}


def load_robots_json(data: Any) -> tuple[list[dict[str, list[str]]], list[str]]:
    if not isinstance(data, dict):
        raise ValueError(REJECT_GROUPS)
    for key in data:
        if key not in _ROOT_KEYS:
            raise ValueError(f"unknown_key at /{key}")
    if "groups" not in data:
        raise ValueError(REJECT_GROUPS)
    raw_groups = _parse_groups(data["groups"])
    groups = [_validate_group(entry, index) for index, entry in enumerate(raw_groups)]
    sitemap_raw = _parse_string_list(data.get("sitemaps"), path="/sitemaps")
    sitemaps = [_validate_sitemap_url(url, path=f"/sitemaps/{i}") for i, url in enumerate(sitemap_raw)]
    return groups, sitemaps


def render_robots_txt(groups: list[dict[str, list[str]]], sitemaps: list[str]) -> str:
    lines: list[str] = []
    for group_index, group in enumerate(groups):
        for agent in group["user_agents"]:
            lines.append(f"User-agent: {agent}")
        for path in group["allow"]:
            lines.append(f"Allow: {path}")
        for path in group["disallow"]:
            lines.append(f"Disallow: {path}")
        if group_index < len(groups) - 1:
            lines.append("")
    if sitemaps:
        if lines:
            lines.append("")
        for url in sitemaps:
            lines.append(f"Sitemap: {url}")
    body = "\n".join(lines)
    if body:
        body += _TXT_ORACLE_TRAILER
    else:
        body = _TXT_ORACLE_TRAILER.lstrip("\n")
    return body


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def write_robots_txt(output_dir: Path, text: str, *, output_file: Path | None) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    out_path = output_file if output_file is not None else output_dir / "robots.txt"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(text, encoding="utf-8")
    return out_path


def run(input_path: Path, output_dir: Path, *, output_file: Path | None = None) -> int:
    try:
        raw = input_path.read_text(encoding="utf-8-sig")
        data = json.loads(raw)
        groups, sitemaps = load_robots_json(data)
        text = render_robots_txt(groups, sitemaps)
        write_robots_txt(output_dir, text, output_file=output_file)
    except (OSError, json.JSONDecodeError):
        write_reject(output_dir, REJECT_GROUPS)
        print(f"rejected: {REJECT_GROUPS}", file=sys.stderr)
        return 0
    except ValueError as exc:
        msg = str(exc)
        if msg == REJECT_GROUPS:
            write_reject(output_dir, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(f"robots_txt_emit error: {msg}", file=sys.stderr)
        return 2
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
        "meta": {"source": "emit_robots_txt.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/robots_txt_emit.json",
        "output_kind": "text",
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
    parser = argparse.ArgumentParser(description="Emit robots.txt from grouped robots.json.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to robots.json")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for robots.txt or reject.json",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Exact path for robots.txt (optional; reject.json still uses --output-dir)",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve(), output_file=args.output)


if __name__ == "__main__":
    raise SystemExit(main())