# btai-tool smoke timing

冒煙紀錄（非 docs/15 驗證條目）。DeepSeek 未呼叫；計時為本機複製骨架並填肉。

- 建立工作流程（複製+填肉）: **0.004s**
- 指令: `python3 templates/btai-tool/scripts/materialize_md_to_pdf.py`（計時用 tempfile）
- 複本路徑（計時）: `/var/folders/pw/3dychzn12075zmj4bzb7wdk00000gn/T/btai-md-to-pdf-ata4jixo/md-to-pdf`

- 倉庫內範例: `templates/btai-tool/examples/md-to-pdf/`（案例已寫入、渲染未在主倉庫執行）

- 驗證器測試耗時: **4.972s**
- 指令: `uv run --locked pytest packages/btai-core/tests/tool/test_btai_tool_validator.py -q`
- pytest 結束碼: 0 (過)
```
....                                                                     [100%]
4 passed in 0.04s
```

- integrate-m1 測試耗時: **2.717s**
- 指令: `uv run --locked pytest packages/btai-md-to-pdf/tests/test_render_core.py packages/btai-md-to-pdf/tests/test_stage2.py packages/btai-md-to-pdf/tests/test_cli_smoke.py -q`
- 結果: passed

