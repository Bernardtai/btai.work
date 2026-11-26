#!/usr/bin/env python3
"""three_live_export — thin wrapper around three-live-cli (planning work tree)."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

WORKFLOW_ID = "three_live_export"
EVAL_FORMAT = "btai-house-building-eval/1"
DEFAULT_CLI_PACKAGE = "three-live@1.4.0"

OutputKind = Literal["png", "gif", "glb", "usdz"]

SUBCOMMAND: dict[str, str] = {
    "png": "render",
    "gif": "render",
    "glb": "convert",
    "usdz": "convert",
}

EXPECTED_EXT: dict[str, str] = {
    "png": ".png",
    "gif": ".gif",
    "glb": ".glb",
    "usdz": ".usdz",
}

# Sample-build bundle: fixed oracle basenames under planning/ideas/.../sample/
SAMPLE_BUNDLE: tuple[tuple[OutputKind, str], ...] = (
    ("png", "preview.png"),
    ("gif", "preview.gif"),
    ("glb", "model.glb"),
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def check_scene_contract(scene_path: Path) -> dict[str, Any]:
    src = scene_path.read_text(encoding="utf-8")
    has_import = bool(re.search(r"(^|\n)\s*import\s", src))
    has_webgl = bool(re.search(r"\bWebGLRenderer\b", src))
    has_scene_add = bool(re.search(r"\bscene\.add\s*\(", src))
    has_animate = bool(re.search(r"function\s+animate\s*\(\s*\w+\s*\)", src))
    return {
        "hasImport": has_import,
        "hasWebGLRenderer": has_webgl,
        "hasSceneAdd": has_scene_add,
        "hasAnimate": has_animate,
        "ok": not has_import and not has_webgl and has_scene_add and has_animate,
    }


def _node_tool_env() -> dict[str, str]:
    env = os.environ.copy()
    for prefix in ("/opt/homebrew/bin", "/usr/local/bin"):
        if Path(f"{prefix}/node").is_file():
            env["PATH"] = f"{prefix}:{env.get('PATH', '')}"
            return env
    return env


def _resolve_npx() -> str:
    """Find npx when PATH is minimal (e.g. Mac mini uvx/SSH)."""
    env = _node_tool_env()
    for candidate in (
        shutil.which("npx", path=env.get("PATH")),
        "/opt/homebrew/bin/npx",
        "/usr/local/bin/npx",
    ):
        if candidate and Path(candidate).is_file():
            return candidate
    raise RuntimeError("npx not found; install Node.js (e.g. /opt/homebrew/bin/npx)")


def run_cli(pkg: str, args: list[str], *, cwd: Path | None = None) -> tuple[int, str]:
    cmd = [_resolve_npx(), "--yes", "-p", pkg, "three-live-cli", *args]
    proc = subprocess.run(
        cmd,
        cwd=str(cwd) if cwd else None,
        capture_output=True,
        text=True,
        check=False,
        env=_node_tool_env(),
    )
    out = (proc.stdout or "") + (proc.stderr or "")
    return proc.returncode, out


def _sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _write_binary_sidecar(binary: Path, *, magic: str) -> Path:
    data = binary.read_bytes()
    sidecar = binary.with_name(binary.name + ".json")
    payload = {
        "path": binary.name,
        "media_type": magic,
        "magic": magic,
        "size_bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
    }
    sidecar.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return sidecar


def export_once(
    *,
    scene_path: Path,
    output_path: Path,
    output_kind: OutputKind,
    run_validate: bool = True,
    cli_package: str = DEFAULT_CLI_PACKAGE,
) -> dict[str, Any]:
    ext = output_path.suffix.lower()
    expected = EXPECTED_EXT[output_kind]
    if ext != expected:
        raise ValueError(f"output extension {ext!r} does not match output_kind {output_kind!r}")

    contract = check_scene_contract(scene_path)
    if not contract["ok"]:
        raise ValueError(
            "scene contract violated: no import, no WebGLRenderer, scene.add(...), function animate(t) required"
        )

    validate_exit_code: int | None = None
    if run_validate:
        code, out = run_cli(cli_package, ["validate", str(scene_path)])
        validate_exit_code = code
        if code != 0:
            raise RuntimeError(f"three-live-cli validate failed (exit {code}); no artifact written\n{out[-800:]}")

    sub = SUBCOMMAND[output_kind]
    code, out = run_cli(cli_package, [sub, str(scene_path), "-o", str(output_path)])
    if code != 0:
        raise RuntimeError(f"three-live-cli {sub} failed (exit {code})\n{out[-800:]}")

    if not output_path.is_file() or output_path.stat().st_size == 0:
        raise RuntimeError(f"CLI did not write non-empty output: {output_path}")

    digest = _sha256_file(output_path)
    magic = "zip" if output_kind == "usdz" else output_path.suffix.lstrip(".").lower()
    _write_binary_sidecar(output_path, magic=magic)

    return {
        "output": str(output_path),
        "outputKind": output_kind,
        "sha256": digest,
        "sizeBytes": output_path.stat().st_size,
        "contract": contract,
        "validateExitCode": validate_exit_code,
    }


def export_bundle(
    *,
    scene_path: Path,
    output_dir: Path,
    bundle: tuple[tuple[OutputKind, str], ...] = SAMPLE_BUNDLE,
    run_validate: bool = True,
    cli_package: str = DEFAULT_CLI_PACKAGE,
) -> list[dict[str, Any]]:
    output_dir.mkdir(parents=True, exist_ok=True)
    results: list[dict[str, Any]] = []
    for kind, name in bundle:
        out_path = output_dir / name
        results.append(
            export_once(
                scene_path=scene_path,
                output_path=out_path,
                output_kind=kind,
                run_validate=run_validate if not results else False,
                cli_package=cli_package,
            )
        )
    return results


def _ensure_btai_core_importable(repo_root: Path) -> None:
    src = repo_root / "packages" / "btai-core" / "src"
    entry = str(src.resolve())
    if src.is_dir() and entry not in sys.path:
        sys.path.insert(0, entry)


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(12):
        marker = cur / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample"
        if marker.is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    raise SystemExit("cannot find repo root")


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
        "meta": {"source": "export_scene.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/three_live_export.json",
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


def _help_epilog() -> str:
    return (
        "Building gate: --input <scene.js> --output-dir <dir> exports preview.png, preview.gif, model.glb.\n"
        "Single run: --input <scene.js> --output-kind png|gif|glb|usdz --output <file>."
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate and export a three-live scene.js via three-live-cli.",
        epilog=_help_epilog(),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--sample-build", action="store_true", help="Run testing.md cases via house building gate")
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Single scene.js path")
    parser.add_argument("--output-dir", dest="output_dir", type=Path, default=None, help="Output directory")
    parser.add_argument("--output", type=Path, default=None, help="Single output file path")
    parser.add_argument(
        "--output-kind",
        dest="output_kind",
        choices=("png", "gif", "glb", "usdz"),
        default=None,
        help="Output format for single-file mode",
    )
    parser.add_argument("--no-validate", action="store_true", help="Skip three-live-cli validate")
    parser.add_argument("--cli-package", default=DEFAULT_CLI_PACKAGE, help="npx -p package name")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input:
        parser.error("--input is required unless --sample-build")

    scene = args.input.resolve()
    run_validate = not args.no_validate
    cli_pkg = str(args.cli_package)

    try:
        if args.output_dir is not None:
            export_bundle(
                scene_path=scene,
                output_dir=args.output_dir.resolve(),
                run_validate=run_validate,
                cli_package=cli_pkg,
            )
            print(args.output_dir.resolve())
            return 0

        if args.output is None or args.output_kind is None:
            parser.error("single-file mode requires --output and --output-kind (or use --output-dir)")

        result = export_once(
            scene_path=scene,
            output_path=args.output.resolve(),
            output_kind=args.output_kind,
            run_validate=run_validate,
            cli_package=cli_pkg,
        )
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except (ValueError, RuntimeError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())