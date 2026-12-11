#!/usr/bin/env python3
"""Planning work CLI for workflow_id=create_docx.

Renders Markdown to DOCX via btai_core.md_to_docx. Supports house-workflow
building gate (--output-dir) and optional --sample-build for local verification.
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

WORKFLOW_ID = "create_docx"
PACKAGE_DIST_NAME = "btai-md-to-docx"
WORKFLOW_ZIP_VENDOR_PREFIX = "vendor/btai-core/src"
DEFAULT_THEME = "chart-doc"
DEFAULT_OUTPUT_STEM = "report"
DOCX_MEDIA_TYPE = (
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)
EVAL_FORMAT = "btai-house-building-eval/1"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _deps_available() -> bool:
    try:
        import markdown_it  # noqa: F401
    except ImportError:
        return False
    return True


def _maybe_reexec_with_uv(repo_root: Path, argv: list[str]) -> None:
    if os.environ.get("BTAI_CREATE_DOCX_UV") == "1" or _deps_available():
        return
    uv = shutil.which("uv")
    if not uv:
        return
    pkg = repo_root / "packages" / "btai-core"
    if not (pkg / "pyproject.toml").is_file():
        return
    script = str(Path(__file__).resolve())
    cmd = [uv, "run", "--project", str(pkg), "python", script, *argv]
    env = {**os.environ, "BTAI_CREATE_DOCX_UV": "1"}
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


def _ensure_btai_core_importable(anchor: Path) -> None:
    candidates: list[Path] = []
    repo_sample = anchor / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample"
    if repo_sample.is_dir():
        candidates.append(anchor / "packages" / "btai-core" / "src")
    tool_root = find_tool_tree_root(Path(__file__).resolve())
    if tool_root is not None:
        bundled = tool_root / "vendor" / "btai-core" / "src"
        candidates.append(bundled)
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
    if theme_path is not None:
        print(f"theme JSON not found: {theme_path}", file=sys.stderr)
        raise SystemExit(89)
    print(f"theme JSON not found for theme={theme!r}", file=sys.stderr)
    raise SystemExit(89)


def _write_sidecar(docx_path: Path) -> Path:
    data = docx_path.read_bytes()
    sidecar = docx_path.with_name(docx_path.name + ".json")
    payload = {
        "path": docx_path.name,
        "media_type": DOCX_MEDIA_TYPE,
        "magic": data[:4].hex() if len(data) >= 4 else "",
        "size_bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
    }
    sidecar.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return sidecar


def render_input_to_docx(
    *,
    repo_root: Path,
    input_path: Path,
    output_path: Path,
    theme: str,
    theme_path: Path,
    locale: str | None = None,
) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 89
    _ensure_btai_core_importable(repo_root)
    try:
        from btai_core.btai_tool.md_to_docx import render_markdown_to_docx, video_content_rejection
    except Exception as exc:  # pragma: no cover
        print(
            "btai-core md_to_docx is required; run via "
            "`uv run --project packages/btai-core python ...`",
            file=sys.stderr,
        )
        print(str(exc), file=sys.stderr)
        return 2

    markdown = input_path.read_text(encoding="utf-8")
    video_reason = video_content_rejection(markdown)
    if video_reason:
        print(video_reason, file=sys.stderr)
        return 89
    code, _parsed = render_markdown_to_docx(
        markdown,
        output_path,
        theme=theme,
        theme_path=theme_path,
        case_id=WORKFLOW_ID,
    )
    if code != 0:
        return code
    _write_sidecar(output_path)
    return 0


def _compare_case_to_oracle(
    *,
    repo_root: Path,
    out_dir: Path,
    oracle_dir: Path,
    output_stem: str,
) -> tuple[bool, list[str]]:
    diffs: list[str] = []
    docx_name = f"{output_stem}.docx"
    sidecar_name = f"{docx_name}.json"
    actual_docx = out_dir / docx_name
    if not actual_docx.is_file():
        diffs.append(f"missing output {docx_name}")
        return False, diffs

    oracle_sidecar = oracle_dir / sidecar_name
    actual_sidecar = out_dir / sidecar_name
    if oracle_sidecar.is_file():
        if not actual_sidecar.is_file():
            diffs.append(f"missing sidecar {sidecar_name}")
        else:
            try:
                act_j = json.loads(actual_sidecar.read_text(encoding="utf-8"))
                exp_j = json.loads(oracle_sidecar.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                diffs.append(f"{sidecar_name} invalid JSON")
            else:
                doc_bytes = actual_docx.read_bytes()
                act_digest = hashlib.sha256(doc_bytes).hexdigest()
                if act_j.get("sha256") != act_digest:
                    diffs.append(f"{sidecar_name} sha256 does not match {docx_name} bytes")
                if int(act_j.get("size_bytes", -1)) != len(doc_bytes):
                    diffs.append(f"{sidecar_name} size_bytes does not match {docx_name}")
                for key in ("path", "media_type"):
                    if act_j.get(key) != exp_j.get(key):
                        diffs.append(f"{sidecar_name}.{key}: actual={act_j.get(key)!r} expected={exp_j.get(key)!r}")
                exp_size = int(exp_j.get("size_bytes", -1))
                if exp_size > 0 and len(doc_bytes) != exp_size:
                    diffs.append(
                        f"{docx_name} size_bytes mismatch: actual={len(doc_bytes)} expected={exp_size}"
                    )

    _ensure_btai_core_importable(repo_root)
    try:
        from btai_core.btai_tool.office_minimal import assert_docx_structure
        from btai_core.btai_tool.office_output_quality import assert_docx_styles, assert_zip_integrity

        assert_zip_integrity(actual_docx)
        assert_docx_structure(actual_docx)
        assert_docx_styles(actual_docx)
    except Exception as exc:  # noqa: BLE001
        diffs.append(f"{docx_name} structure check failed: {type(exc).__name__}: {str(exc)[:120]}")

    return len(diffs) == 0, diffs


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
        "meta": {"source": "create_docx.py --sample-build", "oracle_match": True},
        "contract": (report or {}).get("contract"),
        "evidence": evidence[:40],
    }
    eval_path.write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_building_testing import discover_building_cases
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/docx.json",
        "output_kind": "docx",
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

    plan_cases, _case_err = discover_building_cases(
        WORKFLOW_ID,
        repo_root=repo_root,
        row=row,
        input_csv_fallback=None,
    )
    oracle_diffs: list[str] = []
    run_root = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "run"
    for case in plan_cases:
        stem = DEFAULT_OUTPUT_STEM
        for name in case.oracle_outputs:
            if name.endswith(".docx"):
                stem = name[: -len(".docx")]
                break
        out_dir = run_root / case.case_id
        case_ok, case_diffs = _compare_case_to_oracle(
            repo_root=repo_root,
            out_dir=out_dir,
            oracle_dir=case.expected_dir,
            output_stem=stem,
        )
        if not case_ok:
            oracle_diffs.extend(f"[{case.case_id}] {d}" for d in case_diffs)

    if oracle_diffs:
        for d in oracle_diffs:
            print(d, file=sys.stderr)
        return 1

    from btai_core.btai_tool.house_workflow_panel_building import load_building_report

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    if cmd:
        print(" ".join(cmd))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Markdown to editable DOCX")
    parser.add_argument("--sample-build", action="store_true", help="Run testing.md cases via house building gate")
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", help="UTF-8 .md or .txt source")
    parser.add_argument("--output", help="Output .docx path (single-file mode)")
    parser.add_argument("--output-dir", dest="output_dir", type=Path, help="Output directory (building gate)")
    parser.add_argument(
        "--output-stem",
        "--output_stem",
        dest="output_stem",
        default=None,
        help=f"Output file stem without extension (default: {DEFAULT_OUTPUT_STEM})",
    )
    parser.add_argument("--theme", default=DEFAULT_THEME)
    parser.add_argument("--theme-path", dest="theme_path", type=Path, default=None)
    parser.add_argument("--locale", default=None, help="Optional locale hint (metadata only).")
    args = parser.parse_args(argv)
    script_dir = Path(__file__).resolve().parent
    repo_hint = args.repo_root or resolve_runtime_root(script_dir, None)
    _maybe_reexec_with_uv(repo_hint.resolve(), sys.argv[1:])

    if args.sample_build:
        repo_root = (args.repo_root or find_repo_root(script_dir)).resolve()
        raise SystemExit(run_sample_build(repo_root))

    if not args.input:
        parser.error("--input is required unless --sample-build")

    runtime_root = resolve_runtime_root(script_dir, args.repo_root)
    input_path = Path(args.input).resolve()
    theme_path = _resolve_theme_path(runtime_root, args.theme, args.theme_path)

    if args.output_dir is not None:
        out_dir = args.output_dir.resolve()
        out_dir.mkdir(parents=True, exist_ok=True)
        stem = args.output_stem or input_path.stem or DEFAULT_OUTPUT_STEM
        output_path = out_dir / f"{stem}.docx"
    elif args.output:
        output_path = Path(args.output).resolve()
        output_path.parent.mkdir(parents=True, exist_ok=True)
    else:
        parser.error("one of --output-dir or --output is required")

    code = render_input_to_docx(
        repo_root=runtime_root,
        input_path=input_path,
        output_path=output_path,
        theme=args.theme,
        theme_path=theme_path,
        locale=args.locale,
    )
    if code == 0:
        print(f"wrote {output_path}")
        print(f"wrote {output_path.with_name(output_path.name + '.json')}")
    return code


if __name__ == "__main__":
    raise SystemExit(main())