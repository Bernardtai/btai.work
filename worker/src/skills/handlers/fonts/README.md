# Noto Sans TC — 4808 常用國字 subset

`NotoSansTC-4808-subset.ttf` is the assembler fallback when R2
`fonts/NotoSansTC-4808-subset.ttf` is missing or empty.

Source: Noto Sans TC Regular, subset to Taiwan MOE 常用國字標準字體表 (4808)
plus Basic Latin and CJK punctuation.

Regenerate:

```bash
python3 -m fontTools.subset NotoSansTC-Regular.ttf \
  --unicodes-file=4808.unicodes \
  --output-file=NotoSansTC-4808-subset.ttf \
  --no-hinting --desubroutinize
```

Do not change the R2 key (`fonts/NotoSansTC-4808-subset.ttf`).
