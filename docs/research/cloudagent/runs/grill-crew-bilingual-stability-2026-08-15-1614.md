# Grill 雙語 Crew 生成穩定性

> 探測時間：2026-08-15T08:14:54.698Z
> 通路：Cloudflare planner only（`@cf/zai-org/glm-4.7-flash`）。拓撲 0 LLM；live 措辭可選。
> 重複：N=3

## 總覽

| 項 | 值 |
|---|---|
| 結果 | **PASS** |
| 斷言通過 | 42 / 42 |
| 斷言失敗 | 0 |
| Live glm | ok |

## 個案拓撲

| id | family | roles | mime | steps | compile | official |
|---|---|---|---|---|---|---|
| R-zh | compose_document | researcher→writer→assembler | application/pdf | 3 | skeleton | — |
| R-en | compose_document | researcher→writer→assembler | application/pdf | 3 | skeleton | — |
| S-zh | transform_still | image_converter | image/jpeg | 1 | skeleton | — |
| S-en | transform_still | image_converter | image/jpeg | 1 | skeleton | — |

## 斷言

| id | pass | detail |
|---|---|---|
| `R-zh.stable_across_repeats` | PASS | N=3 identical topology |
| `R-zh.family_compose_document` | PASS | family=compose_document |
| `R-zh.roles_researcher_writer_assembler` | PASS | roles=researcher,writer,assembler |
| `R-zh.mime_pdf` | PASS | mime=application/pdf |
| `R-zh.not_text_ready_early` | PASS | ready_before_cta=false |
| `R-zh.asked_research_kind` | PASS | slots=research_kind,content_topic,style_media,scale |
| `R-zh.has_assembler_not_writer_only` | PASS | steps=3 assembler=true writer_only=false |
| `R-zh.document_lock_survives_unset` | PASS | document=true survives=true |
| `R-zh.not_official_research_brief` | PASS | official=null |
| `R-zh.compile_skeleton` | PASS | kind=skeleton ready_after=true |
| `R-en.stable_across_repeats` | PASS | N=3 identical topology |
| `R-en.family_compose_document` | PASS | family=compose_document |
| `R-en.roles_researcher_writer_assembler` | PASS | roles=researcher,writer,assembler |
| `R-en.mime_pdf` | PASS | mime=application/pdf |
| `R-en.not_text_ready_early` | PASS | ready_before_cta=false |
| `R-en.asked_research_kind` | PASS | slots=research_kind,content_topic,style_media,scale |
| `R-en.has_assembler_not_writer_only` | PASS | steps=3 assembler=true writer_only=false |
| `R-en.document_lock_survives_unset` | PASS | document=true survives=true |
| `R-en.not_official_research_brief` | PASS | official=null |
| `R-en.compile_skeleton` | PASS | kind=skeleton ready_after=true |
| `S-zh.stable_across_repeats` | PASS | N=3 identical topology |
| `S-zh.family_transform_still` | PASS | family=transform_still |
| `S-zh.exactly_one_converter` | PASS | roles=image_converter steps=1 converter=true |
| `S-zh.mime_jpeg` | PASS | mime=image/jpeg |
| `S-zh.no_research_kind` | PASS | asked=false slots= |
| `S-zh.not_photo_restyle` | PASS | official=null |
| `S-zh.not_text_ready_early` | PASS | ready_before_cta=false |
| `S-en.stable_across_repeats` | PASS | N=3 identical topology |
| `S-en.family_transform_still` | PASS | family=transform_still |
| `S-en.exactly_one_converter` | PASS | roles=image_converter steps=1 converter=true |
| `S-en.mime_jpeg` | PASS | mime=image/jpeg |
| `S-en.no_research_kind` | PASS | asked=false slots= |
| `S-en.not_photo_restyle` | PASS | official=null |
| `S-en.not_text_ready_early` | PASS | ready_before_cta=false |
| `R.zh_eq_en_family` | PASS | zh=compose_document en=compose_document |
| `R.zh_eq_en_roles` | PASS | zh=researcher,writer,assembler en=researcher,writer,assembler |
| `R.zh_eq_en_mime` | PASS | zh=application/pdf en=application/pdf |
| `R.zh_eq_en_step_count` | PASS | zh=3 en=3 |
| `S.zh_eq_en_family` | PASS | zh=transform_still en=transform_still |
| `S.zh_eq_en_roles` | PASS | zh=image_converter en=image_converter |
| `S.zh_eq_en_mime` | PASS | zh=image/jpeg en=image/jpeg |
| `S.zh_eq_en_step_count` | PASS | zh=1 en=1 |

## 重複指紋

- **R-zh**（幫我做研究並做成 PDF）：穩定 · 1 unique fingerprint(s)
- **R-en**（create a research and result as pdf）：穩定 · 1 unique fingerprint(s)
- **S-zh**（把我的圖改成 16:9 jpg）：穩定 · 1 unique fingerprint(s)
- **S-en**（Convert my image to 16:9 jpg）：穩定 · 1 unique fingerprint(s)

## Live glm 措辭（不計拓撲）

- R-zh: server_slot=research_kind model_field=research_kind ok=true
- R-en: server_slot=research_kind model_field=research_kind ok=true
- S-zh: server_slot=confirm model_field=skipped_slots_full ok=true
- S-en: server_slot=confirm model_field=skipped_slots_full ok=true

## 方法

1. `lockGoalsFromText`（TS token lock）
2. `missingBriefSlots` + `buildMissingFieldGrill` 推薦選項（研究線：market / Taipei EV charging / text-only / medium）
3. CTA 前 `isReadyToBuild` 必須 false；confirm 後 `compileSemanticSkeleton`
4. `workerBudgetFor.roles` 為語言無關角色序
5. 每案重複 3 次；指紋不同 → flaky
