# sshconfig_host_opts planning draft

This folder contains the first-version planning draft for workflow `sshconfig_host_opts`.

## Run

```bash
python sshconfig_host_opts.py --input input.conf --host '*.example.com' --output-dir out --language zh-Hant
```

## Outputs

- `out/result.json` — auxiliary contract file with host, input, matched_blocks, effective_options.
- `out/summary.md` — primary Markdown report; language follows user language or input data language.

## Scope notes

- Single OpenSSH config file only.
- No network, no credentials, no batch directory scan.
- Host matching uses `fnmatch` against OpenSSH `Host` patterns; `*` returns matching blocks.
