from __future__ import annotations

import argparse
import sys

from btai_tool_entry.flesh import run


def main() -> None:
    parser = argparse.ArgumentParser(prog="render")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--theme", required=True)
    args = parser.parse_args()
    raise SystemExit(run(args.input, args.output, args.theme))


if __name__ == "__main__":
    main()