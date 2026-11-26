"""Run building/testing cases against a packed production workflow.zip."""

from __future__ import annotations

import importlib.util
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path
from typing import Any

from btai_core.btai_tool.house_workflow_building_testing import (
    BuildingCase,
    discover_building_cases,
    primary_oracle_basename,
)
from btai_core.btai_tool.house_workflow_panel_building import (
    BuildingSample,
    _case_to_sample,
    _compare_generic_building_gate,
)
from btai_core.btai_tool.workflow_production_pack import (
    materialize_filled_tool_tree,
    production_zip_path,
)


def _load_flesh_run(extract_root: Path):
    flesh = extract_root / "src" / "btai_tool_entry" / "flesh.py"
    if not flesh.is_file():
        matches = list(extract_root.rglob("flesh.py"))
        flesh = matches[0] if matches else None
    if flesh is None or not flesh.is_file():
        raise FileNotFoundError("packed zip missing flesh.py")
    spec = importlib.util.spec_from_file_location("btai_zip_flesh", flesh)
    if spec is None or spec.loader is None:
        raise ImportError("cannot load flesh.py")
    mod = importlib.util.module_from_spec(spec)
    sys.path.insert(0, str(flesh.parent))
    try:
        spec.loader.exec_module(mod)
    finally:
        if str(flesh.parent) in sys.path:
            sys.path.remove(str(flesh.parent))
    run_fn = getattr(mod, "run", None)
    if not callable(run_fn):
        raise AttributeError("flesh.run missing")
    return run_fn


def _run_case_with_flesh(
    extract_root: Path,
    case: BuildingCase,
    out_dir: Path,
) -> int:
    run_fn = _load_flesh_run(extract_root)
    primary = primary_oracle_basename(case) or "output.bin"
    out_path = out_dir / primary
    out_dir.mkdir(parents=True, exist_ok=True)
    input_path = str(case.input_csv.resolve())
    return int(run_fn(input_path, str(out_path.resolve()), "none"))


def _gate_one_case(
    *,
    repo_root: Path,
    extract_root: Path,
    case: BuildingCase,
    run_root: Path,
) -> tuple[bool, list[str]]:
    out_dir = run_root / case.case_id
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    code = _run_case_with_flesh(extract_root, case, out_dir)
    if code not in (0, 2):
        return False, [f"zip case {case.case_id}: flesh exit {code}"]
    sample = _case_to_sample(case)
    ok, diffs, _, _ = _compare_generic_building_gate(
        repo_root=repo_root,
        out_dir=out_dir,
        sample=sample,
    )
    if code == 2 and not ok:
        return False, diffs or [f"zip case {case.case_id}: flesh exit 2 without oracle match"]
    return ok, diffs


def run_production_zip_building_gate(
    workflow_id: str,
    row: dict[str, Any],
    *,
    repo_root: Path,
    require_zip: bool = True,
    zip_path: Path | None = None,
    extract_dir: Path | None = None,
) -> tuple[bool, str | None]:
    """Execute all discover_building_cases against extracted production zip (oracle + deterministic)."""
    cases, err = discover_building_cases(workflow_id, repo_root=repo_root, row=row)
    if not cases:
        return False, err or "無 building 案例"
    zp = zip_path or production_zip_path(workflow_id, repo_root=repo_root)
    if require_zip and (not zp.is_file() or zp.stat().st_size < 1):
        return False, "production/workflow.zip 不存在"
    owned_extract = extract_dir is None
    scratch = extract_dir
    if scratch is None:
        scratch = Path(tempfile.mkdtemp(prefix=f"btai_zip_gate_{workflow_id}_"))
    try:
        if zp.is_file():
            if scratch.exists():
                shutil.rmtree(scratch)
            scratch.mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(zp, "r") as zf:
                zf.extractall(scratch)
        elif not extract_dir or not extract_dir.is_dir():
            tree = materialize_filled_tool_tree(workflow_id, repo_root=repo_root)
            if owned_extract:
                shutil.copytree(tree, scratch, dirs_exist_ok=True)
            scratch = tree
        from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

        run_root = resolve_building_artifacts_dir(workflow_id, repo_root=repo_root) / "zip_run"
        if run_root.exists():
            shutil.rmtree(run_root)
        run_root.mkdir(parents=True, exist_ok=True)
        all_diffs: list[str] = []
        for case in cases:
            ok, diffs = _gate_one_case(
                repo_root=repo_root,
                extract_root=scratch,
                case=case,
                run_root=run_root,
            )
            if not ok:
                all_diffs.extend(diffs[:20])
                head = f"zip 重跑案例 {case.case_id} 未通過"
                detail = "; ".join(diffs[:6]) if diffs else head
                return False, f"{head}：{detail}"[:500]
        return True, None
    finally:
        if owned_extract and scratch.is_dir() and str(scratch).startswith(tempfile.gettempdir()):
            shutil.rmtree(scratch, ignore_errors=True)