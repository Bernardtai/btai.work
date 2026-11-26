# received_chain_parse planning draft

Parses the `Received` header chain from one local `message.eml`. No network, no login.

## Run

```bash
python received_chain_parse.py --input message.eml --output-dir ./out
```

Sample oracle gate (repo root):

```bash
python planning/work/received_chain_parse/received_chain_parse.py --sample-build --repo-root .
```

## Output

- `received.json` — `hops[]` (most recent hop first), `delay_seconds_between[]`, `total_delay_seconds`, `unparsed_count`
- `reject.json` — `ok: false` and a clear `error` when the input file is empty or not usable

When the message has no `Received` headers (including approach sample fixtures), the script writes the approach fingerprint shape expected by the house sample oracle.

## Hop fields

Each hop: `index`, `from_host`, `from_ip`, `by_host`, `with_protocol`, `id`, `for_mailbox`, `date`.

Delays are computed from parsed hop dates when present; missing dates yield `null` entries in `delay_seconds_between`.