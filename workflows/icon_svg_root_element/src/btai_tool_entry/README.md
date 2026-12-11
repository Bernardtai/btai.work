# icon_svg_root_element

First-version planning draft.

## Run

```bash
python icon_svg_root_element.py --input input.svg --output result.json
# or
python icon_svg_root_element.py --input input.svg --output-dir out/
```

## Behavior

- Reads one local `.svg` file only.
- Parses the root element and reads `viewBox` and `width`.
- Rejects the file with a non-zero exit code when root `viewBox` is absent.
- Writes auxiliary `result.json` with `viewBox` and `width` directly from root attributes.
- No network access, no directory scan, no content rewriting.

## Language policy

User-facing help/errors/README prose follow the user's language. Data values from the SVG remain as found in the input. JSON keys are stable machine contract keys.
