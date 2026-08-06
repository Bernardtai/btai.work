#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(readFileSync(join(root, 'plan/worker-catalog.json'), 'utf8'));

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlNullable(value) {
  return value === null || value === undefined ? 'NULL' : sqlString(value);
}

function sqlBool(value) {
  return value ? '1' : '0';
}

const priceProfiles = [
  {
    key: 'text_fast',
    capability: 'text',
    display_name: 'Fast Text',
    billing_unit: '1k_tokens',
    input_credits_per_unit: 100,
    output_credits_per_unit: 210,
    fixed_credits_per_unit: null,
    minimum_credits: 500,
    provider_cost_ceiling_usd_micro: 1389000,
  },
  {
    key: 'text_advanced',
    capability: 'text',
    display_name: 'Advanced Text',
    billing_unit: '1k_tokens',
    input_credits_per_unit: 1300,
    output_credits_per_unit: 2600,
    fixed_credits_per_unit: null,
    minimum_credits: 2000,
    provider_cost_ceiling_usd_micro: 2778000,
  },
  {
    key: 'coding_standard',
    capability: 'coding',
    display_name: 'Coding Standard',
    billing_unit: '1k_tokens',
    input_credits_per_unit: 650,
    output_credits_per_unit: 2800,
    fixed_credits_per_unit: null,
    minimum_credits: 2000,
    provider_cost_ceiling_usd_micro: 2778000,
  },
  {
    key: 'image_generate',
    capability: 'image_generate',
    display_name: 'Image Generate',
    billing_unit: 'image',
    input_credits_per_unit: null,
    output_credits_per_unit: null,
    fixed_credits_per_unit: 15000,
    minimum_credits: 15000,
    provider_cost_ceiling_usd_micro: 20830,
  },
  {
    key: 'image_edit',
    capability: 'image_edit',
    display_name: 'Image Edit',
    billing_unit: 'image',
    input_credits_per_unit: null,
    output_credits_per_unit: null,
    fixed_credits_per_unit: 30000,
    minimum_credits: 30000,
    provider_cost_ceiling_usd_micro: 41670,
  },
  {
    key: 'video_5s',
    capability: 'video_i2v',
    display_name: 'Video 5s',
    billing_unit: '5s_block',
    input_credits_per_unit: null,
    output_credits_per_unit: null,
    fixed_credits_per_unit: 210000,
    minimum_credits: 210000,
    provider_cost_ceiling_usd_micro: 291670,
  },
  {
    key: 'speech_standard',
    capability: 'speech',
    display_name: 'Speech Standard',
    billing_unit: '1k_utf8_bytes',
    input_credits_per_unit: null,
    output_credits_per_unit: null,
    fixed_credits_per_unit: 5200,
    minimum_credits: 5200,
    provider_cost_ceiling_usd_micro: 7222200,
  },
  {
    key: 'ocr_page',
    capability: 'ocr',
    display_name: 'OCR Page',
    billing_unit: 'page',
    input_credits_per_unit: null,
    output_credits_per_unit: null,
    fixed_credits_per_unit: 25000,
    minimum_credits: 25000,
    provider_cost_ceiling_usd_micro: 34720,
  },
  {
    key: 'utility_included',
    capability: 'utility',
    display_name: 'Utility Included',
    billing_unit: 'operation',
    input_credits_per_unit: null,
    output_credits_per_unit: null,
    fixed_credits_per_unit: 0,
    minimum_credits: 0,
    provider_cost_ceiling_usd_micro: 0,
  },
  {
    key: 'web_search',
    capability: 'web_search',
    display_name: 'Web Search',
    billing_unit: 'query',
    input_credits_per_unit: null,
    output_credits_per_unit: null,
    fixed_credits_per_unit: 5000,
    minimum_credits: 5000,
    provider_cost_ceiling_usd_micro: 694000,
  },
];

const lines = [];
lines.push('-- btai.work v2 MVP seed (generated from plan/worker-catalog.json)');
lines.push(`-- catalog_version: ${catalog.catalog_version}`);
lines.push('');

lines.push('-- ---------------------------------------------------------------------------');
lines.push('-- schema extensions');
lines.push('-- ---------------------------------------------------------------------------');
lines.push('');
lines.push('CREATE TABLE price_profiles (');
lines.push('  key TEXT PRIMARY KEY,');
lines.push('  capability TEXT NOT NULL,');
lines.push('  display_name TEXT NOT NULL,');
lines.push('  billing_unit TEXT NOT NULL,');
lines.push('  input_credits_per_unit INTEGER,');
lines.push('  output_credits_per_unit INTEGER,');
lines.push('  fixed_credits_per_unit INTEGER,');
lines.push('  minimum_credits INTEGER NOT NULL DEFAULT 0,');
lines.push('  provider_cost_ceiling_usd_micro INTEGER,');
lines.push('  status TEXT NOT NULL DEFAULT \'active\',');
lines.push('  created_at TEXT NOT NULL DEFAULT (strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\'))');
lines.push(');');
lines.push('');
lines.push('CREATE TABLE promotional_credit_policies (');
lines.push('  id TEXT PRIMARY KEY,');
lines.push('  policy_key TEXT NOT NULL UNIQUE,');
lines.push('  amount_credits INTEGER NOT NULL,');
lines.push('  entry_type TEXT NOT NULL DEFAULT \'trial_grant\',');
lines.push('  status TEXT NOT NULL DEFAULT \'active\',');
lines.push('  metadata_json TEXT,');
lines.push('  created_at TEXT NOT NULL DEFAULT (strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\'))');
lines.push(');');
lines.push('');
lines.push('ALTER TABLE workers ADD COLUMN modality TEXT;');
lines.push('ALTER TABLE workers ADD COLUMN tier TEXT;');
lines.push('ALTER TABLE workers ADD COLUMN output_type TEXT;');
lines.push('ALTER TABLE workers ADD COLUMN display_name_en TEXT;');
lines.push('ALTER TABLE workers ADD COLUMN catalog_tier TEXT;');
lines.push('ALTER TABLE worker_versions ADD COLUMN model_route TEXT;');
lines.push('ALTER TABLE worker_versions ADD COLUMN executable INTEGER NOT NULL DEFAULT 0;');
lines.push('ALTER TABLE crews ADD COLUMN slug TEXT;');
lines.push('ALTER TABLE crews ADD COLUMN executable INTEGER NOT NULL DEFAULT 0;');
lines.push('ALTER TABLE crews ADD COLUMN title_en TEXT;');
lines.push('ALTER TABLE crews ADD COLUMN output_artifact_type TEXT;');
lines.push('ALTER TABLE crews ADD COLUMN estimated_credits_standard INTEGER;');
lines.push('');
lines.push('UPDATE studio_profiles SET locale = \'zh-TW\' WHERE locale = \'zh-Hant-HK\';');
lines.push('');
lines.push('CREATE TABLE studio_profiles_new (');
lines.push('  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,');
lines.push('  studio_name TEXT,');
lines.push('  locale TEXT NOT NULL DEFAULT \'en\',');
lines.push('  timezone TEXT NOT NULL DEFAULT \'Asia/Hong_Kong\',');
lines.push('  revision INTEGER NOT NULL DEFAULT 1,');
lines.push('  created_at TEXT NOT NULL DEFAULT (strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\')),');
lines.push('  updated_at TEXT NOT NULL DEFAULT (strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\'))');
lines.push(');');
lines.push('INSERT INTO studio_profiles_new (user_id, studio_name, locale, timezone, revision, created_at, updated_at)');
lines.push('SELECT user_id, studio_name, locale, timezone, revision, created_at, updated_at FROM studio_profiles;');
lines.push('DROP TABLE studio_profiles;');
lines.push('ALTER TABLE studio_profiles_new RENAME TO studio_profiles;');
lines.push('');

lines.push('-- ---------------------------------------------------------------------------');
lines.push('-- price profiles');
lines.push('-- ---------------------------------------------------------------------------');
lines.push('');
for (const profile of priceProfiles) {
  lines.push(
    `INSERT INTO price_profiles (key, capability, display_name, billing_unit, input_credits_per_unit, output_credits_per_unit, fixed_credits_per_unit, minimum_credits, provider_cost_ceiling_usd_micro) VALUES (${[
      sqlString(profile.key),
      sqlString(profile.capability),
      sqlString(profile.display_name),
      sqlString(profile.billing_unit),
      profile.input_credits_per_unit ?? 'NULL',
      profile.output_credits_per_unit ?? 'NULL',
      profile.fixed_credits_per_unit ?? 'NULL',
      profile.minimum_credits,
      profile.provider_cost_ceiling_usd_micro,
    ].join(', ')});`,
  );
}
lines.push('');

lines.push('-- ---------------------------------------------------------------------------');
lines.push('-- trial credits policy');
lines.push('-- ---------------------------------------------------------------------------');
lines.push('');
lines.push(
  `INSERT INTO promotional_credit_policies (id, policy_key, amount_credits, entry_type, metadata_json) VALUES ('promo-new-user-trial', 'new_user_signup', 420000, 'trial_grant', ${sqlString(
    JSON.stringify({
      description: 'New user promotional credits (~2 snow scene runs)',
      catalog_version: catalog.catalog_version,
    }),
  )});`,
);
lines.push('');

lines.push('-- ---------------------------------------------------------------------------');
lines.push('-- platform owner + official catalog seed');
lines.push('-- ---------------------------------------------------------------------------');
lines.push('');
lines.push(
  `INSERT INTO users (id, email, display_name, role, status) VALUES ('platform-official', 'platform@btai.work', 'btai.work Official', 'admin', 'active');`,
);
lines.push('');

const workerVersionIds = new Map();
for (const worker of catalog.workers) {
  const workerVersionId = `wv-${worker.id.replace(/\./g, '-')}-v1`;
  workerVersionIds.set(worker.id, workerVersionId);
  lines.push(
    `INSERT INTO workers (id, owner_user_id, slug, title, visibility, status, modality, tier, output_type, display_name_en, catalog_tier) VALUES (${[
      sqlString(worker.id),
      'NULL',
      sqlString(worker.id),
      sqlString(worker.display_name),
      "'official'",
      "'published'",
      sqlNullable(worker.modality),
      sqlNullable(worker.tier),
      sqlNullable(worker.output_type),
      sqlNullable(worker.display_name_en),
      sqlNullable(worker.catalog_tier),
    ].join(', ')});`,
  );
  lines.push(
    `INSERT INTO worker_versions (id, worker_id, version, price_profile_key, route_tier, model_route, executable, published_at) VALUES (${[
      sqlString(workerVersionId),
      sqlString(worker.id),
      '1',
      sqlString(worker.price_profile_key),
      sqlString(worker.route_tier),
      sqlString(worker.model_route),
      sqlBool(worker.executable),
      sqlString(`${catalog.catalog_version}T00:00:00.000Z`),
    ].join(', ')});`,
  );
  if (worker.internal_steps) {
    lines.push(
      `INSERT INTO worker_verification_policies (id, worker_version_id, policy_json) VALUES (${sqlString(
        `wvp-${worker.id}`,
      )}, ${sqlString(workerVersionId)}, ${sqlString(JSON.stringify({ internal_steps: worker.internal_steps }))});`,
    );
  }
}
lines.push('');

for (const crew of catalog.crews) {
  const crewVersionId = `cv-${crew.id.replace(/\./g, '-')}-v1`;
  lines.push(
    `INSERT INTO crews (id, owner_user_id, title, status, slug, executable, title_en, output_artifact_type, estimated_credits_standard) VALUES (${[
      sqlString(crew.id),
      "'platform-official'",
      sqlString(crew.title),
      "'published'",
      sqlString(crew.id),
      sqlBool(crew.executable),
      sqlNullable(crew.title_en),
      sqlNullable(crew.output_artifact_type),
      crew.estimated_credits_standard ?? 'NULL',
    ].join(', ')});`,
  );
  lines.push(
    `INSERT INTO crew_versions (id, crew_id, version, published_at) VALUES (${[
      sqlString(crewVersionId),
      sqlString(crew.id),
      '1',
      sqlString(`${catalog.catalog_version}T00:00:00.000Z`),
    ].join(', ')});`,
  );
  for (const step of crew.steps) {
    const workerVersionId = workerVersionIds.get(step.worker_id);
    if (!workerVersionId) {
      throw new Error(`Missing worker version for ${step.worker_id} in crew ${crew.id}`);
    }
    lines.push(
      `INSERT INTO crew_steps (id, crew_version_id, step_order, worker_version_id, config_json) VALUES (${[
        sqlString(`cs-${crew.id}-${step.step_order}`),
        sqlString(crewVersionId),
        step.step_order,
        sqlString(workerVersionId),
        step.internal_chain || step.model_route
          ? sqlString(
              JSON.stringify({
                internal_chain: step.internal_chain ?? null,
                model_route: step.model_route ?? null,
                runware_model_id: step.runware_model_id ?? null,
                tier: step.tier ?? null,
              }),
            )
          : 'NULL',
      ].join(', ')});`,
    );
  }
}

const outputPath = join(root, 'worker/migrations/0002_mvp_seed.sql');
writeFileSync(outputPath, `${lines.join('\n')}\n`);
console.log(`Wrote ${outputPath}`);

const executableWorkers = catalog.workers.filter((worker) => worker.executable).length;
const executableCrews = catalog.crews.filter((crew) => crew.executable).length;
console.log(
  `Seed summary: ${catalog.workers.length} workers (${executableWorkers} executable), ${catalog.crews.length} crews (${executableCrews} executable)`,
);
