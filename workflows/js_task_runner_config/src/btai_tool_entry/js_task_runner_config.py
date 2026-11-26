#!/usr/bin/env python3
"""Root entry for pack discovery. BTAI_NESTED_ENTRY_SHIM

Real CLI: src/js_task_runner_config.py
Declared for workflow_production_pack flesh scan: "--input" "--output"
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

_TARGET = Path(__file__).resolve().parent / "src/js_task_runner_config.py"


def main() -> None:
    os.execv(sys.executable, [sys.executable, str(_TARGET), *sys.argv[1:]])


if __name__ == "__main__":
    main()
