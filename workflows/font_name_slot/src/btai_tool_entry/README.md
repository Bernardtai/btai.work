# font_name_slot

規劃階段草稿：讀取單一字型檔，依 name_id（1/2/4/6）輸出名稱紀錄字串，並寫出 `result.json`。

## Setup

```bash
python -m pip install fonttools
```

## Run

```bash
python font_name_slot.py --input path/to/font.ttf --name-id 1 --output result.json
```

或使用輸出目錄：

```bash
python font_name_slot.py --input path/to/font.ttf --name-id 1 --output-dir out
```

## Scope

- 僅單一字型檔。
- name_id 僅允許 1、2、4、6。
- 輸出 `result.json`。
- 不連網、不掃目錄、不批次處理。

## Language

報告與欄位說明依使用者語言（`--lang` 或系統 locale）與資料內容語言（name record 的 language_id/平台）決定；若無明確偏好則使用資料語言或中性英文，不硬編碼單一 UI 語言。
