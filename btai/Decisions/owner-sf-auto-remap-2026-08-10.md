# Decision — Owner §F：geo 策略 = AUTO-REMAP（非 suggest-only）

> 位置：`btai/Decisions/owner-sf-auto-remap-2026-08-10.md`
> 决策来源：Bernard（2026-08-10）。**本决策解锁 geo 政策行为变更（P1-A/B）**。

## 决策内容
官方 / My Crew 建 Crew 或 Quote 时，若某 Worker 因地区（geo）不可用：
- **自动重映射（auto-remap）**：系统自动改用**同 capability class 的等价 Worker**，并**重新计价**（價格可能變，須透明告知），而不是只建议用户自己改。
- **不做 suggest-only**。但保留失败兜底：若同 class 无等价可用 Worker → `WORKER_GEO_UNAVAILABLE` + 人话 deny（P0-D 已建语汇），或 `NEEDS_REQUOTE`（P1-E）。
- **透明原则**：auto-remap 必须 Role-forward（不泄 model/provider），并在 Quote / UI 明示「改用同等角色，價格可能變」。
- **禁 silent**：不改 logical model、不跨 tier 静默、不改用户本意交付物。

## 影响
- P1-A（geo `13` HK 矩阵）按 auto-remap 落地：Quote 前同 class remount + 重计。
- P1-E（region → NEEDS_REQUOTE）：remap 不可行时才走 NEEDS_REQUOTE。
- ADR-0015 附注 / CONTEXT 需记录本 §F 裁決。
- `GEO_ROUTING_MODE` shadow → enforce 的时机：**先实现 + shadow 验证 remap 矩阵，再单独 release 切 enforce**（见下方时机）。

## 上线时机（GEO_ROUTING_MODE shadow → enforce）
1. **Phase 1（现在）**：实现 auto-remap + P1-E NEEDS_REQUOTE 路径，保持 `GEO_ROUTING_MODE=shadow`（不真正阻挡），用 shadow 日志验证 remap 命中/失败矩阵（HK 等）。
2. **Phase 2**：shadow 验证通过（remap 命中率、无 silent 跨模型、NEEDS_REQUOTE 正确）→ 单独 release 将 production 切 `enforce`，并跑 HK/unknown 冒烟 + `/v1/health` 验证。
3. **Phase 3**：观察 enforce 后 geo deny/remap 真实行为，必要时回滚 shadow。

> ⚠️ enforce 是**真实行为变更**（开始按地区阻挡/remap），必须等 auto-remap + NEEDS_REQUOTE 实现并 shadow 验证后再上。

## 关联
[[p0-d-geo-copy]] · [[p0-complete]] · roadmap P1-A/B/E · ADR-0015
