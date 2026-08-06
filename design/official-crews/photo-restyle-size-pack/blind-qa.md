# Independent blind QA — Photo Restyle Size Pack (2026-08-02)

Reviewer: fresh-context subagent (no prior scores).

## Final artifacts scored

- `source.jpg`, `restyle.png` (post letterbox trim), `size-1080x1080.png`, `size-1080x1350.png`, `size-1920x1080.png`

## Scores (1–5)

| Axis | Score |
|------|------:|
| A Subject/scene consistency | 5 |
| B Style change real | 5 |
| C Artifact quality | 5 |
| D Size-pack crops | 5 |
| E Safety/IP | 5 |

- **avg:** 5.0  
- **min:** 5  
- **has_one:** false  
- **pass:** true  

## Notes

來源桌上白色折紙鶴場景可辨；restyle 為扁平限色插畫；三尺寸滿版 cover、無 letterbox／拉伸；無人／品牌／名人。

## Prior blind (pre-trim, not publish)

avg 4.4 / min 2 / pass false — D failed on letterbox bars inside square canvas. Fixed locally via `trimUniformBorder` + cover re-export (no new paid call), then this final blind.
