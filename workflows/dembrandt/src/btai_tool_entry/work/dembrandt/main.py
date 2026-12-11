#!/usr/bin/env python3
"""Conventional entry point: python main.py --input <input> --output <output>"""

import sys
from pathlib import Path

_HERE = str(Path(__file__).resolve().parent)
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from workflow import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())
