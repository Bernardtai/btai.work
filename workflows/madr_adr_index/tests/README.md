# cases.json

`cases.json` 是驗收案例清單；每筆含 `id`、`input`、`theme` 與 `expect`（`exit_code`、`error_codes`、`assertions`）。
`assertions` 僅允許 `text_contains`、`text_absent`、`sha256_stable`。