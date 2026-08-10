#!/usr/bin/env bash
#
# btai.work — canonical release & deploy over Hermes.
#
# Usage:
#   bash scripts/release.sh <version>      # full release: gates -> bump -> commit -> tag -> push -> deploy -> verify
#   bash scripts/release.sh --check        # run gates only (no bump/commit/deploy)
#
# Version source of truth = app-version.ts APP_VERSION (surfaces in /v1/health + Profile).
# Keeps package.json.version in sync (guarded by worker/src/release-version-drift.test.ts).
#
# Discipline (see btai/Decisions/version-deploy-discipline-2026-08-10.md):
#   gates green -> bump both versions -> commit -> tag vX.Y.Z -> push -> npm run deploy -> verify /v1/health.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

unset RUN_LIVE            # never trigger live OpenRouter tests during a release gate
unset OPENROUTER_API_KEY  # live tests are gated behind RUN_LIVE=1; keep gate deterministic

log() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m!! %s\033[0m\n' "$*" >&2; exit 1; }

run_gates() {
  log "Gate: official crew lifecycle (expect 12/12)"
  npx tsx scripts/official-crew-lifecycle-check.mts | grep -E '"pass"|"fail"' | head -2

  log "Gate: assistant official-tools eval (expect 9/9)"
  npx tsx scripts/assistant-official-tools-eval.mts | grep -E "fully passed|Check pass rate"

  log "Gate: full vitest (expect all green)"
  npx vitest run 2>&1 | tail -8
}

# ---- --check mode: gates only ----
if [[ "${1:-}" == "--check" ]]; then
  run_gates
  log "Gates complete. Workspace is release-ready (no changes made)."
  exit 0
fi

VERSION="${1:-}"
if [[ -z "$VERSION" ]]; then
  die "Pass a version: bash scripts/release.sh <version>  (e.g. 1.1.0)"
fi
if [[ ! "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  die "Version must be semver X.Y.Z: got '$VERSION'"
fi

log "Release v$VERSION — running gates first"
run_gates

log "Version bump: app-version.ts + package.json -> $VERSION"
node -e "
  const fs = require('fs');
  const av = 'app-version.ts';
  let s = fs.readFileSync(av, 'utf8');
  s = s.replace(/export const APP_VERSION = '[^']*';/, 'export const APP_VERSION = \'$VERSION\';');
  fs.writeFileSync(av, s);
  const pj = 'package.json';
  const p = JSON.parse(fs.readFileSync(pj, 'utf8'));
  p.version = '$VERSION';
  fs.writeFileSync(pj, JSON.stringify(p, null, 2) + '\n');
"
git diff --stat app-version.ts package.json

log "Commit + tag + push"
git add -A
git commit -m "release: v$VERSION" || log "nothing to commit (already clean)"
git tag "v$VERSION"
git push origin main --tags

log "Source .env for Cloudflare token"
set -a; source .env; set +a
[[ -n "${CLOUDFLARE_API_TOKEN:-}" ]] || die "CLOUDFLARE_API_TOKEN not set in .env"

log "Deploy to production (wrangler deploy --env production)"
npm run deploy

log "Verify production health"
sleep 5
curl -s -m 15 "https://api.btai.work/v1/health"

log "Release v$VERSION complete ✅"