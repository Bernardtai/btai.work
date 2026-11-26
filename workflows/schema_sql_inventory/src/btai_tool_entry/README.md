# schema_sql_inventory planning draft

Run:

```bash
python schema_sql_inventory.py --input schema.sql --output-dir ./out
python schema_sql_inventory.py --sample-build
```

Setup: Python 3.10+ (stdlib only for the approach sample gate).

Scope: local-only parsing of `schema.sql`. No database connection, no login, and no replacement of Agent writing or decisions.

Output: `schema_sql_inventory.json` with `tables[{name, columns[{name, type, nullable}], constraints[{name, kind, columns}]}]` and `unparsed[{index, body_sha256}]`. Empty or unusable input writes `reject.json` with `ok: false`.