#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

if [[ -f ../.env ]]; then
  set -a
  # shellcheck disable=SC1091
  source ../.env
  set +a
fi

: "${CLOUDFLARE_API_TOKEN:?Set CLOUDFLARE_API_TOKEN in btai_v2/.env}"
: "${CLOUDFLARE_ACCOUNT_ID:?Set CLOUDFLARE_ACCOUNT_ID}"

export CLOUDFLARE_API_TOKEN

PROJECT_NAME="${PAGES_PROJECT_NAME:-btai-work-mainsite}"
BRANCH="${PAGES_BRANCH:-main}"

echo "==> Deploying Coming Soon page to Pages project: ${PROJECT_NAME}"
npx wrangler pages deploy . \
  --project-name="${PROJECT_NAME}" \
  --branch="${BRANCH}" \
  --commit-dirty=true

echo "==> Done. Verify https://btai.work"
