#!/usr/bin/env node
/**
 * Empty and delete btai-blog-assets R2 bucket (cursor-paginated deletes).
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envText = readFileSync(resolve(root, '.env'), 'utf8');
const env = Object.fromEntries(
  envText
    .split('\n')
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => {
      const idx = line.indexOf('=');
      return [line.slice(0, idx), line.slice(idx + 1)];
    }),
);

const token = env.CLOUDFLARE_API_TOKEN;
const accountId = env.CLOUDFLARE_ACCOUNT_ID;
const bucket = 'btai-blog-assets';

if (!token || !accountId) {
  console.error('Missing CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID in .env');
  process.exit(1);
}

const listBase = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}/objects`;
let deleted = 0;
let cursor;

while (true) {
  const url = new URL(listBase);
  url.searchParams.set('limit', '100');
  if (cursor) url.searchParams.set('cursor', cursor);

  const listRes = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const listJson = await listRes.json();
  if (!listJson.success) {
    console.error('List failed:', JSON.stringify(listJson));
    process.exit(1);
  }

  const objects = listJson.result ?? [];
  if (objects.length === 0) break;

  await Promise.all(
    objects.map(async (obj) => {
      const delUrl = `${listBase}/${encodeURIComponent(obj.key)}`;
      const delRes = await fetch(delUrl, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const delJson = await delRes.json();
      if (!delJson.success) {
        throw new Error(`Delete failed for ${obj.key}: ${JSON.stringify(delJson)}`);
      }
    }),
  );

  deleted += objects.length;
  console.log(`Deleted ${objects.length} objects (total: ${deleted})`);
  cursor = listJson.result_info?.cursor;
  if (!cursor) break;
}

console.log(`==> All objects deleted (${deleted} total). Removing bucket...`);
execSync(`npx wrangler r2 bucket delete ${bucket}`, {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, CLOUDFLARE_API_TOKEN: token },
});
console.log(`==> Bucket ${bucket} deleted.`);
