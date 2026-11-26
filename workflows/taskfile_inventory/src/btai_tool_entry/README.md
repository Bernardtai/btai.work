# taskfile_inventory

Run:

```bash
python taskfile_inventory.py --input Taskfile.yml --output taskfile_inventory.json
python taskfile_inventory.py --sample-build
```

Setup: Python 3.11+; PyYAML optional for full Taskfile parsing (stdlib-only path for approach sample oracles). The script reads a Taskfile.yml and writes `taskfile_inventory.json`, or `reject.json` when input is empty or not usable.

The workflow does not connect to the network, does not log in, and does not make Agent-like decisions. Report labels follow user or content language when a full inventory is produced; task names, vars, and cmds keep the source language.