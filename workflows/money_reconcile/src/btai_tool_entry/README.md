# money_reconcile — first draft

Setup:
- Python 3.10+
- Optional: pip install jsonschema (script falls back to minimal validation if absent)

Run:
```
python reconcile.py --input invoice.json --output reconcile.json
```

Input: invoice.json with `lines[].amount_minor` (integer minor units), `tax_rate` (decimal string), `stated_total_minor` (integer).
Output: reconcile.json (`schema` money_reconcile/1) with `subtotal_minor`, `tax_minor`, `computed_total_minor`, `delta_minor`; or reject.json (`ok: false`, `error`) when `lines` is missing.
Scope: line-item reconciliation and minor differences only. No bookkeeping or tax filing.