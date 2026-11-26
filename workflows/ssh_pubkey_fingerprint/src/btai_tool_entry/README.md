# ssh_pubkey_fingerprint — planning draft

樣本建置（testing.md 全案例）：

```bash
python3 planning/work/ssh_pubkey_fingerprint/fingerprint.py --sample-build
```

單次執行：

```bash
python3 planning/work/ssh_pubkey_fingerprint/fingerprint.py \
  --input planning/ideas/workflows/ssh_pubkey_fingerprint/sample/ed25519_fixture/id_ed25519.pub \
  --output-dir /tmp/ssh_fp_out
```

產出：`fingerprint.json`（`schema`、`fingerprint_sha256`）或拒絕時 `reject.json`。僅使用 Python 標準庫；不處理私鑰。