# Noto Sans TC — 4808 常用國字 subset

`NotoSansTC-4808-subset.ttf` is the assembler fallback when R2
`fonts/NotoSansTC-4808-subset.ttf` is missing or empty.

Source: Noto Sans TC Regular, subset to Taiwan MOE 常用國字標準字體表 (4808)
plus Basic Latin, CJK punctuation, and zh-TW report extras
（個、饋、— – … 「」『』（）％、全形數字與常用標點）.

R2 objects that miss those extras fall back to this bundled file
(do not embed a Thin/incomplete font that paints empty boxes).

Regenerate:

```bash
python3 -m fontTools.subset NotoSansTC-Regular.ttf \
  --unicodes-file=4808.unicodes \
  --output-file=NotoSansTC-4808-subset.ttf \
  --no-hinting --desubroutinize
```

Do not change the R2 key (`fonts/NotoSansTC-4808-subset.ttf`).
