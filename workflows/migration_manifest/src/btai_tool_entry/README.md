# migration_manifest planning draft

Run:

```bash
python main.py --input input.json --output migration_manifest.json
```

Or run all `testing.md` cases:

```bash
python main.py --sample-build
```

Outputs: `migration_manifest.json` or `reject.json` (on invalid input).

Setup: Python 3.11+; standard library only. No network, no login. Update this draft under `planning/work/migration_manifest/` only before building/evaluating.