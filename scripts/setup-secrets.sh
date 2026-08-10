#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

put_secret() {
  local name="$1"
  local value="$2"
  if [[ -z "$value" ]]; then
    echo "Skip $name (empty)"
    return
  fi
  echo "Setting secret: $name"
  printf '%s' "$value" | npx wrangler secret put "$name" --env production --config wrangler.jsonc
}

if [[ -f .dev.vars ]]; then
  set -a
  # shellcheck disable=SC1091
  source .dev.vars
  set +a
fi

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

: "${CLOUDFLARE_API_TOKEN:?Set CLOUDFLARE_API_TOKEN}"
export CLOUDFLARE_API_TOKEN

put_secret AUTH_SESSION_SECRET "${AUTH_SESSION_SECRET:-}"
put_secret GOOGLE_CLIENT_ID "${GOOGLE_CLIENT_ID:-}"
put_secret GOOGLE_CLIENT_SECRET "${GOOGLE_CLIENT_SECRET:-}"
# Prefer non-secret var in wrangler.jsonc env.production; secret kept for legacy overrides.
put_secret GOOGLE_REDIRECT_URI "${GOOGLE_REDIRECT_URI:-https://api.btai.work/v1/auth/google/callback}"

# Admin bootstrap uses ADMIN_LOGIN / ADMIN_PASS (worker/src/admin-auth). Never set TEST_SESSION_SECRET here.
put_secret ADMIN_LOGIN "${ADMIN_LOGIN:-}"
put_secret ADMIN_PASS "${ADMIN_PASS:-}"
# Legacy names (ignored by current AdminAuth code) — keep only if ops still need them elsewhere.
put_secret BOOTSTRAP_ADMIN_EMAIL "${BOOTSTRAP_ADMIN_EMAIL:-}"
put_secret BOOTSTRAP_ADMIN_PASSWORD "${BOOTSTRAP_ADMIN_PASSWORD:-${ADMIN_PASS:-}}"

put_secret EMAIL_FROM "${EMAIL_FROM:-noreply@btai.work}"
put_secret OPENROUTER_API_KEY "${OPENROUTER_API_KEY:-}"
put_secret RUNWARE_API_KEY "${RUNWARE_API_KEY:-}"
put_secret SILICONFLOW_API_KEY "${SILICONFLOW_API_KEY:-}"
put_secret STRIPE_API_KEY "${STRIPE_API_KEY:-}"
put_secret STRIPE_WEBHOOK_SECRET "${STRIPE_WEBHOOK_SECRET:-}"
put_secret STRIPE_MONTHLY_STARTER "${STRIPE_MONTHLY_STARTER:-}"
put_secret STRIPE_MONTHLY_PRO "${STRIPE_MONTHLY_PRO:-}"
put_secret STRIPE_MONTHLY_EXPERT "${STRIPE_MONTHLY_EXPERT:-}"
put_secret STRIPE_ONETIME_1M "${STRIPE_ONETIME_1M:-}"
put_secret TELEGRAM_BOT_TOKEN "${TELEGRAM_BOT_TOKEN:-}"
put_secret TELEGRAM_CHAT_ID "${TELEGRAM_CHAT_ID:-}"

echo "Secrets uploaded to btai-work-v2-api (production)."
echo "NOTE: Do NOT upload TEST_SESSION_SECRET / MOCK_AI_PROVIDERS / SCRIPTED_PLANNER to production."
