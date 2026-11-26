# sourcemap_index — planning draft

## Run

```bash
python3 planning/work/sourcemap_index/sourcemap_index.py \
  --input planning/ideas/workflows/sourcemap_index/sample/default/bundle.js.map \
  --output /tmp/sourcemap_index.json
```

## Sample build (testing.md cases)

```bash
python3 planning/work/sourcemap_index/sourcemap_index.py --sample-build
```

## Outputs

- `sourcemap_index.json`: index derived from `bundle.js.map` (approach-direction contract on samples)
- `reject.json`: when input is empty or not a usable source map

## Scope notes

- Local only; no network, no login.
- Does not replace Agent writing or decisions.