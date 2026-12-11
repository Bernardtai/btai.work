"""Package entry point.

Allows running the workflow via the module conventions:

    python -m dembrandt --input <input> --output <output>
    python /path/to/dembrandt --input <input> --output <output>
"""

import sys
from pathlib import Path

_HERE = str(Path(__file__).resolve().parent)
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from workflow import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())
