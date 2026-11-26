# markdown_outline draft

## Setup
Python 3.10+，無外部依賴。

## Run
```bash
python markdown_outline.py input.md --output out/outline.json
python markdown_outline.py --sample-build
```

## Output
- `outline.json`：`schema` `markdown_outline/1` 與 `items`（level、title、anchor）。

## Notes
- 只解析單一 Markdown 檔的 ATX 標題。
- anchor 演算法：小寫、空白轉 `-`、去除標點、重複加 `-N`。
- 不改寫正文、不翻譯。
