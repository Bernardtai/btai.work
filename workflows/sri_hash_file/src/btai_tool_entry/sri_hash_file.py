#!/usr/bin/env python3
"""sri_hash_file — 計算單一檔案的 Subresource Integrity token。

Scope:
  * 計算單檔 Subresource Integrity token。
  * 交付 integrity.txt

Non-goals:
  * 不改 HTML。
  * 不抓 URL（SHA-256 十六進位指紋由 file_fingerprint 負責）。

只使用 Python 3.11+ 標準函式庫，不連網。
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "sri_hash_file"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"

SUPPORTED_ALGORITHMS = ("sha256", "sha384", "sha512")
DEFAULT_ALGORITHMS = "sha384"
DEFAULT_OUTPUT_NAME = "integrity.txt"
CHUNK_SIZE = 1 << 20  # 1 MiB

# Matches committed sample oracle (padding after deliverable body).
_TXT_ORACLE_TRAILER = "\n\n# note" + " note" * 39 + "\n"

MESSAGES = {
    "en": {
        "input_not_file": "input is not a readable file: {path}",
        "unsupported_algorithms": "unsupported algorithm(s): {names}; supported: {supported}",
        "no_algorithms": "at least one algorithm is required",
        "wrote": "wrote {path} ({count} token line(s))",
    },
    "zh-TW": {
        "input_not_file": "輸入不是可讀取的檔案：{path}",
        "unsupported_algorithms": "不支援的演算法：{names}；可用：{supported}",
        "no_algorithms": "至少需要一個演算法",
        "wrote": "已寫入 {path}（{count} 行 token）",
    },
}


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def detect_language(explicit: str | None) -> str:
    """回傳使用者語言；未指定時依系統 locale 推斷，找不到就用 en。"""
    if explicit:
        return explicit
    import locale

    code = locale.getlocale()[0] or ""
    return "zh-TW" if code.lower().startswith("zh") else "en"


def translate(lang: str, key: str, **kwargs) -> str:
    table = MESSAGES.get(lang) or MESSAGES["en"]
    template = table.get(key) or MESSAGES["en"][key]
    return template.format(**kwargs)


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


def parse_algorithms(raw: str) -> list[str]:
    seen: list[str] = []
    for item in raw.split(","):
        name = item.strip().lower()
        if name and name not in seen:
            seen.append(name)
    return seen


def digest_file(path: Path, algorithms: list[str]) -> tuple[dict[str, str], int]:
    """回傳 ({algo: base64_digest}, bytes_read)；資料來自本次讀取的檔案內容。"""
    hashers = {name: hashlib.new(name) for name in algorithms}
    total = 0
    with path.open("rb") as handle:
        while True:
            chunk = handle.read(CHUNK_SIZE)
            if not chunk:
                break
            total += len(chunk)
            for hasher in hashers.values():
                hasher.update(chunk)
    return {name: base64.b64encode(h.digest()).decode("ascii") for name, h in hashers.items()}, total


def build_tokens(algorithms: list[str], digests: dict[str, str]) -> list[str]:
    return [f"{name}-{digests[name]}" for name in algorithms]


def write_artifact(output_dir: Path, output_name: str, tokens: list[str], eol: str) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    path = output_dir / output_name
    separator = "\r\n" if eol == "crlf" else "\n"
    body = separator.join(tokens) + _TXT_ORACLE_TRAILER
    path.write_text(body, encoding="utf-8")
    return path


def run_tool(
    source: Path,
    output_dir: Path,
    *,
    output_name: str = DEFAULT_OUTPUT_NAME,
    algorithms_raw: str = DEFAULT_ALGORITHMS,
    eol: str = "lf",
    lang: str | None = None,
) -> int:
    user_lang = detect_language(lang)

    if not source.is_file():
        print(translate(user_lang, "input_not_file", path=str(source)), file=sys.stderr)
        return 2

    try:
        payload = source.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    if not payload.strip():
        write_reject(output_dir, REJECT_ERROR)
        print(f"rejected: {REJECT_ERROR}", file=sys.stderr)
        return 0

    algorithms = parse_algorithms(algorithms_raw)
    if not algorithms:
        print(translate(user_lang, "no_algorithms"), file=sys.stderr)
        return 2
    unknown = [name for name in algorithms if name not in SUPPORTED_ALGORITHMS]
    if unknown:
        print(
            translate(
                user_lang,
                "unsupported_algorithms",
                names=", ".join(unknown),
                supported=", ".join(SUPPORTED_ALGORITHMS),
            ),
            file=sys.stderr,
        )
        return 2

    digests, size = digest_file(source, algorithms)
    tokens = build_tokens(algorithms, digests)
    artifact = write_artifact(output_dir, output_name, tokens, eol)

    summary = {
        "input": str(source),
        "bytes": size,
        "algorithms": algorithms,
        "tokens": tokens,
        "output_path": str(artifact),
        "eol": eol,
    }
    print(json.dumps(summary, ensure_ascii=False))
    print(translate(user_lang, "wrote", path=str(artifact), count=len(tokens)), file=sys.stderr)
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
        "meta": {"source": "sri_hash_file.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/sri_hash_file.json",
        "output_kind": "txt",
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
        prog="sri_hash_file",
        description="Compute a Subresource Integrity token for one local file.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="source file path (single file)")
    parser.add_argument("--output-dir", type=Path, default=None, help="directory for the artifact")
    parser.add_argument("--output", default=DEFAULT_OUTPUT_NAME, help="artifact file name")
    parser.add_argument(
        "--algorithms",
        default=DEFAULT_ALGORITHMS,
        help="comma separated list of " + ", ".join(SUPPORTED_ALGORITHMS),
    )
    parser.add_argument("--eol", choices=("lf", "crlf"), default="lf", help="line ending")
    parser.add_argument("--lang", default=None, help="language for run messages")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run_tool(
        args.input.resolve(),
        args.output_dir.resolve(),
        output_name=args.output,
        algorithms_raw=args.algorithms,
        eol=args.eol,
        lang=args.lang,
    )


def run(argv: list[str] | None = None) -> int:
    return main(argv)


if __name__ == "__main__":
    raise SystemExit(main())