# obsidian_metadata_cache_keys_inventory (planning draft)

## Run
python3 planning/work/obsidian_metadata_cache_keys_inventory/obsidian_metadata_cache_keys_inventory.py --input path/to/file_list.json --output-dir out

## Setup
Python 3.11+. Standard library only. No network.

## Output
metadata_keys.json is the auxiliary machine deliverable. It contains key_count, keys[].key, original_keys, sources, frontmatter_count, inline_count, total_count, files. All values come from parsing and deduplicating frontmatter/inline keys in the input file_list.json.

## Language policy
UI/report/field descriptions follow the user language and the language of the data content. Do not hardcode a single UI language. Metadata key strings remain unchanged as data.

## Scope
In scope: read file_list.json and produce metadata_keys.json per obsidianmd/obsidian-skills conventions; deliver metadata_keys.json.
Out of scope: no network; no content writing; no classification or style decisions for the user.
