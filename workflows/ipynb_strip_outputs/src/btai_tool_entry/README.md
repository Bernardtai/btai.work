# ipynb_strip_outputs — planning draft

## Scope
- 移除 ipynb 內所有 outputs。
- 交付 stripped.ipynb

Out of scope:
- 不執行

## Setup
No third-party packages. Python 3.10+.

## Run
python strip_notebook.py input.ipynb --output stripped.ipynb --summary summary.md --language auto

`--language` accepts `auto`, `zh`, or `en`. `auto` uses notebook source content language (CJK detection), otherwise English. The Markdown summary labels follow the same rule.

## Behaviour
- Reads notebook JSON and validates top-level `cells` and `nbformat`.
- For code cells, sets `outputs` to `[]` and `execution_count` to `null`.
- For any cell with existing `outputs` or `execution_count`, clears them.
- Writes UTF-8 JSON to `stripped.ipynb`.
- Does not execute any cell.
- Optional Markdown summary reports counts derived from the input notebook JSON.

## Planning only
This draft is for planning/work only; do not build, deploy, or execute notebooks.
