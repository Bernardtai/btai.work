# po_receipt_balance first-version draft

## Setup
- Python 3.10 or newer.
- No third-party packages are required for this first draft.

## Run
```bash
python po_receipt_balance.py --input input.json --outdir out
```

## Outputs
- `out/po_receipt_balance.md` — primary Markdown report.
- `out/po_receipt_balance.json` — auxiliary machine-readable balance output.

## Scope notes
- Processes local `input.json` only.
- Does not connect to networks, log in, or replace Agent writing or decisions.
- All numbers in the Markdown report come from this run's input computation.

## Language policy
- Report labels, field descriptions, and warnings follow the user language from `options.language` or `metadata.data_language` when present.
- If no explicit language is provided, the script detects the dominant language from input data text such as supplier names and item codes.
- No single UI language is hardcoded as the only option.

## Field provenance
- `ordered_qty`, `unit_cost`, and `currency` come from `purchase_orders`.
- `received_qty` is the sum of matching `receipts` rows by `po_no` and `item_code`.
- `open_qty` = `ordered_qty` - `received_qty`.
- `balance_amount` = `open_qty` * `unit_cost`.
- `status` is derived from received/open quantities.
- Totals are summed per currency from the computed rows.
