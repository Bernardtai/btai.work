#!/usr/bin/env bash
# Empty and delete btai-blog-assets R2 bucket (user requested migration cleanup).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

: "${CLOUDFLARE_API_TOKEN:?Set CLOUDFLARE_API_TOKEN}"
: "${CLOUDFLARE_ACCOUNT_ID:?Set CLOUDFLARE_ACCOUNT_ID}"

BUCKET="btai-blog-assets"
API="https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/r2/buckets/${BUCKET}/objects"

deleted=0
while true; do
  resp="$(curl -sS "${API}?limit=1000" -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}")"
  keys="$(node -e "
const j=JSON.parse(process.argv[1]);
if(!j.success){console.error(JSON.stringify(j));process.exit(1)}
const rows=j.result||[];
for(const row of rows) process.stdout.write(row.key+'\n');
" "$resp")"

  if [[ -z "${keys// }" ]]; then
    break
  fi

  count="$(printf '%s\n' "$keys" | sed '/^$/d' | wc -l | tr -d ' ')"
  echo "==> Deleting batch of ${count} objects from ${BUCKET}..."

  while IFS= read -r key; do
    [[ -z "$key" ]] && continue
    encoded="$(node -e "process.stdout.write(encodeURIComponent(process.argv[1]))" "$key")"
    curl -sS -X DELETE "${API}/${encoded}" -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" >/dev/null
    deleted=$((deleted + 1))
  done <<< "$keys"
done

echo "==> Deleted ${deleted} objects. Removing bucket ${BUCKET}..."
npx wrangler r2 bucket delete "${BUCKET}"

echo "==> Bucket ${BUCKET} deleted."
