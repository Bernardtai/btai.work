# btai.work — plan 索引

> 短地圖：讀什麼、去哪找。決策寫入 `CONTEXT.md`、`mvp-spec.md`、ADR（不保留 grill／評分歷史檔）。

---

## 建議閱讀順序

| # | 文件 | 內容 |
|---|------|------|
| 1 | [`../CONTEXT.md`](../CONTEXT.md) | **必讀** — MVP 範圍表、術語 |
| 2 | [`mvp-spec.md`](./mvp-spec.md) | 現行規格：範圍、流程、Edit Crew、計價、API、驗收 |
| 3 | [`architecture.md`](./architecture.md) | 部署／AI 路由／sync／Admin 拓撲 |
| 4 | [`mvp-spec-gaps.md`](./mvp-spec-gaps.md) | **仍開放**的缺口與**開發順序** |
| 5 | [`../docs/adr/`](../docs/adr/) | 0003–**0009**（尤其 **0008** providers／rate cards、**0009** Admin） |

按需：

| 文件 | 何時讀 |
|------|--------|
| [`worker-roster.md`](./worker-roster.md) | **v0 首批 9 名** Worker（人名／職級／擅長／model／context；含 Intern Kai） |
| [`worker-catalog.json`](./worker-catalog.json) + [`worker-catalog.schema.md`](./worker-catalog.schema.md) | Worker／route／rate card／**abilities**／**config_schema** seed（機讀） |
| [`tool-skills-platform.md`](./tool-skills-platform.md) | **local_tool／Skills**：SkillRunner（非 WfP）、P0–P2 狀態、config MVP、短 backlog |
| [`../docs/research/skills-to-tools-possibilities.md`](../docs/research/skills-to-tools-possibilities.md) | 研究：YT 字幕／Defuddle／agent skill → tools 可行性（深潛） |
| [`gap-29-catalog-seed.md`](./gap-29-catalog-seed.md) | GAP-29 欄位對照＋v0 狀態表（partial close） |
| [`admin-panel.md`](./admin-panel.md) | **admin.btai.work** 四區與 Admin API |
| [`prototype-snow-scene.md`](./prototype-snow-scene.md) | 雪景 I2V／BGM |
| [`prototype-pdf-crew.md`](./prototype-pdf-crew.md) | PDF 三 step |
| [`design-reference.md`](./design-reference.md) | UI token／元件（**consumer**） |
| [`pre-production-checklist.md`](./pre-production-checklist.md) | REQ-UI shell／上線前 UI |
| [`openapi.yaml`](./openapi.yaml) | 平台 API 契約（GAP-26：consumer published catalog／opaque `wkr_*`／Admin draft→publish；對齊 ADR-0008／0009） |

---

## 開發順序（摘要）

1. **Catalog 規格**（GAP-29 **partial**）：abilities＋rate_cards＋config_schema＋v0 roster 可機讀（見 `gap-29-catalog-seed.md`）  
2. **Backend Catalog＋AdminAuth／Admin API**（GAP-30：`admin_users`＋draft→publish）  
3. **Admin UI**（`apps/admin` → `admin.btai.work`；zh-TW only）  
4. **Consumer** contracts／adapters／`apps/web`（GAP-26 → 02／27／28）

---

## Agent 提示

1. 動手前讀 `CONTEXT.md` + 相關 ADR；實作細節看 `mvp-spec.md`。
2. 不用 Phaser；Desktop = Tauri 2（macOS）；行動 = PWA。
3. 用戶只看 **Credits** 與 **角色**；模型／provider 僅後台（ADR-0004、0008）；**Admin** 可看／改（ADR-0009）。
4. Wallet／Task／**My Crews** **不可**經 `/sync/mutations` 寫入（Crew = 專用 CRUD）。
5. Edit Crew **MVP in-scope**；Build = 職級＋Role-forward；Chats = UX 原型（不 ship API）。
6. 本階段優先：**Catalog／Admin 軌（GAP-29／30）** → 再 consumer OpenAPI／adapters／前端。
7. Catalog／Model Registry 做成 **深模組**（draft→publish）；AdminAuth＝**`admin_users`**（非 consumer）；Admin UI 保持薄（見 `architecture.md`）。
