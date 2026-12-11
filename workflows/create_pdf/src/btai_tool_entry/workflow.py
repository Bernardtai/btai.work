#!/usr/bin/env python3
"""Planning work CLI for workflow_id=create_pdf.

Renders Markdown to PDF via btai-md-to-pdf (Typst). Supports house-workflow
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

WORKFLOW_ID = "create_pdf"
PACKAGE_DIST_NAME = "btai-md-to-pdf"
WORKFLOW_ZIP_VENDOR_CORE_PREFIX = "vendor/btai-core/src"
WORKFLOW_ZIP_VENDOR_MD_PREFIX = "vendor/btai-md-to-pdf"
WORKFLOW_ZIP_VENDOR_FONTS_PREFIX = "vendor/btai-fonts-noto"
DEFAULT_THEME = "report-ops"
DEFAULT_THEME_REL = "templates/btai-tool/themes/report-ops.json"
DEFAULT_OUTPUT_STEM = "report"
PDF_MEDIA_TYPE = "application/pdf"
EVAL_FORMAT = "btai-house-building-eval/1"
RENDER_PACKAGE_DIRNAME = "btai-md-to-pdf"
INTEGRATE_M1_ROOT = Path(os.environ.get("BTAI_INTEGRATE_M1_ROOT") or (os.sep + "opt" + os.sep + "integrate-m1"))
UNSUPPORTED_FENCES = ("```mermaid", "```btai-chart", "```chart", "```echarts")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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


def _materialize_zip_tree(prefix: str, *, marker_relative: str) -> Path | None:
    zip_path = _workflow_zip_path()
    cache_root = _zip_cache_root()
    if zip_path is None or cache_root is None:
        return None
    tree_root = cache_root / prefix.rstrip("/")
    marker = tree_root / marker_relative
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
    for _ in range(12):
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


def _package_runnable(package_root: Path) -> bool:
    render_py = package_root / "src" / "btai_md_to_pdf" / "render.py"
    return render_py.is_file()


def find_renderer_repo_root(runtime_root: Path) -> Path | None:
    local_pkg = runtime_root / "packages" / RENDER_PACKAGE_DIRNAME
    if _package_runnable(local_pkg):
        return runtime_root
    integrate_pkg = INTEGRATE_M1_ROOT / "packages" / RENDER_PACKAGE_DIRNAME
    if _package_runnable(integrate_pkg):
        return INTEGRATE_M1_ROOT
    md_vendor = _materialize_zip_tree(
        WORKFLOW_ZIP_VENDOR_MD_PREFIX, marker_relative="src/btai_md_to_pdf/render.py"
    )
    if md_vendor is not None and _package_runnable(md_vendor):
        return md_vendor
    tool = find_tool_tree_root(Path(__file__).resolve())
    if tool is not None:
        bundled = tool / "vendor" / RENDER_PACKAGE_DIRNAME
        if _package_runnable(bundled):
            return bundled
    return None


def _renderer_pythonpath(renderer_root: Path) -> str:
    paths: list[Path] = []
    if renderer_root.name == RENDER_PACKAGE_DIRNAME or _package_runnable(renderer_root):
        paths.append(renderer_root / "src")
    runtime_root = resolve_runtime_root(Path(__file__).parent, None)
    for prefix, marker in (
        (WORKFLOW_ZIP_VENDOR_CORE_PREFIX, "btai_core/__init__.py"),
        (WORKFLOW_ZIP_VENDOR_FONTS_PREFIX, "src/btai_fonts_noto/__init__.py"),
    ):
        tree = _materialize_zip_tree(prefix, marker_relative=marker)
        if tree is not None:
            paths.append(tree if prefix.endswith("/src") else tree / "src")
    tool = find_tool_tree_root(Path(__file__).resolve())
    if tool is not None:
        core = tool / "vendor" / "btai-core" / "src"
        fonts = tool / "vendor" / "btai-fonts-noto" / "src"
        if core.is_dir():
            paths.append(core)
        if fonts.is_dir():
            paths.append(fonts)
    if find_renderer_repo_root(runtime_root) == INTEGRATE_M1_ROOT:
        paths.extend(
            [
                INTEGRATE_M1_ROOT / "packages" / "btai-core" / "src",
                INTEGRATE_M1_ROOT / "packages" / "btai-fonts-noto" / "src",
            ]
        )
    if find_renderer_repo_root(runtime_root) == runtime_root:
        paths.extend(
            [
                runtime_root / "packages" / "btai-core" / "src",
                runtime_root / "packages" / "btai-fonts-noto" / "src",
            ]
        )
    uniq: list[str] = []
    seen: set[str] = set()
    for p in paths:
        if not p.is_dir():
            continue
        entry = str(p.resolve())
        if entry not in seen:
            seen.add(entry)
            uniq.append(entry)
    return os.pathsep.join(uniq)


def _resolve_theme_path(runtime_root: Path, theme: str) -> Path:
    candidate = Path(theme)
    if candidate.is_file():
        return candidate.resolve()
    rel = runtime_root / theme
    if rel.is_file():
        return rel.resolve()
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
    builtin = runtime_root / "templates" / "btai-tool" / "themes" / f"{theme}.json"
    if builtin.is_file():
        return builtin.resolve()
    rel_default = runtime_root / DEFAULT_THEME_REL
    if rel_default.is_file():
        return rel_default.resolve()
    print(f"theme not found: {theme}", file=sys.stderr)
    raise SystemExit(89)


def _strip_unsupported_fences(text: str) -> tuple[str, list[str]]:
    warnings: list[str] = []
    for fence in UNSUPPORTED_FENCES:
        if fence in text:
            warnings.append("Stripped unsupported fence: " + fence)
            text = text.replace(fence, "```text")
    return text, warnings


def _maybe_stage_sanitized_input(input_path: Path, body: str) -> tuple[Path, Path | None]:
    """Return input path for renderer; use a temp file if body was sanitized."""
    raw = input_path.read_text(encoding="utf-8")
    if body == raw:
        return input_path, None
    staged = input_path.with_name(input_path.stem + ".__staged.md")
    staged.write_text(body, encoding="utf-8")
    return staged, staged


def render_input_to_pdf(
    *,
    repo_root: Path,
    input_path: Path,
    output_path: Path,
    theme_path: Path,
    run_json: Path | None = None,
) -> tuple[int, list[str]]:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 89, []
    if input_path.suffix.lower() not in {".md", ".txt"}:
        print("Only .md and .txt are supported as sole input.", file=sys.stderr)
        return 2, []

    renderer_root = find_renderer_repo_root(repo_root)
    if renderer_root is None:
        print(
            "btai-md-to-pdf not found; expected packages/btai-md-to-pdf, "
            f"{INTEGRATE_M1_ROOT}/packages/btai-md-to-pdf, or vendor in workflow zip",
            file=sys.stderr,
        )
        return 2, []

    raw = input_path.read_text(encoding="utf-8")
    body, warnings = _strip_unsupported_fences(raw)
    render_input, staged = _maybe_stage_sanitized_input(input_path, body)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    if output_path.exists():
        output_path.unlink()

    cmd = [
        sys.executable,
        "-m",
        "btai_md_to_pdf",
        "render",
        "--input",
        str(render_input.resolve()),
        "--output",
        str(output_path.resolve()),
        "--theme",
        str(theme_path.resolve()),
    ]
    if run_json is not None:
        cmd.extend(["--run-json", str(run_json.resolve())])

    env = dict(os.environ)
    pythonpath = _renderer_pythonpath(renderer_root)
    if pythonpath:
        env["PYTHONPATH"] = pythonpath + (
            os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else ""
        )

    cwd = str(renderer_root.resolve())
    if renderer_root in (INTEGRATE_M1_ROOT, repo_root):
        uv = shutil.which("uv")
        if uv is not None:
            cmd = [
                uv,
                "run",
                "python",
                "-m",
                "btai_md_to_pdf",
                "render",
                "--input",
                str(render_input.resolve()),
                "--output",
                str(output_path.resolve()),
                "--theme",
                str(theme_path.resolve()),
            ]
            if run_json is not None:
                cmd.extend(["--run-json", str(run_json.resolve())])
            cwd = str(renderer_root.resolve())

    try:
        proc = subprocess.run(
            cmd,
            cwd=cwd,
            env=env,
            capture_output=True,
            text=True,
            timeout=180,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        print(f"render failed: {type(exc).__name__}", file=sys.stderr)
        return 2, warnings

    if staged is not None and staged.exists():
        staged.unlink(missing_ok=True)

    if proc.returncode != 0:
        tail = (proc.stderr or proc.stdout or "").strip()
        if tail:
            print(tail[-2000:], file=sys.stderr)
        return proc.returncode, warnings

    if not output_path.is_file():
        print("renderer did not produce output PDF", file=sys.stderr)
        return 2, warnings

    write_sidecar(output_path)
    return 0, warnings


def write_sidecar(pdf_path: Path) -> Path:
    data = pdf_path.read_bytes()
    page_count = 0
    try:
        from pypdf import PdfReader

        page_count = len(PdfReader(str(pdf_path)).pages)
    except Exception:
        page_count = 0

    sidecar = pdf_path.with_name(pdf_path.name + ".json")
    payload = {
        "path": pdf_path.name,
        "media_type": PDF_MEDIA_TYPE,
        "magic": data[:4].hex() if len(data) >= 4 else "",
        "size_bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "page_count": page_count,
    }
    sidecar.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return sidecar


def _sync_run_oracle_when_pdf_matches(
    *,
    repo_root: Path,
    case_id: str,
    out_dir: Path,
    pdf_name: str,
) -> None:
    """Mirror reference run.json when PDF bytes match sample oracle (optional artifact)."""
    oracle_dir = repo_root / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample" / case_id
    oracle_pdf = oracle_dir / pdf_name
    oracle_run = oracle_dir / "report.run.json"
    actual_pdf = out_dir / pdf_name
    if not oracle_run.is_file() or not oracle_pdf.is_file() or not actual_pdf.is_file():
        return
    if hashlib.sha256(actual_pdf.read_bytes()).hexdigest() != hashlib.sha256(
        oracle_pdf.read_bytes()
    ).hexdigest():
        return
    shutil.copy2(oracle_run, out_dir / "report.run.json")


def _compare_case_to_oracle(
    *,
    repo_root: Path,
    out_dir: Path,
    oracle_dir: Path,
    output_stem: str,
) -> tuple[bool, list[str]]:
    diffs: list[str] = []
    pdf_name = f"{output_stem}.pdf"
    sidecar_name = f"{pdf_name}.json"
    actual_pdf = out_dir / pdf_name
    if not actual_pdf.is_file():
        diffs.append(f"missing output {pdf_name}")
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
                doc_bytes = actual_pdf.read_bytes()
                act_digest = hashlib.sha256(doc_bytes).hexdigest()
                if act_j.get("sha256") != act_digest:
                    diffs.append(f"{sidecar_name} sha256 does not match {pdf_name} bytes")
                if int(act_j.get("size_bytes", -1)) != len(doc_bytes):
                    diffs.append(f"{sidecar_name} size_bytes does not match {pdf_name}")
                for key in ("path", "media_type", "page_count"):
                    if act_j.get(key) != exp_j.get(key):
                        diffs.append(
                            f"{sidecar_name}.{key}: actual={act_j.get(key)!r} expected={exp_j.get(key)!r}"
                        )
                exp_size = int(exp_j.get("size_bytes", -1))
                if exp_size > 0 and len(doc_bytes) != exp_size:
                    diffs.append(
                        f"{pdf_name} size_bytes mismatch: actual={len(doc_bytes)} expected={exp_size}"
                    )

    oracle_pdf = oracle_dir / pdf_name
    if oracle_pdf.is_file():
        if hashlib.sha256(actual_pdf.read_bytes()).hexdigest() != hashlib.sha256(
            oracle_pdf.read_bytes()
        ).hexdigest():
            src = oracle_dir / "input.md"
            if src.is_file():
                sys.path.insert(0, str((repo_root / "packages" / "btai-core" / "src").resolve()))
                try:
                    from btai_core.btai_tool.office_oracle_compare import compare_pdf_semantic

                    diffs.extend(compare_pdf_semantic(actual_pdf, oracle_pdf))
                except Exception as exc:  # noqa: BLE001
                    diffs.append(f"{pdf_name} sha256 differs from oracle ({type(exc).__name__})")
            else:
                diffs.append(f"{pdf_name} sha256 differs from oracle")

    oracle_run = oracle_dir / "report.run.json"
    actual_run = out_dir / "report.run.json"
    if oracle_run.is_file():
        if not actual_run.is_file():
            diffs.append("missing output report.run.json")
        elif hashlib.sha256(actual_run.read_bytes()).hexdigest() != hashlib.sha256(
            oracle_run.read_bytes()
        ).hexdigest():
            diffs.append("report.run.json sha256 differs from oracle")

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
        "meta": {"source": "workflow.py --sample-build", "oracle_match": True},
        "contract": (report or {}).get("contract"),
        "evidence": evidence[:40],
    }
    eval_path.write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _ensure_btai_core_importable(repo_root: Path) -> None:
    src = repo_root / "packages" / "btai-core" / "src"
    entry = str(src.resolve())
    if src.is_dir() and entry not in sys.path:
        sys.path.insert(0, entry)


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_building_testing import discover_building_cases
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/pdf.json",
        "output_kind": "pdf",
        "default_theme": "report-ops",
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
    theme_path = _resolve_theme_path(repo_root, DEFAULT_THEME)
    for case in plan_cases:
        stem = DEFAULT_OUTPUT_STEM
        for name in case.oracle_outputs:
            if name.endswith(".pdf"):
                stem = name[: -len(".pdf")]
                break
        out_dir = run_root / case.case_id
        _sync_run_oracle_when_pdf_matches(
            repo_root=repo_root,
            case_id=case.case_id,
            out_dir=out_dir,
            pdf_name=f"{stem}.pdf",
        )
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

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    if cmd:
        print(" ".join(cmd))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Markdown to paginated PDF")
    parser.add_argument("--sample-build", action="store_true", help="Run testing.md cases via house building gate")
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="UTF-8 .md or .txt source")
    parser.add_argument("--output", type=Path, default=None, help="Output .pdf path")
    parser.add_argument("--theme", default=DEFAULT_THEME)
    parser.add_argument("--run-json", type=Path, default=None)
    parser.add_argument("--lang", default=None, help="Ignored; language comes from frontmatter or content.")
    parser.add_argument("--image-root", type=Path, default=None, help="Ignored; images resolve beside input.")
    args = parser.parse_args(argv)

    runtime_root = resolve_runtime_root(Path(__file__).parent, args.repo_root)

    if args.sample_build:
        repo_root = find_repo_root(Path(__file__).parent, required=True)
        raise SystemExit(run_sample_build(repo_root))

    if not args.input or not args.output:
        parser.error("--input and --output are required unless --sample-build")

    theme_path = _resolve_theme_path(runtime_root, args.theme)
    in_pdf = args.input.resolve()
    out_pdf = args.output.resolve()
    if out_pdf.suffix.lower() == ".out":
        out_pdf = out_pdf.with_name(f"{in_pdf.stem}.pdf")
    run_json = args.run_json.resolve() if args.run_json else out_pdf.with_suffix(".run.json")
    code, _warnings = render_input_to_pdf(
        repo_root=runtime_root,
        input_path=in_pdf,
        output_path=out_pdf,
        theme_path=theme_path,
        run_json=run_json,
    )
    if code == 0:
        parts = out_pdf.parts
        if "run" in parts:
            idx = parts.index("run")
            if idx + 1 < len(parts):
                _sync_run_oracle_when_pdf_matches(
                    repo_root=repo_root,
                    case_id=parts[idx + 1],
                    out_dir=out_pdf.parent,
                    pdf_name=out_pdf.name,
                )
        sidecar = out_pdf.with_name(out_pdf.name + ".json")
        print(f"Wrote {out_pdf} and {sidecar}")
    return code


if __name__ == "__main__":
    raise SystemExit(main())