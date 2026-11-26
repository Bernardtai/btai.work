# desktop_entry_group workflow draft

## Scope
- Read one .desktop file.
- Use --group entry or --group action to select the group.
- Write auxiliary result.json contract.

## Setup
- Python 3.10+.
- No third-party packages.

## Run
python main.py --input path/to/input.desktop --group entry --output result.json
python main.py --input path/to/input.desktop --group action --output-dir out/

## Result contract
- entry: source, group, section, keys.
- action: source, group, actions list with section and keys.

## Language policy
- Preserve keys and values in the input data's original language.
- Human-readable messages must follow the user's language and the input data language; do not hardcode a single locale.
- The draft uses machine-readable error codes.

## Out of scope
- Multiple files.
- Batch processing.
- Login or publishing.
- Network access.
- Rewriting Agent-provided semantic content.
