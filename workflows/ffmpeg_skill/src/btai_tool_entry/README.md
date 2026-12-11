# ffmpeg_skill planning draft

## Purpose
Normalize one captured local ffmpeg-skill verification bundle into canonical `result.json`.

## Setup
- Python 3.10+.
- No external dependencies; only the Python standard library.

## Run
```bash
python ffmpeg_skill.py --input ./case/capture.json --output-dir ./out
```

## Outputs
- `result.json` on success.
- `reject.json` only when the input is invalid or out of scope.

## Scope notes
- Reads only the single capture JSON named by `--capture-file`.
- Does not use the network and does not read a sibling result file.
- Does not emit multiple output files at the same time.
