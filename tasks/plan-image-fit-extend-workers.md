# Plan: Image fit + extend workers

> **日期**：2026-07-31  
> **對齊**：`CONTEXT.md`、`plan/worker-catalog.json`（`catalog_version`: `2026-07-31-image-fit-extend-v1`）、`tasks/plan-image-fulfillment-recovery.md`  
> **範圍**：Worker catalog + runtime + seed（**非** HITL Chat UX — 由 recovery agent 呼叫 `worker_ref`）

---

## 1. Research summary

| Need | Choice | Why |
|------|--------|-----|
| Crop / resize / letterbox / cover-fit | **Local** `skill.image.convert`（PNG） | Free、確定性、Workers 內可跑；適合「比例錯了只要裁」 |
| AI outpaint / canvas extend | **Runware** `bfl:flux@outpainting` | 專用 prompt-less outpaint；畫布由 seed + `outpaint.{top,right,bottom,left}` 推導 |
| Generic I2I edit | Riverflow（既有 `image_editor`） | **不**當 outpaint 主路徑（非專用外擴） |
| OpenRouter image-edit | 不綁 extender | OR 無實用專用 outpaint AIR；Riverflow OR 綁定留給 editor，非 recovery fill |

**Cost basis（provisional）**：FLUX Outpainting docs = **$0.10 / output megapixel**；典型 ~2MP job ≈ **$0.20** → rate card `image.outpaint.per_image` = **33333.33 Credits**（ADR-0008 2×）。`settings.mode=fast` 用於 recovery。

硬限制：單邊 ≤2048、總面積 ≤4MP；runtime `autoCrop: true`。

---

## 2. Worker ids（append-recovery 用）

| Worker id | Role | Lane | `runtime_ready` | Planner tags |
|-----------|------|------|-----------------|--------------|
| `image_converter.utility.local` | 圖片轉檔員（Ms Pixel） | A · `skill.image.convert` | ✅ | `planning:use-for-image-convert`、`planning:use-for-size-fix` |
| `image_extender.utility.runware` | 影像延伸員（Ms Extend） | B · thin Runware outpaint | ✅ | `planning:use-for-outpaint`、`planning:use-for-size-fix` |

**Model route（server-only）**：`lm.flux-outpainting` → `bfl:flux@outpainting`（**永不**進 client DTO）。

未另建 `image_fitter.*`：fit/crop 與既有圖片轉檔員同族，避免 Planner 重複角色；recovery 的 `append_fit` 已指向 converter。

---

## 3. How Planner / HITL should tag

- **Wrong aspect / crop enough** → append `image_converter.utility.local`（`fit_mode: cover` + `aspect_ratio`）
- **Need generated margins** → append `image_extender.utility.runware`（`config.target_size`）
- **Provider size reject** → 通常 **retry same**（preventive Seedream clamp）；不要靜默付費 loop
- 用戶 Yes 後才 append；再按 **Run**（見 fulfillment-recovery plan）

---

## 4. Verify

```bash
# Unit
npm test -- worker/src/skills/handlers/png-fit.test.ts \
  worker/src/execute/image-fulfillment.test.ts \
  worker/src/execute/execute.test.ts \
  worker/src/crews/recovery.test.ts \
  worker/src/planner/worker-context.test.ts

# Catalog seed refresh (dev)：catalog_version bump → D1 published 覆寫
# Admin → Catalog reload，或重啟 worker bootstrap
```

Live outpaint（需 `RUNWARE_API_KEY`）：My Crew 兩步 = T2I → extender，或 append-recovery `need_extend` 後 Run。
