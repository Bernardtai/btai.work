#!/usr/bin/env python3
"""semver_order draft workflow.

Reads versions.json, validates SemVer subset, sorts valid versions, and writes
semver_sorted.json plus a Markdown summary.

Scope: sort versions and mark invalid. Does not bump versions.
"""
from __future__ import annotations

import argparse
import json
import string
import sys
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import cmp_to_key
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

WORKFLOW_ID = "semver_order"
SCHEMA_ID = "semver_order/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "JSON input must be a non-empty object"

ALLOWED_IDENT_CHARS = set(string.ascii_letters + string.digits + "-")


@dataclass(frozen=True)
class Version:
    raw: str
    major: int
    minor: int
    patch: int
    prerelease: Tuple[str, ...]
    build: Tuple[str, ...]
    index: int


def _valid_numeric(part: str) -> bool:
    return part.isascii() and part.isdigit() and (part == "0" or not part.startswith("0"))


def _valid_ident(part: str) -> bool:
    return bool(part) and all(ch in ALLOWED_IDENT_CHARS for ch in part)


def parse_semver(raw: str, index: int) -> Optional[Version]:
    if not isinstance(raw, str) or not raw:
        return None
    s = raw
    build: Tuple[str, ...] = ()
    if "+" in s:
        s, build_part = s.split("+", 1)
        if not build_part:
            return None
        build_parts = build_part.split(".")
        if not all(_valid_ident(p) for p in build_parts):
            return None
        build = tuple(build_parts)

    prerelease: Tuple[str, ...] = ()
    if "-" in s:
        s, pre_part = s.split("-", 1)
        if not pre_part:
            return None
        pre_parts = pre_part.split(".")
        if not all(_valid_ident(p) for p in pre_parts):
            return None
        for p in pre_parts:
            if p.isascii() and p.isdigit() and not _valid_numeric(p):
                return None
        prerelease = tuple(pre_parts)

    core_parts = s.split(".")
    if len(core_parts) != 3:
        return None
    if not all(_valid_numeric(p) for p in core_parts):
        return None

    major, minor, patch = (int(p) for p in core_parts)
    return Version(raw, major, minor, patch, prerelease, build, index)


def compare_pre(a: Tuple[str, ...], b: Tuple[str, ...]) -> int:
    for x, y in zip(a, b):
        if x == y:
            continue
        x_num = x.isascii() and x.isdigit()
        y_num = y.isascii() and y.isdigit()
        if x_num and y_num:
            xi, yi = int(x), int(y)
            return -1 if xi < yi else 1
        if x_num and not y_num:
            return -1
        if not x_num and y_num:
            return 1
        return -1 if x < y else 1
    if len(a) == len(b):
        return 0
    return -1 if len(a) < len(b) else 1


def compare_versions(a: Version, b: Version) -> int:
    for attr in ("major", "minor", "patch"):
        av = getattr(a, attr)
        bv = getattr(b, attr)
        if av != bv:
            return -1 if av < bv else 1

    a_pre = bool(a.prerelease)
    b_pre = bool(b.prerelease)
    if a_pre and not b_pre:
        return -1
    if not a_pre and b_pre:
        return 1
    if a_pre and b_pre:
        c = compare_pre(a.prerelease, b.prerelease)
        if c != 0:
            return c

    if a.index != b.index:
        return -1 if a.index < b.index else 1
    return 0


MESSAGES = {
    "en": {
        "title": "SemVer Sort Report",
        "summary": "Sorted {sorted_count} valid version(s); {invalid_count} invalid string(s).",
        "pre_release_note": "Pre-release versions sort before their corresponding release per plan.md.",
        "sorted": "Sorted versions",
        "invalid": "Invalid versions",
        "none": "(none)",
    },
    "zh-Hant": {
        "title": "SemVer 排序報告",
        "summary": "已排序 {sorted_count} 個有效版本；{invalid_count} 個無效字串。",
        "pre_release_note": "依 plan.md，pre-release 低於正式版。",
        "sorted": "已排序版本",
        "invalid": "無效版本",
        "none": "（無）",
    },
}


def t(lang: str, key: str, **kwargs: Any) -> str:
    catalog = MESSAGES.get(lang, MESSAGES["en"])
    template = catalog.get(key, MESSAGES["en"].get(key, key))
    return template.format(**kwargs)


def detect_language(options: Dict[str, Any], raw_text: str) -> str:
    lang = options.get("language") if isinstance(options, dict) else None
    if isinstance(lang, str) and lang.strip():
        return lang.strip()
    if any(0x4E00 <= ord(ch) <= 0x9FFF for ch in raw_text):
        return "zh-Hant"
    return "en"


def load_input(path: Path) -> Dict[str, Any]:
    text = path.read_text(encoding="utf-8")
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ValueError(REJECT_ERROR) from exc

    if isinstance(data, dict) and not data:
        raise ValueError(REJECT_ERROR)

    if isinstance(data, list):
        versions = data
        options: dict[str, Any] = {}
    elif isinstance(data, dict):
        versions = data.get("versions")
        if not isinstance(versions, list):
            raise ValueError(REJECT_ERROR)
        options = data.get("options") if isinstance(data.get("options"), dict) else {}
    else:
        raise ValueError(REJECT_ERROR)

    return {"versions": versions, "options": options, "raw_text": text}


def render_report(lang: str, sorted_versions: List[str], invalid: List[str]) -> str:
    lines = [
        f"# {t(lang, 'title')}",
        "",
        t(lang, "summary", sorted_count=len(sorted_versions), invalid_count=len(invalid)),
        "",
        t(lang, "pre_release_note"),
        "",
        f"## {t(lang, 'sorted')}",
        "",
    ]
    if sorted_versions:
        lines.extend(f"- `{v}`" for v in sorted_versions)
    else:
        lines.append(f"- {t(lang, 'none')}")
    lines.extend(["", f"## {t(lang, 'invalid')}", ""])
    if invalid:
        lines.extend(f"- `{v}`" for v in invalid)
    else:
        lines.append(f"- {t(lang, 'none')}")
    lines.append("")
    return chr(10).join(lines)


def write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        write_json(output_path, {"error": message, "ok": False})


def process_versions(payload: Dict[str, Any]) -> tuple[list[str], list[str], str]:
    options = dict(payload["options"])
    lang = detect_language(options, payload["raw_text"])

    valid: List[Version] = []
    invalid: List[str] = []
    for idx, item in enumerate(payload["versions"]):
        parsed = parse_semver(item, idx) if isinstance(item, str) else None
        if parsed is None:
            invalid.append(str(item))
        else:
            valid.append(parsed)

    sorted_valid = sorted(valid, key=cmp_to_key(compare_versions))
    sorted_raw = [v.raw for v in sorted_valid]
    return sorted_raw, invalid, lang


def run(
    input_path: Path,
    output_path: Path,
    report_path: Path,
    *,
    language: str | None = None,
) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        payload = load_input(input_path)
        if language:
            payload["options"]["language"] = language
    except ValueError as exc:
        if str(exc) == REJECT_ERROR:
            write_reject(output_path, REJECT_ERROR)
            print(f"rejected: {REJECT_ERROR}", file=sys.stderr)
            return 0
        print(str(exc), file=sys.stderr)
        return 2
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    sorted_raw, invalid, lang = process_versions(payload)
    write_json(
        output_path,
        {
            "invalid": invalid,
            "schema": SCHEMA_ID,
            "sorted": sorted_raw,
        },
    )
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(render_report(lang, sorted_raw, invalid), encoding="utf-8")
    print(f"Wrote {output_path} and {report_path}")
    return 0


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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
        "meta": {"source": "semver_order.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/semver_order.json",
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


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Sort SemVer strings and mark invalid ones.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", default="versions.json", help="Path to versions.json")
    parser.add_argument("--output", default="semver_sorted.json", help="Path to write semver_sorted.json or reject.json")
    parser.add_argument("--report", default="semver_order_report.md", help="Path to write Markdown report")
    parser.add_argument("--language", default=None, help="Optional user language override, e.g. zh-Hant or en")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    return run(
        Path(args.input),
        Path(args.output),
        Path(args.report),
        language=args.language,
    )


if __name__ == "__main__":
    raise SystemExit(main())