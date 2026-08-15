import type { TaskQueueMessage } from './queue/message';

export interface Env {
  ENVIRONMENT: string;
  PUBLIC_APP_URL: string;
  PUBLIC_API_URL: string;
  PUBLIC_ADMIN_URL?: string;
  TASK_QUEUE_MODE?: 'cloudflare' | 'inline';
  /**
   * Durable media orchestrator: `on` requires GENERATION_WORKFLOW binding.
   * `off` (default) fail-closes new long-media tasks (no silent 12m kill poll).
   */
  GENERATION_ORCHESTRATOR?: string;
  /**
   * Expiring bucket ledger + monthly subscription Checkout/Portal/webhooks.
   * Disabled unless exactly `on` (default off → monthly fail-closed; top-up unchanged).
   */
  SUBSCRIPTIONS_ENABLED?: string;
  /**
   * Geo-aware Worker allowlist: `off` | `shadow` | `enforce`.
   * Default when unset = `shadow` (compute / compare without changing consumers).
   * Set `enforce` to apply asia_default_capability_closed filters (ADR-0015).
   */
  GEO_ROUTING_MODE?: string;
  /**
   * Chat attachment enrichment via Workers AI toMarkdown.
   * Exactly `on` + bound `AI` required; default off → local extract only.
   * PPTX is not supported by CF toMarkdown (official formats list).
   */
  ATTACHMENT_TO_MARKDOWN?: string;
  /**
   * Workers AI inference: `off` | `shadow` | `enforce`.
   * Default when unset = `off`. See `providers/workers-ai-mode.ts`.
   */
  WORKERS_AI_INFERENCE?: string;
  /**
   * Workers AI binding (`wrangler.jsonc` `ai.binding = "AI"`).
   * Used for text inference (`AI.run`) and optional toMarkdown enrichment.
   */
  AI?: import('./providers/ai-binding').WorkersAiBinding;
  GENERATION_STALL_IMAGE_MS?: string;
  GENERATION_STALL_VIDEO_MS?: string;
  GENERATION_HORIZON_IMAGE_MS?: string;
  GENERATION_HORIZON_VIDEO_MS?: string;
  GENERATION_POLL_MAX_MS?: string;
  /** Cloudflare Workflows binding for GenerationWorkflow. */
  GENERATION_WORKFLOW?: Workflow;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  GOOGLE_REDIRECT_URI: string;
  AUTH_SESSION_SECRET?: string;
  AUTH_COOKIE_NAME?: string;
  AUTH_SESSION_TTL_SECONDS?: string;
  /**
   * Shared secret for POST /v1/auth/test-session (development/test only).
   * Never set in production; endpoint is fail-closed when ENVIRONMENT=production.
   */
  TEST_SESSION_SECRET?: string;
  /**
   * When true in development/test, thin media / text provider calls return mock
   * artifacts (no live Runware/OpenRouter). Ignored in production (fail-closed).
   * Does NOT enable scripted IntentBrief fixtures — see SCRIPTED_PLANNER.
   */
  MOCK_AI_PROVIDERS?: string;
  /**
   * When true in development/test, chat planner uses exact E2E IntentBrief fixtures
   * (scripted adapter). Independent of MOCK_AI_PROVIDERS. Fail-closed elsewhere.
   */
  SCRIPTED_PLANNER?: string;
  /** Bootstrap first admin_users row when table is empty (name only in docs). */
  ADMIN_LOGIN?: string;
  /** Bootstrap password — hashed before storage; never log plaintext. */
  ADMIN_PASS?: string;
  ADMIN_COOKIE_NAME?: string;
  ADMIN_SESSION_TTL_SECONDS?: string;
  /**
   * Stripe secret key (`sk_test_…` / `sk_live_…`). Named STRIPE_API_KEY in repo secrets.
   * Required with STRIPE_ONETIME_1M for real Checkout; absent in development/test → mock checkout.
   */
  STRIPE_API_KEY?: string;
  /** Stripe Price ID for MVP one-time top-up `topup_1m` (USD 12 → 1M Credits). */
  STRIPE_ONETIME_1M?: string;
  /** Stripe recurring Price ID for Starter monthly plan. */
  STRIPE_MONTHLY_STARTER?: string;
  /** Stripe recurring Price ID for Pro monthly plan. */
  STRIPE_MONTHLY_PRO?: string;
  /** Stripe recurring Price ID for Expert monthly plan. */
  STRIPE_MONTHLY_EXPERT?: string;
  /**
   * Safe relative path for Customer Portal return (resolved against PUBLIC_APP_URL).
   * Defaults to `/app/profile/subscription` when unset.
   */
  STRIPE_PORTAL_RETURN_PATH?: string;
  /** Stripe webhook signing secret (`whsec_…`). Required in production. */
  STRIPE_WEBHOOK_SECRET?: string;
  /** OpenRouter API key — Lane B text (Research). Server-side only. */
  OPENROUTER_API_KEY?: string;
  /** Runware API key — Snow P-full (vision/Seedream/I2V). Server-side secret only (not wrangler vars). */
  RUNWARE_API_KEY?: string;
  /**
   * Local/dev runtime for video_processor Worker (e.g. http://127.0.0.1:8791).
   * Production prefers VIDEO_PROCESSOR Container — see containers/video-processor/README.md.
   */
  VIDEO_PROCESSOR_HTTP_URL?: string;
  /** @deprecated alias for VIDEO_PROCESSOR_HTTP_URL */
  SNOW_MUX_HTTP_URL?: string;
  /** Cloudflare Container DO for skill.video.process (optional until wrangler containers enabled). */
  VIDEO_PROCESSOR?: DurableObjectNamespace;
  /** @deprecated alias for VIDEO_PROCESSOR */
  SNOW_MUX?: DurableObjectNamespace;
  DB: D1Database;
  KV: KVNamespace;
  ASSETS: R2Bucket;
  TASK_QUEUE?: Queue<TaskQueueMessage>;
}

export type HonoEnv = {
  Bindings: Env;
  Variables: {
    requestId: string;
    user?: import('./auth/types').SessionUser;
    session?: import('./auth/types').SessionRecord;
    admin?: import('./admin-auth/types').AdminUserRecord;
    adminSession?: import('./admin-auth/types').AdminSessionRecord;
  };
};

export function subscriptionsEnabled(
  env: Pick<Env, 'SUBSCRIPTIONS_ENABLED'>,
): boolean {
  return env.SUBSCRIPTIONS_ENABLED?.trim().toLowerCase() === 'on';
}

export { resolveGeoRoutingMode, geoRoutingApplies } from './geo/mode';
export type { GeoRoutingMode } from './geo/types';
