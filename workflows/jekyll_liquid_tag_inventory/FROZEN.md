# btai-tool 凍結面

本檔與同目錄形狀固定的檔案為**凍結**；Agent 與 DeepSeek 不得改動其語意與結構。肉（工作流程身分、主題、測試案例、`flesh.run` 實作）只填在 FROZEN 所列路徑。

## 呼叫契約

- CLI：`uvx <package_name> render --input <path> --output <path> --theme <theme_id>`。
- `workflow.json` 的 `command.argv0` 固定 `uvx`，`command.subcommand` 固定 `render`。
- `command.placeholders` 恰好為 `["{input}","{output}","{theme}"]`，不得增刪或改字。
- 進入點 `src/btai_tool_entry/__main__.py` 只解析上述三旗標，呼叫 `flesh.run`，並以相同結束碼退出。

## 信封鍵

`workflow.json` 根層只允許：`format`、`workflow_id`、`title`、`package_name`、`input`、`output_kind`、`default_theme`、`command`、`params_schema`、`themes_dir`、`limits`。多餘鍵拒絕。

- `format` 固定 `btai-tool/1`。
- `input` 只含 `format`、`profile`。
- `command` 只含 `argv0`、`subcommand`、`placeholders`。
- `params_schema` 固定字面 `params.schema.json`；`themes_dir` 固定字面 `themes`；`limits` 在空白骨架為 `{}`。

## 禁止檔

工具根目錄不得出現：`READY.sha256`、`.env`、`registry.json`、`uv.lock`（空白骨架階段）。`publish/` 只允許單檔 `CHANNEL`，不得有第二份發佈腳本或其它檔。

## 發佈通道

- `publish/CHANNEL` 單行內容固定為 `btai-signed/1`（空白骨架亦同）。
- 發佈段另驗：肉已填、`uv.lock` 存在、套件樹雜湊可算。空白骨架必須**形狀過、發佈不過**。
- Google Drive 上的檔名 `READY.sha256` **不得**單獨當作上線訊號；須通過發佈段與簽章流程。

## DeepSeek 只填哪些路徑

DeepSeek（或寫肉 Agent）**僅可**修改下列路徑的內容；不得改凍結檔與本檔五段標題結構：

- `workflow.json`：`workflow_id`、`title`、`package_name`、`input`、`output_kind`、`default_theme`、`limits`（可擴充為非空物件）。
- `pyproject.toml`：`project.name`、`project.version`、`project.dependencies`（依需要）。
- `src/btai_tool_entry/flesh.py`：`run` 函式體（簽名凍結）。
- `themes/*.json`（非 `.gitkeep`）。
- `tests/cases.json`。
- 發佈準備時可新增 `uv.lock`（空白骨架禁止出現）。

`pyproject.toml` 中 `name` / `version` 若為占位 `btai-tool-unfilled` / `0.0.0-unfilled`，視同未填；發佈段仍判未填。