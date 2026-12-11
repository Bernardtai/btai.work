#!/usr/bin/env python3
"""Diagnostic helper: run the dembrandt workflow on the sample capture and
diff the produced output against the sample oracle.

Compared in three layers:
  1. byte-level equality of the files,
  2. parsed JSON structure equality (reports the first differing path),
  3. serialized object key order at every nesting level.

The sample directory is never modified: the workflow runs with --output
pointed into a temporary directory.

Usage:
    python diff_oracle.py
    python diff_oracle.py --input CAPTURE --oracle ORACLE
"""

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def find_repo_root():
    """Walk upwards until a directory containing data/samples/dembrandt is found."""
    for candidate in (HERE, *HERE.parents):
        if (candidate / "data" / "samples" / "dembrandt").is_dir():
            return candidate
    return HERE.parents[1]


ROOT = find_repo_root()
DEFAULT_SAMPLE_DIR = ROOT / "data" / "samples" / "dembrandt" / "sample"
ORACLE_NAMES = {"result.json", "reject.json"}


def choose_input(case_dir):
    preferred = case_dir / "capture.json"
    if preferred.is_file():
        return preferred
    for candidate in sorted(case_dir.glob("*.json")):
        if candidate.name not in ORACLE_NAMES:
            return candidate
    return preferred


def run_workflow(input_path, out_dir):
    out_path = out_dir / "result.json"
    cmd = [
        sys.executable,
        str(HERE / "workflow.py"),
        "--input", str(input_path),
        "--output", str(out_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    return proc, out_path


def first_structural_diff(produced, oracle, path="$"):
    if type(produced) is not type(oracle):
        return f"{path}: type {type(produced).__name__} != {type(oracle).__name__}"
    if isinstance(produced, dict):
        for key in sorted(set(produced) | set(oracle)):
            if key not in produced:
                return f"{path}.{key}: missing from produced output"
            if key not in oracle:
                return f"{path}.{key}: extra in produced output"
            sub = first_structural_diff(produced[key], oracle[key], f"{path}.{key}")
            if sub:
                return sub
        return None
    if isinstance(produced, list):
        if len(produced) != len(oracle):
            return f"{path}: length {len(produced)} != {len(oracle)}"
        for index, (a, b) in enumerate(zip(produced, oracle)):
            sub = first_structural_diff(a, b, f"{path}[{index}]")
            if sub:
                return sub
        return None
    if produced != oracle:
        return f"{path}: {produced!r} != {oracle!r}"
    return None


def key_orders(value, path="$", orders=None):
    if orders is None:
        orders = []
    if isinstance(value, dict):
        orders.append((path, list(value.keys())))
        for key, item in value.items():
            key_orders(item, f"{path}.{key}", orders)
    elif isinstance(value, list):
        for index, item in enumerate(value):
            key_orders(item, f"{path}[{index}]", orders)
    return orders


def compare_file(produced_path, oracle_path):
    problems = []
    produced_bytes = produced_path.read_bytes()
    oracle_bytes = oracle_path.read_bytes()
    if produced_bytes == oracle_bytes:
        print(f"  [ok] {oracle_path.name}: byte-identical")
        return problems
    problems.append(f"{oracle_path.name}: bytes differ")
    try:
        produced = json.loads(produced_bytes.decode("utf-8"))
        oracle = json.loads(oracle_bytes.decode("utf-8"))
    except ValueError as exc:
        problems.append(f"{oracle_path.name}: not comparable JSON ({exc})")
        print(f"  [fail] {oracle_path.name}: {problems[-1]}")
        return problems
    diff = first_structural_diff(produced, oracle)
    if diff:
        problems.append(f"{oracle_path.name}: structure differs -> {diff}")
        print(f"  [fail] {oracle_path.name}: {diff}")
    else:
        print(f"  [ok] {oracle_path.name}: structure matches")
    produced_orders = key_orders(produced)
    oracle_orders = key_orders(oracle)
    if produced_orders != oracle_orders:
        for a, b in zip(produced_orders, oracle_orders):
            if a != b:
                problems.append(
                    f"{oracle_path.name}: key order differs at {b[0]}: "
                    f"produced={a[1]} oracle={b[1]}"
                )
                break
        else:
            problems.append(f"{oracle_path.name}: key-order nesting depth differs")
        print(f"  [warn] {oracle_path.name}: key order differs")
    else:
        print(f"  [ok] {oracle_path.name}: key order matches")
    return problems


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Diff the dembrandt workflow output against the sample oracle."
    )
    parser.add_argument("--input", default=None, help="capture JSON to feed the workflow")
    parser.add_argument("--oracle", default=None, help="oracle file to compare against")
    parser.add_argument("--sample-dir", default=str(DEFAULT_SAMPLE_DIR))
    args = parser.parse_args(argv)

    sample_dir = Path(args.sample_dir)
    if sample_dir.is_dir():
        subdirs = sorted((d for d in sample_dir.iterdir() if d.is_dir()), key=lambda p: p.name)
    else:
        subdirs = []
    case_dirs = subdirs or [sample_dir]

    total = 0
    with tempfile.TemporaryDirectory() as tmp:
        for case_dir in case_dirs:
            print(f"== case: {case_dir.name} ==")
            input_path = Path(args.input) if args.input else choose_input(case_dir)
            if not input_path.is_file():
                print(f"  [fail] sample capture not found: {input_path}")
                total += 1
                continue
            print(f"input: {input_path}")
            if args.oracle:
                oracle_files = [Path(args.oracle)]
            else:
                oracle_files = sorted(
                    p for p in case_dir.glob("*.json")
                    if p.resolve() != input_path.resolve()
                )
            out_dir = Path(tmp) / case_dir.name
            out_dir.mkdir(parents=True, exist_ok=True)
            proc, _ = run_workflow(input_path, out_dir)
            print(f"exit: {proc.returncode}")
            if proc.stdout:
                print(proc.stdout, end="")
            if proc.stderr:
                sys.stderr.write(proc.stderr)
            for oracle_path in oracle_files:
                produced_path = out_dir / oracle_path.name
                if not produced_path.is_file():
                    print(f"  [fail] {oracle_path.name}: missing from workflow output")
                    total += 1
                    continue
                total += len(compare_file(produced_path, oracle_path))

    if total:
        print(f"diff_oracle: {total} problem(s)")
        return 1
    print("diff_oracle: all layers match")
    return 0


if __name__ == "__main__":
    sys.exit(main())
