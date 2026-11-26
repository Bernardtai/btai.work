# contrast_ratio 第一版規劃草稿

## Setup

- Python 3.10+，無外部依賴。

## Run

```bash
python3 contrast_ratio.py colors.json -o contrast.json --report report.md
```

## Input colors.json

```json
{
  "foreground": "#000000",
  "background": "#ffffff",
  "label": "optional",
  "locale": "zh-TW"
}
```

## Output

- contrast.json：ratio、aa_normal、aaa_normal、aa_large、aaa_large
- report.md：Markdown 摘要，語言依 locale 與資料內容語言決定

## Scope

只計算對比與 WCAG 門檻，不給設計意見。
