# Ops — 生产就绪可执行 checklist（2026-08-10）
> 位置：`btai/Ops/production-ops-checklist-2026-08-10.md`
> 配套：`btai/Decisions/production-readiness-2026-08-10.md`（评估）。功能层已稳定在线上（v1.9.0 / 测试 1172 绿）。

## 优先级 ① 外部 ops（需你接入/权限，非代码）

### 1. Google OAuth redirect（安全/登录）
- 目标：登录链路在生产可用。
- 动作：在 Google Cloud Console → Credentials → 该 OAuth Client ——
  1. **Authorized redirect URIs** 加 `https://api.btai.work/auth/google/callback`（确认与 `.env` 的 `GOOGLE_REDIRECT_URI` 一致）
  2. Authorized JavaScript origins 加 `https://btai.work` + `https://api.btai.work`
  3. 发布状态 **Testing → Production**
- 验证：走一次真实 Google 登录 → 建 Session。

### 2. Stripe 订阅上生产（Credits/订阅计费）
- 确认 `.env`：`STRIPE_API_KEY` 为 **live** key（非 test_）；`STRIPE_WEBHOOK_SECRET`（live）；`STRIPE_MONTHLY_STARTER/PRO/EXPERT` 填 **live price_id**。
- Stripe Dashboard → Webhooks → 加 endpoint `https://api.btai.work/stripe/webhook`，事件 `checkout.session.completed` / `invoice.paid` / `customer.subscription.updated/deleted`，拿 signing secret 存 `STRIPE_WEBHOOK_SECRET`。
- 验证：`npm run deploy` 后建一个 `starter` mock 订阅走通 → 真实卡走通。

### 3. admin.btai.work（运营后台 DNS）
- 目标：运营后台可访问。
- 动作：`btai.work` zone（Cloudflare）加 **CNAME `admin` → Pages project**（或指向 Worker）。
- 依赖：确认是否有独立 admin worker/page；若当前是 `/app/profile/admin` 路由则无需独立域名 —— 我先查证再说。

### 4. ToS / Privacy（合规）
- 目标：`https://btai.work/terms` + `/privacy` 可访问且内容覆盖：AI 生成内容、第三方 provider、数据处理、付费/退款。
- 动作：确认页面路由/翻译存在；补文案（可用 vault 模板）→ 发布。

### 5. GAP-05 敏感凭据轮换（密钥治理）
- 目标：正式上生产前至少轮换一次高风险 key（避免凭据曾落日志/历史）。
- 动作（低 → 高）：
  1. 轮换 `AUTH_SESSION_SECRET`（周期性）
  2. 轮换 `GOOGLE_CLIENT_SECRET`、`STRIPE_WEBHOOK_SECRET`
  3. `CLOUDFLARE_API_TOKEN` 限到最少权限 + IP 白名单
- 注意：轮换后 `.env` + `wrangler secrets` 需一起更新，别只改一处。

## 优先级 ② 决策开关（产品行为）
| 开关 | 现状 | 建议 | 谁 |
|------|------|------|----|
| `GEO_ROUTING_MODE` | **enforce（v1.10.2）**。P0 已解決：catalog 已 republish（published lane 含 DeepSeek writer）+ 3/3 smoke 全綠。見 `btai/Ops/p0-geo-enforce-stale-catalog-2026-08-11.md` | ✅ 已切並驗證 | done |
| `SUBSCRIPTIONS_ENABLED` | off | MVP 期可接受；Stripe live 走通后再开 | 你定 |
| `ATTACHMENT_TO_MARKDOWN` | off | OCR 未上 → 保持 off（诚实 partial 兜底），OCR 后再开 | 你定 |
| `GENERATION_ORCHESTRATOR` | off | ADR-0013 pilot only，**保持 off** | 已定 |

## 优先级 ③ 工程后续（我可做，非阻塞）
- 修剩余 ~70 个**测试夹具类型错误**（不阻塞部署，纯代码卫生）→ 需要我继续就说
- `official-crew-ledger-orchestration` 已由 drain 加固解决（5/5 稳）
- P0-H phaseLabel 数据接线（UI 管道已建，需 backend 暴露 per-step phase）

## 怎么执行
1. 你处理 ①-1/2/4；我协助 ①-3/5（查证/校验/给命令）
2. 我把每项完成后做一次 release + Pages + `/v1/health` 冒烟