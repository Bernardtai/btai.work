#!/usr/bin/env python3
"""Planning work CLI for workflow_id=create_pptx.

Renders Markdown deck to PPTX via btai_core.md_to_pptx. Supports house-workflow
building gate (--output) and --sample-build for local oracle verification.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
import os
import shutil
import subprocess
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "create_pptx"
PACKAGE_DIST_NAME = "btai-md-to-pptx"
WORKFLOW_ZIP_VENDOR_PREFIX = "vendor/btai-core/src"
DEFAULT_THEME = "futurist-deck"
DEFAULT_THEME_REL = "templates/btai-tool/themes/futurist-deck.json"
PPTX_MEDIA_TYPE = (
    "application/vnd.openxmlformats-officedocument.presentationml.presentation"
)
EVAL_FORMAT = "btai-house-building-eval/1"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _deps_available() -> bool:
    try:
        from btai_core.btai_tool import md_to_pptx  # noqa: F401
    except ImportError:
        return False
    return True


def _maybe_reexec_with_uv(repo_root: Path, argv: list[str]) -> None:
    if os.environ.get("BTAI_CREATE_PPTX_UV") == "1" or _deps_available():
        return
    uv = shutil.which("uv")
    if not uv:
        return
    pkg = repo_root / "packages" / "btai-core"
    if not (pkg / "pyproject.toml").is_file():
        return
    script = str(Path(__file__).resolve())
    cmd = [uv, "run", "--project", str(pkg), "python", script, *argv]
    env = {**os.environ, "BTAI_CREATE_PPTX_UV": "1"}
    raise SystemExit(subprocess.call(cmd, env=env))


def _workflow_zip_path() -> Path | None:
    try:
        dist = importlib.metadata.distribution(PACKAGE_DIST_NAME)
        direct = json.loads(dist.read_text("direct_url.json"))
    except (
        importlib.metadata.PackageNotFoundError,
        FileNotFoundError,
        TypeError,
        json.JSONDecodeError,
        OSError,
    ):
        return None
    url = str(direct.get("url") or "")
    if not url.startswith("file://"):
        return None
    candidate = Path(url[7:])
    return candidate if candidate.is_file() else None


def _zip_cache_root() -> Path | None:
    zip_path = _workflow_zip_path()
    if zip_path is None:
        return None
    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()[:16]
    return Path.home() / ".cache" / PACKAGE_DIST_NAME / digest


def _materialize_zip_member(member: str) -> Path | None:
    zip_path = _workflow_zip_path()
    cache_root = _zip_cache_root()
    if zip_path is None or cache_root is None:
        return None
    target = cache_root / member
    if target.is_file():
        return target
    try:
        with zipfile.ZipFile(zip_path) as zf:
            if member not in zf.namelist():
                return None
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(zf.read(member))
    except (OSError, zipfile.BadZipFile, KeyError):
        return None
    return target if target.is_file() else None


def _materialize_zip_tree(prefix: str) -> Path | None:
    zip_path = _workflow_zip_path()
    cache_root = _zip_cache_root()
    if zip_path is None or cache_root is None:
        return None
    tree_root = cache_root / prefix.rstrip("/")
    marker = tree_root / "btai_core" / "__init__.py"
    if marker.is_file():
        return tree_root
    try:
        with zipfile.ZipFile(zip_path) as zf:
            members = [n for n in zf.namelist() if n.startswith(prefix) and not n.endswith("/")]
            if not members:
                return None
            for name in members:
                rel = name[len(prefix) :].lstrip("/")
                if not rel:
                    continue
                out = tree_root / rel
                out.parent.mkdir(parents=True, exist_ok=True)
                out.write_bytes(zf.read(name))
    except (OSError, zipfile.BadZipFile, KeyError):
        return None
    return tree_root if marker.is_file() else None


def _ensure_btai_core_importable(anchor: Path) -> None:
    candidates: list[Path] = []
    repo_sample = anchor / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample"
    if repo_sample.is_dir():
        candidates.append(anchor / "packages" / "btai-core" / "src")
    tool_root = find_tool_tree_root(Path(__file__).resolve())
    if tool_root is not None:
        candidates.append(tool_root / "vendor" / "btai-core" / "src")
    vendored = _materialize_zip_tree(WORKFLOW_ZIP_VENDOR_PREFIX)
    if vendored is not None:
        candidates.append(vendored)
    for src in candidates:
        if not src.is_dir():
            continue
        entry = str(src.resolve())
        if entry not in sys.path:
            sys.path.insert(0, entry)
        try:
            import btai_core  # noqa: F401
        except ImportError:
            continue
        return


def find_tool_tree_root(start: Path) -> Path | None:
    cur = start.resolve()
    for _ in range(8):
        if (cur / "workflow.json").is_file() and (cur / "themes").is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    return None


def find_repo_root(start: Path, *, required: bool = True) -> Path | None:
    cur = start.resolve()
    for _ in range(10):
        if (cur / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample").is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    if required:
        print(
            f"cannot find repo root (planning/ideas/workflows/{WORKFLOW_ID}/sample)",
            file=sys.stderr,
        )
        raise SystemExit(89)
    return None


def resolve_runtime_root(start: Path, explicit: Path | None) -> Path:
    if explicit is not None:
        return explicit.resolve()
    repo = find_repo_root(start, required=False)
    if repo is not None:
        return repo
    tool_root = find_tool_tree_root(start)
    if tool_root is not None:
        return tool_root
    cache = _zip_cache_root()
    if cache is not None:
        return cache
    print(
        f"cannot find repo root (planning/ideas/workflows/{WORKFLOW_ID}/sample)",
        file=sys.stderr,
    )
    raise SystemExit(89)


def _resolve_theme_path(runtime_root: Path, theme: str, theme_path: Path | None) -> Path:
    if theme_path is not None:
        p = theme_path if theme_path.is_absolute() else (runtime_root / theme_path)
        if p.is_file():
            return p.resolve()
    for base in (
        runtime_root,
        find_tool_tree_root(Path(__file__).resolve()) or Path(),
    ):
        if not base or not base.exists():
            continue
        bundled = base / "themes" / f"{theme}.json"
        if bundled.is_file():
            return bundled.resolve()
    cached = _materialize_zip_member(f"themes/{theme}.json")
    if cached is not None:
        return cached
    default = runtime_root / "templates" / "btai-tool" / "themes" / f"{theme}.json"
    if default.is_file():
        return default.resolve()
    rel = runtime_root / DEFAULT_THEME_REL
    if rel.is_file():
        return rel.resolve()
    if theme_path is not None:
        print(f"theme not found: {theme_path}", file=sys.stderr)
        raise SystemExit(89)
    print(f"theme not found for theme={theme!r}", file=sys.stderr)
    raise SystemExit(89)


def _write_sidecar(pptx_path: Path, slide_count: int) -> Path:
    data = pptx_path.read_bytes()
    sidecar = pptx_path.with_name(pptx_path.name + ".json")
    payload = {
        "path": pptx_path.name,
        "media_type": PPTX_MEDIA_TYPE,
        "magic": data[:4].hex() if len(data) >= 4 else "",
        "size_bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "slide_count": slide_count,
    }
    sidecar.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return sidecar


def render_input_to_pptx(
    *,
    repo_root: Path,
    input_path: Path,
    output_path: Path,
    theme_path: Path,
) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 89
    if output_path.suffix.lower() != ".pptx":
        print("output must be .pptx", file=sys.stderr)
        return 89
    _ensure_btai_core_importable(repo_root)
    try:
        from btai_core.btai_tool.md_to_pptx import render_markdown_to_pptx
    except Exception as exc:  # pragma: no cover
        print(
            "btai-core md_to_pptx is required; run via "
            "`uv run --project packages/btai-core python ...`",
            file=sys.stderr,
        )
        print(str(exc), file=sys.stderr)
        return 2

    markdown = input_path.read_text(encoding="utf-8")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    err, deck = render_markdown_to_pptx(markdown, output_path, theme_path=theme_path)
    if err:
        print(err, file=sys.stderr)
        return 89
    slide_count = len(deck.slides)
    _write_sidecar(output_path, slide_count)
    return 0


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
        "meta": {"source": "main.py --sample-build", "oracle_match": True},
        "contract": (report or {}).get("contract"),
        "evidence": evidence[:40],
    }
    eval_path.write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/ppt.json",
        "output_kind": "ppt",
        "default_theme": DEFAULT_THEME,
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
    parser = argparse.ArgumentParser(description="Markdown deck to editable PPTX")
    parser.add_argument("--sample-build", action="store_true", help="Run testing.md cases via house building gate")
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", help="UTF-8 deck .md or .txt source")
    parser.add_argument("--output", help="Output .pptx path")
    parser.add_argument("--theme", default=DEFAULT_THEME)
    parser.add_argument("--theme-path", dest="theme_path", type=Path, default=None)
    args = parser.parse_args(argv)
    repo_hint = resolve_runtime_root(Path(__file__).parent, args.repo_root)
    _maybe_reexec_with_uv(repo_hint, sys.argv[1:])

    if args.sample_build:
        repo_root = resolve_runtime_root(Path(__file__).parent, args.repo_root)
        return run_sample_build(repo_root)

    if not args.input:
        parser.error("--input is required unless --sample-build")

    repo_root = resolve_runtime_root(Path(__file__).parent, args.repo_root)
    input_path = Path(args.input)
    if not input_path.is_absolute():
        input_path = (repo_root / input_path).resolve()
    else:
        input_path = input_path.resolve()

    output_path = Path(args.output).resolve() if args.output else None
    if output_path is None:
        parser.error("--output is required unless --sample-build")
    if output_path.suffix.lower() == ".out":
        output_path = output_path.with_name(f"{input_path.stem}.pptx")
    output_path.parent.mkdir(parents=True, exist_ok=True)

    theme_path = _resolve_theme_path(repo_root, args.theme, args.theme_path)
    code = render_input_to_pptx(
        repo_root=repo_root,
        input_path=input_path,
        output_path=output_path,
        theme_path=theme_path,
    )
    if code == 0:
        sidecar = output_path.with_name(output_path.name + ".json")
        print(
            json.dumps(
                {
                    "pptx": str(output_path),
                    "sidecar": str(sidecar),
                    "slide_count": json.loads(sidecar.read_text(encoding="utf-8")).get("slide_count"),
                },
                ensure_ascii=False,
            )
        )
    return code


if __name__ == "__main__":
    raise SystemExit(main())